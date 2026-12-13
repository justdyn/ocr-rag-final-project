import sys
from pathlib import Path
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.eval import eval_ocr
from scripts.eval.eval_ocr import cache_key


def test_cache_key_covers_content_language_tesseract_and_preprocessing():
    base = cache_key(b"one", "eng", "5.5", "rgb")
    assert base == cache_key(b"one", "eng", "5.5", "rgb")
    assert len({
        base,
        cache_key(b"two", "eng", "5.5", "rgb"),
        cache_key(b"one", "ind", "5.5", "rgb"),
        cache_key(b"one", "eng", "5.6", "rgb"),
        cache_key(b"one", "eng", "5.5", "grayscale"),
    }) == 5


def test_valid_cache_skips_tesseract_and_a_content_change_misses(tmp_path, monkeypatch):
    import pytesseract

    monkeypatch.setattr(pytesseract, "get_tesseract_version", lambda: "5.5")
    cache = eval_ocr.OcrCache(tmp_path / "cache")
    recognize = Mock(side_effect=["initial", "updated"])
    monkeypatch.setattr(eval_ocr, "recognize", recognize)
    image = tmp_path / "image.png"
    image.write_bytes(b"first image")
    assert cache.read(image, "eng") == cache.read(image, "eng") == "initial"
    image.write_bytes(b"new image")
    assert cache.read(image, "eng") == "updated"
    assert recognize.call_count == 2
