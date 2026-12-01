"""InsightFace (buffalo_s) + ONNX Runtime CPU computer vision service."""

import io
import logging
from dataclasses import dataclass
from threading import Lock
from typing import Any, List, Optional

import cv2
import numpy as np
from insightface.app import FaceAnalysis
from PIL import Image, ImageOps, UnidentifiedImageError

logger = logging.getLogger(__name__)


class InvalidImageError(ValueError):
    """Raised when uploaded bytes cannot be decoded as a valid image."""


class NoFaceDetectedError(ValueError):
    """Raised when a reference selfie contains zero detectable faces."""


@dataclass(frozen=True)
class DetectedFace:
    """Normalized face detection + 512-dim ArcFace embedding."""

    bbox: List[float]
    det_score: float
    embedding: List[float]


def resize_max_side(image: np.ndarray, max_side: int) -> np.ndarray:
    """Resize BGR image proportionally so its longest side is at most max_side."""
    height, width = image.shape[:2]
    longest = max(height, width)
    if longest <= max_side or longest == 0:
        return image
    scale = max_side / float(longest)
    new_w = max(1, int(round(width * scale)))
    new_h = max(1, int(round(height * scale)))
    return cv2.resize(image, (new_w, new_h), interpolation=cv2.INTER_AREA)


def decode_image_bytes(image_bytes: bytes) -> np.ndarray:
    """Decode raw bytes into an EXIF-oriented BGR numpy array."""
    if not image_bytes:
        raise InvalidImageError("Empty image payload.")
    try:
        with Image.open(io.BytesIO(image_bytes)) as pil_img:
            oriented = ImageOps.exif_transpose(pil_img)
            rgb = oriented.convert("RGB")
            rgb_arr = np.asarray(rgb, dtype=np.uint8)
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise InvalidImageError("Unsupported or corrupted image file.") from exc

    if rgb_arr.size == 0 or rgb_arr.ndim != 3:
        raise InvalidImageError("Decoded image has invalid dimensions.")
    return cv2.cvtColor(rgb_arr, cv2.COLOR_RGB2BGR)


class CVEngine:
    """Thread-safe singleton-friendly InsightFace buffalo_s CPU pipeline."""

    def __init__(
        self,
        model_name: str = "buffalo_s",
        det_size: int = 640,
        max_image_side: int = 1024,
    ) -> None:
        self._model_name = model_name
        self._det_size = det_size
        self._max_image_side = max_image_side
        self._app: Optional[FaceAnalysis] = None
        self._lock = Lock()

    @property
    def is_loaded(self) -> bool:
        """Return True when the ONNX model is ready for inference."""
        return self._app is not None

    def load(self) -> None:
        """Pre-load InsightFace model once during FastAPI lifespan startup."""
        with self._lock:
            if self._app is not None:
                return
            logger.info(
                "Loading InsightFace model=%s det_size=%d max_side=%d on CPUExecutionProvider",
                self._model_name,
                self._det_size,
                self._max_image_side,
            )
            analyzer = FaceAnalysis(
                name=self._model_name,
                providers=["CPUExecutionProvider"],
            )
            analyzer.prepare(ctx_id=-1, det_size=(self._det_size, self._det_size))
            self._app = analyzer
            logger.info("InsightFace model loaded successfully.")

    def _ensure_loaded(self) -> FaceAnalysis:
        if self._app is None:
            self.load()
        assert self._app is not None
        return self._app

    def extract_faces(self, image_bytes: bytes) -> List[DetectedFace]:
        """Detect all faces in an image and return normalized 512-dim embeddings."""
        analyzer = self._ensure_loaded()
        bgr = decode_image_bytes(image_bytes)
        resized = resize_max_side(bgr, self._max_image_side)

        raw_faces: List[Any] = analyzer.get(resized)
        results: List[DetectedFace] = []
        for face in raw_faces:
            emb = np.asarray(face.normed_embedding, dtype=np.float32)
            norm = float(np.linalg.norm(emb))
            if norm > 0.0:
                emb = emb / norm
            bbox = [round(float(v), 2) for v in face.bbox.tolist()]
            score = min(1.0, max(0.0, float(face.det_score)))
            results.append(
                DetectedFace(
                    bbox=bbox,
                    det_score=score,
                    embedding=emb.astype(float).tolist(),
                )
            )
        return results

    def extract_reference_embedding(self, selfie_bytes: bytes) -> List[float]:
        """Extract the primary face embedding from a guest reference selfie."""
        faces = self.extract_faces(selfie_bytes)
        if not faces:
            raise NoFaceDetectedError(
                "No face detected in the uploaded selfie. Please upload a clear front-facing photo."
            )
        # Prefer the largest, highest-confidence face if background faces appear.
        primary = max(
            faces,
            key=lambda f: max(0.0, (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1])) * f.det_score,
        )
        return primary.embedding
