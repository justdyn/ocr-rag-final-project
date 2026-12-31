import base64
from datetime import date
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from docx import Document
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.opc.constants import RELATIONSHIP_TYPE
from lxml import etree
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Color, Font, PatternFill, Side
from PIL import Image


def write_document(path: Path) -> None:
    document = Document()
    document.add_heading("Dokumentasi", level=1)
    paragraph = document.add_paragraph('<script>alert(1)</script><b onclick="bad()">text</b>')
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), paragraph.part.relate_to(
        "javascript:alert(1)", RELATIONSHIP_TYPE.HYPERLINK, is_external=True
    ))
    run = OxmlElement("w:r")
    text = OxmlElement("w:t")
    text.text = "Link label"
    run.append(text)
    hyperlink.append(run)
    paragraph._p.append(hyperlink)
    table = document.add_table(rows=1, cols=1)
    table.cell(0, 0).text = "Keterangan"
    png = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8"
        "/x8AAwMCAO+jD1sAAAAASUVORK5CYII="
    )
    document.add_picture(BytesIO(png))
    document.save(path)


def write_body(path: Path, body: str, images: int = 0) -> None:
    """Save raw body XML. `{0}`, `{1}` in it stand for the relationship ids of generated PNGs."""
    document = Document()
    ids = []
    for index in range(images):
        png = BytesIO()
        Image.new("RGB", (8, 8), (index * 40, 90, 160)).save(png, "PNG")
        ids.append(document.part.get_or_add_image(png)[0])
    markup = parse_xml(f"<w:body {nsdecls('w', 'wp', 'a', 'pic', 'r')}>{body.format(*ids)}</w:body>")
    document.element.replace(document.element.body, markup)
    document.save(path)


TIMES = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>'
A4 = (
    '<w:sectPr><w:pgSz w:w="11909" w:h="16834"/>'
    '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>'
)


def drawing(relation: str, width: int, height: int) -> str:
    return (
        f'<w:r><w:drawing><wp:inline><wp:extent cx="{width}" cy="{height}"/><wp:docPr id="1" name="Foto" descr="Foto"/>'
        '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>'
        f'<pic:blipFill><a:blip r:embed="{relation}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic>'
        "</wp:inline></w:drawing></w:r>"
    )


def write_letter_document(path: Path) -> None:
    """A campus documentation letter: tblHeader switched off on every row, fixed grid, spaced labels, photos."""
    sides = "".join(
        f'<w:{side} w:val="single" w:sz="8" w:color="000000"/>' for side in ("top", "left", "bottom", "right")
    )
    margins = "".join(f'<w:{side} w:w="100.0" w:type="dxa"/>' for side in ("top", "left", "bottom", "right"))
    cell = f"<w:tcPr><w:tcBorders>{sides}</w:tcBorders><w:tcMar>{margins}</w:tcMar></w:tcPr>"

    def row(label: str, value: str) -> str:
        return (
            '<w:tr><w:trPr><w:tblHeader w:val="0"/></w:trPr>'
            f'<w:tc>{cell}<w:p><w:pPr><w:spacing w:line="240" w:lineRule="auto"/></w:pPr>'
            f'<w:r><w:rPr>{TIMES}<w:b w:val="0"/><w:sz w:val="24"/></w:rPr>'
            f'<w:t xml:space="preserve">{label}</w:t></w:r></w:p></w:tc><w:tc>{cell}<w:p>{value}</w:p></w:tc></w:tr>'
        )

    write_body(path, (
        f'<w:p><w:pPr><w:ind w:firstLine="720"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr>{TIMES}<w:b w:val="1"/>'
        '<w:sz w:val="28"/></w:rPr><w:t>JUDUL SURAT</w:t><w:br/><w:t>PRODI CONTOH</w:t></w:r></w:p>'
        f'<w:p><w:pPr><w:ind w:left="2880" w:firstLine="720"/></w:pPr><w:r><w:rPr>{TIMES}<w:i/><w:sz w:val="28"/></w:rPr>'
        "<w:t>Kegiatan contoh</w:t></w:r></w:p>"
        '<w:tbl><w:tblPr><w:tblW w:w="9000.0" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr>'
        '<w:tblGrid><w:gridCol w:w="2820"/><w:gridCol w:w="6180"/></w:tblGrid>'
        + row("Hari/Tanggal          : ", "<w:r><w:t>1 Januari 2026</w:t></w:r>")
        + row("Lampiran Toko     :", drawing("{0}", 1234439, 2194558))
        + row("Lampiran Barang  :", drawing("{1}", 3474720, 1954530))
        + "</w:tbl>" + A4
    ), images=2)


def write_workbook(path: Path, *, overflow: bool = False) -> None:
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "holand"
    sheet.sheet_format.defaultColWidth = 9.5
    sheet.sheet_format.defaultRowHeight = 18
    sheet.merge_cells("B2:L2")
    sheet.merge_cells("A5:A8")
    sheet["B2"] = "KEMENTERIAN KEUANGAN REPUBLIK INDONESIA"
    sheet["B2"].font = Font(bold=True, italic=True, size=15)
    sheet["B2"].alignment = Alignment(horizontal="center", wrap_text=True)
    sheet["B2"].border = Border(top=Side(style="thin"), bottom=Side(style="double"))
    sheet["B2"].fill = PatternFill("solid", fgColor="FFABCDEF")
    sheet.column_dimensions["A"].width = 4
    sheet.column_dimensions.group("B", "D")
    sheet.column_dimensions["B"].width = 18
    sheet.column_dimensions["F"].width = 24
    sheet.row_dimensions[2].height = 30
    sheet["B3"] = "=12345.5*2"
    sheet["B3"].number_format = '"Rp" #,##0.00'
    sheet["B4"] = date(2026, 4, 6)
    sheet["B4"].number_format = "[$-421]d mmmm yyyy"
    sheet["B5"] = "=B3"
    sheet["B6"] = date(2026, 4, 6)
    sheet["B6"].number_format = "yyyymmdd"
    sheet["C3"] = 7
    sheet["D3"] = 1234.5
    sheet["D3"].number_format = '"Rp" #,##0.00'
    sheet["E3"] = 0.25
    sheet["E3"].number_format = "0%"
    sheet["F3"] = date(2026, 4, 6)
    sheet["G3"] = True
    sheet["H3"] = "hidden column"
    sheet["I3"] = '="cached text"'
    sheet["J3"] = "Red"
    sheet["J3"].font = Font(color="FFFF0000")
    sheet["A5"] = "Vertikal"
    sheet["B9"] = "melakukan pembayaran sejumlah"
    sheet["F9"] = 72312
    sheet["F9"].number_format = '"Rp 72,312.-"'
    sheet["F9"].alignment = Alignment(horizontal="right")
    sheet["A10"] = date(2026, 4, 6)
    sheet["A10"].number_format = "dd/mm/yyyy"
    sheet["C10"] = True
    sheet["D10"] = "=1/0"
    sheet["D10"].font = Font(color="FFFF0000")
    sheet.column_dimensions["H"].hidden = True
    sheet.row_dimensions[12].hidden = True
    second = workbook.create_sheet("trijaya")
    second["A1"] = "Bukti"
    second.column_dimensions["A"].width = 4
    second.column_dimensions["B"].width = 18
    second.column_dimensions["F"].width = 24
    if overflow:
        sheet["A1990"] = "Inside row limit"
        sheet["BI2001"] = "Retain neither row nor column"
        sheet["BI10"] = "Outside column limit"
        sheet["A2001"] = "Outside row limit"
        sheet.merge_cells("BF15:BJ15")
        for number in range(19):
            workbook.create_sheet(f"Sheet {number}")

    # openpyxl writes formulas but relies on Excel to populate calculation caches.
    source = BytesIO()
    workbook.save(source)
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    with ZipFile(source) as original, ZipFile(path, "w", ZIP_DEFLATED) as result:
        for name in original.namelist():
            content = original.read(name)
            if name == "xl/worksheets/sheet1.xml":
                root = etree.fromstring(content)
                root.find(f".//{ns}c[@r='B3']/{ns}v").text = "24691"
                root.find(f".//{ns}c[@r='D10']/{ns}v").text = "#DIV/0!"
                root.find(f".//{ns}c[@r='D10']").set("t", "e")
                root.find(f".//{ns}c[@r='I3']/{ns}v").text = "cached text"
                root.find(f".//{ns}c[@r='I3']").set("t", "str")
                content = etree.tostring(root)
            result.writestr(name, content)


def write_form_workbook(path: Path) -> None:
    """A campus-form shape: font-only styles to Z1000, content to row 35, borders split across merges."""
    thin, medium = Side(style="thin"), Side(style="medium")
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Form"
    for row in sheet.iter_rows(min_row=1, max_row=1000, max_col=26):
        for cell in row:
            cell.font = Font(name="Calibri", size=12)
    sheet.merge_cells("B2:M2")
    sheet["B2"] = "JUDUL FORMULIR"
    for column in "BCDEFGHIJKLM":
        sheet[f"{column}2"].border = Border(
            top=medium, left=medium if column == "B" else None, right=medium if column == "M" else None,
        )
    sheet["B17"] = "1. Bukti pembelian"
    sheet["E17"] = ":"
    sheet["E17"].alignment = Alignment(horizontal="center")
    sheet["B35"] = "Baris terakhir"
    sheet.row_dimensions[50].hidden = True
    sheet.row_dimensions[900].hidden = True

    styles = workbook.create_sheet("Styles")
    styles.sheet_view.showGridLines = False
    styles["B2"].border = Border(
        top=Side(style="dashed", color="FFFF0000"), right=Side(style="double", color=Color(theme=4)),
        bottom=Side(style="hair", color=Color(theme=1, tint=0.5)), left=thin,
    )
    styles["B3"] = "Rata tengah"
    styles["B3"].font = Font(name="Times New Roman", underline="single", strike=True)
    styles["B3"].alignment = Alignment(vertical="center", indent=2, shrink_to_fit=True)
    styles["B4"] = "Rata atas"
    styles["B4"].alignment = Alignment(vertical="top")
    workbook.save(path)
