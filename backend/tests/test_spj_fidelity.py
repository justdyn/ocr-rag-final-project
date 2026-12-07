"""Fidelity gate: generated SPBY xlsx / SPJ docx / PDF vs the filled campus samples.

Samples live in git-ignored `.docs/data-samples/collections` (found by walking up from this
file, or `SPJ_SAMPLES_DIR`). Missing sample or unreachable ONLYOFFICE -> skip with a reason.
A markdown report + page-1 PNGs are written to `<repo>/tmp/spj-fidelity/`.
"""

from __future__ import annotations

import os
import re
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import httpx
import pytest
from docx import Document
from lxml import etree
from PIL import Image
from pypdf import PdfReader

from app.services import spj_package

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
OUT = Path(__file__).resolve().parents[2] / "tmp" / "spj-fidelity"
SAMPLE_XLSX = "2_SPBY yang sudah terisi, sebanyak 2 lembar.xlsx"
SAMPLE_DOCX = "4_FORMAT TOKO DAN BARANG (TERISI).docx"
ROWS: list[tuple[str, str, str, bool]] = []


def _samples() -> Path:
    candidates = [os.getenv("SPJ_SAMPLES_DIR")] + [
        p / ".docs" / "data-samples" / "collections" for p in Path(__file__).resolve().parents
    ]
    for base in filter(None, candidates):
        if (Path(base) / SAMPLE_XLSX).exists() and (Path(base) / SAMPLE_DOCX).exists():
            return Path(base)
    pytest.skip("campus samples not found (.docs/data-samples is git-ignored; set SPJ_SAMPLES_DIR)")


def _converter() -> None:
    base = os.getenv("SPJ_ONLYOFFICE_URL", "").strip().rstrip("/")
    if not base:
        pytest.skip("SPJ_ONLYOFFICE_URL not set; ONLYOFFICE PDF fidelity not checked")
    try:
        ok = httpx.get(f"{base}/healthcheck", timeout=3, trust_env=False).text.strip() == "true"
    except httpx.HTTPError:
        ok = False
    if not ok:
        pytest.skip(f"ONLYOFFICE at {base} not reachable; PDF fidelity not checked")


@pytest.fixture(scope="module", autouse=True)
def _write_report():
    yield
    OUT.mkdir(parents=True, exist_ok=True)
    lines = ["| Check | Sample | Output | Match |", "|---|---|---|---|"]
    lines += [f"| {c} | {s} | {o} | {'yes' if ok else 'no'} |" for c, s, o, ok in ROWS]
    (OUT / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def _check(name: str, sample, output) -> None:
    ROWS.append((name, str(sample), str(output), sample == output))


def _assert_rows(start: int) -> None:
    bad = [r for r in ROWS[start:] if not r[3]]
    assert not bad, "\n".join(f"{c}: sample={s} output={o}" for c, s, o, _ in bad)


@pytest.fixture(scope="module")
def built(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("spj")
    evidence = {}
    for i in range(1, 10):
        path = tmp / f"p{i}.png"
        # receipts f7/f8/f9 belong to toko 0/1/2 and get distinct widths: the page width identifies the owner
        Image.new("RGB", ({7: 200, 8: 150, 9: 100}.get(i, 240), 180), (30 * i, 90, 160)).save(path)
        evidence[f"f{i}"] = (f"p{i}.png", path)
    spby = {
        "date": "6 April 2026", "payee": "Dwitami Sekarini S.Pd", "recipient_nip": "NIPPPK 199608092025212040",
        "mak": "7730.DBA.002.051.E.521211",
    }
    fields = {
        **spby, "vendor": "holand", "purpose": "FSTI  : Audiensi dengan kideco - snack box 15 box",
        "program": "SISTEM INFORMASI", "activity": "INSPACE 2026",
        "additional_spby": [{
            **spby, "vendor": "trijaya", "purpose": "FSTI  : Audiensi dengan kideco - air mineral botol dan permen",
        }],
        "lines": [
            {"desc": "snack box", "qty": 15, "unit_price": 24880, "line_total": 373200, "spby_index": 0, "file_id": "f7"},
            {"desc": "air mineral", "qty": 4, "unit_price": 12000, "line_total": 48000, "spby_index": 1, "file_id": "f8"},
            # third toko has a photo block but no SPBY sheet: its receipt line sits outside both sheets
            {"desc": "nota 3", "qty": 0, "unit_price": 0, "line_total": 0, "spby_index": 2, "file_id": "f9"},
        ],
        "photo_groups": [
            {"date": "28 Agustus 2026", "vendor": "Rajawali Digital", "store_photo": "f1", "goods_photo": "f2"},
            {"date": "15 September 2026", "vendor": "Toko Bangunan Delima", "store_photo": "f3", "goods_photo": "f4"},
            {"date": "27 September 2026", "vendor": "Khabkhis Cake", "store_photo": "f5", "goods_photo": "f6"},
        ],
        "evidence_notes": {},
    }
    return {
        "fields": fields, "evidence": evidence,
        "xlsx": spj_package.fill_workbook(spj_package.spby_documents(fields)),
        "docx": spj_package.fill_document(fields, evidence),
    }


def _xlsx_view(data: bytes) -> dict:
    with ZipFile(BytesIO(data)) as z:
        wb = etree.fromstring(z.read("xl/workbook.xml"))
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            shared = ["".join(si.itertext()) for si in etree.fromstring(z.read("xl/sharedStrings.xml"))]
        names = [s.get("name") for s in wb.iter(f"{NS}sheet")]
        view = {"names": names, "areas": sorted(d.text for d in wb.iter(f"{NS}definedName")), "sheets": []}
        for n in range(1, len(names) + 1):
            root = etree.fromstring(z.read(f"xl/worksheets/sheet{n}.xml"))
            cells = {}
            for c in root.iter(f"{NS}c"):
                v, inline = c.find(f"{NS}v"), c.find(f"{NS}is")
                if v is None and inline is None:
                    continue
                text = v.text if v is not None else "".join(inline.itertext())
                text = shared[int(text)] if c.get("t") == "s" else text
                try:
                    text = str(float(text))  # 373200 == 373200.0
                except ValueError:
                    text = text.strip()
                cells[c.get("r")] = text
            view["sheets"].append({
                "cells": cells,
                "merges": sorted(m.get("ref") for m in root.iter(f"{NS}mergeCell")),
                "cols": [(c.get("min"), c.get("max"), c.get("width")) for c in root.iter(f"{NS}col")],
                "page": dict(next(root.iter(f"{NS}pageSetup")).attrib),
            })
        return view


def test_xlsx_matches_sample(built):
    start = len(ROWS)
    ref, out = _xlsx_view((_samples() / SAMPLE_XLSX).read_bytes()), _xlsx_view(built["xlsx"])
    _check("SPBY sheet names", ", ".join(ref["names"]), ", ".join(out["names"]))
    _check("SPBY print area (definedNames)", ref["areas"], out["areas"])
    for i, (r, o) in enumerate(zip(ref["sheets"], out["sheets"]), 1):
        wrong = {a: (v, o["cells"].get(a)) for a, v in r["cells"].items() if o["cells"].get(a) != v}
        _check(f"sheet{i} cell values (header+items)", "all equal", wrong or "all equal")
        _check(f"sheet{i} merged ranges", r["merges"], o["merges"])
        _check(f"sheet{i} column widths", r["cols"], o["cols"])
        _check(f"sheet{i} page setup", r["page"], o["page"])
    _assert_rows(start)


def _docx_view(data: bytes) -> dict:
    doc = Document(BytesIO(data))
    kinds = []
    for p in doc.paragraphs:
        for line in filter(None, (s.strip() for s in p.text.split("\n"))):
            if line == "SURAT PERTANGGUNG JAWABAN" or line == "Bukti Lampiran:":
                kinds.append(line)
            elif line.startswith("PRODI "):
                kinds.append("PRODI")
            elif re.match(r"^[“\"].*[”\"]$", line):
                kinds.append("ACTIVITY")
    tables = [[(row.cells[0].text.split(":")[0].strip(), len(row._tr.findall(f".//{W}drawing"))) for row in t.rows]
              for t in doc.tables]
    return {"kinds": kinds, "tables": tables}


def test_docx_matches_sample(built):
    start = len(ROWS)
    ref, out = _docx_view((_samples() / SAMPLE_DOCX).read_bytes()), _docx_view(built["docx"])
    _check("SPJ docx tables", len(ref["tables"]), len(out["tables"]))
    _check("SPJ docx heading blocks (title/prodi/activity/bukti)", ref["kinds"], out["kinds"])
    _check("SPJ photo-table rows (label, image count)", ref["tables"][0], out["tables"][0] if out["tables"] else None)
    _assert_rows(start)


def _pdf_info(data: bytes) -> tuple[int, list[str]]:
    reader = PdfReader(BytesIO(data))
    sizes = {
        ("A4" if (round(float(p.mediabox.width)), round(float(p.mediabox.height))) in {(595, 842), (842, 595)}
         else f"{p.mediabox.width}x{p.mediabox.height}")
        + (" portrait" if p.mediabox.width < p.mediabox.height else " landscape") for p in reader.pages
    }
    return len(reader.pages), sorted(sizes)


def _table_pages(data: bytes) -> list[int]:
    """Pages holding a toko/goods photo table (the sample also has inline nota pages)."""
    from pypdf import PdfReader

    return [i for i, page in enumerate(PdfReader(BytesIO(data)).pages) if "Hari/Tanggal" in (page.extract_text() or "")]


def _png(data: bytes, name: str, page: int = 0) -> None:
    try:
        import pypdfium2
    except ImportError:
        return
    OUT.mkdir(parents=True, exist_ok=True)
    pypdfium2.PdfDocument(data)[page].render(scale=1).to_pil().save(OUT / name)


def test_pdf_matches_sample(built):
    _converter()
    samples, start = _samples(), len(ROWS)
    raw, expected = 0, []
    for label, name, content in (
        ("xlsx", "SPBY.xlsx", built["xlsx"]), ("docx", "Foto toko dan barang.docx", built["docx"]),
    ):
        sample_file = SAMPLE_XLSX if label == "xlsx" else SAMPLE_DOCX
        ref_pdf = spj_package._convert_office(f"sample.{label}", (samples / sample_file).read_bytes()).getvalue()
        out_pdf = spj_package._convert_office(name, content).getvalue()
        ref_page = out_page = 0
        if label == "docx":
            ref_tables, out_tables = _table_pages(ref_pdf), _table_pages(out_pdf)
            _check("PDF docx table pages (per toko block)", len(ref_tables), len(out_tables))
            ref_page, out_page = ref_tables[0], out_tables[0]
            _check("PDF docx page size", _pdf_info(ref_pdf)[1], _pdf_info(out_pdf)[1])
        else:
            _check(f"PDF {label} pages / size", _pdf_info(ref_pdf), _pdf_info(out_pdf))
        _png(ref_pdf, f"sample-{label}-p1.png", ref_page)
        _png(out_pdf, f"output-{label}-p1.png", out_page)
        raw += _pdf_info(ref_pdf)[0]
        if label == "xlsx":
            expected += ["spby"] * _pdf_info(ref_pdf)[0]
        else:  # order is read from the converted sample, never hard-coded
            expected += ["spj" if "SURAT PERTANGGUNG JAWABAN" in (p.extract_text() or "") else "receipt"
                         for p in PdfReader(BytesIO(ref_pdf)).pages]
        if label == "xlsx":
            xlsx_pages = _pdf_info(out_pdf)[0]
    full = spj_package._build_pdf(
        {"SPBY.xlsx": built["xlsx"], "Foto toko dan barang.docx": built["docx"]}, built["fields"], built["evidence"],
    )
    reader = PdfReader(BytesIO(full))
    labels, widths = [], []
    for n, page in enumerate(reader.pages):
        text = page.extract_text() or ""
        labels.append("spby" if n < xlsx_pages else "spj" if "SURAT PERTANGGUNG JAWABAN" in text else "receipt")
        widths.append(round(float(page.mediabox.width)))
    _check("PDF raw pages (sample xlsx+docx incl. inline receipts)", raw, len(reader.pages))
    _check("PDF page order", ",".join(expected), ",".join(labels))
    # each receipt sits right before its own toko block: widths 200/150/100 = toko 0/1/2
    _check("PDF receipt owners", [200, 150, 100], [w for w, label in zip(widths, labels) if label == "receipt"])
    _assert_rows(start)
