# PaddleOCR vs. Baidu OCR

Why FinDash switched, what's actually different, and — the short answer up front — **no, PaddleOCR needs no API keys, no account, and no signup.** That's the main practical difference from Baidu.

## Do we need any keys for PaddleOCR?

**No.** This is the biggest operational difference between the two.

| | Baidu OCR | PaddleOCR |
|---|---|---|
| Account required | Yes — Baidu Cloud account (`console.bce.baidu.com`) | No |
| API Key / Secret Key | Yes — `BAIDU_OCR_API_KEY`, `BAIDU_OCR_SECRET_KEY` | No |
| Auth flow | OAuth2 client-credentials exchange for an access token before every batch of calls | None — it's your own server, you just call it |
| Billing | Usage-based, tied to a Baidu Cloud account | Free — it's open-source and runs on your own hardware |
| Regional availability | Blocked/unreliable from some regions (this is what broke it for us — not reachable from India) | Not applicable — nothing to reach, it runs locally |

The only "credential" in the PaddleOCR setup is `PADDLE_OCR_SERVICE_URL` in `.env.local` (defaults to `http://localhost:8000`), and that's not a secret — it's just an address telling the Next.js app where to find the OCR service. There's nothing to sign up for and nothing that can expire or get rate-limited by a third party.

## Why we switched

Baidu OCR's API endpoint (`aip.baidubce.com`) wasn't reliably reachable from India — see [baidu-ocr-integration.md](baidu-ocr-integration.md) for the original integration plan, which was never fully connected for exactly this reason (the API keys were never even added to `.env.local`, since the service was unreachable to test against).

## Architectural difference

This is the part that actually changed the codebase, not just the vendor:

- **Baidu OCR** is a hosted REST API. `lib/baidu-ocr.ts` just did two `fetch()` calls (get token, then send image) directly from the Hono route — no extra moving parts.
- **PaddleOCR** is a Python library, not a hosted API. It can't be called from TypeScript in-process. So it now runs as its own small **FastAPI service** (`ocr-service/`) that the Hono route talks to over local HTTP, the same shape as calling any external API — just one that happens to run on `localhost:8000` instead of a Baidu server. See [paddle-ocr-integration.md](paddle-ocr-integration.md) for the full flow diagram.

Practically, this means PaddleOCR requires **one more thing running** during development — the Python service, started with `uvicorn main:app --port 8000` — whereas Baidu OCR needed nothing extra running locally, just valid keys.

## Accuracy / quality tradeoffs

Not rigorously benchmarked against each other for FinDash's use case, but worth knowing going in:

- Baidu's `receipt` endpoint is tuned specifically for receipts (line-item structure, totals), including strong support for Chinese-language receipts.
- PaddleOCR here uses its general-purpose text detection + recognition pipeline (`lang="en"`), not a receipt-specific model. It reads text well but doesn't understand receipt *structure* — same as the Baidu setup though, that structuring was already being done by the LLM normalization step (`lib/receipt-normalize.ts`), not by Baidu itself. So this doesn't change: both feed raw/flat OCR text into the same LLM step to get `{ payee, amount, date, categoryGuess }`.

## Setup effort

- **Baidu:** create account → create app → enable OCR products → copy two keys into env vars. No local dependencies beyond the existing Next.js app.
- **PaddleOCR:** no account needed, but requires a **Python 3.9–3.13** environment (paddlepaddle doesn't yet support 3.14+), a venv, `pip install` of `paddlepaddle` + `paddleocr` (a few hundred MB, includes ML framework weights downloaded on first run), and a second process running alongside `npm run dev`. More setup steps, but each one is free and under your own control rather than gated by a third party's regional availability.
