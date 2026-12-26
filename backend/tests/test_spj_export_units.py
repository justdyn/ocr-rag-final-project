"""Unit tests: sheet names, signatories, vendor/date extraction, converter cache/retry/cap."""
from __future__ import annotations

import sys
from io import BytesIO
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile

import httpx
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import get_settings
from app.services import spj_convert, spj_package
from app.services.spj_evidence import apply_package_edits
from app.services.spj_fields import extract_fields, extract_receipt_date, extract_vendor
from app.services.spj_package import sanitize_sheet_name, unique_names

# Sanitized receipt OCR text (shop/date shapes seen in the campus nota samples; amounts invented).
NOTA_A = "TOKO KERTAS MENGKILAP\nJl. Contoh No. 1 Balikpapan\nTgl: 28/08/2026 10:15\nKertas Samson 2 x 12.000\nTotal 24.000\n"
NOTA_B = "UD. Holand Jaya\n6 April 2026\nSnack box 15 x 24.880\n"
NOTA_NO_HEADER = "Terima kasih\nSnack 10.000\nTotal 10.000\n"


def test_sheet_name_sanitize_and_unique():
    assert sanitize_sheet_name("Toko Holand Jaya: Balikpapan/Utara") == "Toko Holand Jaya Balikpapan Uta"
    assert sanitize_sheet_name("[]:*?/\\", "SPBY 2") == "SPBY 2"
    assert sanitize_sheet_name("'quoted'") == "quoted"
    assert unique_names(["holand", "holand", "HOLAND"]) == ["holand", "holand (2)", "HOLAND (3)"]
    long = "x" * 31
    assert all(len(n) <= 31 for n in unique_names([long, long]))


def test_workbook_sheets_named_after_toko():
    data = spj_package.fill_workbook([
        {"vendor": "holand", "lines": []}, {"vendor": "holand", "lines": []}, {"lines": []},
    ])
    xml = ZipFile(BytesIO(data)).read("xl/workbook.xml").decode()
    assert 'name="holand"' in xml and 'name="holand (2)"' in xml and 'name="SPBY 3"' in xml


@pytest.mark.parametrize(("ocr_vendor", "vendor", "additional", "expected"), [
    ("Toko OCR", " Toko Holand ", [], ["Toko Holand"]),
    ("Toko OCR", " ", [], ["Toko OCR"]),
    ("", "", ["", ""], ["SPBY 1", "SPBY 2", "SPBY 3"]),
    ("Toko OCR", "X", ["X"], ["X", "X (2)"]),
])
def test_workbook_names_after_saving_vendor_edits(ocr_vendor, vendor, additional, expected):
    fields = {"vendor": ocr_vendor, "lines": []}
    apply_package_edits(fields, {"details": {"vendor": "Previous name"}})
    apply_package_edits(fields, {
        "details": {"vendor": vendor},
        "additional_spby": [{"vendor": name} for name in additional],
    })
    data = spj_package.fill_workbook(spj_package.spby_documents(fields))
    with ZipFile(BytesIO(data)) as workbook:
        sheets = ElementTree.fromstring(workbook.read("xl/workbook.xml")).findall(".//{*}sheet")
    assert [sheet.get("name") for sheet in sheets] == expected


def test_signatories_default_and_env(monkeypatch):
    for key in ("SPJ_SIGNER_BPP_NAME", "SPJ_SIGNER_PPK_NIP"):
        monkeypatch.delenv(key, raising=False)
    cells = spj_package.signatory_cells()
    assert cells["B34"] == "Desy Ridho Rahayu, S.Si." and cells["L35"] == "NIP 199210082019031018"
    monkeypatch.setenv("SPJ_SIGNER_BPP_NAME", "Nama Baru")
    assert spj_package.signatory_cells()["B34"] == "Nama Baru"


def test_vendor_and_date_extraction():
    assert extract_vendor(NOTA_A) == "TOKO KERTAS MENGKILAP"
    assert extract_receipt_date(NOTA_A) == "28 Agustus 2026"
    assert extract_vendor(NOTA_B) == "UD. Holand Jaya"
    assert extract_receipt_date(NOTA_B) == "6 April 2026"
    assert extract_receipt_date("tgl 2026-09-15") == "15 September 2026"


@pytest.mark.parametrize("text", [NOTA_NO_HEADER, "", "31/02/2026 Toko x tidak valid"])
def test_not_found_is_none_never_a_guess(text):
    assert extract_vendor(text) is None or text.startswith("31/02")
    assert extract_receipt_date(text) is None


def test_extract_fields_fills_vendor_and_date():
    fields = extract_fields(NOTA_B, extraction_method="ocr:tesseract", file_id="f", min_confidence=0.5)
    assert (fields["vendor"], fields["date"]) == ("UD. Holand Jaya", "6 April 2026")
    blank = extract_fields(NOTA_NO_HEADER, extraction_method="text_layer", file_id="f", min_confidence=0.5)
    assert blank["vendor"] is None and blank["date"] is None


def test_receipt_cannot_fill_photo_slot(tmp_path):
    from PIL import Image

    path = tmp_path / "r.png"
    Image.new("RGB", (10, 10)).save(path)
    fields = {"evidence_roles": {"r": "receipt"}, "photo_groups": [{"store_photo": "r"}]}
    with pytest.raises(spj_package.PackageError):
        spj_package.fill_document(fields, {"r": ("r.png", path)})


def test_docx_one_block_per_group_and_blank_notes(tmp_path):
    from docx import Document
    from PIL import Image

    evidence = {}
    for i in (1, 2):
        path = tmp_path / f"{i}.png"
        Image.new("RGB", (10, 10)).save(path)
        evidence[f"f{i}"] = (f"secret-{i}.png", path)
    fields = {
        "program": "SISTEM INFORMASI", "activity": "INSPACE 2026", "evidence_notes": {"f1": "catatan"},
        "photo_groups": [{"store_photo": "f1", "vendor": "A"}, {"store_photo": "f2", "vendor": "B"}],
    }
    doc = Document(BytesIO(spj_package.fill_document(fields, evidence)))
    assert len(doc.tables) == 2
    assert [p.text for p in doc.paragraphs if p.text.startswith("“")] == ["“INSPACE 2026”"] * 2
    assert doc.tables[0].cell(4, 1).text == "catatan"  # raw note, no filename prefix
    assert doc.tables[1].cell(4, 1).text == ""


def _fake_pdf():
    return b"%PDF-1.4 fake"


def test_convert_cache_retry_and_cap(tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "data_dir", tmp_path)
    monkeypatch.setenv("SPJ_ONLYOFFICE_URL", "http://127.0.0.1:8085")
    monkeypatch.delenv("SPJ_ONLYOFFICE_JWT_SECRET", raising=False)
    monkeypatch.setattr(spj_convert.time, "sleep", lambda _: None)
    calls = []

    def post(url, **kwargs):
        calls.append(url)
        if len(calls) == 1:
            raise httpx.ConnectTimeout("slow")
        return httpx.Response(200, content=_fake_pdf(), request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", post)
    buf = BytesIO()
    with ZipFile(buf, "w") as z:
        z.writestr("a.xml", "x")
    assert spj_convert.convert_office("a.docx", buf.getvalue()).getvalue() == _fake_pdf()
    assert len(calls) == 2  # one retry after the timeout
    # same members, different zip timestamp bytes -> cache hit, no new request
    buf2 = BytesIO()
    with ZipFile(buf2, "w") as z:
        z.writestr("a.xml", "x")
    spj_convert.convert_office("a.docx", buf2.getvalue())
    assert len(calls) == 2
    assert list((tmp_path / "spj-exports" / "convert-cache").glob("*.tmp")) == []


def test_convert_gives_up_after_bounded_retries(tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "data_dir", tmp_path)
    monkeypatch.setenv("SPJ_ONLYOFFICE_URL", "http://127.0.0.1:8085")
    monkeypatch.setenv("SPJ_ONLYOFFICE_RETRIES", "1")
    monkeypatch.setattr(spj_convert.time, "sleep", lambda _: None)
    calls = []

    def post(url, **kwargs):
        calls.append(1)
        raise httpx.ConnectError("down")

    monkeypatch.setattr(httpx, "post", post)
    with pytest.raises(spj_convert.PackageError):
        spj_convert.convert_office("a.docx", b"not a zip")
    assert len(calls) == 2


def _fake_cache(monkeypatch, tmp_path, max_mb, ttl_h):
    from app.services import spj_convert

    now = [1_000_000.0]
    monkeypatch.setattr(spj_convert, "_clock", lambda: now[0])
    monkeypatch.setenv("SPJ_CONVERT_CACHE_MAX_MB", str(max_mb))
    monkeypatch.setenv("SPJ_CONVERT_CACHE_TTL_H", str(ttl_h))
    return spj_convert, now


def test_convert_cache_size_cap_evicts_least_recently_used(tmp_path, monkeypatch):
    mod, now = _fake_cache(monkeypatch, tmp_path, max_mb=2500 / 1024 / 1024, ttl_h=72)  # fits two 1000 B files
    for name in "abc":
        mod._cache_put(tmp_path / f"{name}.pdf", b"%PDF-" + b"x" * 995)
        now[0] += 10
        if name == "b":  # touch "a" like a cache hit: "b" becomes the oldest
            import os

            os.utime(tmp_path / "a.pdf", (now[0], now[0]))
            now[0] += 10
    (tmp_path / "partial.tmp").write_bytes(b"junk")  # partial entry: ignored, never raises
    mod._evict(tmp_path)
    assert sorted(p.name for p in tmp_path.glob("*.pdf")) == ["a.pdf", "c.pdf"]


def test_convert_cache_ttl_expires_old_entries(tmp_path, monkeypatch):
    mod, now = _fake_cache(monkeypatch, tmp_path, max_mb=500, ttl_h=72)
    mod._cache_put(tmp_path / "old.pdf", b"%PDF-1")
    now[0] += 71 * 3600
    mod._cache_put(tmp_path / "mid.pdf", b"%PDF-2")
    assert (tmp_path / "old.pdf").exists()  # inside TTL
    now[0] += 2 * 3600  # old is now 73 h idle, mid 2 h
    mod._cache_put(tmp_path / "new.pdf", b"%PDF-3")
    assert sorted(p.name for p in tmp_path.glob("*.pdf")) == ["mid.pdf", "new.pdf"]

@pytest.mark.parametrize("endpoint", [
    "http://office.test:8085", "http://192.168.1.20:8085",
    "http://127.0.0.1@office.test:8085", "http://localhost:8085",
])
def test_office_conversion_rejects_non_loopback_before_sending(monkeypatch, endpoint):
    monkeypatch.setenv("SPJ_ONLYOFFICE_URL", endpoint)

    def unexpected_post(*args, **kwargs):
        pytest.fail("The converter must not receive the document")

    monkeypatch.setattr(spj_convert.httpx, "post", unexpected_post)
    with pytest.raises(spj_convert.PackageError, match="loopback"):
        spj_convert.convert_office("report.docx", b"synthetic document")


def test_spreadsheet_conversion_uses_indonesian_number_separators(tmp_path, monkeypatch):
    # The campus "Rp #,##0.-" format follows the renderer locale; Indonesian Excel prints "Rp 124.950,-".
    monkeypatch.setattr(get_settings(), "data_dir", tmp_path)
    monkeypatch.setenv("SPJ_ONLYOFFICE_URL", "http://127.0.0.1:8085")
    monkeypatch.delenv("SPJ_ONLYOFFICE_JWT_SECRET", raising=False)
    sent = []

    def post(url, **kwargs):
        sent.append(__import__("json").loads(kwargs["data"]["params"]))
        return httpx.Response(200, content=_fake_pdf(), request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", post)
    spj_convert.convert_office("SPBY.xlsx", b"synthetic workbook")
    assert sent[-1]["region"] == "id-ID"
