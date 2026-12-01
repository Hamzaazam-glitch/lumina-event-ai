"""Unit and CPU smoke tests for the InsightFace CV engine."""

import io
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from app.services.cv_engine import (
    CVEngine,
    InvalidImageError,
    NoFaceDetectedError,
    decode_image_bytes,
    resize_max_side,
)


def _make_solid_jpeg(width: int, height: int) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), color=(120, 140, 160)).save(buf, format="JPEG")
    return buf.getvalue()


def test_resize_max_side_caps_longest_edge() -> None:
    large = np.zeros((2048, 1024, 3), dtype=np.uint8)
    resized = resize_max_side(large, max_side=1024)
    assert resized.shape[:2] == (1024, 512)

    small = np.zeros((480, 640, 3), dtype=np.uint8)
    unchanged = resize_max_side(small, max_side=1024)
    assert unchanged.shape[:2] == (480, 640)


def test_decode_image_bytes_valid_and_invalid() -> None:
    raw = _make_solid_jpeg(320, 240)
    bgr = decode_image_bytes(raw)
    assert bgr.shape == (240, 320, 3)

    with pytest.raises(InvalidImageError):
        decode_image_bytes(b"")
    with pytest.raises(InvalidImageError):
        decode_image_bytes(b"not-a-valid-image")


def test_cv_engine_no_face_raises_on_blank_image() -> None:
    engine = CVEngine(model_name="buffalo_s", det_size=640, max_image_side=1024)
    engine.load()
    assert engine.is_loaded is True

    blank = _make_solid_jpeg(640, 480)
    assert engine.extract_faces(blank) == []
    with pytest.raises(NoFaceDetectedError):
        engine.extract_reference_embedding(blank)


def test_cv_engine_real_photo_if_present() -> None:
    photos_dir = Path(__file__).resolve().parents[1] / "test_photos"
    candidates = [p for p in photos_dir.glob("*.*") if p.suffix.lower() in {".jpg", ".jpeg", ".png"}]
    if not candidates:
        pytest.skip("No sample photos in backend/test_photos")

    engine = CVEngine(model_name="buffalo_s", det_size=640, max_image_side=1024)
    faces = engine.extract_faces(candidates[0].read_bytes())
    assert len(faces) >= 1
    assert len(faces[0].embedding) == 512
    norm = float(np.linalg.norm(np.array(faces[0].embedding)))
    assert abs(norm - 1.0) < 1e-3
