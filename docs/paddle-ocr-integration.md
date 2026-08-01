# Bill-Scan OCR: PaddleOCR Architecture

Supersedes the Baidu OCR approach in [baidu-ocr-integration.md](baidu-ocr-integration.md), which isn't reachable from India. PaddleOCR is free, open-source, and runs entirely locally/self-hosted — no regional API availability issue.

## Why a separate service

PaddleOCR is a Python library. FinDash's API layer ([app/api/[[...route]]/bills.ts](../app/api/[[...route]]/bills.ts)) is a Hono route running inside Next.js — TypeScript, not Python — so PaddleOCR can't be imported in-process there. Instead it runs as a standalone FastAPI service that the Hono route calls over plain HTTP, the same way it would call any other external API.

## Flow

```
[Scan Bill button] → camera/file picker → image
   → POST /api/bills/scan  (Hono route, unchanged)
       1. POST http://localhost:8000/ocr  (Python/FastAPI + PaddleOCR)
            → { "text": "<raw recognized text lines>" }
       2. LLM call (lib/receipt-normalize.ts) → normalize into
            { payee, amount, date, categoryGuess }
       3. Match categoryGuess against the user's own categories
   ← JSON draft transaction
   → pre-filled "confirm" sheet (existing transaction-form.tsx)
```

Only step 1 changed from the Baidu version — the LLM normalization, category matching, and draft-transaction shape are untouched, since the Python service returns the same "raw text lines" shape Baidu did (`{ text: string }` vs. Baidu's `{ words_result: [...] }`).

## Components

- **`ocr-service/main.py`** — FastAPI app. `POST /ocr` accepts `{ image: base64 }`, decodes it, runs it through a module-level `PaddleOCR(lang="en")` instance (loaded once at process startup, not per-request), and returns `{ text: string }`. `GET /health` for a liveness check.
- **`ocr-service/requirements.txt`** — `fastapi`, `uvicorn`, `paddlepaddle`, `paddleocr`, `pillow`, `numpy`, pinned to exact versions (see below for why).

### PaddleOCR API note (v2 vs v3)

`paddleocr` had a breaking API change between v2 and v3 — `PaddleOCR(use_angle_cls=..., ...)` + `.ocr(img, cls=True)` returning `[[box, (text, score)], ...]` (v2) became `PaddleOCR(...)` + `.predict(img)` returning a list of `OCRResult` dict-like objects with a `rec_texts` key (v3, what `main.py` actually uses). `requirements.txt` pins exact versions (`paddleocr==3.7.0`, `paddlepaddle==3.3.1`, etc.) rather than `>=` ranges specifically so a future `pip install` doesn't silently jump to another breaking major version.

### Python version constraint

`paddlepaddle` only publishes PyPI wheels for **Python 3.9–3.13**. If your system Python is 3.14+ (as of writing, brand new), `pip install` fails with "No matching distribution found." Install a compatible version (e.g. `brew install python@3.12` on macOS) and create the venv with that interpreter instead of the system default.
- **`lib/paddle-ocr.ts`** — thin fetch client, calls `${PADDLE_OCR_SERVICE_URL}/ocr`. Throws a clear "service unreachable" error if the connection fails (e.g. the Python process isn't running), which the Hono route surfaces as a 502 with a helpful message instead of crashing.
- **`PADDLE_OCR_SERVICE_URL`** env var — defaults to `http://localhost:8000` for local dev; point it at wherever the service is actually deployed in other environments.

## Running locally

See the "Bill-Scan OCR Service" section in the root [README.md](../README.md) — `cd ocr-service`, create a venv, `pip install -r requirements.txt`, `uvicorn main:app --port 8000`, run alongside `npm run dev`.

## Deploying

This service isn't deployed anywhere yet — it's local-only for now. If FinDash's Next.js app deploys to Vercel while this needs a long-running Python process, it'll need its own host (e.g. Fly.io, Railway, a small VM) with `PADDLE_OCR_SERVICE_URL` in Vercel's env vars pointed at it.
