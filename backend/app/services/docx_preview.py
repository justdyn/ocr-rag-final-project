"""Render a DOCX body as HTML pages that keep the document's own layout."""

import base64
from collections.abc import Iterator
from html import escape
from io import BytesIO
from posixpath import basename, dirname, join, normpath
from typing import NamedTuple
from zipfile import ZipFile

from lxml import etree
from PIL import Image

from app.services.docx_preview_style import (
    A, SIDES, TWIPS_PER_PX, W, Props, Styles, border_css, box, child, css, font_px, hex_color, is_on,
    local, merge_props, number, px, read_props,
)
from app.services.files import sniff_content_kind

MAX_IMAGE_BYTES = 1024 * 1024
MAX_INLINE_IMAGE_BYTES = 4 * MAX_IMAGE_BYTES
MAX_IMAGE_PIXELS = 16_000_000
MAX_HTML_CHARS = 12 * 1024 * 1024
EMU_PER_PX = 9525
IMAGE_TYPES = {"png": "image/png", "jpeg": "image/jpeg"}
CONTENT_TYPES = "{http://schemas.openxmlformats.org/package/2006/content-types}"
RELATIONSHIPS = "{http://schemas.openxmlformats.org/package/2006/relationships}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
WP = "{http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing}"
XML_SPACE = "{http://www.w3.org/XML/1998/namespace}space"
# Elements that only wrap content. Deleted and moved-away text is left out.
WRAPPERS = {
    W + name for name in
    ("sdt", "sdtContent", "ins", "moveTo", "hyperlink", "smartTag", "customXml", "fldSimple")
}
# XML 1.0 text cannot contain a form feed, so it is a safe page-break marker.
PAGE_BREAK = "\f"


class Cell(NamedTuple):
    column: int
    span: int
    node: etree._Element
    props: Props

    @property
    def continues(self) -> bool:
        return "vMerge" in self.props and self.props["vMerge"].get("val") != "restart"


def content(node: etree._Element) -> Iterator[etree._Element]:
    for item in node.iterchildren(tag=etree.Element):
        if item.tag in WRAPPERS:
            yield from content(item)
        else:
            yield item


def parse_xml(data: bytes) -> etree._Element:
    return etree.fromstring(data, etree.XMLParser(resolve_entities=False, no_network=True))


class DocumentRenderer:
    def __init__(self, archive: ZipFile, main_part: str):
        self.archive = archive
        self.folder = dirname(main_part)
        self.names = set(archive.namelist())
        self.root = parse_xml(archive.read(main_part))
        rels = f"{join(self.folder, '_rels', basename(main_part))}.rels"
        self.relations = {} if rels not in self.names else {
            item.get("Id"): item for item in parse_xml(archive.read(rels)).iter(f"{RELATIONSHIPS}Relationship")
        }
        types = parse_xml(archive.read("[Content_Types].xml"))
        self.content_types = {
            item.get("PartName", "").lstrip("/") or item.get("Extension", "").lower(): item.get("ContentType")
            for item in types.iterchildren(f"{CONTENT_TYPES}Override", f"{CONTENT_TYPES}Default")
        }
        self.styles = Styles(self.related_xml("styles"), self.related_xml("theme"))
        numbering = self.related_xml("numbering")
        lists = [] if numbering is None else numbering.findall(f"{W}num")
        abstract = {} if numbering is None else {
            item.get(f"{W}abstractNumId"): {level.get(f"{W}ilvl"): level for level in item.iterfind(f"{W}lvl")}
            for item in numbering.iterfind(f"{W}abstractNum")
        }
        self.lists = {
            item.get(f"{W}numId"): abstract.get(read_props(item).get("abstractNumId", {}).get("val"), {})
            for item in lists
        }
        self.counters: dict[tuple[str, int], int] = {}
        self.image_bytes = self.html_chars = 0
        self.truncated = False
        self.markup: list[str] = []
        self.pages: list[dict] = []

    def part_name(self, relation: etree._Element) -> str:
        return normpath(join("/", self.folder, relation.get("Target", ""))).lstrip("/")

    def related_xml(self, kind: str) -> etree._Element | None:
        for relation in self.relations.values():
            if relation.get("Type", "").endswith(f"/{kind}") and (name := self.part_name(relation)) in self.names:
                return parse_xml(self.archive.read(name))
        return None

    def render(self) -> dict:
        body = child(self.root, "body")
        blocks = []
        for block in content(body):
            blocks.append(block)
            section = child(child(block, "pPr"), "sectPr")
            if section is not None:
                self.section(blocks, section)
                blocks = []
        self.section(blocks, child(body, "sectPr"))
        return {"html": "".join(self.markup), "pages": self.pages, "truncated": self.truncated}

    def section(self, blocks: list[etree._Element], settings: etree._Element | None) -> None:
        props = read_props(settings)
        width = round(number(props, "pgSz", "w", 12240) / TWIPS_PER_PX)
        height = round(number(props, "pgSz", "h", 15840) / TWIPS_PER_PX)
        # A negative top or bottom margin only tells Word not to grow it for the header.
        margin = {side: round(abs(number(props, "pgMar", side, 1440)) / TWIPS_PER_PX) for side in SIDES}
        room = max(1, width - margin["left"] - margin["right"])
        style = css({
            "width": px(width), "min-height": px(height), "padding": box([px(margin[side]) for side in SIDES]),
        })
        sheets = "".join(self.block(block, room, []) for block in blocks).split(PAGE_BREAK)
        for sheet in [sheet for sheet in sheets if sheet] or [""]:
            self.markup.append(f'<section data-page="" style="{style}">{sheet}</section>')
            self.pages.append({
                "width_px": width, "height_px": height, "margin_px": {side[0]: margin[side] for side in SIDES},
            })

    def block(self, node: etree._Element, room: float, table_style: list[etree._Element]) -> str:
        if self.html_chars > MAX_HTML_CHARS:
            self.truncated = True
            return ""
        if node.tag == f"{W}tbl":
            return self.table(node, room)
        if node.tag != f"{W}p":
            return ""
        markup = self.paragraph(node, room, table_style)
        self.html_chars += len(markup)
        return markup

    def paragraph(self, node: etree._Element, room: float, table_style: list[etree._Element]) -> str:
        direct = read_props(child(node, "pPr"))
        chain = self.styles.chain("paragraph", direct.get("pStyle", {}).get("val"))
        inherited = [*table_style, *chain]
        props = merge_props(self.styles.defaults["pPr"], self.styles.props("pPr", inherited))
        run = merge_props(self.styles.defaults["rPr"], self.styles.props("rPr", inherited))
        mark = merge_props(run, read_props(child(child(node, "pPr"), "rPr")))
        marker, list_props = self.list_item(merge_props(props, direct).get("numPr", {}))
        props = merge_props(props, list_props, direct)

        inline = "".join(self.run(item, run, room) for item in content(node) if item.tag == f"{W}r")
        if marker:
            # shortcut: the marker width is estimated, measure real glyphs if list text must line up exactly.
            taken = font_px(mark) * (0.5 * len(marker) + 0.25)
            gap = max(0, number(props, "ind", "hanging") / TWIPS_PER_PX - taken)
            inline = f'<span style="{self.styles.run_css(mark)};padding-right:{px(gap)}">{marker} </span>{inline}'
        style = self.styles.paragraph_css(props, mark)
        if "\t" in inline:
            style["tab-size"] = "48px"
        name = read_props(chain[-1]).get("name", {}).get("val", "").lower() if chain else ""
        tag = "p"
        if name.startswith("heading ") and name[8:] in set("123456"):
            tag, style["font-weight"] = f"h{name[8:]}", "400"
        first, *rest = inline.split(PAGE_BREAK)
        # Word keeps the paragraph mark on the page the break ends.
        parts = [first or "<br>", *(part for part in rest if part)]
        opened = f'<{tag} style="{css(style)}">'
        markup = PAGE_BREAK.join(f"{opened}{part}</{tag}>" for part in parts)
        if rest and len(parts) == 1:
            markup += PAGE_BREAK
        return PAGE_BREAK + markup if is_on(props, "pageBreakBefore") else markup

    def list_item(self, numbering: dict[str, str]) -> tuple[str, Props]:
        list_id, depth = numbering.get("numId", ""), numbering.get("ilvl") or "0"
        level = self.lists.get(list_id, {}).get(depth)
        if level is None:
            return "", {}
        props = read_props(level)
        for key in [key for key in self.counters if key[0] == list_id and key[1] > int(depth)]:
            del self.counters[key]
        start = level.find(f"{W}start")
        key = (list_id, int(depth))
        first = 1 if start is None else int(start.get(f"{W}val", 1))
        self.counters[key] = self.counters.get(key, first - 1) + 1
        style = props.get("numFmt", {}).get("val")
        marker = "•" if style == "bullet" else "" if style == "none" else f"{self.counters[key]}."
        return marker, read_props(child(level, "pPr"))

    def run(self, node: etree._Element, inherited: Props, room: float) -> str:
        direct = read_props(child(node, "rPr"))
        named = self.styles.props("rPr", self.styles.chain("character", direct.get("rStyle", {}).get("val")))
        style = self.styles.run_css(merge_props(inherited, named, direct))
        markup = ""
        for item in content(node):
            match local(item.tag):
                case "t":
                    text = (item.text or "").replace("\n", " ")
                    markup += escape(text if item.get(XML_SPACE) == "preserve" else text.strip())
                case "tab":
                    markup += "\t"
                case "br" if item.get(f"{W}type") == "page":
                    markup += PAGE_BREAK
                case "br" | "cr":
                    markup += "<br>"
                case "noBreakHyphen":
                    markup += "‑"
                case "drawing":
                    markup += self.image(item, room)
                case "pict" | "object" | "AlternateContent":
                    self.truncated = True
        return PAGE_BREAK.join(
            f'<span style="{style}">{part}</span>' if part else "" for part in markup.split(PAGE_BREAK)
        )

    def image(self, node: etree._Element, room: float) -> str:
        blip = next(node.iter(f"{A}blip"), None)
        if blip is None:
            return ""
        source = self.image_source(self.relations.get(blip.get(f"{R}embed")))
        if source is None:
            self.truncated = True
            return ""
        size = ""
        extent = next(node.iter(f"{WP}extent"), None)
        if extent is not None:
            width, height = (float(extent.get(side, 0)) / EMU_PER_PX for side in ("cx", "cy"))
            if width > 0 and height > 0:
                scale = min(1, room / width)
                size = f' width="{max(1, round(width * scale))}" height="{max(1, round(height * scale))}"'
        label = next((item.get("descr", "") for item in node.iter(f"{WP}docPr")), "")
        return f'<img src="{source}" alt="{escape(label)}"{size} style="vertical-align:bottom">'

    def image_source(self, relation: etree._Element | None) -> str | None:
        if relation is None or relation.get("TargetMode") == "External":
            return None
        name = self.part_name(relation)
        if name not in self.names:
            return None
        with self.archive.open(name) as stream:
            data = stream.read(MAX_IMAGE_BYTES + 1)
        media_type = IMAGE_TYPES.get(sniff_content_kind(data))
        declared = self.content_types.get(name) or self.content_types.get(name.rpartition(".")[2].lower())
        if (
            media_type is None or media_type != declared
            or len(data) > MAX_IMAGE_BYTES or self.image_bytes + len(data) > MAX_INLINE_IMAGE_BYTES
        ):
            return None
        try:
            with Image.open(BytesIO(data)) as raster:
                if raster.width * raster.height > MAX_IMAGE_PIXELS:
                    return None
        except (OSError, Image.DecompressionBombError):
            return None
        self.image_bytes += len(data)
        return f"data:{media_type};base64,{base64.b64encode(data).decode('ascii')}"

    def table(self, node: etree._Element, room: float) -> str:
        settings = child(node, "tblPr")
        chain = self.styles.chain("table", read_props(settings).get("tblStyle", {}).get("val"))
        layers = [*(child(style, "tblPr") for style in chain), settings]
        props, borders, margins = (
            merge_props(*(read_props(layer if name is None else child(layer, name)) for layer in layers))
            for name in (None, "tblBorders", "tblCellMar")
        )
        grid = [float(column.get(f"{W}w", 0)) / TWIPS_PER_PX for column in node.iterfind(f"{W}tblGrid/{W}gridCol")]
        preferred = number(props, "tblW", "w")
        width = {
            "dxa": preferred / TWIPS_PER_PX, "pct": room * preferred / 5000,
        }.get(props.get("tblW", {}).get("type", "dxa"), 0) or sum(grid)

        rows = [self.row(row) for row in content(node) if row.tag == f"{W}tr"]
        columns = max([len(grid), *(cell.column + cell.span for _, cells in rows for cell in cells)])
        by_column = [{cell.column: cell for cell in cells} for _, cells in rows]
        markup = []
        for index, (row_props, cells) in enumerate(rows):
            height = number(row_props, "trHeight") / TWIPS_PER_PX
            markup.append(f'<tr style="height:{px(height)}">' if height > 0 else "<tr>")
            if before := int(number(row_props, "gridBefore")):
                markup.append(f'<td colspan="{before}"></td>')
            for cell in cells:
                if cell.continues:
                    continue
                last, end = cell, index + 1
                while "vMerge" in cell.props and end < len(rows):
                    below = by_column[end].get(cell.column)
                    if below is None or not below.continues:
                        break
                    last, end = below, end + 1
                at_edge = {
                    "top": index == 0, "right": cell.column + cell.span >= columns,
                    "bottom": end == len(rows), "left": cell.column == 0,
                }
                strokes = self.cell_borders(cell, last, borders, at_edge)
                spans = f' colspan="{cell.span}"' if cell.span > 1 else ""
                spans += f' rowspan="{end - index}"' if end - index > 1 else ""
                inner = sum(grid[cell.column:cell.column + cell.span]) or room
                markup.append(f"<td{spans}{self.cell(cell, strokes, margins, inner, chain)}</td>")
            markup.append("</tr>")

        style = css({
            "width": px(width) if width > 0 else None, "table-layout": "fixed" if grid else None,
            "border-collapse": "collapse",
            "margin": {"center": "0px auto", "right": "0px 0px 0px auto", "end": "0px 0px 0px auto"}.get(
                props.get("jc", {}).get("val", "")),
        })
        cols = "".join(f'<col style="width:{px(column)}">' for column in grid)
        return f'<table style="{style}"><colgroup>{cols}</colgroup>{"".join(markup)}</table>'

    @staticmethod
    def cell_borders(cell: Cell, last: Cell, table: Props, at_edge: dict[str, bool]) -> dict[str, str]:
        """A vertical merge takes its bottom border from the last cell it covers."""
        own, own_last = (read_props(child(child(item.node, "tcPr"), "tcBorders")) for item in (cell, last))
        return {
            side: border_css(
                (own_last if side == "bottom" else own).get(side)
                or table.get(side if at_edge[side] else "insideH" if side in {"top", "bottom"} else "insideV")
            )
            for side in SIDES
        }

    def cell(
        self, cell: Cell, strokes: dict[str, str], margins: Props, width: float, table_style: list[etree._Element],
    ) -> str:
        margin = merge_props(margins, read_props(child(child(cell.node, "tcPr"), "tcMar")))
        padding = {side: round(number(margin, side, "w") / TWIPS_PER_PX) for side in SIDES}
        same = len(set(strokes.values())) == 1
        style = css({
            **({"border": strokes["top"]} if same else {f"border-{side}": stroke for side, stroke in strokes.items()}),
            "padding": box([px(value) for value in padding.values()]),
            "vertical-align": {"center": "middle", "bottom": "bottom"}.get(
                cell.props.get("vAlign", {}).get("val", ""), "top"),
            "background-color": hex_color(cell.props.get("shd", {}).get("fill")),
        })
        room = max(1, width - padding["left"] - padding["right"])
        blocks = "".join(self.block(item, room, table_style) for item in content(cell.node))
        return f' style="{style}">{blocks.replace(PAGE_BREAK, "")}'

    @staticmethod
    def row(node: etree._Element) -> tuple[Props, list[Cell]]:
        props = read_props(child(node, "trPr"))
        column, cells = int(number(props, "gridBefore")), []
        for item in content(node):
            if item.tag == f"{W}tc":
                cell_props = read_props(child(item, "tcPr"))
                span = max(1, int(number(cell_props, "gridSpan", default=1)))
                cells.append(Cell(column, span, item, cell_props))
                column += span
        return props, cells


def render_pages(archive: ZipFile, main_part: str) -> dict:
    return DocumentRenderer(archive, main_part).render()
