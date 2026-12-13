"""Private inputs shared by the pilot commands."""
import csv
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
CORPUS = ROOT / ".docs/data-samples/collections"
OCR_FOLDER = "nota"
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png"}
WORK = ROOT / "tmp/eval-run"
PILOT = WORK / "pilot"
QUERIES = ROOT / ".docs/data-samples/eval/kueri-pilot.jsonl"
IMAGE_LIST = WORK / "pilot-images.csv"
OUTPUT = ROOT / "docs/evaluasi"
MIN_LABELS = 10


def pilot_images(manifest: Path = IMAGE_LIST, folder: Path = CORPUS, *,
                 population: str = OCR_FOLDER) -> list[Path]:
    folder = folder.resolve()
    eligible = (folder / population).resolve()
    if not eligible.is_relative_to(folder):
        raise ValueError("Populasi gambar harus berada dalam direktori koleksi.")
    with manifest.open(encoding="utf-8-sig", newline="") as source:
        images = [(folder / row["filename"]).resolve() for row in csv.DictReader(source)]
    if len(set(images)) != len(images) or any(
        not image.is_relative_to(eligible) or not image.is_file() or
        image.suffix.lower() not in IMAGE_SUFFIXES for image in images
    ):
        raise ValueError("Daftar sampel memuat gambar duplikat atau jalur yang tidak sah.")
    return images


def reference_path(image: Path) -> Path:
    return image.with_name(f"{image.name}.gt.txt")


def read_reference(image: Path) -> str:
    try:
        return reference_path(image).read_text(encoding="utf-8-sig")
    except FileNotFoundError:
        return ""
