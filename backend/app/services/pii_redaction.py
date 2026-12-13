"""Reversible masking for common OCR identifiers.

Patterns do not detect personal names or guarantee detection of every identifier.
Keep the returned mapping in memory only.
"""

import re
from collections import Counter

_MARKER = re.compile(r"\[\[PII_[^\[\]\r\n]*\]\]", re.IGNORECASE)
_IDENTIFIER = re.compile(
    r"(?P<label>\b(?:NIP(?:PPK|H)?|NIM|NPWP|(?:no\.?[ \t]*)?rek(?:ening)?\.?"
    r"|(?:no\.?[ \t]*)?(?:telp\.?|telepon|hp|ponsel))\b\.?[ \t]*[:=\-]?[ \t]*(?:\r?\n[ \t]*)?)"
    r"(?P<value>\+?[A-Z]{0,4}\d(?:[\d().-]*\d)?(?:[ \t()-]+\d(?:[\d.-]*\d)?)*)"
    r"|(?P<email>[\w.+%-]+@[\w-]+(?:\.[\w-]+)+)"
    r"|(?<!\w)(?P<nip>\d(?:[ .-]?\d){17})(?![ .-]?\d|\w)"
    r"|(?<!\w)(?P<npwp>\d{2}\.\d{3}\.\d{3}\.\d-\d{3}\.\d{3})(?!\w)"
    r"|(?<!\w)(?P<phone>\+62[ -]?\d(?:[ -]?\d){7,11})(?![ -]?\d|\w)",
    re.IGNORECASE,
)
_NUMERIC_TOKEN = re.compile(r"[+\-−]?\d+(?:[.,/:\-]\d+)*")


def redact(text: str) -> tuple[str, dict[str, str]]:
    """Mask recognized values with a unique marker per occurrence."""
    if _MARKER.search(text):
        raise ValueError("Input contains reserved markers")

    mapping: dict[str, str] = {}

    def replace(match: re.Match[str]) -> str:
        value = match["value"] or match[0]
        marker = f"[[PII_{len(mapping) + 1}]]"
        mapping[marker] = value
        return (match["label"] or "") + marker

    return _IDENTIFIER.sub(replace, text), mapping


def restore(text: str, mapping: dict[str, str]) -> str:
    """Require each original marker exactly once before restoring any values."""
    if Counter(_MARKER.findall(text)) != Counter(mapping.keys()):
        raise ValueError("Unexpected or missing redaction markers")
    return _MARKER.sub(lambda match: mapping[match[0]], text)


def numeric_tokens_equal(a: str, b: str) -> bool:
    """Compare numeric tokens in order, including signs and internal separators."""
    return _NUMERIC_TOKEN.findall(a) == _NUMERIC_TOKEN.findall(b)
