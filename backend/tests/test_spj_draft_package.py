"""Conversation-scoped package and revision integration tests."""
from __future__ import annotations

import asyncio

import httpx
from tests.test_spj_draft import NOW, File, KnowledgeFile, _file, _setup, get_settings

def test_documentation_without_attachment_notes_has_blank_description():
    from io import BytesIO

    from docx import Document

    from app.services.spj_package import fill_document

    fields = {"lines": [{"desc": "Kertas dari transaksi", "qty": 2}]}
    document = Document(BytesIO(fill_document(fields, {})))
    assert document.tables[0].cell(4, 1).text == ""
    assert len(document.tables[0].cell(4, 1).paragraphs) == 1  # template hint text fully replaced


def test_exported_dates_use_the_campus_long_indonesian_form():
    from io import BytesIO
    from zipfile import ZipFile

    from docx import Document

    from app.services.spj_package import fill_document, fill_workbook, long_date

    assert long_date("2026-08-28") == "28 Agustus 2026"
    assert long_date("2026-01-05") == "5 Januari 2026"
    assert long_date("akhir bulan") == "akhir bulan"  # free text stays as typed
    assert long_date(None) == ""
    fields = {"date": "2026-04-06", "payee": "A", "purpose": "B", "recipient_nip": "1",
              "lines": [{"desc": "Kertas", "qty": 1, "unit_price": 1000, "line_total": 1000}]}
    document = Document(BytesIO(fill_document(fields, {})))
    assert document.tables[0].cell(0, 1).text == "6 April 2026"
    runs = [document.tables[0].cell(row, 1).paragraphs[0].runs[0] for row in (0, 1)]
    assert {(run.font.name, run.font.size.pt) for run in runs} == {("Times New Roman", 12.0)}  # campus typeface
    from app.services.spj_package import _cell_text
    note = document.tables[0].cell(4, 1)
    _cell_text(note, "Catatan satu\nCatatan dua", italic=True)
    assert (note.text, note.paragraphs[0].runs[0].font.italic) == ("Catatan satu\nCatatan dua", True)
    with ZipFile(BytesIO(fill_workbook([fields]))) as workbook:
        sheet = workbook.read("xl/worksheets/sheet1.xml")
    assert b"<t>6 April 2026</t>" in sheet
    assert b"2026-04-06" not in sheet  # also the cached value of the =G6 formulas


def test_spby_signatures_and_item_table_match_the_filled_campus_layout():
    from io import BytesIO

    from openpyxl import load_workbook

    from app.services.spj_package import fill_workbook

    fields = {"date": "2026-04-06", "payee": "Penerima", "purpose": "B", "recipient_nip": "1",
              "lines": [{"desc": "Kertas", "qty": 2, "unit_price": 1000, "line_total": 2000},
                        {"desc": "Tinta", "qty": None, "unit_price": 500, "line_total": None}]}
    sheet = load_workbook(BytesIO(fill_workbook([fields]))).active
    for address in ("H34", "L34"):  # names: bold + underlined, no stray box edge mid-form
        cell = sheet[address]
        assert (cell.font.b, cell.font.u, getattr(cell.border.left, "style", None)) == (True, "single", None), address
    for address in ("H35", "L35"):
        assert getattr(sheet[address].border.left, "style", None) is None, address
    # Item table sits one spacer row under the form (row 38), not after 1000 blank filler rows.
    assert sheet.max_row < 60
    assert sheet["B40"].value == "Deskripsi barang"
    assert [sheet[f"H{row}"].value for row in (41, 42, 43)] == [2000, 0, 2000]
    assert sheet["B43"].value == "Subtotal"


def test_conversation_package_isolated_and_frozen(tmp_path, monkeypatch):
    from io import BytesIO
    from zipfile import ZipFile

    from docx import Document
    from lxml import etree
    from PIL import Image
    from pypdf import PdfReader, PdfWriter

    from app.models.conversation import Conversation
    from app.services import spj_package

    monkeypatch.setattr(get_settings(), "data_dir", tmp_path)
    uploaded = {}
    monkeypatch.setenv("SPJ_ONLYOFFICE_URL", "http://127.0.0.1:8085")
    monkeypatch.delenv("SPJ_ONLYOFFICE_JWT_SECRET", raising=False)

    def convert(url, *, data, files, **kwargs):
        import json

        assert url == "http://127.0.0.1:8085/converter/from-file"
        name, content = files["file"]
        uploaded[name] = content
        settings = json.loads(data["params"])
        assert settings["outputtype"] == "pdf"
        writer = PdfWriter()
        for _ in range(2 if name.endswith(".xlsx") else 1):
            writer.add_blank_page(width=595, height=842)
        output = BytesIO()
        writer.write(output)
        return httpx.Response(200, content=output.getvalue(), request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", convert)

    async def run():
        client, current, session = await _setup()
        async with session() as db:
            for chat_id in ("chat-a", "chat-b"):
                db.add(Conversation(id=chat_id, user_id="u1", knowledge_id="k1",
                                    created_at=NOW, updated_at=NOW))
            for index in (1, 2):
                path = tmp_path / f"photo-{index}.png"
                Image.new("RGB", (30, 20), (index * 80, 120, 160)).save(path)
                file = _file(f"f{index}", "u1", {"fields": {
                    "vendor": "Toko uji", "date": "2026-11-24", "lines": [
                        {"desc": "Kertas", "qty": 1, "unit_price": 12500,
                         "line_total": 12500, "confidence": 1.0},
                    ],
                }})
                existing = await db.get(File, file.id)
                existing.filename = path.name
                existing.path = str(path)
                existing.data = file.data
                existing.meta = {"source_role": "user_photo"}
                existing.status = "ready"
            receipt = await db.get(File, "f_bare")
            receipt.path = str(tmp_path / "receipt.pdf")
            receipt.data = {"text": "no fields", "fields": {"vendor": "Toko uji", "date": "2026-11-24", "lines": [
                {"desc": "Kertas", "qty": 1, "unit_price": 12500, "line_total": 12500, "confidence": 1.0}] * 2}}
            receipt_pdf = PdfWriter()
            receipt_pdf.add_blank_page(width=400, height=600)
            receipt_pdf.write(receipt.path)
            await db.commit()

        async with client as c:
            first = (await c.post("/api/conversations/chat-a/spj/draft")).json()
            second = (await c.post("/api/conversations/chat-b/spj/draft")).json()
            assert first["conversation_id"] == "chat-a"
            assert first["fields"]["mak"] == "7730.DBA.002.051.E.521211"
            assert not first["fields"].get("purpose")
            assert first["id"] != second["id"]
            url = f"/api/spj/drafts/{first['id']}"
            assert (await c.get(f"{url}/export?format=zip")).status_code == 409
            changes = {
                "lines": [
                    {"qty": 2, "unit_price": 12500, "line_total": 1},
                    {"qty": 1, "unit_price": 9000, "spby_index": 1},
                ],
                "details": {"purpose": "Kebutuhan kegiatan", "recipient_nip": "001234567890123456",
                            "mak": "7730.DBA.002.051.E.521212", "program": "Sistem Informasi"},
                "additional_spby": [{"date": "2026-11-24", "payee": "Toko kedua", "purpose": "Barang kedua"}],
                "evidence_ids": ["f2", "f1", "f_bare"],
                "evidence_roles": {"f1": "store_photo", "f2": "goods_photo", "f_bare": "receipt"},
                "photo_groups": [{
                    "program": "Sistem Informasi", "vendor": "Toko Perlengkapan", "store_photo": "f1", "goods_photo": "f2",
                    "notes": "Ringkasan otomatis lama",
                }, {
                    "spby_index": 0, "program": "Sistem Informasi", "vendor": "Toko Cabang",
                    "store_photo": "f1", "goods_photo": "f2",
                }],
                "evidence_notes": {"f1": "Tampak depan toko", "f2": "Kertas untuk kegiatan", "f_bare": "Nota pembelian"},
            }
            assert (await c.patch(url, json={**changes, "evidence_notes": {"f_oth": "Di luar draf"}})).status_code == 422
            mismatch = await c.patch(url, json={**changes, "evidence_roles": {"f1": "receipt", "f2": "goods_photo"}})
            assert mismatch.status_code == 422
            photo = tmp_path / "photo-1.png"
            original_photo = photo.read_bytes()
            photo.write_bytes(b"invalid image")
            assert (await c.patch(url, json=changes)).status_code == 422
            photo.write_bytes(original_photo)
            async with session() as db:
                row = await db.get(File, "f1")
                row.meta = {"source_role": "receipt_ocr"}
                row.data = {**row.data, "text": "unrelated OCR text without receipt keywords"}
                await db.commit()
            receipt_image = await c.patch(url, json=changes)
            assert receipt_image.status_code == 422
            assert "Foto nota tidak boleh" in receipt_image.json()["detail"]
            async with session() as db:
                row = await db.get(File, "f1")
                row.meta = {"source_role": "user_photo"}
                row.data = {**row.data, "text": "Nota pembelian total Rp 1.000"}
                await db.commit()
            forged_photo = await c.patch(url, json=changes)
            assert forged_photo.status_code == 422
            assert "Foto nota tidak boleh" in forged_photo.json()["detail"]
            async with session() as db:
                row = await db.get(File, "f1")
                row.meta = {"source_role": "user_photo"}
                row.data = {key: value for key, value in row.data.items() if key != "text"}
                await db.commit()
            saved = await c.patch(url, json=changes)
            assert saved.status_code == 200, saved.text
            assert saved.json()["document_total_computed"] == 34000
            assert saved.json()["fields"]["evidence_notes"] == changes["evidence_notes"]
            assert len(saved.json()["fields"]["photo_groups"]) == 2
            assert saved.json()["fields"]["photo_groups"][0]["program"] == "Sistem Informasi"
            assert (await c.get(url)).json()["fields"]["photo_groups"] == saved.json()["fields"]["photo_groups"]
            assert saved.json()["fields"]["mak"] == "7730.DBA.002.051.E.521212"
            assert saved.json()["fields"]["additional_spby"][0]["mak"] == "7730.DBA.002.051.E.521211"
            assert saved.json()["spby_summaries"] == [
                {"total": 25000, "terbilang": "Dua puluh lima ribu rupiah"},
                {"total": 9000, "terbilang": "Sembilan ribu rupiah"},
            ]
            assert saved.json()["fields"]["lines"][0]["file_id"] == "f_bare"  # receipt, never the photo
            assert (await c.post("/api/conversations/chat-a/spj/draft")).json() == saved.json()
            assert (await c.get(f"/api/spj/drafts/{second['id']}")).json() == second
            current["id"] = "u2"
            assert (await c.post("/api/conversations/chat-a/spj/draft")).status_code == 404
            assert (await c.get(f"{url}/export?preview=true")).status_code == 404
            current["id"] = "u1"
            missing = await c.get(f"{url}/export?preview=true")
            assert missing.status_code == 422
            assert missing.json()["detail"] == "Lengkapi SPBY 2: NIP penerima."
            changes["additional_spby"][0]["recipient_nip"] = "009876543210987654"
            finished = await c.patch(url, json={**changes, "revision": saved.json()["revision"]})
            assert finished.status_code == 200, finished.text
            assert finished.json()["fields"]["recipient_nip"] == "001234567890123456"
            assert finished.json()["fields"]["additional_spby"][0]["recipient_nip"] == "009876543210987654"
            assert (await c.get(url)).json() == finished.json()
            assert (await c.patch(url, json={**changes, "revision": saved.json()["revision"]})).status_code == 409
            monkeypatch.delenv("SPJ_ONLYOFFICE_URL")
            assert (await c.get(f"{url}/export?preview=true")).status_code == 503
            assert (await c.get(url)).json() == finished.json()
            monkeypatch.setenv("SPJ_ONLYOFFICE_URL", "http://127.0.0.1:8085")
            preview = await c.get(f"{url}/export?preview=true")
            assert preview.status_code == 200, preview.text
            async with session() as db:
                row = await db.get(File, "f1")
                row.meta = {"source_role": "receipt_ocr"}
                row.data = {"text": "harmless OCR body"}
                await db.commit()
            blocked_preview = await c.get(f"{url}/export?preview=true")
            assert blocked_preview.status_code == 422
            assert "Foto nota tidak boleh" in blocked_preview.json()["detail"]
            async with session() as db:
                row = await db.get(File, "f1")
                row.meta = {"source_role": "user_photo"}
                row.data = {"fields": {"vendor": "Toko uji", "date": "2026-11-24", "lines": []}}
                await db.commit()
            pages = PdfReader(BytesIO(preview.content)).pages
            assert len(pages) == 4
            assert pages[-2].mediabox.width == 400  # the receipt precedes its photo block (sample order)
            assert (await c.post(f"{url}/confirm")).status_code == 409
            assert (await c.post(f"{url}/confirm", headers={"X-SPJ-Revision": "old"})).status_code == 409
            confirmed = await c.post(
                f"{url}/confirm", headers={"X-SPJ-Revision": preview.headers["x-spj-revision"]}
            )
            assert confirmed.status_code == 200, confirmed.text
            assert (await c.patch(url, json=changes)).status_code == 409
            original = (tmp_path / "photo-2.png").read_bytes()
            (tmp_path / "photo-2.png").unlink()
            package = await c.get(f"{url}/export?format=zip")
            assert package.status_code == 200, package.text
            assert package.headers["content-type"] == "application/zip"
            with ZipFile(BytesIO(package.content)) as archive:
                assert archive.read("SPBY.xlsx") == uploaded["SPBY.xlsx"]
                assert archive.read("Foto toko dan barang.docx") == uploaded["Foto toko dan barang.docx"]
                assert archive.read("Bukti/001-photo-2.png") == original
                photo_doc = Document(BytesIO(archive.read("Foto toko dan barang.docx")))
                assert len(photo_doc.tables) == 2
                assert photo_doc.tables[0].cell(4, 1).text == "Tampak depan toko\nKertas untuk kegiatan"
                assert photo_doc.tables[1].cell(4, 1).text == "Tampak depan toko\nKertas untuk kegiatan"
                assert "f1" not in photo_doc.tables[0].cell(4, 1).text
                workbook = ZipFile(BytesIO(archive.read("SPBY.xlsx")))
                assert b"<v>9000</v>" in workbook.read("xl/worksheets/sheet2.xml")
                sheet = workbook.read(spj_package.SHEET)
                assert b"Dua Puluh Lima Ribu Rupiah" in sheet  # sample SPBY: Title Case in C11
                assert b"<v>25000</v>" in sheet
                assert b"<f>G6</f>" in sheet
                assert b"<f>F13</f>" in sheet
                assert b"NIP 001234567890123456" in sheet
                with ZipFile(spj_package.TEMPLATES / "spby.xlsx") as template:
                    base = etree.fromstring(template.read(spj_package.SHEET))
                filled = etree.fromstring(sheet)
                assert etree.tostring(filled.find(".//{*}c[@r='K6']")) == etree.tostring(base.find(".//{*}c[@r='K6']"))
                for number, mak in enumerate(("7730.DBA.002.051.E.521212", "7730.DBA.002.051.E.521211"), 1):
                    sheet = etree.fromstring(workbook.read(f"xl/worksheets/sheet{number}.xml"))
                    for address, expected in {
                        "F22": mak,
                        "B34": "Desy Ridho Rahayu, S.Si.",
                        "B35": "NIP 199112212019032018",
                        "L34": "Dr. Swastya Rahastama, S.Si., M.Si.",
                        "L35": "NIP 199210082019031018",
                    }.items():
                        assert sheet.findtext(f".//{{*}}c[@r='{address}']/{{*}}is/{{*}}t") == expected
                document = Document(BytesIO(archive.read("Foto toko dan barang.docx")))
                assert len(document.inline_shapes) == 4
                assert "PRODI Sistem Informasi" in document.paragraphs[0].text
                assert document.tables[0].cell(1, 1).text == "Toko Perlengkapan"
                assert document.tables[0].cell(4, 1).text.splitlines() == [
                    "Tampak depan toko", "Kertas untuk kegiatan",
                ]
                assert any(paragraph.text.endswith(": Nota pembelian") for paragraph in document.paragraphs)
            pdf = await c.get(f"{url}/export?format=pdf")
            assert pdf.status_code == 200
            assert "attachment" in pdf.headers["content-disposition"]
            assert pdf.content == preview.content

            # A photo uploaded after the draft was opened is already a chat member.
            new_photo = tmp_path / "new-photo.png"
            Image.new("RGB", (30, 20), "white").save(new_photo)
            async with session() as db:
                row = _file("new-photo", "u1", {})
                row.meta = {"source_role": "user_photo"}
                row.filename = new_photo.name
                row.path = str(new_photo)
                db.add(row)
                await db.flush()
                db.add(KnowledgeFile(id="link-new-photo", knowledge_id="k1", file_id=row.id, created_at=NOW))
                await db.commit()
            second_url = f"/api/spj/drafts/{second['id']}"
            added = await c.patch(second_url, json={
                "revision": second["revision"], "lines": second["fields"]["lines"],
                "evidence_ids": ["new-photo"], "evidence_roles": {"new-photo": "store_photo"},
                "photo_groups": [{"program": "Teknik Informatika", "store_photo": "new-photo"}],
                "evidence_notes": {"new-photo": "Pintu masuk toko"},
            })
            assert added.status_code == 200, added.text
            loaded = (await c.get(second_url)).json()["fields"]
            assert loaded["photo_groups"][0]["store_photo"] == "new-photo"
            assert loaded["evidence_notes"]["new-photo"] == "Pintu masuk toko"

    asyncio.run(run())



def test_prompt_revision_is_previewed_before_applying(monkeypatch):
    import json
    from types import SimpleNamespace
    from app.models.conversation import Conversation
    from app.services import spj_revision

    async def lookup(_db, **query):
        assert query["scope_id"] == "k1" and query["user_id"] == "u1"
        assert "001234567890123456" not in query["query"]
        assert "009876543" not in query["query"]
        return SimpleNamespace(results=[
            SimpleNamespace(file_id="f1", text="Kertas Rp12.500 NIPH. 009876543"),
            SimpleNamespace(file_id="f_oth", text="Other user's evidence"),
        ])

    class Provider:
        async def complete_chat(self, *, messages):
            assert "001234567890123456" not in messages[1]["content"]
            assert "009876543" not in messages[1]["content"]
            context = json.loads(messages[1]["content"])["context"]
            assert [item["text"] for item in context["sources"]] == ["Kertas Rp12.500 NIPH [identitas disamarkan]"]
            return json.dumps({"message": "Cek nota.", "changes": [
                {"section": "spby", "index": 1, "field": "purpose", "value": "Pembelian kertas", "source": 1},
                {"section": "line", "index": 1, "field": "unit_price", "value": 12500, "source": 1},
                {"section": "line", "index": 2, "field": "included", "value": False},
            ]})

    monkeypatch.setattr(get_settings(), "llm_api_key", "test-key")
    monkeypatch.setattr(spj_revision, "run_query", lookup)
    monkeypatch.setattr(spj_revision, "get_llm_provider", lambda **_: Provider())

    async def run():
        client, current, session = await _setup()
        async with session() as db:
            db.add(Conversation(id="revision-chat", user_id="u1", knowledge_id="k1",
                                created_at=NOW, updated_at=NOW))
            await db.commit()
        async with client as c:
            draft = (await c.post("/api/conversations/revision-chat/spj/draft")).json()
            url = f"/api/spj/drafts/{draft['id']}"
            request = {"instruction": "Perbaiki harga nota. NIP 001234567890123456. NIPH. 009876543."}
            current["id"] = "u2"
            assert (await c.post(f"{url}/suggest", json=request)).status_code == 404
            current["id"] = "u1"
            result = await c.post(f"{url}/suggest", json=request)
            assert result.status_code == 200, result.text
            proposal = result.json()
            assert proposal["changes"][0]["source"]["file_id"] == "f1"
            assert proposal["changes"][2]["after"] is False
            assert (await c.get(url)).json() == draft

            payload = {**proposal["patch"], "revision": proposal["revision"]}
            saved = await c.patch(url, json=payload)
            assert saved.status_code == 200, saved.text
            assert saved.json()["fields"]["purpose"] == "Pembelian kertas"
            assert saved.json()["fields"]["lines"][0]["line_total"] == 12500
            assert (await c.patch(url, json=payload)).status_code == 409

    asyncio.run(run())


def test_cleared_optional_spby_text_saves_as_null_like_an_untouched_draft():
    from app.services.spj_evidence import apply_package_edits

    fields = {"payee": "Penerima Lama", "date": "2026-01-05", "lines": [{"desc": "Kertas", "qty": 1}]}
    apply_package_edits(fields, {"details": {
        "payee": "", "purpose": "   ", "recipient_nip": "", "activity": "", "program": " Prodi Uji ", "date": "2026-01-05",
    }})
    assert {key: fields[key] for key in ("payee", "purpose", "recipient_nip", "activity")} == dict.fromkeys(
        ("payee", "purpose", "recipient_nip", "activity"))
    assert fields["program"] == "Prodi Uji"
    assert fields["date"] == "2026-01-05"
    assert fields["lines"] == [{"desc": "Kertas", "qty": 1}]


def test_export_renders_null_and_blank_optional_text_identically():
    from io import BytesIO
    from zipfile import ZipFile

    from docx import Document

    from app.services.spj_package import fill_document, fill_workbook

    keys = ("payee", "purpose", "recipient_nip", "activity", "program")
    base = {"date": "2026-01-05", "vendor": "Toko Sintetis", "lines": [{"desc": "Kertas", "qty": 1, "unit_price": 1000}]}
    as_null, as_blank = {**base, **dict.fromkeys(keys)}, {**base, **dict.fromkeys(keys, "")}
    sheet = lambda fields: ZipFile(BytesIO(fill_workbook([fields]))).read("xl/worksheets/sheet1.xml")  # noqa: E731
    assert sheet(as_null) == sheet(as_blank)
    text = lambda fields: [p.text for p in Document(BytesIO(fill_document(fields, {}))).paragraphs]  # noqa: E731
    assert text(as_null) == text(as_blank)


def test_store_photo_text_never_supplies_vendor_date_or_lines():
    from app.models.conversation import Conversation
    from app.models.spj_draft import SpjDraft

    sign = {"vendor": "PAPAN NAMA", "date": "2026-02-02",
            "lines": [{"desc": "PAPAN NAMA", "qty": 1, "unit_price": 999, "line_total": 999, "confidence": 1.0}]}
    receipt = {"vendor": "Toko Maju", "date": "2026-03-03",
               "lines": [{"desc": "Pulpen", "qty": 2, "unit_price": 3000, "line_total": 6000, "confidence": 1.0}]}

    async def run():
        client, _, session = await _setup()
        async with session() as db:
            db.add(Conversation(id="chat-a", user_id="u1", knowledge_id="k1", created_at=NOW, updated_at=NOW))
            photo = await db.get(File, "f1")
            photo.meta, photo.data = {"source_role": "user_photo"}, {"text": "PAPAN NAMA", "fields": sign}
            (await db.get(File, "f2")).status = "pending"  # the receipt is still being read
            await db.commit()
        async with client as c:
            only_photo = (await c.post("/api/conversations/chat-a/spj/draft")).json()["fields"]
            assert only_photo["vendor"] in ("", None)  # no receipt yet: stays blank
            assert only_photo["date"] is None
            assert all(line.get("file_id") != "f1" for line in only_photo["lines"])

            async with session() as db:
                row = await db.get(File, "f2")
                row.status, row.meta, row.data = "ready", {"source_role": "receipt_ocr"}, {"fields": receipt}
                await db.commit()
            synced_body = (await c.post("/api/conversations/chat-a/spj/draft")).json()
            synced = synced_body["fields"]
            assert (synced["vendor"], synced["date"]) == ("Toko Maju", "2026-03-03")
            assert {line["desc"] for line in synced["lines"]} == {"Pulpen"}

            async with session() as db:
                stored = await db.get(SpjDraft, synced_body["id"])
                stored.fields = {**stored.fields, "vendor": "Toko Ketikan", "ready_evidence_ids": []}
                await db.commit()  # emptied ids force the next open to re-sync
            typed = (await c.post("/api/conversations/chat-a/spj/draft")).json()["fields"]
            assert typed["vendor"] == "Toko Ketikan"  # a user-typed name beats the receipt

    asyncio.run(run())
