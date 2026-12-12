"""Read-only Office previews for owner-authorized blobs."""

import base64
import os
import re
from io import BytesIO
from pathlib import Path
from typing import BinaryIO
from xml.etree.ElementTree import ParseError
from zipfile import BadZipFile, ZipFile
from zlib import error as CompressionError

import mammoth
from lxml import etree, html
from openpyxl.utils.exceptions import InvalidFileException
from PIL import Image

from app.services.files import sniff_content_kind
from app.services.xlsx_preview import render_workbook

MAX_PREVIEW_BYTES = 15 * 1024 * 1024
MAX_EXPANDED_BYTES = 25 * 1024 * 1024
MAX_IMAGE_BYTES = 1024 * 1024
MAX_INLINE_IMAGE_BYTES = 4 * MAX_IMAGE_BYTES
MAX_IMAGE_PIXELS = 16_000_000
CONTENT_TYPES_NS = "{http://schemas.openxmlformats.org/package/2006/content-types}"
PREVIEW_TYPES = {
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml": "xlsx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml": "docx",
}
IMAGE_TYPES = {"png": "image/png", "jpeg": "image/jpeg"}
HTML_TAGS = set(
    "a b blockquote br caption code div em h1 h2 h3 h4 h5 h6 hr i img li ol p pre "
    "s span strong sub sup table tbody td th thead tr u ul".split()
)
FRAGMENT_LINK = re.compile(r"#[\w.:-]+\Z")


class PreviewError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code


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
    return html.tostring(fragment, encoding="unicode", method="html")


def render_document(blob: BinaryIO) -> dict:
    image_bytes = 0
    truncated = False

    def inline_image(image):
        nonlocal image_bytes, truncated
        if image.content_type not in IMAGE_TYPES.values():
            truncated = True
            return {}
        with image.open() as stream:
            data = stream.read(MAX_IMAGE_BYTES + 1)
        media_type = IMAGE_TYPES.get(sniff_content_kind(data))
        if (
            media_type != image.content_type
            or len(data) > MAX_IMAGE_BYTES
            or image_bytes + len(data) > MAX_INLINE_IMAGE_BYTES
        ):
            truncated = True
            return {}
        try:
            with Image.open(BytesIO(data)) as raster:
                if raster.width * raster.height > MAX_IMAGE_PIXELS:
                    truncated = True
                    return {}
        except (OSError, Image.DecompressionBombError):
            truncated = True
            return {}
        image_bytes += len(data)
        encoded = base64.b64encode(data).decode("ascii")
        return {"src": f"data:{media_type};base64,{encoded}"}

    result = mammoth.convert_to_html(
        blob, convert_image=mammoth.images.img_element(inline_image),
        external_file_access=False, include_embedded_style_map=False,
    )
    return {"html": sanitize_document(result.value), "truncated": truncated}


def detect_preview_kind(archive: ZipFile) -> str:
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
    return kind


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
                kind = detect_preview_kind(archive)
                reject_xml_doctypes(archive)
                blob.seek(0)
                content = render_document(blob) if kind == "docx" else render_workbook(blob, archive)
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
