"""JSON contract for the Office reviewer."""

from typing import Literal

from pydantic import BaseModel, Field


class PreviewCellBorder(BaseModel):
    t: str | None
    r: str | None
    b: str | None
    l: str | None


class PreviewCell(BaseModel):
    r: int
    c: int
    v: str
    f: str | None
    bold: bool
    italic: bool
    align: str | None
    wrap: bool
    font_size: float | None
    border: PreviewCellBorder
    fill: str | None
    t: Literal["s", "n", "d", "b", "e"] | None = Field(default=None, exclude_if=lambda value: value is None)
    color: str | None = Field(default=None, exclude_if=lambda value: value is None)


class PreviewSheet(BaseModel):
    name: str
    max_row: int
    max_col: int
    col_widths: dict[str, float]
    row_heights: dict[str, float]
    merges: list[str]
    cells: list[PreviewCell]
    default_col_width: float = 8.43
    default_row_height: float = 15
    hidden_cols: list[str] = Field(default_factory=list)
    hidden_rows: list[int] = Field(default_factory=list)


class PreviewImageAnchor(BaseModel):
    sheet: str
    anchor: str
    w: int
    h: int


class WorkbookPreview(BaseModel):
    kind: Literal["xlsx"]
    file_id: str
    filename: str
    sheets: list[PreviewSheet]
    images: list[PreviewImageAnchor]
    truncated: bool


class DocumentPreview(BaseModel):
    kind: Literal["docx"]
    file_id: str
    filename: str
    html: str
    truncated: bool
