"""Fill the original Office templates and assemble an SPJ package."""

from __future__ import annotations

import hashlib
import json
import os
from copy import deepcopy
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile

import httpx
from jose import jwt
from docx import Document
from docx.shared import Inches
from lxml import etree
from PIL import Image, ImageOps
from pypdf import PdfWriter
from pypdf.errors import PdfReadError

from app.core.config import get_settings
from app.services.spj_fields import compute_document_total

TEMPLATES = Path(__file__).resolve().parents[1] / "templates" / "spj"
SHEET = "xl/worksheets/sheet1.xml"
SPREADSHEET = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
DEFAULT_SPBY_MAK = "7730.DBA.002.051.E.521211"
CELLS = {
    "date": "G6", "payee": "F13", "purpose": "F14", "recipient_nip": "H35", "mak": "F22",
}
SIGNATORY_CELLS = {
    "B34": "Desy Ridho Rahayu, S.Si.",
    "B35": "NIP 199112212019032018",
    "L34": "Dr. Swastya Rahastama, S.Si., M.Si.",
    "L35": "NIP 199210082019031018",
}


class PackageError(ValueError):
    pass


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


def _fill_sheet(sheet, fields: dict) -> bytes:
    values = {address: fields.get(key) or "" for key, address in CELLS.items()}
    values[CELLS["mak"]] = _spby_mak(fields)
    summary = spby_summary(fields)
    values.update(SIGNATORY_CELLS)
    values.update({"F9": summary["total"], "C12": summary["terbilang"]})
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
    return etree.tostring(sheet)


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
        for index, fields in enumerate(documents, 1):
            path = f"xl/worksheets/sheet{index}.xml"
            sheet = etree.fromstring(source.read(SHEET))
            target.writestr(path, _fill_sheet(sheet, fields))
            if index == 1:
                continue
            rel_id = f"rIdSPBY{index}"
            etree.SubElement(sheets, original.tag, {
                "name": f"SPBY {index}", "sheetId": str(index), relationship: rel_id,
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


def fill_document(fields: dict, evidence: dict[str, tuple[str, Path]]) -> bytes:
    document = Document(TEMPLATES / "store-goods.docx")
    groups = fields.get("photo_groups") or [{}]
    program = groups[0].get("program", fields.get("program"))
    heading, activity = _photo_title({**fields, "program": program})
    document.paragraphs[0].runs[0].text = heading
    document.paragraphs[1].runs[0].text = activity
    table = document.tables[0]
    blank_table = deepcopy(table._tbl)
    evidence_notes = fields.get("evidence_notes", {})
    notes = {
        file_id: note for file_id in evidence
        if (note := evidence_notes.get(file_id))
    }
    photo_ids = set()
    for index, group in enumerate(groups):
        if index:
            table._tbl.addnext(deepcopy(blank_table))
            table = document.tables[index]
            next_program = group.get("program", fields.get("program"))
            if next_program != program:
                program = next_program
                title, _ = _photo_title({**fields, "program": program})
                paragraph = document.add_paragraph(title, style=document.paragraphs[0].style)
                paragraph.alignment = document.paragraphs[0].alignment
                table._tbl.addprevious(paragraph._p)
        assigned = (group.get("store_photo"), group.get("goods_photo"))
        photo_ids.update(assigned)
        table.cell(0, 1).text = group.get("date") or fields.get("date") or ""
        table.cell(1, 1).text = group.get("vendor") or fields.get("vendor") or ""
        table.cell(4, 1).text = "\n".join(notes[file_id] for file_id in assigned if file_id in notes)
        for row, key in ((2, "store_photo"), (3, "goods_photo")):
            paragraph = table.cell(row, 1).paragraphs[0]
            paragraph.clear()
            file_id = group.get(key)
            if file_id:
                image = _image(evidence[file_id][1])
                photo = BytesIO()
                image.thumbnail((1400, 1400))
                image.save(photo, "JPEG", quality=90)
                photo.seek(0)
                width = min(3.8, 2.4 * image.width / image.height)
                paragraph.add_run().add_picture(photo, width=Inches(width))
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


def _convert_office(name: str, content: bytes) -> BytesIO:
    base = os.getenv("SPJ_ONLYOFFICE_URL", "").strip().rstrip("/")
    if not base:
        raise PackageError("Konverter Office belum dikonfigurasi (SPJ_ONLYOFFICE_URL).")
    filetype = name.rsplit(".", 1)[1]
    params = {"filetype": filetype, "outputtype": "pdf", "title": name, "async": False}
    if filetype == "xlsx":
        params["spreadsheetLayout"] = {"ignorePrintArea": False, "fitToWidth": 1}
    secret = os.getenv("SPJ_ONLYOFFICE_JWT_SECRET")
    data = {"token": jwt.encode({**params, "operation": "converter"}, secret, algorithm="HS256")} if secret else {
        "params": json.dumps(params),
    }
    try:
        response = httpx.post(
            f"{base}/converter/from-file", data=data, files={"file": (name, content)},
            timeout=60, follow_redirects=False, trust_env=False,
        )
        response.raise_for_status()
    except httpx.HTTPError as exc:
        raise PackageError("Konverter Office tidak dapat dihubungi. Coba lagi.") from exc
    if not response.content.startswith(b"%PDF-"):
        raise PackageError(f"Konverter Office gagal menghasilkan PDF untuk {name}.")
    return BytesIO(response.content)


def _build_pdf(office: dict[str, bytes], fields: dict, evidence: dict[str, tuple[str, Path]]) -> bytes:
    writer = PdfWriter()
    output = BytesIO()
    for name, content in office.items():
        writer.append(_convert_office(name, content))
    embedded = {
        group.get(key) for group in fields.get("photo_groups", []) for key in ("store_photo", "goods_photo")
    }
    for file_id, (name, path) in evidence.items():
        if file_id in embedded:
            continue
        if name.lower().endswith(".pdf"):
            writer.append(path)
        else:
            page = BytesIO()
            _image(path).save(page, format="PDF")
            page.seek(0)
            writer.append(page)
    writer.write(output)
    return output.getvalue()



def _preview_path(draft_id: str) -> Path:
    return get_settings().data_dir / "spj-exports" / f"{draft_id}-preview.zip"


def prepare_package(draft_id: str, fields: dict, evidence: dict[str, tuple[str, Path]]) -> tuple[bytes, str]:
    destination = _preview_path(draft_id)
    temp = None
    try:
        office = {
            "SPBY.xlsx": fill_workbook(spby_documents(fields)),
            "Foto toko dan barang.docx": fill_document(fields, evidence),
        }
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
