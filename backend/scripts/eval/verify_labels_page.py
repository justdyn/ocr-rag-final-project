"""HTML for the label verification tool. Pure rendering: no file or network access."""
from __future__ import annotations

from html import escape

CSS = """
:root { color-scheme: light; --ink: #1d1d1b; --muted: #5c5a55; --line: #d6d3cc; --paper: #fbfaf7;
  --del: #fbe3e0; --del-ink: #8a1c12; --ins: #dcefdc; --ins-ink: #1d5a22; --focus: #1f5fbf; }
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.5 system-ui, "Segoe UI", sans-serif; color: var(--ink); background: var(--paper); }
a { color: var(--focus); }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
.rules { position: sticky; top: 0; z-index: 1; margin: 0; padding: 10px 24px; background: #f1eee6;
  border-bottom: 1px solid var(--line); }
main { max-width: 1400px; margin: 0 auto; padding: 20px 24px 48px; }
h1 { font-size: 22px; margin: 0 0 4px; }
h2 { font-size: 17px; margin: 24px 0 6px; }
.note { margin: 0 0 16px; color: var(--muted); }
.flash { padding: 8px 12px; border: 1px solid var(--line); background: #fff; }
.error { border-color: var(--del-ink); color: var(--del-ink); }
.layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px; align-items: start; }
@media (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
.viewer { height: 78vh; overflow: auto; border: 1px solid var(--line); background: #fff; display: grid; place-items: center; }
.viewer img { max-width: 100%; transform-origin: center; }
.tools, .actions { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; align-items: center; }
button, .button { font: inherit; padding: 8px 14px; border: 1px solid var(--ink); background: #fff; color: var(--ink);
  border-radius: 6px; cursor: pointer; text-decoration: none; }
button.primary { background: var(--ink); color: #fff; }
textarea, pre { font: 16px/1.5 ui-monospace, Consolas, "Courier New", monospace; }
textarea { width: 100%; min-height: 26rem; padding: 10px; border: 1px solid var(--muted); border-radius: 6px; }
pre { white-space: pre-wrap; word-break: break-word; margin: 0; padding: 10px; background: #fff; border: 1px solid var(--line); }
.aid { color: var(--muted); margin: 0 0 6px; }
del { background: var(--del); color: var(--del-ink); text-decoration: line-through; }
ins { background: var(--ins); color: var(--ins-ink); text-decoration: underline; }
table { border-collapse: collapse; width: 100%; background: #fff; }
td, th { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line); }
"""

SCRIPT = """
const img = document.getElementById('nota-image'), form = document.getElementById('label-form');
let turn = 0, zoom = 1;
const paint = () => { img.style.transform = `rotate(${turn}deg) scale(${zoom})`; };
document.getElementById('rotate').onclick = () => { turn = (turn + 90) % 360; paint(); };
document.getElementById('zoom-in').onclick = () => { zoom = Math.min(zoom + 0.25, 4); paint(); };
document.getElementById('zoom-out').onclick = () => { zoom = Math.max(zoom - 0.25, 0.5); paint(); };
document.getElementById('label').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); form.requestSubmit(); }
});
"""


def _document(title: str, rules: str, body: str, script: str = "") -> str:
    return (
        f'<!DOCTYPE html><html lang="id"><head><meta charset="utf-8">'
        f'<meta name="viewport" content="width=device-width, initial-scale=1"><title>{escape(title)}</title>'
        f"<style>{CSS}</style></head><body>"
        f'<p class="rules" role="note"><strong>Aturan label:</strong> {escape(rules)}</p>'
        f"<main>{body}</main>{f'<script>{script}</script>' if script else ''}</body></html>"
    )


def diff_html(segments: list[tuple[str, str]]) -> str:
    """Markers stay in the text so the diff reads the same without colour."""
    parts = []
    for op, text in segments:
        if op == "=":
            parts.append(escape(text))
        else:
            tag = "del" if op == "-" else "ins"
            parts.append(f"<{tag}>[{op}{escape(text)}]</{tag}>")
    return "".join(parts)


def index_page(rules: str, names: list[str], verified: list[bool], next_index: int | None, flash: str = "") -> str:
    done = sum(verified)
    rows = "".join(
        f'<tr><td>{number}</td><td><a href="/nota/{number}">{escape(name)}</a></td>'
        f'<td>{"Sudah terverifikasi" if ok else "Belum"}</td></tr>'
        for number, (name, ok) in enumerate(zip(names, verified), 1)
    )
    next_link = (f'<p><a class="button" href="/nota/{next_index}">Buka nota berikutnya yang belum terverifikasi</a></p>'
                 if next_index else "<p>Semua nota sudah terverifikasi.</p>")
    body = (
        f"<h1>Verifikasi label OCR</h1>{_flash(flash)}"
        f"<p><strong>{done} dari {len(names)} terverifikasi (minimal 10)</strong></p>{next_link}"
        f"<table><thead><tr><th>No.</th><th>Nota</th><th>Status</th></tr></thead><tbody>{rows}</tbody></table>"
    )
    return _document("Verifikasi label OCR", rules, body)


def nota_page(*, rules: str, number: int, total: int, name: str, note: str, text: str, verified: bool,
              tesseract: str, diff: str, skip_href: str, flash: str = "", error: str = "") -> str:
    confirm = ('<label><input type="checkbox" name="confirm" value="1" required> '
               "Timpa label yang sudah terverifikasi</label>") if verified else ""
    body = (
        f'<p><a href="/">Daftar nota</a> · Nota {number} dari {total} · '
        f'{"Sudah terverifikasi" if verified else "Belum terverifikasi"}</p>'
        f"<h1>{escape(name)}</h1><p class=\"note\"><strong>Cek:</strong> {escape(note)}</p>"
        f"{_flash(flash)}{_flash(error, error=True)}"
        '<div class="layout"><section aria-label="Gambar nota">'
        '<div class="tools"><button type="button" id="rotate">Putar 90°</button>'
        '<button type="button" id="zoom-in">Perbesar</button><button type="button" id="zoom-out">Perkecil</button></div>'
        f'<div class="viewer"><img id="nota-image" src="/image/{number}" alt="Gambar {escape(name)}"></div></section>'
        f'<section aria-label="Label"><form id="label-form" method="post" action="/nota/{number}">'
        f'<h2><label for="label">Label (teks cetak pada gambar)</label></h2>'
        f'<p class="aid">{"Label tersimpan" if verified else "Draf model, belum label"}. '
        "Perbaiki setiap baris sesuai gambar. Ctrl+Enter untuk menyimpan.</p>"
        f'<textarea id="label" name="label" required autofocus spellcheck="false">\n{escape(text)}</textarea>'  # browsers drop this first newline
        f'<div class="actions"><button class="primary" type="submit">Simpan label</button>'
        f'<a class="button" href="{escape(skip_href)}">Lewati</a>{confirm}</div></form>'
        '<h2>Bantuan: hasil Tesseract, bukan acuan</h2>'
        f"<pre>{escape(tesseract)}</pre>"
        "<h2>Bantuan: beda draf dan Tesseract</h2>"
        '<p class="aid">[-…] hanya ada di draf, [+…] hanya ada di Tesseract. Cek bagian ini pada gambar.</p>'
        f"<pre>{diff}</pre></section></div>"
    )
    return _document(f"Nota {number}: {name}", rules, body, SCRIPT)


def _flash(message: str, *, error: bool = False) -> str:
    if not message:
        return ""
    return f'<p class="flash{" error" if error else ""}" role="{"alert" if error else "status"}">{escape(message)}</p>'
