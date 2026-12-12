"""Exercise the authenticated preview endpoint with real, generated Office files."""

import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace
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
from fixtures.file_preview import write_document, write_workbook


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
        "mammoth.convert_to_html", lambda *args, **kwargs: SimpleNamespace(value=payload),
    )
    response = request_preview(path)
    assert response.status_code == 200
    assert response.json()["html"] == "<div><p>Keep<a>label</a></p></div>"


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
    assert (sheet["max_row"], sheet["max_col"]) == (12, 12)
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
    assert title["border"] == {"t": "thin", "r": None, "b": "double", "l": None}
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
