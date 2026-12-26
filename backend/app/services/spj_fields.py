"""Rules-only SPJ field extraction (FR-07–FR-10). stdlib `re`; no LLM, no Azure."""

from __future__ import annotations

import html
import re
from pathlib import Path
from string import Template
from typing import Any

# ponytail: no negatives/paren amounts yet; IDR thousands "." + decimal "," supported.
_AMOUNT = (
    r"(?:Rp\s?)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)"
)
_TOTAL_LINE = re.compile(r"^(total|jumlah|grand total)\b", re.IGNORECASE)
# Payment/total/tax footer words. "kartu" is left out on purpose: "Kartu nama" is a common item.
_FOOTER_WORDS = ("subtotal", "total", "jumlah", "bayar", "tunai", "kembali", "kembalian", "diskon", "potongan",
                 "pajak", "ppn", "cash", "tax", "debit", "dp", "sisa")
_OCR_SWAP = str.maketrans("0158i", "olsbl")  # 0/o, 1/l/i, 5/s, 8/b as Tesseract confuses them
# Size/modifier lines continue the item above; their numbers are never qty or price.
_CONTINUATION = re.compile(
    r"^\W*(?:ukuran|size|uk\.|warna|ket\b|catatan)"
    r"|^\W*\d+(?:[.,]\d+)?\s*(?:mm|cm|m)?\s*[x×]\s*\d+(?:[.,]\d+)?\s*(?:mm|cm|m)\b"
    r"|^\W*\d+(?:[.,]\d+)?\s*(?:mm|cm|m)\b|^\W*\d+\s*[x×]\s*\d+\s*$",
    re.IGNORECASE,
)


def _is_footer(line: str) -> bool:
    """First word is a footer word, allowing OCR digit swaps and, for 5+ letter words, one misread first letter."""
    words = re.findall(r"[^\W_]+", line.lower())[:2]
    if not words:
        return False
    head = words[1] if words[0] in ("sub", "grand") and len(words) > 1 else words[0]
    head = head.translate(_OCR_SWAP)
    for word in (w.translate(_OCR_SWAP) for w in _FOOTER_WORDS):
        if head == word or (len(word) >= 5 and len(head) == len(word) and head[1:] == word[1:]):
            return True
    return False


_QTY_X_PRICE = re.compile(r"^(\D*?)\s*(\d+)\s*[xX×]\s*" + _AMOUNT, re.IGNORECASE)
_ANY_AMOUNT = re.compile(_AMOUNT)


def _parse_idr_amount(raw: str) -> int:
    """Parse Indonesian IDR token to whole rupiah (sen rounded)."""
    s = raw.strip()
    if "," in s:
        whole, frac = s.rsplit(",", 1)
        whole_digits = whole.replace(".", "")
        frac = (frac + "00")[:2]
        cents = int(whole_digits) * 100 + int(frac)
        return (cents + 50) // 100
    return int(s.replace(".", ""))


def _line_confidence(qty_x_price: bool) -> float:
    return 0.8 if qty_x_price else 0.6


_MONTHS = ("januari", "februari", "maret", "april", "mei", "juni", "juli", "agustus",
           "september", "oktober", "november", "desember")
_MONTH_ALIASES = {  # Indonesian full + 3-letter forms; English variants that differ
    **{m[:3]: i for i, m in enumerate(_MONTHS, 1)}, **{m: i for i, m in enumerate(_MONTHS, 1)},
    "mar": 3, "may": 5, "jun": 6, "jul": 7, "aug": 8, "agu": 8, "agt": 8, "oct": 10, "okt": 10,
    "dec": 12, "des": 12, "pebruari": 2, "nopember": 11,
}
_DATE_NUMERIC = re.compile(r"\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})\b")
_DATE_ISO = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
_DATE_WORDS = re.compile(r"\b(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b")
# Header metadata, never items: labels (Jl. often OCRs as J1./JI.) and dates, including cut ones like "10/12/".
_META_LABEL = re.compile(r"^\W*(?:nomor|no\b|kode|kasir|alamat|telp|tlp|tanggal|tgl|j[l1i]\.)", re.IGNORECASE)
_PARTIAL_DATE = re.compile(r"\b\d{1,2}\s*[/-]\s*\d{1,2}\s*[/-]")
_VENDOR_PREFIX = re.compile(
    r"^(toko|tb|ud|cv|pt|cafe|kafe|apotek|warung|rm|depot|percetakan|fotocopy|foto copy|bakery|"
    r"minimarket|supermarket|swalayan)\b[\s.:]*\S", re.IGNORECASE,
)


def _valid_date(day: int, month: int, year: int) -> str | None:
    from datetime import date

    try:
        date(year, month, day)
    except ValueError:
        return None
    return f"{day} {_MONTHS[month - 1].capitalize()} {year}"


def extract_receipt_date(text: str) -> str | None:
    """First valid receipt date as 'D Bulan YYYY'; None when absent (never a guess).

    shortcut: numeric dates are read day-first (Indonesian); upgrade if US-format notas appear."""
    candidates: list[tuple[int, str | None]] = []
    for m in _DATE_ISO.finditer(text):
        candidates.append((m.start(), _valid_date(int(m[3]), int(m[2]), int(m[1]))))
    for m in _DATE_NUMERIC.finditer(text):
        year = int(m[3]) + (2000 if len(m[3]) == 2 else 0)
        candidates.append((m.start(), _valid_date(int(m[1]), int(m[2]), year)))
    for m in _DATE_WORDS.finditer(text):
        month = _MONTH_ALIASES.get(m[2].lower())
        candidates.append((m.start(), _valid_date(int(m[1]), month, int(m[3])) if month else None))
    return next((value for _, value in sorted(candidates, key=lambda c: c[0]) if value), None)


def extract_vendor(text: str) -> str | None:
    """Shop name from the receipt header: first of the top lines starting with a shop keyword.

    shortcut: keyword-prefixed names only (Toko/UD/CV/PT...); brand-only headers return None."""
    for line in [l.strip() for l in text.splitlines() if l.strip()][:6]:
        if _VENDOR_PREFIX.match(line) and not _ANY_AMOUNT.fullmatch(line):
            return re.sub(r"\s+", " ", line)
    return None


def extract_fields(
    text: str,
    *,
    extraction_method: str,
    file_id: str,
    min_confidence: float,
) -> dict[str, Any]:
    """Extract SPJ line items from raw text with rules only; total is Python sum."""
    lines: list[dict[str, Any]] = []
    for raw_line in text.splitlines():
        stripped = raw_line.strip()
        if not stripped or _TOTAL_LINE.match(stripped) or _is_footer(stripped):
            continue  # totals, payment and change lines are never line items
        if _CONTINUATION.search(stripped):
            if lines:
                lines[-1]["desc"] += " " + stripped
            continue
        if _META_LABEL.match(stripped) or _PARTIAL_DATE.search(stripped) or _DATE_NUMERIC.search(stripped) \
                or _DATE_ISO.search(stripped):
            continue  # a day or year beside a date is never a price
        qty = 1
        qty_x_price = False
        match = _QTY_X_PRICE.match(stripped)
        if match:
            desc, qty_raw, price_raw = match.groups()
            qty, unit_price = int(qty_raw), _parse_idr_amount(price_raw)
            qty_x_price = True
        else:
            matches = list(_ANY_AMOUNT.finditer(stripped))
            if not matches:
                continue  # no money on this line — not a line item
            last = matches[-1]
            unit_price = _parse_idr_amount(last.group(1))
            desc = re.sub(r"(?i)\s*Rp\s*$", "", stripped[: last.start()])
        desc = desc.strip(" \t:-–—") or stripped
        if not re.search(r"[^\W\d_]{2,}", desc):
            continue  # an item needs a worded description, not "__7" or "(>="
        lines.append(
            {
                "desc": desc,
                "qty": qty,
                "unit_price": unit_price,
                "line_total": qty * unit_price,  # arithmetic is code, not model text
                "chunk_id": None,  # no chunk mapping this slice
                "confidence": _line_confidence(qty_x_price),
            }
        )

    confidence = round(sum(l["confidence"] for l in lines) / len(lines), 4) if lines else 0
    return {
        "vendor": extract_vendor(text),
        "date": extract_receipt_date(text),
        "currency": "IDR",
        "lines": lines,
        "document_total_stored": None,
        "document_total_computed": sum(l["line_total"] for l in lines),
        "extraction_method": extraction_method,
        "file_id": file_id,
        "confidence": confidence,
        "below_threshold": confidence < min_confidence,
    }


def with_threshold(fields: dict[str, Any], min_confidence: float) -> dict[str, Any]:
    """Return a new fields dict annotated with mean line confidence and below_threshold.

    Immutable: does not mutate the input dict. Confidence is 0 when no lines.
    Lines without a confidence field (legacy data) default to 1.0 so they don't
    drag down the mean — only newly extracted lines carry explicit scores.
    """
    lines = fields.get("lines") if isinstance(fields.get("lines"), list) else []
    if lines:
        confidence = round(
            sum(float(l.get("confidence", 1.0)) for l in lines) / len(lines), 4
        )
    else:
        confidence = 0
    out = dict(fields)
    out["confidence"] = confidence
    out["below_threshold"] = confidence < min_confidence
    return out


def compute_document_total(fields: dict[str, Any]) -> int:
    """Always sum line totals in Python — never ask an LLM to sum."""
    return sum(line.get("line_total") or 0 for line in fields["lines"] if line.get("included", True))


_STUB_TEMPLATE_PATH = Path(__file__).resolve().parents[1] / "templates" / "spj" / "accountability_stub.html"


def _esc(value: Any) -> str:
    return html.escape(str(value))


def render_accountability_stub(fields: dict[str, Any], document_total: int | None) -> str:
    """Fill the static stub letter with Phase A fields; `document_total` must be the
    recomputed value from `compute_document_total` — stored totals are never rendered."""
    rows = "\n".join(
        "<tr><td>{desc}</td><td>{qty}</td><td>{unit_price}</td><td>{line_total}</td></tr>".format(
            desc=_esc(line.get("desc")),
            qty=_esc(line.get("qty")),
            unit_price=_esc(line.get("unit_price")),
            line_total=_esc(line.get("line_total")),
        )
        for line in fields.get("lines", [])
    )
    return Template(_STUB_TEMPLATE_PATH.read_text(encoding="utf-8")).safe_substitute(
        vendor=_esc(fields.get("vendor") or "(not found)"),
        date=_esc(fields.get("date") or "(not found)"),
        rows=rows,
        document_total=document_total if document_total is not None else "-",
    )


def extract_spby_header(text: str) -> dict:
    # ponytail: next-line labels, widen the patterns when a real text-layer SPBY differs
    import re
    m_date = re.search(r"Tanggal\s*:\s*([0-9]+\s+[A-Za-z]+\s+[0-9]{4})", text)
    date = m_date.group(1) if m_date else None
    m_payee = re.search(r"Kepada\s*\n\s*([\w\s\.]+?)\n", text)
    payee = m_payee.group(1).strip() if m_payee else None
    m_uraian = re.search(r"Untuk Pembayaran\n(.+?)\nKegiatan", text, re.S)
    uraian = m_uraian.group(1).strip() if m_uraian else None
    m_mak = re.search(r"Kegiatan / Output/MAK\n([0-9A-Z\.]+)", text)
    mak = m_mak.group(1).strip() if m_mak else None
    nomor = None
    for line in text.splitlines():
        if line.startswith("Nomor") and ":" in line:
            rest = line.split(":", 1)[1].strip()
            nomor = rest if rest else None
            break
    m_amount = re.search(r"melakukan pembayaran sejumlah\s*([0-9]+)", text)
    amount_idr = int(m_amount.group(1)) if m_amount else None
    return {"date": date, "amount_idr": amount_idr, "uraian": uraian, "payee": payee, "mak": mak, "nomor": nomor}


def spby_header_line(text: str) -> dict[str, Any] | None:
    """Build a draft line from a SPBY header when no item lines are available."""
    header = extract_spby_header(text)
    amount = header["amount_idr"]
    if amount is None:
        return None

    qty = 1
    return {
        "desc": header["uraian"] or header["payee"] or "Pembayaran SPBY",
        "qty": qty,
        "unit_price": amount,
        "line_total": qty * amount,
        "chunk_id": None,
        "confidence": _line_confidence(False),
    }
