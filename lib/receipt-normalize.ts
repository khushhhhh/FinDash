// Turns Baidu OCR's raw, unstructured text lines into a strict JSON draft
// that maps onto FinDash's transaction shape. Baidu's receipt endpoint
// doesn't return named fields for arbitrary (non-Chinese-standardized)
// receipts, so an LLM does the structuring instead of hand-written regex,
// which breaks on the first receipt formatted differently than expected.
//
// Uses a direct fetch() to the Anthropic Messages API rather than pulling in
// the SDK, since this is the only call site — keeps the dependency footprint
// at zero for one feature.

const SYSTEM_PROMPT = `You extract structured data from raw OCR text lines taken from a photographed receipt or bill.

Respond with ONLY a JSON object, no prose, no markdown fences, matching exactly this shape:
{
  "payee": string,        // merchant/business name
  "amount": number,       // decimal total, e.g. 38.50 (not cents, not a string)
  "date": string | null,  // ISO date YYYY-MM-DD if found, else null
  "categoryGuess": string | null // a short spending category guess, e.g. "Coffee", "Groceries"
}

Rules:
- If the total amount is genuinely unreadable/ambiguous, set "amount" to null rather than guessing a number — a wrong guess on money is worse than admitting uncertainty.
- If no date line is present, set "date" to null (the caller will default it) — do not invent today's date.
- OCR text may be noisy (misread characters, broken lines) — use context to pick the most likely total, which is usually the largest amount labeled "total"/"合计"/similar, not a subtotal or tax line.`;

export type ReceiptDraft = {
  payee: string;
  amount: number | null;
  date: string | null;
  categoryGuess: string | null;
};

export async function normalizeReceiptText(rawText: string): Promise<ReceiptDraft> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("Missing ANTHROPIC_API_KEY environment variable.");
  }

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 300,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: rawText }],
    }),
  });

  if (!res.ok) {
    throw new Error(`Anthropic API error: ${res.status} ${await res.text()}`);
  }

  const data = await res.json();
  const textBlock = data.content?.[0]?.text;

  if (!textBlock) {
    throw new Error("Anthropic response had no text content to parse.");
  }

  let parsed: ReceiptDraft;
  try {
    parsed = JSON.parse(textBlock);
  } catch {
    throw new Error(`Failed to parse LLM output as JSON: ${textBlock}`);
  }

  return parsed;
}
