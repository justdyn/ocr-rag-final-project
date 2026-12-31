"""KF-03 OCR configuration, KF-12 preprocessing, correction-fed retrieval text and the JSON response_format retry."""
from __future__ import annotations

import asyncio
import json
import sys
from bisect import bisect_right
from unittest.mock import patch

import httpx
import pytest
from PIL import Image, ImageDraw, ImageFont

from app.services.extraction import join_pages
from app.services.llm.openai_compatible import OpenAICompatibleProvider
from app.services.llm_config import ResolvedLLMSettings
from app.services.ocr import tesseract
from app.services.ocr.orientation import osd_rotation
from app.services.ocr.preprocess import binarize, prepare
from app.services.ocr_correction import retrieval_text, split_pages
from app.services.spj_fields import extract_fields


class FakeTesseract:
    """Records recognition passes; confidence comes from the rotation the test marks as upright."""

    class Output:
        DICT = "dict"

    def __init__(self, *, osd=None, upright=0, conf_by_mode=None):
        self.osd, self.upright, self.conf_by_mode = osd, upright, conf_by_mode or {}
        self.passes: list[dict] = []

    def image_to_osd(self, image, **kwargs):
        assert kwargs["timeout"]
        if isinstance(self.osd, Exception):
            raise self.osd
        return self.osd

    def image_to_data(self, image, **kwargs):
        assert kwargs["timeout"] and kwargs["lang"]
        angle = image.info.get("angle", 0)
        self.passes.append({"kind": "data", "angle": angle, "mode": image.mode})
        conf = self.conf_by_mode.get(image.mode, 92 if angle == self.upright else 20)
        return {"text": ["TOTAL", "67.000"], "conf": [conf, conf], "page_num": [1, 1], "block_num": [1, 1],
                "par_num": [1, 1], "line_num": [1, 1]}

    def image_to_string(self, image, **kwargs):
        assert kwargs["timeout"]
        self.passes.append({"kind": "string", "config": kwargs.get("config")})
        return "SPANDUK 67.000 1 67.000"


def _tagged_rotate(image, degrees):
    """Stand-in for orientation.rotate that tags the image with its turn so the fake can score it."""
    turned = image.copy()
    turned.info["angle"] = (image.info.get("angle", 0) + degrees) % 360
    return turned


@pytest.fixture
def fake(monkeypatch):
    def install(**kwargs):
        engine = FakeTesseract(**kwargs)
        monkeypatch.setitem(sys.modules, "pytesseract", engine)
        monkeypatch.setattr(tesseract, "is_tesseract_available", lambda: True)
        monkeypatch.setattr(tesseract, "resolve_lang", lambda requested: "ind+eng")
        monkeypatch.setattr(tesseract, "rotate", _tagged_rotate)
        monkeypatch.setattr(tesseract, "receipt_layout", lambda text: False)
        return engine
    return install


def test_osd_success_rotates_once(fake):
    engine = fake(osd={"rotate": 90, "orientation_conf": 4.1}, upright=90)
    result = tesseract.ocr_image(Image.new("RGB", (40, 20), "white"), preprocess=False)
    assert (result.orientation_deg, result.ocr_passes, result.preprocess) == (90, 1, "off")
    assert [p["angle"] for p in engine.passes] == [90]


@pytest.mark.parametrize("osd", [RuntimeError("Too few characters"), {"rotate": 90, "orientation_conf": 0.4}])
def test_osd_failure_or_unsure_keeps_best_confidence_trial(fake, osd):
    engine = fake(osd=osd, upright=270)
    result = tesseract.ocr_image(Image.new("RGB", (40, 20), "white"), preprocess=False)
    assert result.orientation_deg == 270
    assert sorted(p["angle"] for p in engine.passes) == [0, 90, 270]
    assert result.confidence == 92


def test_pass_budget_never_exceeds_four_with_every_branch_firing(fake, monkeypatch):
    engine = fake(osd=RuntimeError("osd"), upright=999)  # every trial scores low, so every branch wants a pass
    monkeypatch.setattr(tesseract, "receipt_layout", lambda text: True)
    result = tesseract.ocr_image(Image.new("RGB", (40, 20), "white"), preprocess=True)
    assert result.ocr_passes == len(engine.passes) <= tesseract.MAX_PASSES
    assert engine.passes[-1] == {"kind": "string", "config": "--psm 6"}  # the receipt-rows pass still fits


def test_binary_variant_kept_only_when_gray_is_low_and_binary_wins(fake):
    engine = fake(osd={"rotate": 0, "orientation_conf": 9}, conf_by_mode={"L": 30, "1": 80})
    result = tesseract.ocr_image(Image.new("RGB", (40, 20), "white"), preprocess=True)
    assert (result.preprocess, result.confidence) == ("binary", 80)
    assert [p["mode"] for p in engine.passes] == ["L", "1"]

    engine = fake(osd={"rotate": 0, "orientation_conf": 9}, conf_by_mode={"L": 88, "1": 99})
    result = tesseract.ocr_image(Image.new("RGB", (40, 20), "white"), preprocess=True)
    assert result.preprocess == "gray" and [p["mode"] for p in engine.passes] == ["L"]  # confident: no 2nd variant


def test_language_falls_back_to_eng_when_ind_missing(monkeypatch, caplog):
    class Langs:
        @staticmethod
        def get_languages(config=""):
            return ["eng", "osd"]

    warnings: list[str] = []
    monkeypatch.setitem(sys.modules, "pytesseract", Langs)
    # Patch the logger, not caplog: other tests reconfigure logging and drop propagation.
    monkeypatch.setattr(tesseract.log, "warning", lambda message, *args: warnings.append(message % args))
    tesseract.resolve_lang.cache_clear()
    try:
        assert tesseract.resolve_lang("ind+eng") == "eng"
        assert tesseract.resolve_lang("ind+eng") == "eng"
        assert sum("'ind' is not installed" in message for message in warnings) == 1  # resolved once per process
    finally:
        tesseract.resolve_lang.cache_clear()


def test_image_to_data_rebuilds_lines_and_paragraphs():
    data = {
        "text": ["", "TOKO", "MAJU", "KERTAS", "45.000", "", "Total", "45.000"],
        "conf": [-1, 90, 90, 80, 80, -1, 70, 70],
        "page_num": [1] * 8, "block_num": [1, 1, 1, 1, 1, 2, 2, 2], "par_num": [1] * 8,
        "line_num": [0, 1, 1, 2, 2, 0, 1, 1],
    }
    assert tesseract.data_text(data) == "TOKO MAJU\nKERTAS 45.000\n\nTotal 45.000"
    assert tesseract.mean_confidence(data) == pytest.approx(80)


def test_preprocess_upscales_and_binarizes_with_otsu():
    image = Image.new("RGB", (500, 250), (200, 200, 200))
    ImageDraw.Draw(image).rectangle((50, 50, 150, 100), fill=(60, 60, 60))
    gray = prepare(image)
    assert gray.mode == "L" and max(gray.size) == 2000
    binary = binarize(gray)
    assert binary.mode == "1" and set(binary.getdata()) == {0, 255}


def test_osd_below_confidence_two_is_unsure():
    class Osd:
        class Output:
            DICT = "dict"

        def __init__(self, conf):
            self.conf = conf

        def image_to_osd(self, image, **kwargs):
            return {"rotate": 90, "orientation_conf": self.conf}

    with patch.dict(sys.modules, {"pytesseract": Osd(1.9)}):
        assert osd_rotation(Image.new("L", (10, 10)), timeout=1) is None
    with patch.dict(sys.modules, {"pytesseract": Osd(2.0)}):
        assert osd_rotation(Image.new("L", (10, 10)), timeout=1) == 90


def test_retrieval_text_replaces_pages_and_keeps_page_starts():
    raw, starts = join_pages(["page one Ttoal", "page two", "page three Ttoal"])
    assert split_pages(raw, starts) == ["page one Ttoal", "page two", "page three Ttoal"]
    text, new_starts = retrieval_text(raw, starts, {"1": "page one Total fixed", "3": "page three Total"})
    assert split_pages(text, new_starts) == ["page one Total fixed", "page two", "page three Total"]
    # A chunk starting inside page 2 still cites page 2 after page 1 grew.
    assert bisect_right(new_starts, text.index("page two")) == 2
    assert retrieval_text(raw, starts, {}) == (raw, starts)


@pytest.mark.parametrize(("line", "expected"), [
    ("Item(s) : 1 Qty(s) : 7", []),
    ("ttem(s) : 1 Qly(s) 7", []),
    ("CHANGE Rp 4,50", []),
    ("Jakarta Selatan 12930", []),
    ("Jakart: Selatan 12930", []),
    ("KIKY CRAFT BAG TALI C LARGE 7 x 6.500 45.500", [("KIKY CRAFT BAG TALI C LARGE", 7, 6500, 0.9)]),
    ("Stempel Kota 12.500", [("Stempel Kota", 1, 12500, 0.6)]),
])
def test_rule_fallback_skips_summary_change_and_address_lines(line, expected):
    lines = extract_fields(line, extraction_method="ocr:tesseract", file_id="f", min_confidence=0.5)["lines"]
    assert [(l["desc"], l["qty"], l["unit_price"], l["confidence"]) for l in lines] == expected


def test_response_format_400_retries_once_without_it():
    bodies = []

    async def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        bodies.append(body)
        if "response_format" in body:
            return httpx.Response(400, json={"error": "response_format unsupported"})
        return httpx.Response(200, json={"choices": [{"message": {"content": '{"items": []}'}}]})

    provider = OpenAICompatibleProvider(settings=ResolvedLLMSettings(
        api_key="test-key", base_url="https://api.example/v1", model="test", timeout_seconds=1, source="db"))
    real = httpx.AsyncClient
    with patch("httpx.AsyncClient", side_effect=lambda *a, **k: real(*a, transport=httpx.MockTransport(handler), **k)):
        content = asyncio.run(provider.complete_chat(messages=[{"role": "user", "content": "x"}],
                                                     response_format={"type": "json_object"}))
    assert content == '{"items": []}'
    assert [b.get("response_format") for b in bodies] == [{"type": "json_object"}, None]


@pytest.mark.skipif(not tesseract.is_tesseract_available(), reason="Requires the Tesseract binary")
def test_real_tesseract_turns_a_rotated_render_upright():
    try:
        font = ImageFont.truetype("arial.ttf", 34)
    except OSError:
        font = ImageFont.load_default(size=34)
    image = Image.new("RGB", (1300, 520), "white")
    draw = ImageDraw.Draw(image)
    for row, line in enumerate(["TOKO SUMBER REJEKI JAYA", "KERTAS HVS A4 2 x 45.000 90.000",
                                "TOTAL BELANJA 102.500", "TERIMA KASIH ATAS KUNJUNGAN ANDA"]):
        draw.text((40, 40 + row * 110), line, fill="black", font=font)
    result = tesseract.ocr_image(image.rotate(90, expand=True))
    assert result.orientation_deg == 270
    assert "SUMBER REJEKI" in result.text and "TOTAL BELANJA" in result.text
    assert result.ocr_passes <= tesseract.MAX_PASSES
