import base64
from datetime import date
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE
from lxml import etree
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side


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
