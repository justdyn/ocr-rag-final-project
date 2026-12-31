"""Label verification tool: queue, byte-compatible saves, guards, log and a live server smoke test."""
from __future__ import annotations

import csv
import http.client
import sys
import threading
from pathlib import Path
from urllib.parse import urlencode

import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.eval import labeler
from scripts.eval.verify_labels import DRAFTS, IMAGES, char_diff, diff_text, load_queue, make_server

NAMES = [f"Nota {index:02d}.png" for index in range(1, 13)]
RULES = "hanya teks cetak. Tulisan tangan, stempel, logo, dan barcode dilewati."


def _fixture(tmp_path: Path, names=NAMES) -> tuple[Path, Path]:
    images, drafts = tmp_path / "nota", tmp_path / "drafts"
    images.mkdir()
    drafts.mkdir()
    entries = []
    for number, name in enumerate(names, 1):
        Image.new("RGB", (4, 4), "white").save(images / name)
        (drafts / f"{name}.draft.txt").write_bytes(f"TOKO INTI JAYA\r\nTOTAL {number}.500\r\n".encode())
        entries.append(f"{number}. {name} | Cek nomor {number}.")
    (drafts / "CATATAN-VERIFIKASI.md").write_text(
        f"# Catatan\n\nAturan yang dipakai pada draf: {RULES}\n\n## Per gambar (nama | cek)\n\n"
        + "\n".join(entries) + "\n\n## Catatan umum\n\n- 1. bukan entri | abaikan\n", encoding="utf-8")
    return images, drafts


@pytest.fixture
def served(tmp_path):
    images, drafts = _fixture(tmp_path)
    rules, queue = load_queue(drafts, images)
    log = tmp_path / "private" / "label-verification.csv"
    server = make_server(0, rules, queue, log, ocr=lambda _image: "TOKO INTl JAYA")
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    port = server.server_address[1]

    def request(method, path, body=None, headers=None):
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
        data = urlencode(body).encode() if isinstance(body, dict) else body
        connection.request(method, path, body=data, headers={
            "Content-Type": "application/x-www-form-urlencoded", **(headers or {})})
        response = connection.getresponse()
        result = response.status, response.getheader("Location"), response.read().decode("utf-8", "replace")
        connection.close()
        return result

    yield request, images, queue, log
    server.shutdown()
    server.server_close()
    thread.join(timeout=5)


@pytest.mark.skipif(not (DRAFTS / "CATATAN-VERIFIKASI.md").is_file(), reason="private pilot drafts not present")
def test_real_queue_is_the_twelve_drafts_in_catatan_order():
    rules, queue = load_queue()
    assert "tidak ditebak" in rules
    assert len(queue) == 12 == len(list(DRAFTS.glob("*.draft.txt")))
    assert queue[0].image.name == "Nota Double Tape dan Kertas Kilap.png"
    assert queue[-1].image.name == "Nota ID Card (B4).jpeg"
    assert all(nota.note and nota.image.parent == IMAGES.resolve() for nota in queue)


def test_queue_keeps_catatan_order_and_notes(tmp_path):
    images, drafts = _fixture(tmp_path, list(reversed(NAMES)))
    rules, queue = load_queue(drafts, images)
    assert rules == RULES
    assert [nota.image.name for nota in queue] == list(reversed(NAMES))
    assert queue[0].note == "Cek nomor 1."


@pytest.mark.parametrize("bad", ["../luar.png", "Nota 99.png"])
def test_queue_rejects_images_outside_the_folder_or_missing(tmp_path, bad):
    images, drafts = _fixture(tmp_path)
    (tmp_path / "luar.png").write_bytes(b"x")
    catatan = drafts / "CATATAN-VERIFIKASI.md"
    catatan.write_text(catatan.read_text(encoding="utf-8").replace("Nota 01.png", bad), encoding="utf-8")
    with pytest.raises(ValueError):
        load_queue(drafts, images)


def test_queue_must_match_draft_files(tmp_path):
    images, drafts = _fixture(tmp_path)
    (drafts / "Nota 13.png.draft.txt").write_text("x", encoding="utf-8")
    with pytest.raises(ValueError, match="tidak sama"):
        load_queue(drafts, images)


def test_diff_marks_insertions_and_deletions_in_text():
    assert diff_text(char_diff("TOKO INTI JAYA 11.500", "TOKO INTl JAYA 11,500")) == "TOKO INT[-I][+l] JAYA 11[-.][+,]500"
    assert diff_text(char_diff("AB", "ABC")) == "AB[+C]"
    assert diff_text(char_diff("ABC", "AC")) == "A[-B]C"


def test_pages_render_rules_note_aids_and_counter(served):
    request, *_ = served
    status, _, index = request("GET", "/")
    assert status == 200 and "0 dari 12 terverifikasi (minimal 10)" in index and 'href="/nota/1"' in index
    status, _, page = request("GET", "/nota/2")
    assert status == 200
    assert RULES in page and "Cek nomor 2." in page and "Bantuan: hasil Tesseract, bukan acuan" in page
    assert "<del>[-I]</del><ins>[+l]</ins>" in page and "TOTAL 2.500" in page
    assert request("GET", "/image/2")[0] == 200


def test_save_is_byte_identical_to_labeler_and_logs(served, tmp_path):
    request, images, queue, log = served
    status, location, _ = request("POST", "/nota/1", {"label": "TOKO INTI JAYA\r\nTOTAL 1.500 \r\n"})
    assert status == 303 and location == "/nota/2?saved=1"
    expected = tmp_path / "labeler" / "Nota 01.png"
    expected.parent.mkdir()
    labeler.save_reference(expected, "TOKO INTI JAYA\nTOTAL 1.500 \n")
    assert (images / "Nota 01.png.gt.txt").read_bytes() == expected.with_name("Nota 01.png.gt.txt").read_bytes()

    request("POST", "/nota/2", {"label": "TOKO INTI JAYA\nTOTAL 2.500\n"})  # draft accepted unchanged
    rows = list(csv.DictReader(log.open(encoding="utf-8")))
    assert [row["image"] for row in rows] == ["Nota 01.png", "Nota 02.png"]
    assert rows[0]["edited"] == "true" and rows[1]["edited"] == "false"
    assert rows[1]["draft_to_final_cer"] == "0.00" and rows[1]["draft_chars"] == rows[1]["final_chars"] == "26"
    assert rows[0]["draft_to_final_cer"] == "0.00"  # whitespace-only edit: CER normalises whitespace
    assert "TOKO" not in log.read_text(encoding="utf-8")  # metrics only, never label text

    status, _, index = request("GET", "/?saved=2")
    assert "2 dari 12 terverifikasi" in index and "Label Nota 02.png tersimpan." in index


def test_edit_cer_is_logged(served):
    request, _, _, log = served
    request("POST", "/nota/3", {"label": "TOKO INTI JAYA\nTOTAL 3.000\n"})
    row = next(csv.DictReader(log.open(encoding="utf-8")))
    assert row["edited"] == "true" and row["draft_to_final_cer"] == f"{1 / 26 * 100:.2f}"  # 5 -> 0


def test_empty_label_is_rejected(served):
    request, images, _, log = served
    status, _, page = request("POST", "/nota/1", {"label": " \r\n "})
    assert status == 400 and "Label kosong" in page
    assert not (images / "Nota 01.png.gt.txt").exists() and not log.exists()


def test_existing_label_needs_confirm(served):
    request, images, _, _ = served
    reference = images / "Nota 04.png.gt.txt"
    reference.write_text("LABEL LAMA", encoding="utf-8")
    status, _, page = request("POST", "/nota/4", {"label": "LABEL BARU"})
    assert status == 409 and "LABEL BARU" in page and reference.read_text(encoding="utf-8") == "LABEL LAMA"
    status, _, _ = request("POST", "/nota/4", {"label": "LABEL BARU", "confirm": "1"})
    assert status == 303 and reference.read_text(encoding="utf-8") == "LABEL BARU"


@pytest.mark.parametrize(("method", "path"), [
    ("GET", "/nota/13"), ("GET", "/image/0"), ("GET", "/image/../../luar.png"), ("GET", "/image/%2e%2e%2fx"),
    ("GET", "/nota/1/../../etc"), ("POST", "/nota/13"), ("POST", "/image/1"), ("POST", "/"),
    ("POST", "/accept-all"), ("POST", "/nota"), ("POST", "/nota/1/save-all"),
])
def test_unknown_paths_and_bulk_endpoints_are_rejected(served, method, path):
    request, images, _, _ = served
    status, _, _ = request(method, path, {"label": "X"} if method == "POST" else None)
    assert status in (403, 404, 405)
    assert not list(images.glob("*.gt.txt"))


def test_foreign_host_or_origin_is_rejected(served):
    request, images, _, _ = served
    assert request("GET", "/", headers={"Host": "evil.test"})[0] == 403
    assert request("POST", "/nota/1", {"label": "X"}, headers={"Origin": "http://evil.test"})[0] == 403
    assert not list(images.glob("*.gt.txt"))
