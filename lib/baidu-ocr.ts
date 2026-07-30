// Thin client for Baidu OCR's REST API.
// Docs: https://cloud.baidu.com/doc/OCR/index.html
//
// Auth is a two-step OAuth2 "client credentials" flow:
//   1. Exchange API_KEY + SECRET_KEY for a short-lived access_token (valid ~30 days).
//   2. Attach that token to every OCR call.
// The token is cached in module scope so a warm serverless instance reuses it
// instead of re-authenticating on every request. This is a best-effort cache —
// a cold start just re-fetches, which is fine at this call volume.

type BaiduTokenResponse = {
  access_token: string;
  expires_in: number;
  error?: string;
  error_description?: string;
};

type BaiduOcrWord = {
  words: string;
};

export type BaiduOcrResponse = {
  words_result_num: number;
  words_result: BaiduOcrWord[];
  error_code?: number;
  error_msg?: string;
};

let cachedToken: { token: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token;
  }

  const apiKey = process.env.BAIDU_OCR_API_KEY;
  const secretKey = process.env.BAIDU_OCR_SECRET_KEY;

  if (!apiKey || !secretKey) {
    throw new Error(
      "Missing BAIDU_OCR_API_KEY or BAIDU_OCR_SECRET_KEY environment variables."
    );
  }

  const params = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: apiKey,
    client_secret: secretKey,
  });

  const res = await fetch(`https://aip.baidubce.com/oauth/2.0/token?${params}`, {
    method: "POST",
  });

  const data = (await res.json()) as BaiduTokenResponse;

  if (!data.access_token) {
    throw new Error(
      `Baidu token exchange failed: ${data.error ?? "unknown"} — ${data.error_description ?? ""}`
    );
  }

  cachedToken = {
    token: data.access_token,
    // Refresh 5 minutes before actual expiry so an in-flight request never
    // gets caught holding a token that just died.
    expiresAt: Date.now() + (data.expires_in - 300) * 1000,
  };

  return cachedToken.token;
}

/**
 * Sends a base64-encoded receipt image to Baidu's general-purpose receipt
 * OCR endpoint and returns the raw recognized text lines.
 *
 * Note: this endpoint gives fairly flat text, not named fields — that's
 * expected for non-standardized receipts. Structuring happens in the LLM
 * normalization step (see lib/receipt-normalize.ts), not here.
 */
export async function recognizeReceipt(imageBase64: string): Promise<BaiduOcrResponse> {
  const token = await getAccessToken();

  const res = await fetch(
    `https://aip.baidubce.com/rest/2.0/ocr/v1/receipt?access_token=${token}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ image: imageBase64 }),
    }
  );

  return (await res.json()) as BaiduOcrResponse;
}
