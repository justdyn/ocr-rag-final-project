"""Label manual OCR dan kueri pilot lokal."""
from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
from contextlib import closing
from pathlib import Path
from tempfile import NamedTemporaryFile

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from scripts.eval.metrics import normalize_whitespace
from scripts.eval.pilot_paths import CORPUS, PILOT, QUERIES, pilot_images, read_reference, reference_path

MISSING = ("must_contain tidak ditemukan pada teks hasil ingest untuk berkas yang dipilih. "
           "Periksa ejaan atau pilih potongan lain.")


def indexed_chunks(database: Path = PILOT / "eval.sqlite") -> dict[str, list[str]]:
    with closing(sqlite3.connect(f"{database.resolve().as_uri()}?mode=ro", uri=True)) as db:
        rows = db.execute("""
            SELECT file.filename, document_chunk.text FROM file
            JOIN document_chunk ON document_chunk.file_id = file.id
            WHERE file.status = 'ready' AND file.user_id = 'eval-user'
            ORDER BY file.filename, document_chunk.chunk_index
        """)
        chunks: dict[str, list[str]] = {}
        for filename, chunk in rows:
            chunks.setdefault(filename, []).append(normalize_whitespace(chunk))
    return chunks


def evidence_matches(chunks: dict[str, list[str]], file: str, excerpt: str) -> int:
    phrase = normalize_whitespace(excerpt)
    if not phrase or not any(phrase in chunk for chunk in chunks.get(file, [])):
        raise ValueError(MISSING)
    return sum(any(phrase in chunk for chunk in texts)
               for name, texts in chunks.items() if name != file)


def query_rows(path: Path):
    for line_number, line in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
        if line.strip():
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                row = None
            yield line_number, row


def validate_queries(path: Path, chunks: dict[str, list[str]]) -> tuple[list[dict], list[str]]:
    verified, errors = [], []
    seen = set()
    for line, row in query_rows(path):
        try:
            if not isinstance(row, dict) or type(row.get("verified")) is not bool:
                raise ValueError("Gunakan objek JSON dengan verified bernilai true atau false.")
            identifier = row.get("query_id")
            if not isinstance(identifier, str) or not identifier.strip() or identifier in seen:
                raise ValueError("Isi query_id yang unik.")
            seen.add(identifier)
            if not row["verified"]:
                continue
            query, evidence = row.get("query"), row.get("relevant")
            if not isinstance(query, str) or not query.strip() or not isinstance(evidence, list) or not evidence:
                raise ValueError("Isi pertanyaan dan minimal satu bukti.")
            for item in evidence:
                if not isinstance(item, dict) or any(
                    not isinstance(item.get(key), str) for key in ("file", "must_contain")
                ):
                    raise ValueError("Isi file dan must_contain pada setiap bukti.")
                matches = evidence_matches(chunks, item["file"], item["must_contain"])
                if matches and item.get("confirmed_ambiguous") is not True:
                    raise ValueError(f"Potongan juga ditemukan pada {matches} PDF lain. Konfirmasikan di alat pelabelan.")
            verified.append(row)
        except ValueError as error:
            errors.append(f"Baris {line}: {error}")
    return verified, errors


def atomic_text(path: Path, value: str) -> None:
    with NamedTemporaryFile(mode="w", encoding="utf-8", newline="",
                            dir=path.parent, delete=False) as temp:
        temp.write(value)
    Path(temp.name).replace(path)


def save_reference(image: Path, transcription: str) -> None:
    if not transcription.strip():
        raise ValueError("Ketik transkripsi sebelum menyimpan.")
    atomic_text(reference_path(image), transcription)


def reset_transcription(editor) -> None:
    editor.delete("1.0", "end")


def label_images_gui(root, tk, images: list[Path]) -> None:
    from tkinter import messagebox
    from PIL import Image, ImageOps, ImageTk

    index = next((i for i, image in enumerate(images) if not read_reference(image).strip()), 0)
    status = tk.StringVar()
    tk.Label(root, textvariable=status).pack()
    content = tk.Frame(root)
    content.pack(fill="both", expand=True)
    preview = tk.Label(content)
    preview.pack(side="left", fill="both", expand=True)
    editor = tk.Text(content, width=48, height=25, wrap="word")
    editor.pack(side="right", fill="both", expand=True)

    def refresh_status():
        state = "sudah dilabeli" if read_reference(images[index]).strip() else "belum dilabeli"
        status.set(f"Gambar {index + 1}/{len(images)} — {state}")

    def show():
        with Image.open(images[index]) as source:
            display = ImageOps.exif_transpose(source)
            display.thumbnail((root.winfo_screenwidth() // 2, root.winfo_screenheight() * 3 // 4))
            preview.photo = ImageTk.PhotoImage(display)
        preview.configure(image=preview.photo)
        reset_transcription(editor)
        editor.focus_set()
        refresh_status()

    def discard_allowed():
        typed = editor.get("1.0", "end-1c")
        return (not typed.strip() or typed == read_reference(images[index]) or
                messagebox.askyesno("Transkripsi belum disimpan", "Buang teks yang belum disimpan?", parent=root))

    def move(step):
        nonlocal index
        target = index + step
        if 0 <= target < len(images) and discard_allowed():
            index = target
            show()
        return "break"

    def save():
        try:
            save_reference(images[index], editor.get("1.0", "end-1c"))
        except (ValueError, OSError) as error:
            messagebox.showerror("Gagal menyimpan", str(error), parent=root)
        refresh_status()
        return "break"

    toolbar = tk.Frame(root)
    toolbar.pack()
    for label, command in (("Gambar sebelumnya", lambda: move(-1)), ("Simpan", save),
                           ("Gambar berikutnya", lambda: move(1))):
        tk.Button(toolbar, text=label, command=command).pack(side="left")
    root.bind("<Control-s>", lambda event: save())
    root.bind("<Control-Left>", lambda event: move(-1))
    root.bind("<Control-Right>", lambda event: move(1))
    root.protocol("WM_DELETE_WINDOW", lambda: root.destroy() if discard_allowed() else None)
    show()
    root.mainloop()


def label_images_terminal(images: list[Path]) -> None:
    for index, image in enumerate(images, 1):
        if read_reference(image).strip():
            print(f"Gambar {index}/{len(images)} sudah dilabeli.")
            continue
        os.startfile(image)
        print(f"Gambar {index}/{len(images)}. Ketik transkripsi. Akhiri dengan satu titik pada baris tersendiri.")
        lines = list(iter(input, "."))
        transcription = "\n".join(lines)
        if transcription.strip():
            save_reference(image, transcription)
            print("Transkripsi tersimpan.")


def label_queries(path, chunks, ask, choose, confirm, notify):
    rows = [row for _, row in query_rows(path)]
    if any(not isinstance(row, dict) for row in rows):
        raise ValueError("Perbaiki JSONL dengan --validate-queries sebelum menyimpan kueri.")
    if not chunks:
        raise ValueError("Jalankan ingest pilot sebelum melabeli kueri.")
    for index, row in enumerate(rows):
        if row.get("verified") is True:
            continue
        question = ask(f"Ketik pertanyaan petugas untuk {row['query_id']}.")
        if not question or not question.strip():
            return
        evidence = []
        while True:
            filename = choose(sorted(chunks))
            if filename is None:
                return
            excerpt = ask("Ketik atau tempel potongan jawaban pendek dari PDF.")
            if excerpt is None:
                return
            try:
                matches = evidence_matches(chunks, filename, excerpt)
            except ValueError as error:
                notify(str(error))
                continue
            item = {"file": filename, "must_contain": normalize_whitespace(excerpt)}
            if matches:
                if not confirm(f"Potongan ini juga ditemukan pada {matches} PDF lain. Gunakan potongan ini?"):
                    continue
                item["confirmed_ambiguous"] = True
            evidence.append(item)
            if not confirm("Tambahkan bukti lain untuk pertanyaan ini?"):
                break
        rows[index] = {**row, "query": question.strip(), "verified": True, "relevant": evidence}
        atomic_text(path, "".join(json.dumps(item, ensure_ascii=False) + "\n" for item in rows))
        notify(f"Kueri {row['query_id']} tersimpan.")


def terminal_pdf(files):
    for index, filename in enumerate(files, 1):
        print(f"{index}. {filename}")
    while selection := input("Pilih nomor PDF. Tekan Enter untuk batal. ").strip():
        if selection.isdecimal() and 1 <= int(selection) <= len(files):
            return files[int(selection) - 1]
        print("Pilih nomor PDF dari daftar.")
    return None


def gui_pdf(root, tk, files):
    dialog = tk.Toplevel(root)
    dialog.title("Pilih PDF relevan")
    selected = []
    scrollbar = tk.Scrollbar(dialog)
    scrollbar.pack(side="right", fill="y")
    listing = tk.Listbox(dialog, width=95, height=min(16, len(files)), yscrollcommand=scrollbar.set)
    listing.pack(fill="both", expand=True)
    scrollbar.config(command=listing.yview)
    listing.insert("end", *files)

    def choose():
        if listing.curselection():
            selected.append(listing.get(listing.curselection()[0]))
            dialog.destroy()

    tk.Button(dialog, text="Pilih PDF", command=choose).pack()
    dialog.bind("<Return>", lambda event: choose())
    dialog.bind("<Escape>", lambda event: dialog.destroy())
    listing.selection_set(0)
    dialog.grab_set()
    listing.focus_set()
    root.wait_window(dialog)
    return selected[0] if selected else None


def main(argv=None, *, queries=QUERIES, database=PILOT / "eval.sqlite") -> int:
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--mode", choices=("ocr", "query"))
    mode.add_argument("--validate-queries", action="store_true")
    args = parser.parse_args(argv)
    if args.validate_queries:
        rows = list(query_rows(queries))
        chunks = indexed_chunks(database) if any(
            isinstance(row, dict) and row.get("verified") is True for _, row in rows
        ) else {}
        verified, errors = validate_queries(queries, chunks)
        for error in errors:
            print(error)
        print(f"{len(verified)} kueri terverifikasi lolos. {len(errors)} baris bermasalah.")
        return int(bool(errors))

    root = None
    try:
        import tkinter as tk

        try:
            root = tk.Tk()
        except tk.TclError:
            pass
    except ImportError:
        pass
    if args.mode == "ocr":
        images = pilot_images()
        if not images:
            raise ValueError("Daftar gambar pilot kosong.")
        if root is not None:
            root.title("Transkripsi OCR pilot")
            try:
                label_images_gui(root, tk, images)
                return 0
            except ImportError:
                root.destroy()
        label_images_terminal(images)
        return 0

    chunks = indexed_chunks(database)
    pdf_paths = {path.name: path for path in CORPUS.rglob("*") if path.suffix.lower() == ".pdf"}

    def select_pdf(files):
        filename = terminal_pdf(files) if root is None else gui_pdf(root, tk, files)
        if filename is not None:
            if filename not in pdf_paths:
                raise ValueError("PDF sumber berubah. Jalankan ingest pilot kembali.")
            os.startfile(pdf_paths[filename])
        return filename

    if root is None:
        label_queries(queries, chunks, lambda prompt: input(prompt + " "), select_pdf,
                      lambda prompt: input(prompt + " [y/T] ").lower() == "y", print)
    else:
        from tkinter import messagebox, simpledialog

        root.withdraw()
        label_queries(queries, chunks,
                      lambda prompt: simpledialog.askstring("Label kueri", prompt, parent=root),
                      select_pdf,
                      lambda prompt: messagebox.askyesno("Label kueri", prompt, parent=root),
                      lambda message: messagebox.showinfo("Label kueri", message, parent=root))
        root.destroy()
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError, sqlite3.Error) as error:
        raise SystemExit(f"Pelabelan gagal. Periksa berkas pilot dan hasil ingest. {error}") from None
