"""Exercise the authenticated preview endpoint with real, generated Office files."""

import asyncio
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

import httpx
import pytest
from lxml import html
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import app.models  # noqa: F401
from app.core.database import Base, get_db
from app.models.file import File
from app.tensho import create_app
from app.services.docx_preview import MAX_IMAGE_BYTES
from app.services.file_preview import preview_file, sanitize_document
from fixtures.file_preview import (
    A4, drawing, write_body, write_document, write_form_workbook, write_letter_document, write_workbook,
)


def request_preview(path: Path, *, foreign: bool = False) -> httpx.Response:
    async def request():
        engine = create_async_engine("sqlite+aiosqlite://")
        try:
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            sessions = async_sessionmaker(engine)

            async def test_db():
                async with sessions() as db:
                    yield db

            app = create_app()
            app.dependency_overrides[get_db] = test_db
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test",
            ) as client:
                url = "/api/files/file-1/preview"
                assert (await client.get(url)).status_code == 401
                credentials = {"email": "reader@example.com", "password": "PreviewPassword1"}
                registration = await client.post("/api/auth/register", json={
                    **credentials, "name": "Reader",
                })
                assert registration.status_code == 201, registration.text
                owner = registration.json()["id"]
                if foreign:
                    other = await client.post("/api/auth/register", json={
                        **credentials, "email": "other@example.com", "name": "Other",
                    })
                    assert other.status_code == 201, other.text
                    owner = other.json()["id"]
                async with sessions() as db:
                    db.add(File(
                        id="file-1", user_id=owner, filename=path.name, path=str(path),
                        hash="test", status="ready", created_at=1, updated_at=1,
                        meta={"content_type": "application/octet-stream"},
                    ))
                    await db.commit()
                login = await client.post("/api/auth/login", json=credentials)
                assert login.status_code == 200, login.text
                return await client.get(url, headers={
                    "Authorization": f"Bearer {login.json()['access_token']}",
                })
        finally:
            await engine.dispose()

    return asyncio.run(request())


def test_docx_preview_preserves_structure_and_strips_active_content(tmp_path):
    path = tmp_path / "document.docx"
    write_document(path)
    response = request_preview(path)
    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["kind"], body["file_id"], body["filename"], body["truncated"]) == (
        "docx", "file-1", "document.docx", False,
    )
    assert response.headers["cache-control"] == "private, no-store"
    fragment = html.fragment_fromstring(body["html"], create_parent=True)
    assert fragment.xpath("string(.//h1)") == "Dokumentasi"
    assert fragment.xpath("normalize-space(.//td)") == "Keterangan"
    assert "Link label" in fragment.text_content()
    assert not fragment.xpath(".//script | .//*[@onclick or @href]")
    assert fragment.xpath("string(.//img/@src)").startswith("data:image/png;base64,")


def test_docx_preview_sanitizes_converter_markup(tmp_path, monkeypatch):
    path = tmp_path / "document.docx"
    write_document(path)
    payload = (
        '<p onclick="bad()">Keep<script>discard</script>'
        '<a href="&#x6a;avascript:bad()">label</a><img src="https://example.test/"></p>'
    )
    monkeypatch.setattr(
        "app.services.file_preview.render_pages",
        lambda *args: {"html": payload, "pages": [], "truncated": False},
    )
    response = request_preview(path)
    assert response.status_code == 200
    assert response.json()["html"] == "<div><p>Keep<a>label</a></p></div>"


@pytest.mark.parametrize("declaration", [
    "background-color:url(https://example.test/x)", "width:expression(alert(1))", "color:var(--secret)",
    "width:attr(data-x px)", "font-family:@import 'x'", "font-family:'a;position:fixed;b'", "color:\\23 ff0000",
    "position:fixed", "behavior:none", "width:100%", "width:1px/**/", "font-family:'a\n'", "border:1px solid red",
])
def test_sanitizer_drops_unlisted_css(declaration):
    markup = sanitize_document(f'<p style="{declaration};margin:4px" onclick="bad()">text</p>')
    assert markup == '<div><p style="margin:4px">text</p></div>'


def test_sanitizer_keeps_listed_css_and_page_attributes():
    markup = (
        '<section data-page="" style="width:794px;min-height:1122px;padding:96px"><table style="width:600px;'
        'table-layout:fixed;border-collapse:collapse;margin:0px auto"><colgroup><col style="width:188.5px"></colgroup>'
        '<tr><td style="border:1px solid #000000;border-left:3px double #FF0000;vertical-align:top">'
        "<p style=\"text-indent:-24px;line-height:1.15;font-family:'Times New Roman',Tinos,serif\">x</p>"
        "</td></tr></table></section>"
    )
    assert sanitize_document(markup) == f"<div>{markup}</div>"
    image = html.fragment_fromstring(sanitize_document(
        '<img src="data:image/png;base64,AA" width="130" height="1e9" srcset="x">'
    )).find("img")
    assert dict(image.attrib) == {"src": "data:image/png;base64,AA", "alt": "", "width": "130"}


def styles(node) -> dict[str, str]:
    return dict(part.split(":", 1) for part in node.get("style", "").split(";") if part)


def render_body(path: Path, body: str, images: int = 0) -> tuple[html.HtmlElement, dict]:
    write_body(path, body, images)
    preview = preview_file(path, "file-1", path.name)
    return html.fragment_fromstring(preview["html"]), preview


def test_docx_preview_keeps_the_letter_layout(tmp_path):
    path = tmp_path / "letter.docx"
    write_letter_document(path)
    response = request_preview(path)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["truncated"] is False
    assert body["pages"] == [
        {"width_px": 794, "height_px": 1122, "margin_px": {"t": 96, "r": 96, "b": 96, "l": 96}},
    ]
    fragment = html.fragment_fromstring(body["html"])
    assert not fragment.xpath(".//th | .//thead")
    [page] = fragment.xpath(".//section[@data-page]")
    assert styles(page) == {"width": "794px", "min-height": "1122px", "padding": "96px"}

    title, activity = page.xpath("./p")
    assert (styles(title)["text-align"], styles(title)["text-indent"]) == ("center", "48px")
    title_run = styles(title.find("span"))
    assert title_run["font-family"].startswith("'Times New Roman',Tinos")
    assert (title_run["font-size"], title_run["font-weight"]) == ("18.67px", "700")
    assert title.xpath("count(.//br)") == 1
    assert (styles(activity)["margin"].split()[3], styles(activity.find("span"))["font-style"]) == ("192px", "italic")

    [table] = page.xpath("./table")
    assert styles(table) == {"width": "600px", "table-layout": "fixed", "border-collapse": "collapse"}
    assert [styles(column)["width"] for column in table.iter("col")] == ["188px", "412px"]
    for cell in table.iter("td"):
        assert styles(cell) == {"border": "1px solid #000000", "padding": "7px", "vertical-align": "top"}
    label = table.xpath(".//td[1]/p")[0]
    assert label.text_content() == "Hari/Tanggal          : "
    assert "text-align" not in styles(label)
    assert "font-weight" not in styles(label.find("span"))
    assert [(image.get("width"), image.get("height")) for image in table.iter("img")] == [("130", "230"), ("365", "205")]


def test_docx_preview_starts_a_sheet_per_break_and_section(tmp_path):
    landscape = A4.replace('w:w="11909" w:h="16834"', 'w:w="16834" w:h="11909"')
    fragment, preview = render_body(tmp_path / "pages.docx", (
        "<w:p><w:r><w:t>satu</w:t><w:br w:type=\"page\"/><w:t>dua</w:t></w:r></w:p>"
        f"<w:p><w:pPr><w:pageBreakBefore/>{A4}</w:pPr><w:r><w:t>tiga</w:t></w:r></w:p>"
        "<w:p><w:r><w:t>empat</w:t></w:r></w:p>"
        '<w:p><w:pPr><w:pageBreakBefore w:val="0"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>'
        "<w:p><w:pPr><w:pageBreakBefore/></w:pPr><w:r><w:t>lima</w:t></w:r></w:p>" + landscape
    ))
    assert [page.text_content() for page in fragment.findall("section")] == ["satu", "dua", "tiga", "empat", "lima"]
    assert [page["width_px"] for page in preview["pages"]] == [794, 794, 794, 1122, 1122]


def test_docx_preview_merges_cells_and_resolves_table_borders(tmp_path):
    def cell(text: str, settings: str = "") -> str:
        return f"<w:tc><w:tcPr>{settings}</w:tcPr><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:tc>"

    fragment, _ = render_body(tmp_path / "table.docx", (
        '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:jc w:val="center"/><w:tblBorders>'
        '<w:top w:val="double" w:sz="4" w:color="FF0000"/><w:insideH w:val="dashed" w:sz="12" w:color="auto"/>'
        "</w:tblBorders></w:tblPr>"
        '<w:tblGrid><w:gridCol w:w="1500"/><w:gridCol w:w="1500"/><w:gridCol w:w="3000"/></w:tblGrid><w:tr>'
        + cell("tinggi", '<w:vMerge w:val="restart"/><w:vAlign w:val="center"/>') + cell("lebar", '<w:gridSpan w:val="2"/>')
        + '</w:tr><w:tr><w:trPr><w:trHeight w:val="600"/></w:trPr>' + cell("", "<w:vMerge/>")
        + cell("b", '<w:shd w:val="clear" w:fill="ffff00"/>') + cell("c") + "</w:tr></w:tbl>" + A4
    ))
    table = fragment.find(".//table")
    assert (styles(table)["width"], styles(table)["margin"]) == ("400px", "0px auto")
    tall, wide, shaded, plain = table.iter("td")
    assert (tall.get("rowspan"), wide.get("colspan"), shaded.text_content()) == ("2", "2", "b")
    assert styles(tall)["vertical-align"] == "middle"
    assert (styles(wide)["border-top"], styles(wide)["border-bottom"]) == ("3px double #FF0000", "2px dashed #000000")
    assert (styles(plain)["border-top"], styles(plain)["border-bottom"]) == ("2px dashed #000000", "none")
    assert styles(shaded)["background-color"] == "#FFFF00"
    assert styles(table.xpath("./tr[2]")[0])["height"] == "40px"


def test_docx_preview_inherits_styles_and_numbers_lists(tmp_path):
    def item(text: str, style: str) -> str:
        return f'<w:p><w:pPr><w:pStyle w:val="{style}"/></w:pPr><w:r><w:t>{text}</w:t></w:r></w:p>'

    fragment, _ = render_body(tmp_path / "styles.docx", (
        item("satu", "ListNumber") + item("dua", "ListNumber") + item("butir", "ListBullet")
        + '<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:spacing w:line="480" w:lineRule="exact"/></w:pPr>'
        '<w:r><w:rPr><w:b w:val="off"/><w:u w:val="single"/><w:strike/><w:vertAlign w:val="superscript"/></w:rPr>'
        "<w:t>judul</w:t></w:r><w:r><w:t>tebal</w:t></w:r></w:p>" + A4
    ))
    assert [node.text_content() for node in fragment.iter("p")] == ["1. satu", "2. dua", "\u2022 butir"]
    assert styles(fragment.find(".//p/span"))["padding-right"] == "5.67px"
    [heading] = fragment.iter("h1")
    plain, bold = (styles(run) for run in heading.iter("span"))
    assert styles(heading)["line-height"] == "32px"
    assert "font-weight" not in plain and bold["font-weight"] == "700"
    assert (plain["text-decoration"], plain["vertical-align"]) == ("underline line-through", "super")


def test_docx_preview_caps_images_and_reports_what_it_leaves_out(tmp_path):
    path = tmp_path / "images.docx"
    fragment, preview = render_body(path, f"<w:p>{drawing('{0}', 9525 * 1204, 9525 * 602)}</w:p>{A4}", images=1)
    [image] = fragment.iter("img")
    assert (image.get("width"), image.get("height"), preview["truncated"]) == ("602", "301", False)

    oversized = tmp_path / "oversized.docx"
    with ZipFile(path) as original, ZipFile(oversized, "w", ZIP_DEFLATED) as result:
        for name in original.namelist():
            content = original.read(name)
            result.writestr(name, content + b"\0" * MAX_IMAGE_BYTES if name.startswith("word/media/") else content)
    preview = preview_file(oversized, "file-1", "oversized.docx")
    assert preview["truncated"] is True
    assert "<img" not in preview["html"]


@pytest.mark.parametrize(("case", "status"), [
    ("foreign", 404), ("missing", 404), ("renamed", 415), ("generic zip", 415),
    ("oversized", 413), ("oversized expanded", 413), ("corrupt", 422),
])
def test_preview_rejects_unavailable_or_unsupported_files(tmp_path, case, status):
    path = tmp_path / "file.xlsx"
    if case == "oversized":
        with path.open("wb") as blob:
            blob.truncate(15 * 1024 * 1024 + 1)
    elif case in {"generic zip", "oversized expanded"}:
        with ZipFile(path, "w", ZIP_DEFLATED) as archive:
            if case == "oversized expanded":
                archive.writestr("[Content_Types].xml", "<Types/>")
                archive.writestr("data.txt", b"0" * (25 * 1024 * 1024))
            else:
                archive.writestr("data.txt", "archive without Office content types")
    elif case == "corrupt":
        path.write_bytes(b"PK\x03\x04broken")
    elif case != "missing":
        path.write_bytes(b"MZ\x00Windows executable")
    response = request_preview(path, foreign=case == "foreign")
    assert response.status_code == status, response.text


def test_xlsx_preview_returns_merges_styles_cached_formula_and_named_sheets(tmp_path):
    path = tmp_path / "workbook.xlsx"
    write_workbook(path)
    response = request_preview(path)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["kind"] == "xlsx"
    assert body["truncated"] is False
    assert body["images"] == []
    sheet, second = body["sheets"]
    assert (sheet["name"], second["name"], second["cells"][0]["v"]) == (
        "holand", "trijaya", "Bukti",
    )
    assert (sheet["max_row"], sheet["max_col"]) == (30, 14)
    assert sheet["merges"] == ["B2:L2", "A5:A8"]
    assert sheet["default_col_width"] == 9.5
    assert sheet["default_row_height"] == 18
    assert sheet["hidden_cols"] == ["H"]
    assert sheet["hidden_rows"] == [12]
    assert sheet["col_widths"] == {"A": 4, "B": 18, "C": 18, "D": 18, "F": 24, "H": 13}
    assert sheet["row_heights"] == {"2": 30}
    cells = {(cell["r"], cell["c"]): cell for cell in sheet["cells"]}
    title = cells[2, 2]
    assert (title["v"], title["bold"], title["italic"], title["align"], title["wrap"]) == (
        "KEMENTERIAN KEUANGAN REPUBLIK INDONESIA", True, True, "center", True,
    )
    assert title["font_size"] == 15
    assert title["border"] == {
        "t": {"s": "thin", "c": "#000000"}, "r": None, "b": {"s": "double", "c": "#000000"}, "l": None,
    }
    assert title["fill"] == "#ABCDEF"
    assert (cells[3, 2]["v"], cells[3, 2]["f"]) == ("Rp 24.691,00", "=12345.5*2")
    assert cells[4, 2]["v"] == "6 April 2026"
    assert (cells[5, 2]["v"], cells[5, 2]["f"]) == ("", "=B3")
    assert cells[6, 2]["v"] == "20260406"
    assert {position: cells[position]["t"] for position in (
        (2, 2), (3, 2), (3, 3), (3, 4), (3, 5), (3, 6), (3, 7), (10, 4),
    )} == {
        (2, 2): "s", (3, 2): "n", (3, 3): "n", (3, 4): "n", (3, 5): "n",
        (3, 6): "d", (3, 7): "b", (10, 4): "e",
    }
    assert cells[3, 9]["t"] == "s"
    assert cells[3, 10]["color"] == "#FF0000"
    assert (cells[9, 2]["v"], cells[9, 6]["v"], cells[9, 6]["t"]) == (
        "melakukan pembayaran sejumlah", "Rp 72,312.-", "n",
    )
    assert (cells[10, 1]["t"], cells[10, 3]["t"], cells[10, 4]["t"]) == (
        "d", "b", "e",
    )
    assert "color" not in cells[2, 2]
    assert "t" not in cells[5, 2]


def test_xlsx_preview_trims_font_only_cells_to_the_used_range(tmp_path):
    path = tmp_path / "form.xlsx"
    write_form_workbook(path)
    form = request_preview(path).json()["sheets"][0]
    assert len(form["cells"]) < 1000
    assert (form["max_row"], form["max_col"]) == (55, 15)
    assert form["sheet_dimension"] == "A1:Z1000"
    assert form["hidden_rows"] == [50]
    assert form["show_grid_lines"] is True
    cells = {(cell["r"], cell["c"]): cell for cell in form["cells"]}
    medium = {"s": "medium", "c": "#000000"}
    assert cells[2, 2]["border"] == {"t": medium, "r": None, "b": None, "l": medium}
    assert cells[2, 7]["border"] == {"t": medium, "r": None, "b": None, "l": None}
    assert cells[2, 13]["border"] == {"t": medium, "r": medium, "b": None, "l": None}
    assert [column for row, column in cells if row == 17] == [2, 5]


def test_xlsx_preview_derives_the_sheet_dimension_when_the_part_omits_it(tmp_path):
    source, path = tmp_path / "source.xlsx", tmp_path / "form.xlsx"
    write_form_workbook(source)
    with ZipFile(source) as original, ZipFile(path, "w", ZIP_DEFLATED) as result:
        for name in original.namelist():
            content = original.read(name)
            if name == "xl/worksheets/sheet1.xml":
                assert b'<dimension ref="A1:Z1000"/>' in content
                content = content.replace(b'<dimension ref="A1:Z1000"/>', b"")
            result.writestr(name, content)
    form = request_preview(path).json()["sheets"][0]
    assert (form["sheet_dimension"], form["max_row"]) == ("A1:Z1000", 55)


def test_xlsx_preview_reports_border_colours_and_text_layout(tmp_path):
    path = tmp_path / "form.xlsx"
    write_form_workbook(path)
    styles = request_preview(path).json()["sheets"][1]
    assert styles["show_grid_lines"] is False
    cells = {(cell["r"], cell["c"]): cell for cell in styles["cells"]}
    assert cells[2, 2]["border"] == {
        "t": {"s": "dashed", "c": "#FF0000"}, "r": {"s": "double", "c": "#4F81BD"},
        "b": {"s": "hair", "c": "#808080"}, "l": {"s": "thin", "c": "#000000"},
    }
    middle, top = cells[3, 2], cells[4, 2]
    assert {key: middle[key] for key in ("valign", "indent", "font_name", "underline", "strike", "shrink")} == {
        "valign": "center", "indent": 2, "font_name": "Times New Roman",
        "underline": True, "strike": True, "shrink": True,
    }
    assert top["valign"] == "top"
    assert "indent" not in top


def test_xlsx_preview_caps_rows_columns_and_sheets(tmp_path):
    path = tmp_path / "large.xlsx"
    write_workbook(path, overflow=True)
    response = request_preview(path)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["truncated"] is True
    assert len(body["sheets"]) == 20
    sheet = body["sheets"][0]
    assert (sheet["max_row"], sheet["max_col"]) == (2000, 60)
    assert all(cell["r"] <= 2000 and cell["c"] <= 60 for cell in sheet["cells"])
    assert "BF15:BH15" in sheet["merges"]
