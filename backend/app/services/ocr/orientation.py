"""Page orientation before OCR (KF-03): Tesseract OSD first; the caller runs confidence trials when OSD is unsure."""

from __future__ import annotations

from PIL import Image

MIN_OSD_CONFIDENCE = 2.0
TRIAL_ANGLES = (90, 270)


def osd_rotation(image: Image.Image, *, timeout: int) -> int | None:
    """Counter-clockwise degrees that make the page upright, or None when OSD fails or is unsure."""
    import pytesseract

    try:
        osd = pytesseract.image_to_osd(image, config="--psm 0", output_type=pytesseract.Output.DICT, timeout=timeout)
        degrees, confidence = int(osd["rotate"]) % 360, float(osd["orientation_conf"])
    except (RuntimeError, KeyError, TypeError, ValueError):  # TesseractError and timeouts are RuntimeErrors
        return None
    return degrees if confidence >= MIN_OSD_CONFIDENCE else None


def rotate(image: Image.Image, degrees: int) -> Image.Image:
    # OSD "rotate" is the counter-clockwise correction, which is PIL's rotate() direction.
    return image.rotate(degrees, expand=True, fillcolor="white") if degrees else image
