"""KF-12 image preprocessing before OCR (flag OCR_PREPROCESS): grayscale variant plus an Otsu-binarized variant."""

from __future__ import annotations

from PIL import Image, ImageFilter, ImageOps

TARGET_LONG_SIDE = 2000


def prepare(image: Image.Image) -> Image.Image:
    """Grayscale, autocontrast, LANCZOS upscale of small scans to ~2000 px long side, light median filter."""
    gray = ImageOps.autocontrast(image.convert("L"), cutoff=1)
    long_side = max(gray.size)
    if long_side < TARGET_LONG_SIDE:
        scale = TARGET_LONG_SIDE / long_side
        gray = gray.resize((round(gray.width * scale), round(gray.height * scale)), Image.Resampling.LANCZOS)
    return gray.filter(ImageFilter.MedianFilter(3))


def otsu_threshold(gray: Image.Image) -> int:
    """Threshold that maximises between-class variance of the 256-bin histogram."""
    histogram = gray.histogram()[:256]
    total = sum(histogram)
    weighted_total = sum(level * count for level, count in enumerate(histogram))
    best, best_variance, background, weighted_background = 0, -1.0, 0, 0
    for level, count in enumerate(histogram):
        background += count
        if background == 0:
            continue
        foreground = total - background
        if foreground == 0:
            break
        weighted_background += level * count
        mean_b = weighted_background / background
        mean_f = (weighted_total - weighted_background) / foreground
        variance = background * foreground * (mean_b - mean_f) ** 2
        if variance > best_variance:
            best, best_variance = level, variance
    return best


def binarize(gray: Image.Image) -> Image.Image:
    threshold = otsu_threshold(gray)
    return gray.point(lambda value: 255 if value > threshold else 0, mode="1")
