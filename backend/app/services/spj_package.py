"""Fill the original Office templates and assemble an SPJ package."""

from __future__ import annotations

import hashlib
import os
import re
from copy import deepcopy
from datetime import date
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile

from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph
from docx.shared import Inches, Pt
from lxml import etree
from PIL import Image, ImageOps
from pypdf import PdfReader, PdfWriter
from pypdf.errors import PdfReadError

from app.core.config import get_settings
from app.services.spj_convert import PackageError, convert_office as _convert_office  # noqa: F401
from app.services.spj_fields import compute_document_total
from app.services.xlsx_preview_format import _ID_MONTHS

TEMPLATES = Path(__file__).resolve().parents[1] / "templates" / "spj"
SHEET = "xl/worksheets/sheet1.xml"
SPREADSHEET = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
DEFAULT_SPBY_MAK = "7730.DBA.002.051.E.521211"
CELLS = {
    "date": "G6", "payee": "F13", "purpose": "F14", "recipient_nip": "H35", "mak": "F22",
}
_SIGNATORY_DEFAULTS = {  # env override: SPJ_SIGNER_{BPP,PPK}_{NAME,NIP}
    "B34": ("SPJ_SIGNER_BPP_NAME", "Desy Ridho Rahayu, S.Si."),
    "B35": ("SPJ_SIGNER_BPP_NIP", "NIP 199112212019032018"),
    "L34": ("SPJ_SIGNER_PPK_NAME", "Dr. Swastya Rahastama, S.Si., M.Si."),
    "L35": ("SPJ_SIGNER_PPK_NIP", "NIP 199210082019031018"),
}


def signatory_cells() -> dict[str, str]:
    return {cell: os.getenv(env, "").strip() or default for cell, (env, default) in _SIGNATORY_DEFAULTS.items()}


def sanitize_sheet_name(name: str, fallback: str = "SPBY") -> str:
    """Excel rules: <=31 chars, none of []:*?/ or backslash, no leading/trailing apostrophe."""
    cleaned = re.sub(r"\s+", " ", re.sub(r"[\[\]:*?/\\]", " ", name or "")).strip().strip("'").strip()
    return cleaned[:31].rstrip().rstrip("'") or fallback


def unique_names(names: list[str]) -> list[str]:
    seen: set[str] = set()
    result = []
    for name in names:
        candidate, n = name, 1
        while candidate.lower() in seen:  # Excel compares sheet names case-insensitively
            n += 1
            suffix = f" ({n})"
            candidate = f"{name[:31 - len(suffix)].rstrip()}{suffix}"
        seen.add(candidate.lower())
        result.append(candidate)
    return result


def terbilang(value: int) -> str:
    digits = ("nol", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas")
    if value < len(digits):
        return digits[value]
    if value < 20:
        return f"{digits[value - 10]} belas"
    for unit, label in ((10**15, "kuadriliun"), (10**12, "triliun"), (10**9, "miliar"),
                        (10**6, "juta"), (1000, "ribu"), (100, "ratus"), (10, "puluh")):
        if value >= unit:
            count, remainder = divmod(value, unit)
            prefix = f"se{label}" if count == 1 and unit in (100, 1000) else f"{terbilang(count)} {label}"
            return f"{prefix} {terbilang(remainder)}" if remainder else prefix
    raise AssertionError("Unreachable")


def spby_summary(fields: dict) -> dict[str, int | str]:
    total = compute_document_total(fields)
    return {"total": total, "terbilang": f"{terbilang(total).capitalize()} rupiah"}


def _spby_mak(fields: dict) -> str:
    return (fields.get("mak") or "").strip() or DEFAULT_SPBY_MAK


def with_spby_mak_defaults(fields: dict) -> dict:
    result = {**fields, "mak": _spby_mak(fields)}
    if "additional_spby" in fields:
        result["additional_spby"] = [{**row, "mak": _spby_mak(row)} for row in fields["additional_spby"]]
    return result


def long_date(value: str | None) -> str:
    """ISO dates print like the campus samples ("6 April 2026"); anything else stays as typed."""
    try:
        parsed = date.fromisoformat(value or "")
    except ValueError:
        return value or ""
    return f"{parsed.day} {_ID_MONTHS[parsed.month - 1]} {parsed.year}"


def _fill_sheet(sheet, fields: dict) -> bytes:
    values = {address: fields.get(key) or "" for key, address in CELLS.items()}
    values[CELLS["date"]] = long_date(fields.get("date"))
    values[CELLS["mak"]] = _spby_mak(fields)
    summary = spby_summary(fields)
    values.update(signatory_cells())
    values.update({"F9": summary["total"], "C11": summary["terbilang"].title()})
    nip = values["H35"]
    if not nip.upper().startswith("NIP"):
        values["H35"] = f"NIP {nip}"
    formulas = {"F28": ("G6", values["G6"]), "J28": ("G6", values["G6"]), "H34": ("F13", values["F13"])}
    for cell in sheet.iter(f"{SPREADSHEET}c"):
        address = cell.get("r")
        if address in formulas:
            for child in list(cell):
                cell.remove(child)
            cell.set("t", "str")
            formula, cached_value = formulas.pop(address)
            etree.SubElement(cell, f"{SPREADSHEET}f").text = formula
            etree.SubElement(cell, f"{SPREADSHEET}v").text = cached_value
            continue
        if address not in values:
            continue
        value = values.pop(address)
        for child in list(cell):
            cell.remove(child)
        if isinstance(value, int):
            cell.attrib.pop("t", None)
            etree.SubElement(cell, f"{SPREADSHEET}v").text = str(value)
        else:
            cell.set("t", "inlineStr")
            inline = etree.SubElement(cell, f"{SPREADSHEET}is")
            etree.SubElement(inline, f"{SPREADSHEET}t").text = value
    if values or formulas:
        raise PackageError("The SPBY template is missing required cells")
    sheet_data = sheet.find(f"{SPREADSHEET}sheetData")
    # The template is padded to row 1000 with blank filler rows; with fitToPage they shrink the printed form,
    # so drop them and put the item table right under the form, as on the campus sample's single page.
    filler = {cell.get("s") for cell in sheet_data[-1]}
    while len(sheet_data) > 1 and all(
        cell.get("s") in filler and not len(cell) for cell in sheet_data[-1]
    ):
        sheet_data.remove(sheet_data[-1])
    row_number = int(sheet_data[-1].get("r")) + 1  # one blank spacer row under the form
    for cells in item_table(fields):
        row_number += 1
        row = etree.SubElement(sheet_data, f"{SPREADSHEET}row", r=str(row_number))
        for column, value in zip("BDFH", cells):
            if value is None:
                continue
            cell = etree.SubElement(row, f"{SPREADSHEET}c", r=f"{column}{row_number}")
            if isinstance(value, int):
                etree.SubElement(cell, f"{SPREADSHEET}v").text = str(value)
            else:
                cell.set("t", "inlineStr")
                inline = etree.SubElement(cell, f"{SPREADSHEET}is")
                etree.SubElement(inline, f"{SPREADSHEET}t").text = value
    dimension = sheet.find(f"{SPREADSHEET}dimension")
    if dimension is not None:
        first, last = dimension.get("ref").split(":")
        dimension.set("ref", f"{first}:{last.rstrip('0123456789')}{row_number}")
    return etree.tostring(sheet)


def item_table(fields: dict):
    yield ("Deskripsi barang", "Qty", "Harga satuan", "Jumlah")
    for line in fields["lines"]:
        yield (line.get("desc") or "Barang tanpa deskripsi", line.get("qty"),
               line.get("unit_price"), line.get("line_total") or 0)
    yield ("Subtotal", None, None, compute_document_total(fields))


def fill_workbook(documents: list[dict]) -> bytes:
    output = BytesIO()
    with ZipFile(TEMPLATES / "spby.xlsx") as source, ZipFile(output, "w", ZIP_DEFLATED) as target:
        workbook_path = "xl/workbook.xml"
        rels_path = "xl/_rels/workbook.xml.rels"
        types_path = "[Content_Types].xml"
        workbook = etree.fromstring(source.read(workbook_path))
        sheets = workbook.find(f"{SPREADSHEET}sheets")
        original = sheets[0]
        rels = etree.fromstring(source.read(rels_path))
        types = etree.fromstring(source.read(types_path))
        relationship = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
        original_rel = next(item for item in rels if item.get("Id") == original.get(relationship))
        original_type = next(item for item in types if item.get("PartName") == f"/{SHEET}")
        names = unique_names([
            sanitize_sheet_name(fields.get("vendor") or "", f"SPBY {index}")
            for index, fields in enumerate(documents, 1)
        ])
        original.set("name", names[0])
        for index, fields in enumerate(documents, 1):
            path = f"xl/worksheets/sheet{index}.xml"
            sheet = etree.fromstring(source.read(SHEET))
            target.writestr(path, _fill_sheet(sheet, fields))
            if index == 1:
                continue
            rel_id = f"rIdSPBY{index}"
            etree.SubElement(sheets, original.tag, {
                "name": names[index - 1], "sheetId": str(index), relationship: rel_id,
            })
            etree.SubElement(rels, original_rel.tag, {
                "Id": rel_id, "Type": original_rel.get("Type"), "Target": f"worksheets/sheet{index}.xml",
            })
            etree.SubElement(types, original_type.tag, {
                "PartName": f"/{path}", "ContentType": original_type.get("ContentType"),
            })
            sheet_rels = "xl/worksheets/_rels/sheet1.xml.rels"
            target.writestr(f"xl/worksheets/_rels/sheet{index}.xml.rels", source.read(sheet_rels))
        replacements = {workbook_path: workbook, rels_path: rels, types_path: types}
        for name in source.namelist():
            if name != SHEET:
                target.writestr(name, etree.tostring(replacements[name]) if name in replacements else source.read(name))
    return output.getvalue()


def _image(path: Path) -> Image.Image:
    with Image.open(path) as image:
        return ImageOps.exif_transpose(image).convert("RGB")


def validate_photo_files(evidence: dict[str, tuple[str, Path]]) -> None:
    for name, path in evidence.values():
        try:
            with Image.open(path, formats=["JPEG", "PNG", "WEBP"]) as image:
                image.load()
        except (OSError, Image.DecompressionBombError) as exc:
            raise PackageError(f"Foto dokumentasi tidak dapat dibuka: {name}.") from exc


def _photo_title(fields: dict) -> tuple[str, str]:
    return (
        f"SURAT PERTANGGUNG JAWABAN\nPRODI {fields.get('program') or '________________'}",
        fields.get("activity") or fields.get("purpose") or "",
    )


def _cell_text(cell, text: str, italic: bool = False) -> None:
    """Replace a value cell's text in the template typeface (Times New Roman 12pt; Keterangan italic)."""
    first, *rest = cell.paragraphs
    for paragraph in rest:
        paragraph._p.getparent().remove(paragraph._p)
    run = first.clear().add_run(text)
    run.font.name, run.font.size, run.font.italic = "Times New Roman", Pt(12), italic or None


def fill_document(fields: dict, evidence: dict[str, tuple[str, Path]]) -> bytes:
    document = Document(TEMPLATES / "store-goods.docx")
    body = document.element.body
    elements = list(body)
    block = [deepcopy(element) for element in elements[:4]]  # title, activity, "Bukti Lampiran", table
    spacer, sect = deepcopy(elements[4]), elements[-1]
    for element in elements[:-1]:
        body.remove(element)
    groups = fields.get("photo_groups") or [{}]
    roles = fields.get("evidence_roles", {})
    evidence_notes = fields.get("evidence_notes", {})
    notes = {
        file_id: note for file_id in evidence
        if (note := evidence_notes.get(file_id))
    }
    photo_ids = set()
    for index, group in enumerate(groups):
        title, activity, bukti, table = (deepcopy(element) for element in block)
        for element in (title, activity, bukti, table):
            sect.addprevious(element)
        title, activity = Paragraph(title, document._body), Paragraph(activity, document._body)
        table = Table(table, document._body)
        heading, activity_text = _photo_title({
            **fields, "program": group.get("program", fields.get("program")),
        })
        title.runs[0].text = heading
        activity.runs[0].text = f"“{activity_text}”" if activity_text else ""
        title.paragraph_format.page_break_before = bool(index)  # one block per page, like the sample
        assigned = (group.get("store_photo"), group.get("goods_photo"))
        photo_ids.update(assigned)
        _cell_text(table.cell(0, 1), long_date(group.get("date") or fields.get("date")))
        _cell_text(table.cell(1, 1), group.get("vendor") or fields.get("vendor") or "")
        _cell_text(table.cell(4, 1), "\n".join(notes[file_id] for file_id in assigned if file_id in notes), italic=True)
        for row, key in ((2, "store_photo"), (3, "goods_photo")):
            paragraph = table.cell(row, 1).paragraphs[0]
            paragraph.clear()
            file_id = group.get(key)
            if file_id:
                if roles.get(file_id) == "receipt":  # receipts never fill a store/goods slot
                    raise PackageError("Foto nota tidak boleh dipakai sebagai foto toko atau barang.")
                image = _image(evidence[file_id][1])
                photo = BytesIO()
                image.thumbnail((1400, 1400))
                image.save(photo, "JPEG", quality=90)
                photo.seek(0)
                width = min(3.8, 2.4 * image.width / image.height)
                paragraph.add_run().add_picture(photo, width=Inches(width))
    sect.addprevious(spacer)  # Word expects a paragraph after the last table
    other_notes = [
        f"{evidence[file_id][0]}: {note}" for file_id, note in notes.items()
        if file_id not in photo_ids
    ]
    if other_notes:
        document.add_heading("Keterangan lampiran", level=2)
        for note in other_notes:
            document.add_paragraph(note)
    output = BytesIO()
    document.save(output)
    return output.getvalue()


def spby_documents(fields: dict) -> list[dict]:
    groups = [fields, *fields.get("additional_spby", [])]
    return [
        {**details, "lines": [
            line for line in fields["lines"]
            if line.get("included", True) and line.get("spby_index", 0) == index
        ]}
        for index, details in enumerate(groups)
    ]


def _append_evidence(writer: PdfWriter, name: str, path: Path) -> None:
    if name.lower().endswith(".pdf"):
        writer.append(path)
        return
    page = BytesIO()
    _image(path).save(page, format="PDF")
    page.seek(0)
    writer.append(page)


def _build_pdf(office: dict[str, bytes], fields: dict, evidence: dict[str, tuple[str, Path]]) -> bytes:
    writer = PdfWriter()
    output = BytesIO()
    embedded = {
        group.get(key) for group in fields.get("photo_groups", []) for key in ("store_photo", "goods_photo")
    }
    loose = {file_id: item for file_id, item in evidence.items() if file_id not in embedded}
    by_block: dict[int, list] = {}  # receipt -> block via its amount line's spby_index (== photo group index)
    for line in fields.get("lines", []):
        if item := loose.pop(line.get("file_id"), None):
            by_block.setdefault(line.get("spby_index", 0), []).append(item)
    for name, content in office.items():
        converted = _convert_office(name, content)
        if not name.lower().endswith(".docx"):
            writer.append(converted)
            continue
        reader = PdfReader(converted)
        # shortcut: a block starts at its title page; overflow pages stay with it. Upgrade if titles can repeat.
        starts = [i for i, page in enumerate(reader.pages)
                  if "SURAT PERTANGGUNG JAWABAN" in (page.extract_text() or "")] or [0]
        for block, start in enumerate(starts):
            stop = starts[block + 1] if block + 1 < len(starts) else len(reader.pages)
            for item in by_block.pop(block, []):  # sample order: a toko's receipts come before its block
                _append_evidence(writer, *item)
            writer.append(converted, pages=(start, stop))
    for block in sorted(by_block):  # orphans stay at the end: receipts whose block does not exist
        for item in by_block[block]:
            _append_evidence(writer, *item)
    for item in loose.values():  # orphans stay at the end: receipts not tied to any amount line
        _append_evidence(writer, *item)
    writer.write(output)
    return output.getvalue()


def _preview_path(draft_id: str) -> Path:
    return get_settings().data_dir / "spj-exports" / f"{draft_id}-preview.zip"


def _office(fields: dict, evidence: dict[str, tuple[str, Path]]) -> dict[str, bytes]:
    return {
        "SPBY.xlsx": fill_workbook(spby_documents(fields)),
        "Foto toko dan barang.docx": fill_document(fields, evidence),
    }


def build_package_files(fields: dict, evidence: dict[str, tuple[str, Path]]) -> dict[str, bytes]:
    """xlsx + docx + merged pdf as separate files (chat outputs)."""
    try:
        office = _office(fields, evidence)
        pdf = _build_pdf(office, fields, evidence)
    except (OSError, PdfReadError) as exc:
        raise PackageError("Template atau bukti SPJ gagal dibaca.") from exc
    return {"xlsx": office["SPBY.xlsx"], "docx": office["Foto toko dan barang.docx"], "pdf": pdf}


def prepare_package(draft_id: str, fields: dict, evidence: dict[str, tuple[str, Path]]) -> tuple[bytes, str]:
    destination = _preview_path(draft_id)
    temp = None
    try:
        office = _office(fields, evidence)
        pdf = _build_pdf(office, fields, evidence)
        bundle = BytesIO()
        with ZipFile(bundle, "w", ZIP_DEFLATED) as archive:
            for name, content in office.items():
                archive.writestr(name, content)
            for index, (name, path) in enumerate(evidence.values(), 1):
                safe_name = name.replace(chr(92), "/").rsplit("/", 1)[-1]
                archive.write(path, f"Bukti/{index:03d}-{safe_name}")
        snapshot = BytesIO()
        with ZipFile(snapshot, "w") as archive:
            archive.writestr("package.pdf", pdf)
            archive.writestr("package.zip", bundle.getvalue())
        content = snapshot.getvalue()
        destination.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=destination.parent, delete=False) as file:
            temp = Path(file.name)
            file.write(content)
        temp.replace(destination)
        return pdf, hashlib.sha256(content).hexdigest()
    except (OSError, PdfReadError) as exc:
        raise PackageError("Template atau bukti SPJ gagal dibaca.") from exc
    finally:
        if temp is not None:
            temp.unlink(missing_ok=True)


def freeze_package(draft_id: str, version: str, preview_digest: str) -> bool:
    preview = _preview_path(draft_id)
    try:
        content = preview.read_bytes()
    except FileNotFoundError:
        return False
    except OSError as exc:
        raise PackageError("Pratinjau tersimpan tidak dapat dibaca.") from exc
    if hashlib.sha256(content).hexdigest() != preview_digest:
        return False
    paths = {ext: preview.parent / f"{draft_id}-{version}.{ext}" for ext in ("pdf", "zip")}
    try:
        with ZipFile(BytesIO(content)) as archive:
            for ext, path in paths.items():
                path.write_bytes(archive.read(f"package.{ext}"))
    except OSError as exc:
        for path in paths.values():
            path.unlink(missing_ok=True)
        raise PackageError("Paket SPJ gagal disimpan.") from exc
    return True
