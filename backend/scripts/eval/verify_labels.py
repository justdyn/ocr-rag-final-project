"""Local tool to verify OCR ground-truth labels: a human checks each model draft against its image.

Run: .venv/Scripts/python.exe scripts/eval/verify_labels.py  (http://127.0.0.1:8765, Ctrl+C to stop)
"""
from __future__ import annotations

import argparse
import csv
import difflib
import io
import mimetypes
import re
import sys
from datetime import datetime
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Callable, NamedTuple
from urllib.parse import parse_qs, urlsplit

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from scripts.eval.labeler import save_reference
from scripts.eval.metrics import error_counts, error_rates, normalize_whitespace
from scripts.eval.pilot_paths import CORPUS, OCR_FOLDER, ROOT, WORK, read_reference
from scripts.eval.verify_labels_page import diff_html, index_page, nota_page

IMAGES = CORPUS / OCR_FOLDER
DRAFTS = WORK / "draft-labels"
LOG = ROOT / ".docs/evaluasi/label-verification.csv"  # private; label text never goes to public docs/
LOG_FIELDS = ["image", "saved_at", "edited", "draft_chars", "final_chars", "draft_to_final_cer"]
MAX_BODY = 1_000_000
_ENTRY = re.compile(r"^\d+\.\s+(.+?)\s+\|\s+(.+)$")
_RULES = re.compile(r"^Aturan yang dipakai pada draf:\s*(.+)$", re.MULTILINE)


class Nota(NamedTuple):
    image: Path
    note: str
    draft: Path


def load_queue(drafts: Path = DRAFTS, images: Path = IMAGES) -> tuple[str, list[Nota]]:
    """Rules banner and the queue in CATATAN order. The queue must equal the draft files exactly."""
    catatan = (drafts / "CATATAN-VERIFIKASI.md").read_text(encoding="utf-8-sig")
    rules = _RULES.search(catatan)
    section = catatan.split("## Per gambar", 1)[-1].split("\n## ", 1)[0]
    entries = [m.groups() for line in section.splitlines() if (m := _ENTRY.match(line.strip()))]
    if not rules or not entries:
        raise ValueError("CATATAN-VERIFIKASI.md tidak memuat aturan atau bagian 'Per gambar'.")
    folder = images.resolve()
    queue = []
    for name, note in entries:
        image = (folder / name).resolve()
        if image.parent != folder or not image.is_file():
            raise ValueError(f"Gambar di luar folder nota atau tidak ada: {name}")
        queue.append(Nota(image, note, drafts / f"{name}.draft.txt"))
    listed = sorted(nota.draft.name for nota in queue)
    if listed != sorted(path.name for path in drafts.glob("*.draft.txt")) or len(set(listed)) != len(listed):
        raise ValueError("Daftar di CATATAN tidak sama dengan berkas draf.")
    return rules.group(1).strip(), queue


def char_diff(draft: str, tesseract: str) -> list[tuple[str, str]]:
    """Character diff as (op, text): '=' shared, '-' only in the draft, '+' only in Tesseract."""
    segments = []
    for op, a1, a2, b1, b2 in difflib.SequenceMatcher(None, draft, tesseract, autojunk=False).get_opcodes():
        if op == "equal":
            segments.append(("=", draft[a1:a2]))
        if op in ("delete", "replace"):
            segments.append(("-", draft[a1:a2]))
        if op in ("insert", "replace"):
            segments.append(("+", tesseract[b1:b2]))
    return segments


def diff_text(segments: list[tuple[str, str]]) -> str:
    return "".join(text if op == "=" else f"[{op}{text}]" for op, text in segments)


def tesseract_text(image: Path) -> str:
    """Current pipeline output, cached in the eval OCR cache (computed once per image and settings)."""
    try:
        from PIL import Image, ImageOps

        from app.core.config import get_settings
        from app.services.ocr.tesseract import ocr_image
        from scripts.eval.eval_ocr import OcrCache

        settings = get_settings()
        label = (f"app lang={settings.ocr_lang} orientation={settings.ocr_orientation} "
                 f"preprocess={settings.ocr_preprocess}")

        def current(image_bytes: bytes, _label: str) -> str:
            with Image.open(io.BytesIO(image_bytes)) as source:
                return ocr_image(ImageOps.exif_transpose(source).convert("RGB")).text

        return OcrCache().read(image, label, recognizer=current)
    except Exception as exc:  # the aid is optional; labelling still works without Tesseract
        return f"(Tesseract tidak tersedia: {exc.__class__.__name__})"


def _text(path: Path) -> str:
    return path.read_text(encoding="utf-8-sig").replace("\r\n", "\n")


def append_log(log: Path, image: Path, draft: str, final: str) -> dict[str, str]:
    counts = error_counts(final, draft)  # the saved label is the reference, the draft the hypothesis
    row = {
        "image": image.name,
        "saved_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "edited": str(final != draft).lower(),
        "draft_chars": str(len(normalize_whitespace(draft))),
        "final_chars": str(counts["reference_chars"]),
        "draft_to_final_cer": f"{error_rates(counts)['cer'] * 100:.2f}",
    }
    log.parent.mkdir(parents=True, exist_ok=True)
    new = not log.exists()
    with log.open("a", encoding="utf-8", newline="") as output:
        writer = csv.DictWriter(output, fieldnames=LOG_FIELDS)
        if new:
            writer.writeheader()
        writer.writerow(row)
    return row


def make_server(port: int, rules: str, queue: list[Nota], log: Path = LOG,
                ocr: Callable[[Path], str] = tesseract_text) -> ThreadingHTTPServer:
    names = [nota.image.name for nota in queue]

    def verified() -> list[bool]:
        return [bool(read_reference(nota.image).strip()) for nota in queue]

    def next_unverified(after: int) -> int | None:
        done = verified()
        order = list(range(after, len(queue))) + list(range(after))
        return next((index + 1 for index in order if not done[index]), None)

    class Handler(BaseHTTPRequestHandler):
        def _host_ok(self) -> bool:
            # Only this machine's own pages: blocks DNS rebinding and cross-site form posts.
            host = self.headers.get("Host", "")
            port_now = self.server.server_address[1]
            origin = self.headers.get("Origin")
            return (host in (f"127.0.0.1:{port_now}", f"localhost:{port_now}")
                    and (origin is None or origin == f"http://{host}"))

        def _send(self, status: int, body: bytes, content_type: str = "text/html; charset=utf-8",
                  location: str | None = None) -> None:
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("X-Content-Type-Options", "nosniff")
            if location:
                self.send_header("Location", location)
            self.end_headers()
            self.wfile.write(body)

        def _nota(self, path: str) -> int | None:
            match = re.fullmatch(r"/(?:nota|image)/(\d{1,3})", path)
            return int(match.group(1)) if match and 1 <= int(match.group(1)) <= len(queue) else None

        def _page(self, number: int, status: int = 200, *, text: str | None = None, flash: str = "",
                  error: str = "") -> None:
            nota = queue[number - 1]
            draft, label = _text(nota.draft), read_reference(nota.image).replace("\r\n", "\n")
            tesseract = ocr(nota.image)
            skip = f"/nota/{number + 1}" if number < len(queue) else "/"
            page = nota_page(rules=rules, number=number, total=len(queue), name=nota.image.name, note=nota.note,
                             text=text if text is not None else (label if label.strip() else draft),
                             verified=bool(label.strip()), tesseract=tesseract,
                             diff=diff_html(char_diff(draft, tesseract)), skip_href=skip, flash=flash, error=error)
            self._send(status, page.encode())

        def do_GET(self) -> None:
            if not self._host_ok():
                return self._send(403, "Hanya untuk 127.0.0.1.".encode())
            url = urlsplit(self.path)
            saved = parse_qs(url.query).get("saved", [""])[0]
            flash = (f"Label {names[int(saved) - 1]} tersimpan."
                     if saved.isdecimal() and 1 <= int(saved) <= len(queue) else "")
            if url.path == "/":
                done = verified()
                return self._send(200, index_page(rules, names, done, next_unverified(0), flash).encode())
            number = self._nota(url.path)
            if number is None:
                return self._send(404, "Tidak ditemukan.".encode())
            if url.path.startswith("/image/"):
                image = queue[number - 1].image
                return self._send(200, image.read_bytes(), mimetypes.guess_type(image.name)[0] or "image/jpeg")
            return self._page(number, flash=flash)

        def do_POST(self) -> None:
            # Read the body before any reply: answering early makes Windows reset the still-sending client.
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                length = -1
            if not 0 <= length <= MAX_BODY:
                self.close_connection = True
                return self._send(413, "Teks terlalu panjang.".encode())
            body = self.rfile.read(length)
            if not self._host_ok():
                return self._send(403, "Hanya untuk 127.0.0.1.".encode())
            number = self._nota(urlsplit(self.path).path)
            if number is None or not self.path.startswith("/nota/"):
                return self._send(404, "Tidak ditemukan.".encode())
            try:
                form = parse_qs(body.decode("utf-8"), keep_blank_values=True)
            except UnicodeDecodeError:
                return self._send(400, "Permintaan tidak sah.".encode())
            final = form.get("label", [""])[0].replace("\r\n", "\n")  # browsers post CRLF; labeler writes LF
            nota = queue[number - 1]
            if not final.strip():
                return self._page(number, 400, text=final, error="Label kosong tidak bisa disimpan.")
            if read_reference(nota.image).strip() and form.get("confirm") != ["1"]:
                return self._page(number, 409, text=final,
                                  error="Label ini sudah terverifikasi. Centang konfirmasi untuk menimpanya.")
            save_reference(nota.image, final)
            append_log(log, nota.image, _text(nota.draft), final)
            target = next_unverified(number % len(queue))
            location = f"/nota/{target}?saved={number}" if target else f"/?saved={number}"
            self._send(303, b"", location=location)

        def log_message(self, format: str, *args) -> None:  # keep label text out of the console
            sys.stderr.write(f"{self.command} {urlsplit(self.path).path} {args[1] if len(args) > 1 else ''}\n")

    return ThreadingHTTPServer(("127.0.0.1", port), Handler)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verifikasi label OCR nota pilot di browser lokal.")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args(argv)
    rules, queue = load_queue()
    server = make_server(args.port, rules, queue)
    print(f"Buka http://127.0.0.1:{server.server_address[1]}  (hentikan dengan Ctrl+C)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
