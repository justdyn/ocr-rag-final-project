"""Recover line items from OCR of printed receipt tables."""

import re

_AMOUNT = re.compile(r"(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)")


def receipt_layout(text: str) -> bool:
    return bool(re.search(r"(?im)\b(?:qty|jumlah)\b.*(?:total|satuan)|produk.*harga.*qty", text)
                or re.search(r"(?im)\bbarcode\b.*(?:total|satuan)", text))


def receipt_rows(text: str) -> list[dict]:
    # shortcut: known printed headers and whole IDR cells, use word geometry for other layouts.
    rows = []
    header = None
    for line in text.splitlines():
        line = line.strip(" |")
        if receipt_layout(line) and re.search(r"(?i)harga|barcode", line):
            header = line.lower()
            continue
        if header is None:
            continue
        if re.match(r"(?i)^(?:sub\s*-?\s*total|grand total|total|bayar|diskon|ongkir)\b", line):
            break
        if rows and re.match(r"(?i)^-?\s*(?:ukuran|bahan)\s*:", line):
            rows[-1]["description"] += " " + line.lstrip("- ")
            continue
        columns = line.replace("|", " ").split()
        if len(columns) < 4:
            continue
        description = columns[:-3]
        if "barcode" in header:
            description = description[:-1]
        if not description or not any(c.isalpha() for c in " ".join(description)):
            continue
        price_first = "barcode" not in header and header.find("harga") < header.find("qty")
        first, second, total = columns[-3:]
        qty, price = (second, first) if price_first else (first, second)
        if not _AMOUNT.fullmatch(price) or not _AMOUNT.fullmatch(total):
            continue
        unit_price = int(price.replace(".", "").replace(",", ""))
        printed_total = int(total.replace(".", "").replace(",", ""))
        quantity = int(qty) if re.fullmatch(r"[0-9]{1,8}", qty) else None
        needs_review = quantity is None or quantity <= 0 or quantity * unit_price != printed_total
        rows.append({
            "description": " ".join(description).strip("| "),
            "qty": None if needs_review else quantity,
            "unit_price": unit_price,
            "printed_total": printed_total,
            "needs_review": needs_review,
        })
    return rows
