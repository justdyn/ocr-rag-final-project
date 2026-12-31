"""Validate the evidence roles and editable fields for an SPJ draft."""

import re
from typing import Any

from fastapi import HTTPException

from app.services.spj_package import CELLS


def evidence_metadata(row) -> dict:
    meta = row.meta if isinstance(row.meta, dict) else {}
    text = row.data.get("text") if isinstance(row.data, dict) else None
    source_role = meta.get("source_role")
    if source_role not in ("receipt_ocr", "user_photo"):
        source_role = "receipt_ocr" if (meta.get("source") == "image" or meta.get("receipt_rows")) else None
    receipt = source_role == "receipt_ocr" or bool(meta.get("receipt_rows")) or bool(
        isinstance(text, str) and re.search(r"\b(?:nota|kuitansi|kwitansi|invoice|struk)\b", text, re.I)
        and re.search(r"\b(?:total|jumlah|bayar|rp)\b", text, re.I)
    )
    return {"id": row.id, "name": row.filename, "source_role": source_role, "receipt_hint": receipt}


def apply_package_edits(fields: dict, body: dict) -> None:
    evidence = {row["id"]: row for row in fields.get("evidence", [])}
    known = {file_id: row["name"] for file_id, row in evidence.items()}
    selected = body.get("evidence_ids", fields.get("evidence_ids", list(known)))
    if not isinstance(selected, list) or any(not isinstance(i, str) or i not in known for i in selected):
        raise HTTPException(status_code=422, detail="Select evidence from this draft")
    fields["evidence_ids"] = list(dict.fromkeys(selected))
    roles = body.get("evidence_roles", fields.get("evidence_roles", {}))
    if not isinstance(roles, dict) or any(
        key not in known or value not in ("receipt", "store_photo", "goods_photo")
        for key, value in roles.items()
    ):
        raise HTTPException(status_code=422, detail="Peran bukti tidak valid.")
    if any(value in ("store_photo", "goods_photo") and (
        evidence[key].get("source_role") == "receipt_ocr" or evidence[key].get("receipt_hint")
    )
           for key, value in roles.items()):
        raise HTTPException(status_code=422, detail="Foto nota tidak boleh dipakai sebagai foto toko/barang.")
    fields["evidence_roles"] = roles
    if "evidence_notes" in body:
        notes = body["evidence_notes"]
        error = "Keterangan lampiran tidak valid."
        if not isinstance(notes, dict) or notes.keys() - known.keys():
            raise HTTPException(status_code=422, detail=error)
        fields["evidence_notes"] = {
            file_id: _clean_text(value, error) for file_id, value in notes.items()
        }
    details = _clean_details(body.get("details", {}))
    existing_additional = fields.get("additional_spby", [])
    additional = body.get("additional_spby", existing_additional)
    if not isinstance(additional, list) or len(additional) > 49:
        raise HTTPException(status_code=422, detail="Invalid additional SPBY documents")
    updates = [_clean_details(item) for item in additional]
    if any("vendor" in document for document in [details, *updates]):
        ocr_vendor = fields.setdefault("ocr_vendor", fields.get("vendor"))
        for document in [details, *updates]:
            if "vendor" in document and not document["vendor"]:
                document["vendor"] = ocr_vendor or ""
    fields.update(details)
    fields["additional_spby"] = [
        {**(existing_additional[index] if index < len(existing_additional) else {}), **item}
        for index, item in enumerate(updates)
    ]
    for line in fields["lines"]:
        index = line.get("spby_index", 0)
        if type(index) is not int or not 0 <= index <= len(additional):
            raise HTTPException(status_code=422, detail="Assign each amount to an existing SPBY")
        if line.get("file_id") and line["file_id"] not in fields["evidence_ids"]:
            line["included"] = False
    groups = body.get("photo_groups", fields.get("photo_groups", []))
    if not isinstance(groups, list) or len(groups) > 50:
        raise HTTPException(status_code=422, detail="Invalid photo documentation")
    normalized = []
    for group in groups:
        if not isinstance(group, dict):
            raise HTTPException(status_code=422, detail="Invalid photo documentation")
        item = {}
        if "spby_index" in group:
            index = group["spby_index"]
            if type(index) is not int or not 0 <= index <= len(additional):
                raise HTTPException(status_code=422, detail="Invalid photo documentation store")
            item["spby_index"] = index
        for key in ("date", "vendor", "notes", "store_photo", "goods_photo"):
            value = _clean_text(group.get(key, ""), "Invalid photo documentation")
            if key.endswith("_photo") and value:
                if value not in fields["evidence_ids"] or roles.get(value) != key:
                    if "photo_groups" in body:
                        raise HTTPException(status_code=422, detail="Pilih gambar dengan peran yang sesuai untuk dokumentasi.")
                    value = ""
            item[key] = value
        if "program" in group:
            item["program"] = _clean_text(group["program"], "Nama Prodi tidak valid.")
        normalized.append(item)
    fields["photo_groups"] = normalized


def retain_suggested_slots(fields: dict, original_fields: dict) -> None:
    """Keep suggestion provenance only while saved values still match suggestions."""
    suggested_slots = fields.get("suggested_slots")
    if not isinstance(suggested_slots, dict):
        suggestions = fields.get("suggestions")
        suggested_slots = {
            key: value for key, value in suggestions.items()
            if key in ("activity", "program", "purpose", "mak")
            and isinstance(value, str) and (
                not isinstance(original_fields.get(key), str) or not original_fields[key].strip()
            )
        } if isinstance(suggestions, dict) else {}
    suggested_slots = {
        key: value for key, value in suggested_slots.items()
        if key in ("activity", "program", "purpose", "mak")
        and isinstance(value, str) and fields.get(key) == value
    }
    if suggested_slots:
        fields["suggested_slots"] = suggested_slots
    else:
        fields.pop("suggested_slots", None)
    fields.pop("suggestions", None)


OPTIONAL_TEXT = ("payee", "purpose", "recipient_nip", "activity", "program")


def _clean_details(details: Any) -> dict:
    if not isinstance(details, dict):
        raise HTTPException(status_code=422, detail="Invalid SPBY details")
    cleaned = {}
    for key in (*CELLS, "program", "activity", "vendor"):
        if key not in details:
            continue
        if details[key] is None and key in OPTIONAL_TEXT:
            cleaned[key] = None  # the stored form of a cleared optional field round-trips
            continue
        cleaned[key] = _clean_text(details[key], f"Invalid {key}")
        if key in OPTIONAL_TEXT:
            cleaned[key] = cleaned[key] or None  # a cleared field matches an untouched draft
    return cleaned


def _clean_text(value: Any, error: str) -> str:
    if not isinstance(value, str) or len(value) > 1000 or re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]", value):
        raise HTTPException(status_code=422, detail=error)
    return value.strip()


