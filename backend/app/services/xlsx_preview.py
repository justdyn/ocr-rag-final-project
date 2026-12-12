"""Read-only cell data and layout metadata for XLSX previews."""

import json
from colorsys import hls_to_rgb, rgb_to_hls
from contextlib import ExitStack, closing
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from math import isfinite
from typing import BinaryIO
from zipfile import ZipFile

from lxml import etree
from openpyxl import load_workbook
from openpyxl.cell.read_only import ReadOnlyCell
from openpyxl.styles.colors import COLOR_INDEX
from openpyxl.utils.cell import (
    coordinate_from_string,
    column_index_from_string,
    get_column_letter,
    range_boundaries,
)
from openpyxl.worksheet.formula import ArrayFormula
from openpyxl.xml.constants import SHEET_MAIN_NS

from app.services.xlsx_preview_format import excel_display

MAX_ROWS = 2000
MAX_COLS = 60
MAX_SHEETS = 20
MAX_CELL_JSON_BYTES = 12 * 1024 * 1024
NS = f"{{{SHEET_MAIN_NS}}}"


def sheet_layout(archive: ZipFile, worksheet_path: str) -> tuple[dict, bool]:
    widths, heights, merges, hidden_cols, hidden_rows = {}, {}, [], [], []
    default_col_width, default_row_height = 8.43, 15
    last_row = last_col = 1
    tags = {f"{NS}{tag}" for tag in ("c", "row", "col", "dimension", "mergeCell", "sheetFormatPr")}
    with archive.open(worksheet_path) as source:
        for _, node in etree.iterparse(source, resolve_entities=False, no_network=True):
            if node.tag in tags:
                match node.tag.removeprefix(NS):
                    case "dimension":
                        _, _, col, row = range_boundaries(node.attrib["ref"])
                        last_row, last_col = max(last_row, row), max(last_col, col)
                    case "sheetFormatPr":
                        default_col_width = float(node.get("defaultColWidth", node.get("baseColWidth", 8.43)))
                        default_row_height = float(node.get("defaultRowHeight", 15))
                    case "c" if reference := node.get("r"):
                        letter, row = coordinate_from_string(reference)
                        last_row = max(last_row, row)
                        last_col = max(last_col, column_index_from_string(letter))
                    case "row" if node.get("r"):
                        row = int(node.attrib["r"])
                        last_row = max(last_row, row)
                        if node.get("ht"):
                            height = float(node.attrib["ht"])
                            if 1 <= row <= MAX_ROWS and isfinite(height):
                                heights[str(row)] = height
                        if node.get("hidden") in {"1", "true"}:
                            if 1 <= row <= MAX_ROWS:
                                hidden_rows.append(row)
                    case "col" if node.get("min") and node.get("max"):
                        start, end = int(node.attrib["min"]), int(node.attrib["max"])
                        last_col = max(last_col, end)
                        if node.get("width"):
                            width = float(node.attrib["width"])
                            if isfinite(width):
                                for col in range(max(start, 1), min(end, MAX_COLS) + 1):
                                    widths[get_column_letter(col)] = width
                        if node.get("hidden") in {"1", "true"}:
                            hidden_cols.extend(get_column_letter(col) for col in range(max(start, 1), min(end, MAX_COLS) + 1))
                    case "mergeCell":
                        start_col, start_row, end_col, end_row = range_boundaries(node.attrib["ref"])
                        last_row, last_col = max(last_row, end_row), max(last_col, end_col)
                        if start_col <= MAX_COLS and start_row <= MAX_ROWS:
                            start = f"{get_column_letter(start_col)}{start_row}"
                            end = f"{get_column_letter(min(end_col, MAX_COLS))}{min(end_row, MAX_ROWS)}"
                            if start != end:
                                merges.append(f"{start}:{end}")
            node.clear()
            while node.getprevious() is not None:
                del node.getparent()[0]

    return {
        "max_row": min(last_row, MAX_ROWS), "max_col": min(last_col, MAX_COLS),
        "col_widths": widths, "row_heights": heights, "merges": merges,
        "default_col_width": default_col_width, "default_row_height": default_row_height,
        "hidden_cols": hidden_cols, "hidden_rows": hidden_rows,
    }, last_row > MAX_ROWS or last_col > MAX_COLS


def theme_colors(theme: bytes | None) -> list[str]:
    if not theme:
        return []
    scheme = etree.fromstring(theme).find(
        ".//{http://schemas.openxmlformats.org/drawingml/2006/main}clrScheme"
    )
    if scheme is None:
        return []
    by_role = {
        entry.tag.split("}")[-1]: entry[0].get("lastClr") or entry[0].get("val", "")
        for entry in scheme if len(entry)
    }
    return [
        by_role.get(role, "") for role in
        ("lt1", "dk1", "lt2", "dk2", "accent1", "accent2", "accent3", "accent4",
         "accent5", "accent6", "hlink", "folHlink")
    ]


def fill_color(cell: ReadOnlyCell, theme: list[str]) -> str | None:
    if cell.fill.patternType != "solid":
        return None
    color = cell.fill.fgColor
    rgb = None
    if color.type == "rgb":
        rgb = color.rgb
    elif color.type == "indexed" and 0 <= color.indexed < len(COLOR_INDEX):
        rgb = COLOR_INDEX[color.indexed]
    elif color.type == "theme" and 0 <= color.theme < len(theme):
        rgb = theme[color.theme]
    if not rgb or len(rgb) not in {6, 8}:
        return None
    # Excel applies tint to HLS luminance, not to individual RGB channels.
    if color.tint:
        channels = [int(rgb[-6:][offset:offset + 2], 16) / 255 for offset in (0, 2, 4)]
        hue, light, saturation = rgb_to_hls(*channels)
        light = light * (1 + color.tint) if color.tint < 0 else light + (1 - light) * color.tint
        rgb = "".join(f"{round(channel * 255):02X}" for channel in hls_to_rgb(hue, light, saturation))
    return f"#{rgb[-6:].upper()}"


def font_color(cell: ReadOnlyCell, theme: list[str]) -> str | None:
    color = cell.font.color
    if not color or color.type == "auto":
        return None
    rgb = color.rgb if color.type == "rgb" else (
        COLOR_INDEX[color.indexed] if color.type == "indexed" and 0 <= color.indexed < len(COLOR_INDEX)
        else theme[color.theme] if color.type == "theme" and 0 <= color.theme < len(theme)
        else None
    )
    if not rgb or len(rgb) not in {6, 8}:
        return None
    if color.tint:
        channels = [int(rgb[-6:][offset:offset + 2], 16) / 255 for offset in (0, 2, 4)]
        hue, light, saturation = rgb_to_hls(*channels)
        light = light * (1 + color.tint) if color.tint < 0 else light + (1 - light) * color.tint
        rgb = "".join(f"{round(channel * 255):02X}" for channel in hls_to_rgb(hue, light, saturation))
    value = rgb[-6:].upper()
    return None if value == "000000" else f"#{value}"


def value_type(value: object, data_type: str) -> str | None:
    if value is None:
        return None
    if data_type == "e":
        return "e"
    if isinstance(value, bool):
        return "b"
    if isinstance(value, (datetime, date, time, timedelta)):
        return "d"
    if isinstance(value, (int, float, Decimal)):
        return "n"
    return "s" if isinstance(value, str) else None


def render_cells(sheet, cached, layout: dict, theme: list[str], budget: int) -> tuple[list[dict], int]:
    limits = {"max_row": layout["max_row"], "max_col": layout["max_col"]}
    cells = []
    with (
        closing(sheet.iter_rows(**limits)) as rows,
        closing(cached.iter_rows(**limits)) as cached_rows,
    ):
        for row, cached_row in zip(rows, cached_rows, strict=True):
            for cell, cached_cell in zip(row, cached_row, strict=True):
                if not isinstance(cell, ReadOnlyCell) or (cell.value is None and not cell.has_style):
                    continue
                cached_value = cached_cell.value
                value, formula = cell.value, None
                if cell.data_type == "f":
                    formula = cell.value.text if isinstance(cell.value, ArrayFormula) else cell.value
                    if not isinstance(formula, str):
                        formula = None
                    value = cached_value
                border = cell.border
                rendered = {
                    "r": cell.row, "c": cell.column,
                    "v": excel_display(value, cell.number_format), "f": formula,
                    "bold": bool(cell.font.bold), "italic": bool(cell.font.italic),
                    "align": cell.alignment.horizontal, "wrap": bool(cell.alignment.wrap_text),
                    "font_size": cell.font.sz,
                    "border": {
                        edge: side.style if side else None
                        for edge, side in zip("trbl", (border.top, border.right, border.bottom, border.left))
                    },
                    "fill": fill_color(cell, theme),
                    "t": value_type(cached_value if cell.data_type == "f" else cell.value, cached_cell.data_type),
                }
                if color := font_color(cell, theme):
                    rendered["color"] = color
                if rendered["t"] is None:
                    rendered.pop("t")
                # Shared strings can expand repeatedly into JSON across many cells.
                budget -= len(json.dumps(rendered, ensure_ascii=False).encode("utf-8")) + 1
                if budget < 0:
                    return cells, 0
                cells.append(rendered)
    return cells, budget


def render_workbook(blob: BinaryIO, archive: ZipFile) -> dict:
    with ExitStack() as stack:
        book = stack.enter_context(closing(load_workbook(blob, read_only=True, keep_links=False)))
        cached = stack.enter_context(closing(load_workbook(
            blob, read_only=True, data_only=True, keep_links=False,
        )))
        worksheets = book.worksheets
        truncated = len(worksheets) > MAX_SHEETS
        theme = theme_colors(book.loaded_theme)
        sheets = []
        budget = MAX_CELL_JSON_BYTES
        for sheet in worksheets[:MAX_SHEETS]:
            # openpyxl's streaming worksheet exposes cells but omits layout properties.
            layout, clipped = sheet_layout(archive, sheet._worksheet_path)
            cells, budget = render_cells(sheet, cached[sheet.title], layout, theme, budget) if budget else ([], 0)
            truncated |= clipped or budget == 0
            sheets.append({
                "name": sheet.title, **layout,
                "cells": cells,
            })
    return {"sheets": sheets, "images": [], "truncated": truncated}
