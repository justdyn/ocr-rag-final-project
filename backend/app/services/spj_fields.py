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
                 "pajak", "ppn", "cash", "tax", "debit", "dp", "sisa", "change")
# "Item(s) : 1 Qty(s) : 7" receipt summaries, including OCR garbles like "ttem(s)" and "Qly(s)".
_SUMMARY_LINE = re.compile(r"(?i)^\W*[il1t]?[il1t]tems?\s*\(s\)|^\W*items?\s*[:.]\s*\d|\bq[tl1]y\s*\(s\)")
# Region words before a bare 5-digit postal code: "Jakarta Selatan 12930" is an address, not a price.
_REGION_WORD = re.compile(r"(?i)\b(?:jakart\w*|selatan|utara|barat|timur|pusat|tengah|kota|kab(?:upaten)?|"
                          r"kec(?:amatan)?|kel(?:urahan)?|desa|prov(?:insi)?|indonesia|kode\s*pos)\b")
_POSTAL_CODE = re.compile(r"\d{5}")
_OCR_SWAP = str.maketrans("0158i", "olsbl")  # 0/o, 1/l/i, 5/s, 8/b as Tesseract confuses them
# Size/modifier lines continue the item above; their numbers are never qty or price.
_CONTINUATION = re.compile(
    r"^\W*(?:ukuran|size|uk\.|warna|ket\b|catatan)"
    r"|^\W*\d+(?:[.,]\d+)?\s*(?:mm|cm|m)?\s*[x×]\s*\d+(?:[.,]\d+)?\s*(?:mm|cm|m)\b"
    r"|^\W*\d+(?:[.,]\d+)?\s*(?:mm|cm|m)\b|^\W*\d+\s*[x×]\s*\d+\s*$",
    re.IGNORECASE,
)


_FUZZY_CONTINUATION = ("ukuran", "warna", "catatan")


def _within_one(a: str, b: str) -> bool:
    """Edit distance <= 1 (one OCR-misread, extra or dropped letter)."""
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        return sum(x != y for x, y in zip(a, b)) <= 1
    short, long_ = sorted((a, b), key=len)
    return any(long_[:i] + long_[i + 1:] == short for i in range(len(long_)))


def _is_footer(line: str) -> bool:
    """First word is a footer word, allowing OCR digit swaps and, for 5+ letter words, edit distance 1."""
    words = re.findall(r"[^\W_]+", line.lower())[:2]
    if not words:
        return False
    head = words[1] if words[0] in ("sub", "grand") and len(words) > 1 else words[0]
    head = head.translate(_OCR_SWAP)
    for word in (w.translate(_OCR_SWAP) for w in _FOOTER_WORDS):
        if head == word or (len(word) >= 5 and _within_one(head, word)):
            return True
    return False


def _is_continuation(line: str) -> bool:
    if _CONTINUATION.search(line):
        return True
    words = re.findall(r"[^\W\d_]+", line.lower())[:1]
    return bool(words) and any(_within_one(words[0], word) for word in _FUZZY_CONTINUATION)


def _price_ok(raw: str) -> bool:
    """Phone, NPWP, NIK and invoice numbers are long plain digit runs, never prices."""
    digits = raw.split(",")[0]
    if digits.isdigit() and ((digits.startswith("0") and len(digits) >= 8) or len(digits) >= 10):
        return False
    return _parse_idr_amount(raw) <= 1_000_000_000


_UNIT = r"(?:pcs|pc|bh|buah|lbr|lembar|rim|pak|pack|box|set|unit|roll|btl|botol|kg|ltr)\.?"
_STRONG_SEPS = ("x", "×", "*", "xx", "x'", "'x", "><")  # lowercased: xX, Xx, XX are OCR garbles of x
_SEP = r"(xx|x'|'x|><|[x×*]|[^\W\d_]|[%+])"  # strong first; any other letter, % or + is weak
# <desc> <qty> [unit] [sep] <price> [<printed total>], anchored at the end so desc may hold A4, 664 or a size.
_QTY_PRICE = re.compile(
    r"^(.*?)\s(\d{1,3})(?!\d)\s*(?:" + _UNIT + r")?\s*" + _SEP + r"?\s*" + _AMOUNT
    + r"(?:\s+" + _AMOUNT + r")?\s*$",
    re.IGNORECASE,
)
_DANGLING_QTY = re.compile(r"\s[1-9]\d{0,2}\s*(?:" + _UNIT + r"\s*" + _SEP + r"?|" + _SEP + r")$", re.IGNORECASE)
_ANY_AMOUNT = re.compile(_AMOUNT)


def _qty_price(line: str) -> tuple[str, int, int, float] | None:
    """(desc, qty, unit_price, confidence) when the line ends in qty × price; the printed total only confirms."""
    match = _QTY_PRICE.match(line)
    if not match:
        return None
    desc, qty_raw, sep, price_raw, total_raw = match.groups()
    if not _price_ok(price_raw):
        return None
    qty, price = int(qty_raw), _parse_idr_amount(price_raw)
    strong = sep is not None and sep.lower() in _STRONG_SEPS
    if qty == 0:
        return None
    if total_raw is not None:
        if qty * price == _parse_idr_amount(total_raw):
            return desc, qty, price, 0.9
        return (desc, qty, price, 0.4) if strong else None  # weak or missing separator needs a matching total
    if not strong:
        return None
    return desc, qty, price, 0.4 if qty >= 100 else 0.8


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


# Document titles and greetings head receipts too, but they are not the shop.
_NOT_VENDOR = re.compile(r"(?i)\b(?:kwitansi|kuitansi|nota|faktur|struk|invoice|receipt|bukti|terima\s*kasih|"
                         r"selamat|surat|spby|pembayaran|pembelian)\b")


def extract_vendor(text: str) -> str | None:
    """Shop name from the receipt header: a top line starting with a shop keyword, else the first
    mostly-letter top-3 line with no amount, label or date ("RAJAWALI DIGITAL", "MR.D.I.Y")."""
    top = [l.strip() for l in text.splitlines() if l.strip()]
    for line in top[:6]:
        if _VENDOR_PREFIX.match(line) and not _ANY_AMOUNT.fullmatch(line):
            return re.sub(r"\s+", " ", line)
    for line in top[:3]:
        letters = len(re.findall(r"[^\W\d_]", line))
        if (letters >= 3 and letters >= 0.6 * len(line.replace(" ", "")) and not _ANY_AMOUNT.search(line)
                and not _META_LABEL.match(line) and not _PARTIAL_DATE.search(line) and not _DATE_WORDS.search(line)
                and not _NOT_VENDOR.search(line) and ":" not in line):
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
        if not stripped or _TOTAL_LINE.match(stripped) or _is_footer(stripped) or _SUMMARY_LINE.search(stripped):
            continue  # totals, payment and change lines are never line items
        if _is_continuation(stripped):
            if lines:
                lines[-1]["desc"] += " " + stripped
            continue
        if _META_LABEL.match(stripped) or _PARTIAL_DATE.search(stripped) or _DATE_NUMERIC.search(stripped) \
                or _DATE_ISO.search(stripped):
            continue  # a day or year beside a date is never a price
        parsed = _qty_price(stripped)
        if parsed:
            desc, qty, unit_price, confidence = parsed
            desc = desc.strip(" \t:-–—") or stripped
        else:
            matches = [m for m in _ANY_AMOUNT.finditer(stripped) if _price_ok(m.group(1))]
            if not matches:
                continue  # no money (or only phone/ID numbers) on this line — not a line item
            if len(matches) == 1 and _POSTAL_CODE.fullmatch(matches[0].group(1)) and _REGION_WORD.search(stripped):
                continue
            last = matches[-1]
            qty, unit_price = 1, _parse_idr_amount(last.group(1))
            desc = re.sub(r"(?i)\s*Rp\s*$", "", stripped[: last.start()]).strip(" \t:-–—") or stripped
            confidence = 0.4 if _DANGLING_QTY.search(desc) else 0.6  # "TINTA 2 k": the qty was left unread
        if not re.search(r"[^\W\d_]{2,}", desc):
            continue  # an item needs a worded description, not "__7" or "(>="
        lines.append(
            {
                "desc": desc,
                "qty": qty,
                "unit_price": unit_price,
                "line_total": qty * unit_price,  # arithmetic is code, not model text
                "chunk_id": None,  # no chunk mapping this slice
                "confidence": confidence,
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
        "confidence": 0.6,
    }
