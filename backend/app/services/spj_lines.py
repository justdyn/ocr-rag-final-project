from __future__ import annotations

import re
from fastapi import HTTPException

MAX_LINES = 500
MAX_DESCRIPTION = 1000
VALUE_KEYS = ("desc", "qty", "unit_price")


def _in_range(value, maximum: int) -> bool:
    return value is None or (type(value) in (int, float) and 0 <= value <= maximum and not value % 1)


def edit_package_lines(previous: list[dict], submitted: list) -> list[dict]:
    if len(submitted) > MAX_LINES:
        raise HTTPException(422, f"Maksimal {MAX_LINES} baris barang per draf.")
    ocr_rows = [line for line in previous if line.get("source") != "manual"]
    result = []
    position = 0
    for number, row in enumerate(submitted, 1):
        if not isinstance(row, dict) or row.get("source", "ocr") not in ("ocr", "manual"):
            raise HTTPException(422, "Baris barang tidak valid.")
        manual = row.get("source") == "manual"
        if manual:
            if "ocr_index" in row:
                raise HTTPException(422, "Baris OCR hanya dapat dikeluarkan dari perhitungan.")
            stored = {}
        else:
            index = row.get("ocr_index", position)
            if type(index) is not int or index != position or position >= len(ocr_rows):
                raise HTTPException(422, "Urutan barang OCR berubah. Muat ulang draf.")
            stored = ocr_rows[position]
            position += 1
        desc = row.get("desc", stored.get("desc", "Barang tanpa deskripsi") if stored else None)
        if (not isinstance(desc, str) or not desc.strip() or len(desc.strip()) > MAX_DESCRIPTION
                or re.search(r"[\x00-\x1f\ud800-\udfff\ufffe\uffff]", desc)):
            raise HTTPException(422, f"Isi deskripsi barang, maksimal {MAX_DESCRIPTION} karakter dalam satu baris.")
        values = {"desc": desc.strip()}
        for key, label, maximum in (("qty", "Qty", 1_000_000), ("unit_price", "Harga satuan", 1_000_000_000)):
            fallback = stored.get(key)
            if not _in_range(fallback, maximum):
                fallback = None  # a legacy out-of-range OCR value must not block saves of untouched rows
            value = row.get(key, fallback)
            if not _in_range(value, maximum):
                # "Barang N (desc): Label ..." — the wizard maps N and the label back to the row input.
                raise HTTPException(422, f"Barang {number} ({desc.strip()[:40]}): {label} harus berupa "
                                         f"bilangan bulat antara 0 dan {maximum}, atau kosong.")
            values[key] = int(value) if value is not None else None
        included = row.get("included", stored.get("included", True))
        index = row.get("spby_index", stored.get("spby_index", 0))
        if type(included) is not bool:
            raise HTTPException(422, "Status penyertaan barang tidak valid.")
        if type(index) is not int or not 0 <= index < 50:
            raise HTTPException(422, "Pilih SPBY yang valid untuk barang.")
        line = {**stored, **values, "source": "manual" if manual else "ocr"}
        if manual or index != 0 or "spby_index" in stored:
            line["spby_index"] = index
        if not included or "included" in stored:
            line["included"] = included
        if not manual:
            for key in VALUE_KEYS:
                line[f"ocr_{key}"] = stored.get(f"ocr_{key}", stored.get(key))
            line["ocr_desc"] = stored.get("ocr_desc", stored.get("desc", ""))
            original_index = stored.get("ocr_spby_index", stored.get("spby_index", 0))
            line["ocr_spby_index"] = original_index
            if ((stored.get("edited") and "ocr_desc" not in stored) or not included or index != original_index
                    or any(values[key] != line[f"ocr_{key}"] for key in VALUE_KEYS)):
                line["edited"] = True
            else:
                line.pop("edited", None)
        result.append(line)
    if position != len(ocr_rows):
        raise HTTPException(422, "Baris OCR hanya dapat dikeluarkan dari perhitungan.")
    return result


