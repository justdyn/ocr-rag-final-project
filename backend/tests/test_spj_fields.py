"""Rules-only SPJ field extraction (FR-07–FR-10): line items, money ints, threshold.

Run: backend/.venv/Scripts/python.exe -m pytest backend/tests/test_spj_fields.py
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services.spj_fields import compute_document_total, extract_fields, extract_spby_header, render_accountability_stub

PARSEABLE = """Kwitansi Pembelian ATK
Buku tulis Rp 10.000
Transportasi 5000
Total: 20000
"""

UNPARSEABLE = "surat tanpa angka apapun di sini"


def _extract(text: str, **overrides):
    kwargs = {
        "extraction_method": "text_layer",
        "file_id": "f1",
        "min_confidence": 0.5,
    }
    kwargs.update(overrides)
    return extract_fields(text, **kwargs)


def test_parseable_fixture_contract():
    fields = _extract(PARSEABLE)
    assert set(fields) == {
        "vendor",
        "date",
        "currency",
        "lines",
        "document_total_stored",
        "document_total_computed",
        "extraction_method",
        "file_id",
        "confidence",
        "below_threshold",
    }
    assert fields["vendor"] is None
    assert fields["date"] is None
    assert fields["currency"] == "IDR"
    assert fields["extraction_method"] == "text_layer"
    assert fields["file_id"] == "f1"
    assert fields["document_total_stored"] is None

    lines = fields["lines"]
    assert len(lines) == 2
    for line in lines:
        assert set(line) == {"desc", "qty", "unit_price", "line_total", "chunk_id", "confidence"}
        assert line["chunk_id"] is None

    by_desc = {line["desc"]: line for line in lines}
    buku = by_desc["Buku tulis"]
    assert buku["qty"] == 1
    assert buku["unit_price"] == 10000
    assert buku["line_total"] == 10000

    transport = by_desc["Transportasi"]
    assert transport["qty"] == 1
    assert transport["unit_price"] == 5000
    assert transport["line_total"] == 5000


def test_qty_x_price_line_total_is_product():
    fields = _extract("Buku tulis 3 x 5000")
    line = fields["lines"][0]
    assert line["qty"] == 3
    assert line["unit_price"] == 5000
    # line_total is computed in code, never taken from model text
    assert line["line_total"] == line["qty"] * line["unit_price"] == 15000
    assert compute_document_total(fields) == 15000


def test_computed_total_ignores_wrong_stored_total():
    fields = _extract(PARSEABLE)
    # Decoy "Total: 20000" must not become a line item; computed = sum of lines only.
    assert compute_document_total(fields) == 15000
    assert fields["document_total_computed"] == sum(l["line_total"] for l in fields["lines"])
    assert fields["below_threshold"] is False


def test_unparseable_text_zero_state():
    fields = _extract(UNPARSEABLE)
    assert fields["lines"] == []
    assert fields["confidence"] == 0
    assert fields["below_threshold"] is True
    assert fields["document_total_computed"] == 0


def test_below_threshold_when_min_confidence_high():
    fields = _extract(PARSEABLE, min_confidence=0.9)
    assert fields["lines"] != []
    assert fields["below_threshold"] is True


def test_stub_renders_computed_total_and_escapes_ocr_text():
    fields = _extract(PARSEABLE)  # lines 10000 + 5000
    fields["document_total_computed"] = 999999  # decoy: stored total must never be rendered
    fields["lines"][0]["desc"] = "Buku <script>alert(1)</script>"
    out = render_accountability_stub(fields, compute_document_total(fields))
    assert "15000" in out  # recomputed total, not the stored decoy
    assert "999999" not in out
    assert "<script>" not in out
    assert "&lt;script&gt;" in out


def test_spby_renders_campus_letterhead_and_missing_fields():
    fields = _extract(PARSEABLE)  # Phase A leaves vendor/date null
    out = render_accountability_stub(fields, compute_document_total(fields))
    assert "CAMPUS LETTERHEAD TBD" not in out
    assert "INSTITUT TEKNOLOGI KALIMANTAN" in out
    assert out.count("(not found)") == 2  # vendor + date placeholders


def test_stub_empty_lines_renders_no_rows():
    out = render_accountability_stub(_extract(UNPARSEABLE), 0)
    assert "<tr><td>" not in out
    assert "Rp 0" in out  # document total of an empty doc is 0


def test_idr_comma_decimal_amount():
    """Honor/perjalanan dinas often use Indonesian comma decimals (UTS slide 7)."""
    fields = _extract("Honor narasumber Rp 1.000,50")
    assert len(fields["lines"]) == 1
    assert fields["lines"][0]["unit_price"] == 1001
    assert fields["lines"][0]["line_total"] == 1001


def test_idr_comma_decimal_honor_qty_x_price():
    fields = _extract("Honorarium 2 x Rp 500.000,00")
    line = fields["lines"][0]
    assert line["qty"] == 2
    assert line["unit_price"] == 500000
    assert line["line_total"] == 1000000


def test_spby_header_matches_two_gold_forms():
    honor = (
        "Tanggal :\n"
        "26 Juni 2025\n"
        "Nomor :\n"
        "Kepada\n"
        "Dwitami Sekarini S.Pd\n"
        "Untuk Pembayaran\n"
        "FSTI : Honorarium instruktur Germas - 1 orang\n"
        "Kegiatan / Output/MAK\n"
        "7730.DBA.003.051.S.522151\n"
        "melakukan pembayaran sejumlah\n"
        "310000"
    )
    mr = (
        "Tanggal :\n"
        "9 Februari 2026\n"
        "Nomor :\n"
        "Kepada\n"
        "Dwitami Sekarini S.Pd\n"
        "Untuk Pembayaran\n"
        "FSTI - Sistem Informasi : Open Talk - Frame Foto A4 (2 Pcs)\n"
        "Kegiatan / Output/MAK\n"
        "7730.DBA.002.051.E.521211\n"
        "melakukan pembayaran sejumlah\n"
        "57000"
    )
    h1 = extract_spby_header(honor)
    assert h1["date"] == "26 Juni 2025"
    assert h1["amount_idr"] == 310000
    assert h1["uraian"] == "FSTI : Honorarium instruktur Germas - 1 orang"
    assert h1["payee"] == "Dwitami Sekarini S.Pd"
    assert h1["mak"] == "7730.DBA.003.051.S.522151"
    assert h1["nomor"] is None

    h2 = extract_spby_header(mr)
    assert h2["date"] == "9 Februari 2026"
    assert h2["amount_idr"] == 57000
    assert h2["uraian"] == "FSTI - Sistem Informasi : Open Talk - Frame Foto A4 (2 Pcs)"
    assert h2["payee"] == "Dwitami Sekarini S.Pd"
    assert h2["mak"] == "7730.DBA.002.051.E.521211"
    assert h2["nomor"] is None


HEADER_NOISE_RECEIPT = """TOKO SINAR UJI
J1. Melati No. 4 Samarinda
No. Nota: 0042
Kasir: Rina
Telp 0541 77123
Tanggal: 03/11/2026
Tanggal: 10/12/
Tgl 10-12-
PULPEN HITAM 2 x 3.000 6.000
BUKU TULIS 3 x 5.000 15.000
__7 3
TOTAL 21.000
"""


def test_header_address_and_date_lines_never_become_items():
    fields = _extract(HEADER_NOISE_RECEIPT)
    assert [(l["desc"], l["qty"], l["unit_price"]) for l in fields["lines"]] == [
        ("PULPEN HITAM", 2, 3000), ("BUKU TULIS", 3, 5000)]
    assert compute_document_total(fields) == 21000
    assert fields["date"] == "3 November 2026"  # the full date is still metadata


def test_year_after_a_partial_date_is_never_a_price():
    for line in ("Tanggal: 10/12/2026", "Tanggal: 10/12/", "10-12- 2026", "Order GS1 25-09-2026", "Tanggal :"):
        assert _extract(line)["lines"] == [], line


def test_item_rows_with_plain_prices_survive_the_header_guards():
    fields = _extract("Nota kopi 15.000\nNoodle goreng 12.000\nKertas A4 1.000.000\nJalan tol 9.500")
    assert [(l["desc"], l["unit_price"]) for l in fields["lines"]] == [
        ("Nota kopi", 15000), ("Noodle goreng", 12000), ("Kertas A4", 1000000), ("Jalan tol", 9500)]


def test_payment_total_tax_and_change_lines_never_become_items():
    keywords = ["Total", "Subtotal", "Sub Total", "Grand Total", "Jumlah", "Bayar", "Tunai", "Cash", "Kembali",
                "Kembalian", "Diskon", "Potongan", "PPN", "Pajak", "Tax", "Debit", "DP", "Sisa"]
    misread = ["Yotal", "T0tal", "8ayar", "| Bayar", "Yotal: =", "Kembal1", "Dlskon", "5isa"]
    for word in keywords + misread:
        assert _extract(f"{word} 67.000")["lines"] == [], word


def test_items_that_merely_contain_footer_words_survive():
    fields = _extract("Kopi tubruk 8.000\nBuku total quality 45.000\nTas belanja 5.000\nKartu nama 50.000")
    assert [l["desc"] for l in fields["lines"]] == ["Kopi tubruk", "Buku total quality", "Tas belanja", "Kartu nama"]


def test_size_and_dimension_lines_merge_into_the_previous_item():
    fields = _extract("SPANDUK FLEXI 1 x 135.000\nUkuran P: 1,8 m\nSTIKER 2 x 5.000\n60 x 90 cm\nwarna merah")
    assert [(l["desc"], l["qty"], l["unit_price"]) for l in fields["lines"]] == [
        ("SPANDUK FLEXI Ukuran P: 1,8 m", 1, 135000), ("STIKER 60 x 90 cm warna merah", 2, 5000)]


def test_full_receipt_with_payment_footer_totals_only_its_items():
    text = ("TOKO UJI\nSPANDUK 1 x 120.000\nUkuran 1,8 x 1 m\nTINTA 2 x 15.000\n"
            "Subtotal 150.000\nDiskon 0\nYotal 150.000\nTotal 150.000\nBayar 200.000\nKembali 50.000")
    fields = _extract(text)
    assert [(l["desc"], l["line_total"]) for l in fields["lines"]] == [("SPANDUK Ukuran 1,8 x 1 m", 120000), ("TINTA", 30000)]
    assert compute_document_total(fields) == 150000


QTY_PRICE_CASES = [
    ("SPANDUK 1 xX 120.000", ("SPANDUK", 1, 120000, 120000, 0.8)),
    ("TINTA 2 xX 15.000", ("TINTA", 2, 15000, 30000, 0.8)),
    ("TINTA 2 X15.000", ("TINTA", 2, 15000, 30000, 0.8)),
    ("TINTA 2 * 15.000 30.000", ("TINTA", 2, 15000, 30000, 0.9)),
    ("TINTA 2 >< 15.000", ("TINTA", 2, 15000, 30000, 0.8)),
    ("TINTA 2 k 15.000 30.000", ("TINTA", 2, 15000, 30000, 0.9)),
    ("TINTA 2 k 15.000", ("TINTA 2 k", 1, 15000, 15000, 0.4)),
    ("TINTA 2 x 15.000 20.000", ("TINTA", 2, 15000, 30000, 0.4)),
    ("Kertas A4 2 x 45.000", ("Kertas A4", 2, 45000, 90000, 0.8)),
    ("Tinta 664 3 x 25.000", ("Tinta 664", 3, 25000, 75000, 0.8)),
    ("STIKER 60 x 90 cm 2 x 5.000", ("STIKER 60 x 90 cm", 2, 5000, 10000, 0.8)),
    ("PULPEN 2 Pcs x 3.000", ("PULPEN", 2, 3000, 6000, 0.8)),
    ("PULPEN 2 pcs 3.000 6.000", ("PULPEN", 2, 3000, 6000, 0.9)),
    ("Tinta 664 x 25.000", ("Tinta", 664, 25000, 16600000, 0.4)),
    ("Diskon 10 % 5.000", None),
]


def test_qty_x_price_handles_ocr_separators_units_and_printed_totals():
    for text, expected in QTY_PRICE_CASES:
        lines = _extract(text)["lines"]
        got = [(l["desc"], l["qty"], l["unit_price"], l["line_total"], l["confidence"]) for l in lines]
        assert got == ([expected] if expected else []), text
