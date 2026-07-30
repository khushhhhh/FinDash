import { z } from "zod";
import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { zValidator } from "@hono/zod-validator";
import { clerkMiddleware, getAuth } from "@hono/clerk-auth";

import { db } from "@/db/drizzle";
import { categories } from "@/db/schema";
import { convertAmountToMiliunits } from "@/lib/utils";
import { recognizeReceipt } from "@/lib/baidu-ocr";
import { normalizeReceiptText } from "@/lib/receipt-normalize";

// A processing budget for the combined OCR + LLM round trip. Vercel functions
// have their own hard ceiling on top of this — this exists so a hung upstream
// call fails with a clear message instead of the platform killing the request
// silently at its own timeout.
const PROCESSING_TIMEOUT_MS = 20_000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
    ),
  ]);
}

/**
 * Case-insensitive best-effort match of an LLM category guess against the
 * user's real categories. Never invents a categoryId — returns null if
 * nothing is a close enough match, leaving category selection to the user.
 */
function matchCategory(
  guess: string | null,
  userCategories: { id: string; name: string }[]
): string | null {
  if (!guess) return null;

  const normalizedGuess = guess.trim().toLowerCase();

  const exact = userCategories.find(
    (c) => c.name.trim().toLowerCase() === normalizedGuess
  );
  if (exact) return exact.id;

  const partial = userCategories.find(
    (c) =>
      c.name.toLowerCase().includes(normalizedGuess) ||
      normalizedGuess.includes(c.name.toLowerCase())
  );
  return partial?.id ?? null;
}

const app = new Hono().post(
  "/scan",
  clerkMiddleware(),
  zValidator(
    "json",
    z.object({
      image: z.string().min(1, "image is required"),
    })
  ),
  async (c) => {
    const auth = getAuth(c);
    if (!auth?.userId) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const { image } = c.req.valid("json");

    let ocrResult;
    try {
      ocrResult = await withTimeout(recognizeReceipt(image), PROCESSING_TIMEOUT_MS, "Baidu OCR");
    } catch (err) {
      return c.json(
        { error: "OCR request failed", detail: err instanceof Error ? err.message : String(err) },
        502
      );
    }

    if (ocrResult.error_code) {
      return c.json(
        { error: "OCR could not read this image", detail: ocrResult.error_msg },
        422
      );
    }

    const rawText = ocrResult.words_result.map((w) => w.words).join("\n");

    if (!rawText.trim()) {
      return c.json({ error: "No text detected in image" }, 422);
    }

    let draft;
    try {
      draft = await withTimeout(
        normalizeReceiptText(rawText),
        PROCESSING_TIMEOUT_MS,
        "LLM normalization"
      );
    } catch (err) {
      return c.json(
        { error: "Failed to parse receipt text", detail: err instanceof Error ? err.message : String(err) },
        502
      );
    }

    // Only match against this user's own categories — never leak or match
    // against another user's rows.
    const userCategories = await db
      .select({ id: categories.id, name: categories.name })
      .from(categories)
      .where(and(eq(categories.userId, auth.userId)));

    const categoryId = matchCategory(draft.categoryGuess, userCategories);

    return c.json(
      {
        data: {
          payee: draft.payee || "Unknown",
          // amount stays null if the model couldn't read it confidently —
          // the frontend form requires this field non-empty before saving,
          // so a null here forces a human to fill it in rather than silently
          // saving a wrong figure.
          amount: draft.amount != null ? convertAmountToMiliunits(draft.amount) : null,
          date: draft.date, // null is fine — form defaults to today
          categoryId, // null is fine — user picks manually if no match
        },
      },
      200,
    );
  }
);

export default app;
