"""Tesseract OCR provider (KF-03): configured language, orientation fix, one recognition pass per kept image."""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

from PIL import Image, ImageOps

from app.core.config import get_settings
from app.services.ocr.orientation import TRIAL_ANGLES, osd_rotation, rotate
from app.services.ocr.preprocess import binarize, prepare
from app.services.ocr.receipt import receipt_layout, receipt_rows

log = logging.getLogger(__name__)

MAX_PASSES = 4  # recognition passes per page, orientation trials included; OSD is detection, not recognition
PASS_TIMEOUT = 30
OSD_TIMEOUT = 15
TRIAL_MARGIN = 5.0  # Tesseract reads sideways pages almost as well, so a turned trial must clearly win


class TesseractNotAvailableError(RuntimeError):
    """Raised when the Tesseract binary is missing or unusable."""

    code = "tesseract_not_found"


@dataclass(frozen=True)
class OcrPageResult:
    text: str
    confidence: float | None  # 0–100 mean word confidence, if available
    rows: list[dict] | None = None
    orientation_deg: int = 0
    ocr_lang: str | None = None
    ocr_passes: int = 0
    ocr_ms: int = 0
    preprocess: str = "off"


@lru_cache(maxsize=1)
def is_tesseract_available() -> bool:
    """Probe once per process. Never assume the binary is installed."""
    try:
        import pytesseract

        pytesseract.get_tesseract_version()
        return True
    except Exception:
        return False


def require_tesseract() -> None:
    if not is_tesseract_available():
        raise TesseractNotAvailableError(
            "Tesseract OCR binary is not installed or not on PATH"
        )


@lru_cache(maxsize=4)
def resolve_lang(requested: str) -> str:
    """Intersect OCR_LANG with installed tessdata; fall back to eng with one warning."""
    import pytesseract

    try:
        installed = set(pytesseract.get_languages(config=""))
    except Exception:
        installed = set()
    wanted = [lang for lang in requested.split("+") if lang]
    kept = [lang for lang in wanted if lang in installed]
    if "ind" in wanted and "ind" not in installed:
        log.warning("Tesseract language 'ind' is not installed; OCR falls back to eng")
        kept = [lang for lang in kept if lang != "ind"] or ["eng"]
    return "+".join(kept) or "eng"


def data_text(data: dict[str, Any]) -> str:
    """Rebuild page text from image_to_data: words joined per line, lines per paragraph, blank line between paragraphs."""
    paragraphs: dict[tuple, dict[int, list[str]]] = {}
    for index, word in enumerate(data.get("text", [])):
        if word and str(word).strip():
            key = (data["page_num"][index], data["block_num"][index], data["par_num"][index])
            paragraphs.setdefault(key, {}).setdefault(data["line_num"][index], []).append(str(word).strip())
    return "\n\n".join("\n".join(" ".join(words) for words in lines.values()) for lines in paragraphs.values())


def mean_confidence(data: dict[str, Any]) -> float | None:
    values = []
    for word, raw in zip(data.get("text", []), data.get("conf", [])):
        try:
            value = float(raw)
        except (TypeError, ValueError):
            continue
        if value >= 0 and word and str(word).strip():
            values.append(value)
    return sum(values) / len(values) if values else None


def _recognize(image: Image.Image, lang: str) -> tuple[str, float | None]:
    import pytesseract

    try:
        data = pytesseract.image_to_data(image, lang=lang, output_type=pytesseract.Output.DICT, timeout=PASS_TIMEOUT)
    except RuntimeError:  # pytesseract timeout: a lost trial; an empty main pass surfaces as empty_ocr
        log.warning("Tesseract pass timed out after %ss", PASS_TIMEOUT)
        return "", None
    return data_text(data), mean_confidence(data)


def _better(a: tuple[str, float | None], b: tuple[str, float | None], margin: float = 0.0) -> bool:
    return (b[1] if b[1] is not None else -1.0) > (a[1] if a[1] is not None else -1.0) + margin


def _low(result: tuple[str, float | None], threshold: float) -> bool:
    return result[1] is None or result[1] < threshold


def ocr_image(
    image: Image.Image,
    *,
    lang: str | None = None,
    orientation: bool | None = None,
    preprocess: bool | None = None,
) -> OcrPageResult:
    """Run Tesseract on one PIL image. Overrides exist for the OCR ablation; None means the configured setting."""
    require_tesseract()
    import pytesseract

    settings = get_settings()
    started = time.perf_counter()
    lang = resolve_lang(lang or settings.ocr_lang)
    orientation = settings.ocr_orientation if orientation is None else orientation
    preprocess = settings.ocr_preprocess if preprocess is None else preprocess

    base = prepare(image) if preprocess else image
    passes = 0
    degrees = osd_rotation(base, timeout=OSD_TIMEOUT) if orientation else 0
    if degrees is None:  # OSD failed or unsure: keep the trial with the highest mean word confidence
        best, degrees = _recognize(base, lang), 0
        passes = 1
        for angle in TRIAL_ANGLES:
            trial = _recognize(rotate(base, angle), lang)
            passes += 1
            if _better(best, trial, TRIAL_MARGIN):
                best, degrees = trial, angle
    else:
        best = _recognize(rotate(base, degrees), lang)
        passes = 1
        if degrees and _low(best, settings.ocr_low_confidence_threshold):  # OSD can be confidently wrong
            upright = _recognize(base, lang)
            passes += 1
            if _better(best, upright):
                best, degrees = upright, 0
    kept = rotate(base, degrees)
    variant = "gray" if preprocess else "off"

    # One pass stays reserved for the receipt-rows read below.
    if preprocess and _low(best, settings.ocr_low_confidence_threshold) and passes < MAX_PASSES - 1:
        binary = binarize(kept)
        trial = _recognize(binary, lang)
        passes += 1
        if _better(best, trial):
            best, variant = trial, "binary"

    text, confidence = best
    rows = None
    if receipt_layout(text):
        table_text = text
        if passes < MAX_PASSES:
            try:
                # Rows read the turned original: filtering garbled "67.000" into "G/.000" on the banner sample.
                table_text = pytesseract.image_to_string(rotate(image, degrees), lang=lang, config="--psm 6",
                                                         timeout=PASS_TIMEOUT)
            except RuntimeError:
                table_text = text
            passes += 1
        rows = receipt_rows(table_text)
    return OcrPageResult(
        text=text, confidence=confidence, rows=rows, orientation_deg=degrees, ocr_lang=lang,
        ocr_passes=passes, ocr_ms=round((time.perf_counter() - started) * 1000), preprocess=variant,
    )


def ocr_image_path(path: str) -> OcrPageResult:
    with Image.open(path) as img:
        return ocr_image(ImageOps.exif_transpose(img).convert("RGB"))
