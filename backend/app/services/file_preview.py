"""Read-only Office previews for owner-authorized blobs."""

import os
import re
from pathlib import Path
from xml.etree.ElementTree import ParseError
from zipfile import BadZipFile, ZipFile
from zlib import error as CompressionError

from lxml import etree, html
from openpyxl.utils.exceptions import InvalidFileException

from app.services.docx_preview import render_pages
from app.services.files import sniff_content_kind
from app.services.xlsx_preview import render_workbook

MAX_PREVIEW_BYTES = 15 * 1024 * 1024
MAX_EXPANDED_BYTES = 25 * 1024 * 1024
CONTENT_TYPES_NS = "{http://schemas.openxmlformats.org/package/2006/content-types}"
PREVIEW_TYPES = {
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml": "xlsx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml": "docx",
}
HTML_TAGS = set(
    "a b blockquote br caption code col colgroup div em h1 h2 h3 h4 h5 h6 hr i img li ol p pre "
    "s section span strong sub sup table tbody td th thead tr u ul".split()
)
FRAGMENT_LINK = re.compile(r"#[\w.:-]+\Z")

LENGTH = r"(?:0|-?[0-9]+(?:\.[0-9]+)?(?:px|pt))"
MARGIN = rf"(?:auto|{LENGTH})"
BORDER = rf"none|{LENGTH} (?:solid|dashed|dotted|double) #[0-9A-Fa-f]{{6}}"
SIDES = ("top", "right", "bottom", "left")
# The only CSS a preview may carry. Values must match in full, so no function, escape or at-rule gets through.
STYLE_VALUES = {name: re.compile(pattern) for name, pattern in {
    **dict.fromkeys(("width", "min-height", "height", "text-indent", "font-size"), LENGTH),
    "padding": rf"{LENGTH}(?: {LENGTH}){{0,3}}", **{f"padding-{side}": LENGTH for side in SIDES},
    "margin": rf"{MARGIN}(?: {MARGIN}){{0,3}}", **{f"margin-{side}": MARGIN for side in SIDES},
    "border": BORDER, **{f"border-{side}": BORDER for side in SIDES},
    "border-collapse": "collapse|separate", "table-layout": "fixed|auto",
    "text-align": "left|right|center|justify", "vertical-align": "top|middle|bottom|baseline|super|sub",
    "font-family": r"(?:'[\w .-]+'|[A-Za-z][A-Za-z-]*)(?:, ?(?:'[\w .-]+'|[A-Za-z][A-Za-z-]*))*",
    "font-weight": "[1-9]00|normal|bold", "font-style": "normal|italic",
    "text-decoration": "none|underline|line-through|underline line-through",
    "color": "#[0-9A-Fa-f]{6}", "background-color": "#[0-9A-Fa-f]{6}",
    "line-height": rf"[0-9]+(?:\.[0-9]+)?|{LENGTH}", "white-space": "normal|nowrap|pre|pre-wrap",
    "tab-size": rf"[0-9]+|{LENGTH}",
}.items()}


class PreviewError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code


def sanitize_style(style: str) -> str:
    kept = {}
    for declaration in style.split(";"):
        name, _, value = declaration.partition(":")
        name, value = name.strip().lower(), value.strip()
        if name in STYLE_VALUES and STYLE_VALUES[name].fullmatch(value):
            kept[name] = value
    return ";".join(f"{name}:{value}" for name, value in kept.items())


def sanitize_document(markup: str) -> str:
    fragment = html.fragment_fromstring(markup, create_parent="div")
    for node in list(fragment.iterdescendants()):
        if not isinstance(node.tag, str) or node.tag not in HTML_TAGS:
            node.drop_tree()
            continue
        attributes = dict(node.attrib)
        node.attrib.clear()
        if node.tag == "img":
            source = attributes.get("src", "")
            if not source.startswith(("data:image/png;base64,", "data:image/jpeg;base64,")):
                node.drop_tree()
                continue
            node.set("src", source)
            node.set("alt", attributes.get("alt", ""))
            for name in ("width", "height"):
                if re.fullmatch(r"[1-9][0-9]{0,3}", attributes.get(name, "")):
                    node.set(name, attributes[name])
        if node.tag == "a":
            target = attributes.get("href", "")
            if FRAGMENT_LINK.fullmatch(target):
                node.set("href", target)
        if re.fullmatch(r"[\w.:-]+", attributes.get("id", "")):
            node.set("id", attributes["id"])
        if node.tag in {"td", "th"}:
            for name in ("colspan", "rowspan"):
                span = attributes.get(name, "")
                if re.fullmatch(r"[1-9][0-9]{0,2}", span):
                    node.set(name, span)
        if node.tag == "section" and "data-page" in attributes:
            node.set("data-page", "")
        if style := sanitize_style(attributes.get("style", "")):
            node.set("style", style)
    return html.tostring(fragment, encoding="unicode", method="html")


def detect_preview_kind(archive: ZipFile) -> tuple[str, str]:
    names = set(archive.namelist())
    if "[Content_Types].xml" not in names:
        raise PreviewError(415, "File is not an XLSX or DOCX document")
    if sum(info.file_size for info in archive.infolist()) > MAX_EXPANDED_BYTES:
        raise PreviewError(413, "Expanded Office document exceeds the preview limit")
    parser = etree.XMLParser(resolve_entities=False, no_network=True)
    root = etree.fromstring(archive.read("[Content_Types].xml"), parser)
    if root.tag != f"{CONTENT_TYPES_NS}Types":
        raise PreviewError(415, "File is not an XLSX or DOCX document")
    main_parts = [
        (PREVIEW_TYPES[part.get("ContentType")], part.get("PartName", "").lstrip("/"))
        for part in root.findall(f"{CONTENT_TYPES_NS}Override")
        if part.get("ContentType") in PREVIEW_TYPES
    ]
    if len(main_parts) != 1:
        raise PreviewError(415, "File is not an XLSX or DOCX document")
    kind, main_part = main_parts[0]
    if main_part not in names:
        raise PreviewError(422, "Office document is corrupt")
    return kind, main_part


def reject_xml_doctypes(archive: ZipFile) -> None:
    # The Office libraries also stream XML through stdlib parsers.
    for member in archive.infolist():
        if member.is_dir():
            continue
        with archive.open(member) as source:
            prefix = source.read(4096)
            signature = prefix.lstrip(b"\x00\xef\xbb\xbf\xfe\xff \t\r\n")
            if not member.filename.lower().endswith((".xml", ".rels")) and not signature.startswith(b"<"):
                continue
            parser = etree.XMLPullParser(events=("start",), resolve_entities=False, no_network=True)
            while prefix:
                parser.feed(prefix)
                event = next(parser.read_events(), None)
                if event:
                    if event[1].getroottree().docinfo.doctype:
                        raise PreviewError(422, "Office document contains an unsupported XML doctype")
                    break
                prefix = source.read(4096)
            else:
                parser.close()


def preview_file(path: Path, file_id: str, filename: str) -> dict:
    try:
        if path.is_dir():
            raise PreviewError(404, "File not found")
        with path.open("rb") as blob:
            if os.fstat(blob.fileno()).st_size > MAX_PREVIEW_BYTES:
                raise PreviewError(413, "File exceeds the 15 MiB preview limit")
            if sniff_content_kind(blob.read(8)) != "zip":
                raise PreviewError(415, "File is not an XLSX or DOCX document")
            with ZipFile(blob) as archive:
                kind, main_part = detect_preview_kind(archive)
                reject_xml_doctypes(archive)
                if kind == "docx":
                    content = render_pages(archive, main_part)
                    content["html"] = sanitize_document(content["html"])
                else:
                    blob.seek(0)
                    content = render_workbook(blob, archive)
            return {
                "file_id": file_id, "filename": filename, "kind": kind,
                **content,
            }
    except (FileNotFoundError, IsADirectoryError) as exc:
        raise PreviewError(404, "File not found") from exc
    except (
        BadZipFile, CompressionError, etree.LxmlError, ParseError, InvalidFileException,
        AttributeError, TypeError, ValueError, KeyError, IndexError, RuntimeError,
        EOFError, OverflowError,
    ) as exc:
        raise PreviewError(422, "Office document is corrupt") from exc
