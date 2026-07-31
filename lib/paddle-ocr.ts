// Thin client for the local PaddleOCR microservice (see ocr-service/).
// PaddleOCR is Python-only, so it runs as a standalone FastAPI process and
// this just calls it over HTTP — see docs/paddle-ocr-integration.md.

export type PaddleOcrResponse = {
  text: string;
};

/**
 * Sends a base64-encoded receipt image to the local Paddle OCR service and
 * returns the raw recognized text lines.
 *
 * Note: this gives flat text, not named fields — structuring happens in the
 * LLM normalization step (see lib/receipt-normalize.ts), not here.
 */
export async function recognizeReceipt(imageBase64: string): Promise<PaddleOcrResponse> {
  const serviceUrl = process.env.PADDLE_OCR_SERVICE_URL || "http://localhost:8000";

  let res: Response;
  try {
    res = await fetch(`${serviceUrl}/ocr`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: imageBase64 }),
    });
  } catch {
    throw new Error(
      `Could not reach the OCR service at ${serviceUrl}. Is it running? See docs/paddle-ocr-integration.md.`
    );
  }

  const data = await res.json();

  if (!res.ok) {
    throw new Error(`Paddle OCR error: ${data.detail ?? res.statusText}`);
  }

  return data as PaddleOcrResponse;
}
