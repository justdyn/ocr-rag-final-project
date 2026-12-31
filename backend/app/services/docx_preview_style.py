"""WordprocessingML units, style inheritance and CSS values for DOCX previews."""

import re
from math import isfinite

from lxml import etree

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
TWIPS_PER_PX = 15
SIDES = ("top", "right", "bottom", "left")

# Property element -> its attributes, both by local name.
Props = dict[str, dict[str, str]]

# CSS stack, and the font's own line height: Word's "single" spacing is that height, not 1em.
FONTS = {
    "calibri": ("Calibri,Carlito,sans-serif", 1.22),
    "times new roman": ("'Times New Roman',Tinos,'Liberation Serif',serif", 1.15),
    "arial": ("Arial,Arimo,'Liberation Sans',sans-serif", 1.15),
    "cambria": ("Cambria,Caladea,serif", 1.17),
}
ALIGNMENTS = {"center": "center", "right": "right", "end": "right", "both": "justify", "distribute": "justify"}
BORDER_LINES = {"double": "double", "dotted": "dotted", "dashed": "dashed", "dashSmallGap": "dashed",
                "dotDash": "dashed", "dotDotDash": "dashed"}
# Setting one of these replaces an inherited value of the other.
ALTERNATIVES = {"ind": {"firstLine", "hanging"}, "rFonts": {"ascii", "asciiTheme"}}


def local(name: str) -> str:
    name = name.rpartition("}")[2]
    return {"start": "left", "end": "right"}.get(name, name)


def child(node: etree._Element | None, name: str) -> etree._Element | None:
    return None if node is None else node.find(W + name)


def read_props(node: etree._Element | None) -> Props:
    props = {}
    for item in () if node is None else node.iterchildren(tag=etree.Element):
        attributes = {local(name): value for name, value in item.attrib.items()}
        if item.tag == f"{W}numPr":
            attributes = {local(part.tag): part.get(f"{W}val", "") for part in item.iterchildren(tag=etree.Element)}
        # A bare <w:b/> means "on".
        props[local(item.tag)] = attributes or {"val": "1"}
    return props


def merge_props(*layers: Props) -> Props:
    merged: Props = {}
    for layer in layers:
        for name, attributes in layer.items():
            base = merged.get(name, {})
            either = ALTERNATIVES.get(name, set())
            if either & attributes.keys():
                base = {key: value for key, value in base.items() if key not in either}
            merged[name] = base | attributes
    return merged


def number(props: Props, name: str, attribute: str = "val", default: float = 0) -> float:
    try:
        value = float(props.get(name, {}).get(attribute, default))
    except ValueError:
        return default
    return value if isfinite(value) else default


def is_on(props: Props, name: str) -> bool:
    return name in props and props[name].get("val", "1") not in {"0", "false", "off", "none"}


def px(value: float) -> str:
    return f"{round(value, 2):g}px"


def box(values: list[str]) -> str:
    return values[0] if len(set(values)) == 1 else " ".join(values)


def css(declarations: dict[str, str | None]) -> str:
    return ";".join(f"{name}:{value}" for name, value in declarations.items() if value)


def hex_color(value: str | None) -> str | None:
    return f"#{value.upper()}" if value and re.fullmatch(r"[0-9A-Fa-f]{6}", value) else None


def border_css(side: dict[str, str] | None) -> str:
    if not side or side.get("val", "none") in {"nil", "none"}:
        return "none"
    line = BORDER_LINES.get(side["val"], "solid")
    # w:sz counts eighths of a point, so 6 units are one pixel.
    width = max(3 if line == "double" else 1, round(number({"side": side}, "side", "sz") / 6))
    return f"{width}px {line} {hex_color(side.get('color')) or '#000000'}"


def font_px(run: Props) -> float:
    # w:sz counts half-points.
    return number(run, "sz", default=20) * 2 / 3


class Styles:
    """styles.xml: document defaults, basedOn chains and theme fonts."""

    def __init__(self, root: etree._Element | None, theme: etree._Element | None):
        nodes = [] if root is None else root.findall(f"{W}style")
        self._nodes = {node.get(f"{W}styleId"): node for node in nodes}
        self._fallback = {
            node.get(f"{W}type"): node.get(f"{W}styleId")
            for node in nodes if node.get(f"{W}default") in {"1", "true"}
        }
        defaults = child(root, "docDefaults")
        self.defaults = {
            tag: read_props(child(child(defaults, f"{tag}Default"), tag)) for tag in ("pPr", "rPr")
        }
        self._theme_fonts = {}
        for group in ("major", "minor"):
            latin = None if theme is None else theme.find(f".//{A}{group}Font/{A}latin")
            if latin is not None:
                self._theme_fonts[f"{group}HAnsi"] = self._theme_fonts[f"{group}Ascii"] = latin.get("typeface", "")

    def chain(self, kind: str, style_id: str | None) -> list[etree._Element]:
        """The style and its ancestors, base first."""
        found: dict[str, etree._Element] = {}
        current = style_id if style_id in self._nodes else self._fallback.get(kind)
        while current in self._nodes and current not in found:
            found[current] = self._nodes[current]
            base = child(found[current], "basedOn")
            current = None if base is None else base.get(f"{W}val")
        return list(found.values())[::-1]

    @staticmethod
    def props(tag: str, chain: list[etree._Element]) -> Props:
        return merge_props(*(read_props(child(style, tag)) for style in chain))

    def font(self, run: Props) -> tuple[str, float]:
        fonts = run.get("rFonts", {})
        name = self._theme_fonts.get(fonts.get("asciiTheme", "")) or fonts.get("ascii") or "Times New Roman"
        name = re.sub(r"[^\w .-]", "", name).strip()
        return FONTS.get(name.lower(), (f"'{name}',Calibri,Carlito,sans-serif", 1.2))

    def run_css(self, run: Props) -> str:
        position = {"superscript": "super", "subscript": "sub"}.get(run.get("vertAlign", {}).get("val", ""))
        lines = [
            line for line, on in (
                ("underline", is_on(run, "u")), ("line-through", is_on(run, "strike") or is_on(run, "dstrike")),
            ) if on
        ]
        return css({
            "font-family": self.font(run)[0],
            "font-size": px(font_px(run) * (0.65 if position else 1)),
            "font-weight": "700" if is_on(run, "b") else None,
            "font-style": "italic" if is_on(run, "i") else None,
            "text-decoration": " ".join(lines),
            "color": hex_color(run.get("color", {}).get("val")),
            "vertical-align": position,
        })

    def paragraph_css(self, props: Props, mark: Props) -> dict[str, str | None]:
        """`mark` is the paragraph mark's run formatting, which sizes empty lines."""
        family, natural = self.font(mark)
        size = font_px(mark)
        line, rule = number(props, "spacing", "line", 240), props.get("spacing", {}).get("lineRule", "auto")
        if rule == "auto":
            line_height = f"{line / 240 * natural:.4g}"
        else:
            line_height = px(line / TWIPS_PER_PX if rule == "exact" else max(line / TWIPS_PER_PX, size * natural))
        first_line = number(props, "ind", "firstLine") - number(props, "ind", "hanging")
        margins = [
            number(props, name, attribute) / TWIPS_PER_PX for name, attribute in
            (("spacing", "before"), ("ind", "right"), ("spacing", "after"), ("ind", "left"))
        ]
        return {
            "margin": box([px(margin) for margin in margins]),
            "text-align": ALIGNMENTS.get(props.get("jc", {}).get("val", "")),
            "text-indent": px(first_line / TWIPS_PER_PX) if first_line else None,
            "line-height": line_height, "font-family": family, "font-size": px(size),
        }
