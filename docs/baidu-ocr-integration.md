# Integrating Baidu OCR into FinDash — Replacing/Augmenting CSV Import

## What exists today (baseline)
- Import path: [upload-button.tsx](../app/(dashboard)/transactions/upload-button.tsx) uses `react-papaparse` to read a **CSV file** client-side, hands parsed rows to [import-card.tsx](../app/(dashboard)/transactions/import-card.tsx) → [import-table.tsx](../app/(dashboard)/transactions/import-table.tsx) for column mapping → bulk insert via `useBulkCreateTransactions`.
- Single-transaction create path: `useCreateTransaction` ([use-create-transaction.ts](../features/transactions/api/use-create-transaction.ts)) → `POST /api/transactions` (Hono route in [transactions.ts](../app/api/[[...route]]/transactions.ts)), validated against `insertTransactionSchema` from [db/schema.ts](../db/schema.ts).
- Schema constraint that matters: `transactions.amount` is a plain **integer stored in "miliunits"** (`value * 1000`, via `convertAmountToMiliunits` in [lib/utils.ts](../lib/utils.ts) — e.g. $4.50 is stored as `4500`, not cents), `payee` and `date` are required, `accountId` is required, `categoryId` is optional.

This plan **adds a new "Scan Bill" input path alongside CSV import** — it doesn't remove CSV import, since that's still the fastest path for bulk bank exports. The new path replaces manual typing for one-off photographed receipts/invoices.

---

## Target flow
```
[Scan Bill button] → camera/file picker → image
   → POST /api/bills/scan  (new Hono route)
       1. Baidu OCR call → raw or structured text
       2. LLM call → normalize into { payee, amount, date, category }
       ← JSON draft transaction
   → pre-filled "confirm" sheet (reuses transaction-form.tsx)
   → user edits/confirms
   → existing useCreateTransaction() → POST /api/transactions
```
Nothing about the *storage* layer changes — Baidu OCR + the LLM only produce the JSON that would otherwise be typed by hand into the existing `TransactionForm`. That's why this integrates cleanly: it's a new **input adapter**, not a new data path.

---

## Step 1 — Baidu account setup (one-time, do this before writing code)
1. Create an account at `console.bce.baidu.com`, go to the AI OCR product, create an application → get **API Key** and **Secret Key**.
2. Enable the specific OCR products you'll call: General Text (`general_basic`) and Receipt (`receipt`) at minimum. If you want to demo China-invoice handling too, also enable `vat_invoice`.
3. **Before writing any app code**, test reachability from wherever FinDash actually deploys (Vercel, likely `iad1`/US):
   ```bash
   curl -s "https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=$BAIDU_API_KEY&client_secret=$BAIDU_SECRET_KEY"
   ```
   If this is slow or fails intermittently from your location, expect similar behavior in prod — decide now whether that's acceptable or whether to fall back to an LLM-vision-only path (see "Fallback option" at the end).

Add to `.env.local` (and Vercel env vars):
```
BAIDU_OCR_API_KEY=
BAIDU_OCR_SECRET_KEY=
```

---

## Step 2 — Token management (server-side utility)
Baidu's access token is valid 30 days — don't fetch it per-request. Add a small cached-token helper:

`lib/baidu-ocr.ts`
```ts
let cachedToken: { token: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token;
  }

  const params = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: process.env.BAIDU_OCR_API_KEY!,
    client_secret: process.env.BAIDU_OCR_SECRET_KEY!,
  });

  const res = await fetch(`https://aip.baidubce.com/oauth/2.0/token?${params}`, {
    method: "POST",
  });
  const data = await res.json();

  cachedToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 300) * 1000, // refresh 5 min early
  };

  return cachedToken.token;
}

export async function recognizeReceipt(imageBase64: string) {
  const token = await getAccessToken();

  const res = await fetch(
    `https://aip.baidubce.com/rest/2.0/ocr/v1/receipt?access_token=${token}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ image: imageBase64 }),
    }
  );

  return res.json();
}
```
Note: in a serverless environment (Vercel), the module-level `cachedToken` only persists for the lifetime of a warm lambda instance — it's a best-effort cache, not guaranteed persistence. That's fine here (worst case: an extra token fetch occasionally), don't over-engineer this into Redis for a personal project.

---

## Step 3 — New Hono route: OCR + LLM normalization
`app/api/[[...route]]/bills.ts`
```ts
import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { clerkMiddleware, getAuth } from "@hono/clerk-auth";

import { recognizeReceipt } from "@/lib/baidu-ocr";
import { normalizeReceiptText } from "@/lib/llm-normalize"; // your existing LLM client

const app = new Hono().post(
  "/scan",
  clerkMiddleware(),
  zValidator("json", z.object({ image: z.string() })), // base64
  async (c) => {
    const auth = getAuth(c);
    if (!auth?.userId) return c.json({ error: "Unauthorized" }, 401);

    const { image } = c.req.valid("json");

    const ocrResult = await recognizeReceipt(image);
    if (ocrResult.error_code) {
      return c.json({ error: "OCR failed", detail: ocrResult.error_msg }, 502);
    }

    const rawText = ocrResult.words_result
      .map((w: { words: string }) => w.words)
      .join("\n");

    const draft = await normalizeReceiptText(rawText);
    // draft: { payee: string, amountMiliunits: number, date: string, categoryGuess: string }

    return c.json({ data: draft });
  }
);

export default app;
```
Register it in [route.ts](../app/api/[[...route]]/route.ts) exactly like the other routes:
```ts
import bills from "./bills";
// ...
.route("/bills", bills)
```

**Amount conversion matters here**: OCR/LLM will naturally produce a decimal like `38.00`. The `transactions` table stores integer "miliunits" (see `convertAmountToMiliunits` in [lib/utils.ts](../lib/utils.ts)), so the normalization step must output `Math.round(parsedAmount * 1000)` — this is the single most common bug spot in this flow (off-by-an-order-of-magnitude errors), so unit-test that conversion specifically. Simplest approach: don't duplicate the conversion logic in the new route — import and reuse `convertAmountToMiliunits` directly.

---

## Step 4 — LLM normalization step
`lib/llm-normalize.ts` — takes Baidu's raw OCR text and forces it into your schema shape. Use whatever LLM client you already have access to (this is provider-agnostic — the prompt is the important part):

```ts
import { convertAmountToMiliunits } from "@/lib/utils";

const SYSTEM_PROMPT = `You convert raw OCR text from a receipt into strict JSON.
Output ONLY JSON matching this shape, no prose:
{ "payee": string, "amount": number (decimal, e.g. 38.00), "date": string (YYYY-MM-DD), "categoryGuess": string }
If a field is unclear, make a reasonable best guess rather than omitting it.`;

export async function normalizeReceiptText(rawText: string) {
  const response = await llmClient.messages.create({
    // model/config per your existing LLM setup
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: rawText }],
  });

  const parsed = JSON.parse(response.content); // wrap in try/catch in real code
  return {
    payee: parsed.payee,
    amountMiliunits: convertAmountToMiliunits(parsed.amount),
    date: parsed.date,
    categoryGuess: parsed.categoryGuess,
  };
}
```

---

## Step 5 — Frontend: capture + confirm
1. New button next to the existing `UploadButton` in the transactions page header — `ScanBillButton`, opens a file input with `capture="environment"` for mobile camera access, or a drag-drop for desktop.
2. On file select: convert to base64 client-side (`FileReader`), `POST /api/bills/scan`, get back the draft `{ payee, amountMiliunits, date, categoryGuess }`.
3. **Wiring gap to close** — today `useNewTransaction` ([use-new-transaction.ts](../features/transactions/hooks/use-new-transaction.ts)) is just `{ isOpen, onOpen, onClose }`, and `NewTransactionSheet` ([new-transaction-sheet.tsx](../features/transactions/components/new-transaction-sheet.tsx)) always renders `TransactionForm` with no `defaultValues` — even though `TransactionForm` already supports that prop (it's how `edit-transaction-sheet.tsx` pre-fills an existing row). Two small changes needed:
   - Extend the store: `onOpen: (draft?: FormValues) => void`, store the optional draft alongside `isOpen`.
   - In `NewTransactionSheet`, read that draft off the store and pass `defaultValues={draft}` into `<TransactionForm />`.
4. `ScanBillButton` calls `onOpen(draft)` instead of the plain `onOpen()` used by "Add new" — same sheet, same form, now pre-filled.
5. User reviews/edits, hits Save → existing `useCreateTransaction()` fires, existing invalidation (`transactions`, `summary` query keys) already handles refresh.

This is the key design point: **steps 3–5 don't touch `useCreateTransaction` or the DB schema at all** — Baidu OCR + the LLM only ever produce input for a form that already exists and is already validated. The only new frontend code is the button, the base64 conversion, and threading an optional draft through the existing zustand store.

---

## Step 6 — Category matching (small but easy to get wrong)
The LLM will return a free-text `categoryGuess` (e.g. `"Coffee"`), but `transactions.categoryId` must reference an existing row in `categories`. Don't let the LLM invent category IDs. On the frontend, fuzzy-match `categoryGuess` against the user's existing categories (already fetched via `useGetCategories`) and pre-select the closest match, or leave it blank for the user to pick — never auto-create a new category from OCR output without user confirmation.

---

## Error/edge cases to handle explicitly
- **Baidu OCR returns `error_code`** (bad image, quota exceeded, invalid token) → surface a toast, let user fall back to manual entry — never silently fail into an empty form.
- **Blurry/unreadable receipt** → OCR returns low-confidence or sparse `words_result` → LLM prompt should be told to flag uncertainty (e.g. return `null` amount rather than hallucinating a number); frontend should require the amount field non-empty before allowing save regardless.
- **Non-Chinese receipts** → `receipt`/`vat_invoice` endpoints are tuned for Chinese formats; for English receipts `general_basic` + LLM normalization will carry more of the structuring work. Worth trying both endpoints during testing and picking whichever the LLM can normalize more reliably for your actual test images.
- **Token expiry mid-request** → handled by the 5-minutes-early refresh margin in Step 2.

---

## Fallback option worth knowing about (mention this on your call too)
If Baidu's mainland-China hosting causes latency/reachability problems from Vercel during testing, the same feature can be built with a single vision-capable LLM call (e.g. send the image straight to a vision model with a prompt asking for the same JSON shape) — skipping the separate OCR step entirely. Good to have tested both so you can speak to the tradeoff, not just implemented one.

---

## Suggested build order
1. `lib/baidu-ocr.ts` — verify token fetch + one raw OCR call work end-to-end (curl or a scratch script) before touching the UI.
2. `lib/llm-normalize.ts` — feed it a hardcoded sample OCR output, verify JSON shape and cents conversion.
3. `app/api/[[...route]]/bills.ts` + register in `route.ts`.
4. `ScanBillButton` + wiring into `useNewTransaction` prefill.
5. Test with 3–5 real photographed receipts (mix of clear/blurry, English/Chinese) before calling it done.
