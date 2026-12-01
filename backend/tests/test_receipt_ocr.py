from pathlib import Path

import pytest

from app.services.extraction import extract_file
from app.services.ocr import is_tesseract_available


@pytest.mark.skipif(not is_tesseract_available(), reason="Requires Tesseract")
def test_banner_receipt_has_a_labeled_item_row():
    path = Path(__file__).resolve().parents[2] / (
        ".docs/data-samples/collections/nota/Nota Banner Pemenang Lomba.jpeg"
    )
    if not path.is_file():
        pytest.skip("Local receipt sample unavailable")
    result = extract_file(path, extension=".jpeg")
    row = result.meta["receipt_rows"][0]
    assert {key: value for key, value in row.items() if key != "description"} == {
        "qty": 1,
        "unit_price": 67000,
        "printed_total": 67000,
        "needs_review": False,
    }
    assert row["description"].startswith("SPANDUK CHINA SOLVENT")


def test_receipt_rows_keep_amounts_with_their_items():
    from app.services.ocr.receipt import receipt_rows

    rows = receipt_rows(
        "Produk Harga Qty Total\n"
        "Spanduk 45.000 3 135.000\n"
        "Kertas 4.350 7 30.450\n"
        "Styrofoam 44.000 7 44.000\n"
        "Grand Total 209.450"
    )
    assert [(row["description"], row["qty"], row["printed_total"]) for row in rows] == [
        ("Spanduk", 3, 135000),
        ("Kertas", 7, 30450),
        ("Styrofoam", None, 44000),
    ]
    assert rows[-1]["needs_review"]
