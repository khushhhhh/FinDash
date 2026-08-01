"""Standalone OCR microservice for FinDash's bill-scan feature.

Runs PaddleOCR (a Python-only library) behind a small FastAPI app so the
Next.js/Hono API route — which is TypeScript and can't load PaddleOCR
in-process — can reach it over plain HTTP.

Run with: uvicorn main:app --port 8000
"""

import base64
import binascii
import io

import numpy as np
from fastapi import FastAPI, HTTPException
from PIL import Image
from paddleocr import PaddleOCR
from pydantic import BaseModel

app = FastAPI(title="FinDash OCR Service")

# Loaded once at process startup and reused across requests — model init
# takes a few seconds, which would be paid on every call otherwise. Default
# pipeline settings (doc orientation + unwarping + textline orientation) are
# left on since these are photographed receipts, not scanned documents.
_ocr = PaddleOCR(lang="en")


class OcrRequest(BaseModel):
    image: str  # base64-encoded image, no data: URI prefix


class OcrResponse(BaseModel):
    text: str


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/ocr", response_model=OcrResponse)
def ocr(req: OcrRequest) -> OcrResponse:
    try:
        image_bytes = base64.b64decode(req.image, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=400, detail="image is not valid base64")

    try:
        image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    except Exception:
        raise HTTPException(status_code=400, detail="could not decode image bytes")

    result = _ocr.predict(np.array(image))

    # PaddleOCR 3.x returns a list of OCRResult objects (one per page), each
    # exposing "rec_texts" — the recognized text lines in reading order. We
    # only need the flat text; structuring into fields happens downstream in
    # the LLM normalization step.
    lines: list[str] = []
    for page in result or []:
        lines.extend(page.get("rec_texts", []))

    text = "\n".join(lines)
    if not text.strip():
        raise HTTPException(status_code=422, detail="No text detected in image")

    return OcrResponse(text=text)
