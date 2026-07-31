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
# takes a few seconds, which would be paid on every call otherwise.
_ocr = PaddleOCR(use_angle_cls=True, lang="en")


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

    result = _ocr.ocr(np.array(image), cls=True)

    # PaddleOCR returns a list-per-image of [box, (text, confidence)] entries.
    # We only need the recognized text, in reading order, joined into lines —
    # structuring into fields happens downstream in the LLM normalization step.
    lines: list[str] = []
    for page in result or []:
        for entry in page or []:
            lines.append(entry[1][0])

    text = "\n".join(lines)
    if not text.strip():
        raise HTTPException(status_code=422, detail="No text detected in image")

    return OcrResponse(text=text)
