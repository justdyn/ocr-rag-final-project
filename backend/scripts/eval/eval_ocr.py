"""Evaluate application Tesseract OCR against adjacent `.gt.txt` references."""

from __future__ import annotations

import argparse
import csv
import inspect
import io
import json
import os
import random
import statistics
import subprocess
import sys
from datetime import date
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from PIL import Image, ImageOps
from dotenv import dotenv_values

from app.services.ocr.tesseract import ocr_image
from scripts.eval.metrics import error_counts, error_rates
from scripts.eval.pilot_paths import IMAGE_SUFFIXES, OCR_FOLDER, WORK, pilot_images

ROOT = Path(__file__).resolve().parents[3]


def image_files(folder: Path) -> list[Path]:
    return sorted(
        (path for path in folder.rglob("*") if path.is_file() and path.suffix.lower() in IMAGE_SUFFIXES),
        key=lambda path: (path.as_posix().casefold(), path.as_posix()),
    )


def write_unlabeled(images: list[Path], data_dir: Path, destination: Path) -> int:
    destination.parent.mkdir(parents=True, exist_ok=True)
    missing = [image for image in images if not (image.parent / f"{image.name}.gt.txt").exists()]
    with destination.open("w", encoding="utf-8", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(["image_id", "filename", "reference_path"])
        for index, image in enumerate(missing, start=1):
            relative = image.relative_to(data_dir)
            writer.writerow([f"img{index:02d}", relative.as_posix(), f"{relative.as_posix()}.gt.txt"])
    return len(missing)


def write_pilot_images(images: list[Path], data_dir: Path, destination: Path, count: int, seed: int) -> None:
    by_resolution = []
    for path in images:
        with Image.open(path) as image:
            by_resolution.append((image.width * image.height, path))
    ranked = sorted(by_resolution, key=lambda item: item[0])
    rng = random.Random(seed)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("w", encoding="utf-8", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(["stratum", "pixels", "filename", "reference_path"])
        for index, stratum in enumerate(("rendah", "sedang", "tinggi")):
            start = index * len(ranked) // 3
            end = (index + 1) * len(ranked) // 3
            quota = (index + 1) * count // 3 - index * count // 3
            for pixels, path in rng.sample(ranked[start:end], quota):
                relative = path.relative_to(data_dir).as_posix()
                writer.writerow([stratum, pixels, relative, f"{relative}.gt.txt"])


def _metadata() -> dict[str, str]:
    try:
        import pytesseract

        version = str(pytesseract.get_tesseract_version()).splitlines()[0]
        languages = ", ".join(pytesseract.get_languages(config="")) or "tidak tersedia"
    except Exception as exc:
        version, languages = f"tidak tersedia ({exc.__class__.__name__})", "tidak tersedia"
    commit = subprocess.run(
        ["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True
    ).stdout.strip() or "tidak tersedia"
    dirty = bool(subprocess.run(
        ["git", "status", "--porcelain"], cwd=ROOT, capture_output=True, text=True
    ).stdout)
    return {"date": date.today().isoformat(), "tesseract": version, "languages": languages,
            "embedding": os.getenv("EMBEDDING_MODEL") or dotenv_values(ROOT / "backend/.env").get("EMBEDDING_MODEL") or "all-MiniLM-L6-v2",
            "commit": commit, "working_tree": "kotor" if dirty else "bersih"}


LANGUAGES = ("eng", "ind", "eng+ind")
CACHE_DIR = WORK / "ocr-cache"


def cache_key(image_bytes: bytes, lang: str, version: str, preprocessing: str) -> str:
    inputs = [sha256(image_bytes).hexdigest(), lang, version, preprocessing]
    return sha256(json.dumps(inputs).encode()).hexdigest()


def recognize(image_bytes: bytes, lang: str) -> str:
    with Image.open(io.BytesIO(image_bytes)) as source:
        return ocr_image_language(ImageOps.exif_transpose(source).convert("RGB"), lang)


class OcrCache:
    def __init__(self, directory: Path = CACHE_DIR):
        import PIL
        import pytesseract

        self.directory = directory
        self.version = str(pytesseract.get_tesseract_version())
        self.preprocessing = "\n".join([
            PIL.__version__, pytesseract.__version__, inspect.getsource(recognize),
            inspect.getsource(ocr_image_language), inspect.getsource(ocr_image),
        ])

    def read(self, image: Path, lang: str) -> str:
        image_bytes = image.read_bytes()
        key = cache_key(image_bytes, lang, self.version, self.preprocessing)
        self.directory.mkdir(parents=True, exist_ok=True)
        target = self.directory / f"{key}.txt"
        try:
            return target.read_text(encoding="utf-8")
        except FileNotFoundError:
            text = recognize(image_bytes, lang)
            with NamedTemporaryFile(mode="w", encoding="utf-8", newline="",
                                    dir=self.directory, delete=False) as temp:
                temp.write(text)
            Path(temp.name).replace(target)
            return text


def parse_languages(value: str) -> list[str]:
    languages = [language.strip() for language in value.split(",") if language.strip()]
    if not languages or any(language not in LANGUAGES for language in languages):
        raise argparse.ArgumentTypeError("bahasa harus berupa eng, ind, atau eng+ind")
    if len(set(languages)) != len(languages):
        raise argparse.ArgumentTypeError("daftar bahasa tidak boleh berulang")
    return languages


def ocr_image_language(image: Image.Image, lang: str) -> str:
    """Use the app provider for its default; mirror its Tesseract path for overrides."""
    if lang == "eng":
        return ocr_image(image).text
    import pytesseract
    from app.services.ocr.receipt import receipt_layout

    pytesseract.image_to_data(image, output_type=pytesseract.Output.DICT, lang=lang)
    text = pytesseract.image_to_string(image, lang=lang) or ""
    if receipt_layout(text):
        try:
            pytesseract.image_to_string(image, config="--psm 6", timeout=15, lang=lang)
        except RuntimeError:
            pass
    return text


def compare_cer(rows: list[dict[str, object]], baseline: str = "eng") -> dict[str, dict[str, int | None]]:
    by_image: dict[str, dict[str, float]] = {}
    for row in rows:
        by_image.setdefault(str(row["image_id"]), {})[str(row["lang"])] = float(row["cer"])
    result: dict[str, dict[str, int | None]] = {
        lang: {"improved": None, "worsened": None, "unchanged": None} for lang in LANGUAGES
    }
    for image in by_image.values():
        base = image.get(baseline)
        if base is None:
            continue
        for lang, value in image.items():
            if lang == baseline:
                continue
            if result[lang]["improved"] is None:
                result[lang] = {"improved": 0, "worsened": 0, "unchanged": 0}
            key = "improved" if value < base else "worsened" if value > base else "unchanged"
            result[lang][key] = int(result[lang][key] or 0) + 1
    return result


def _summary(rows: list[dict[str, object]]) -> dict[str, object]:
    total = {"char_edits": 0, "reference_chars": 0, "word_edits": 0, "reference_words": 0}
    for row in rows:
        for key in total:
            total[key] += int(row[key])
    return {
        "n_files": len(rows),
        "mean_cer": statistics.mean(float(row["cer"]) for row in rows) if rows else None,
        "median_cer": statistics.median(float(row["cer"]) for row in rows) if rows else None,
        "mean_wer": statistics.mean(float(row["wer"]) for row in rows) if rows else None,
        "median_wer": statistics.median(float(row["wer"]) for row in rows) if rows else None,
        **error_rates(total),
    }


def evaluate(folder: Path, languages: list[str] | None = None, *,
             images: list[Path] | None = None, cache: OcrCache | None = None
             ) -> tuple[list[dict[str, object]], dict[str, dict[str, object]]]:
    languages = languages or ["eng"]
    rows: list[dict[str, object]] = []
    for image in image_files(folder) if images is None else images:
        reference_path = image.parent / f"{image.name}.gt.txt"
        if not reference_path.is_file():
            continue
        reference = reference_path.read_text(encoding="utf-8-sig")
        if not reference.strip():
            continue
        image_id = f"img{sum(row['lang'] == languages[0] for row in rows) + 1:02d}"
        for lang in languages:
            recognized = cache.read(image, lang) if cache else recognize(image.read_bytes(), lang)
            counts = error_counts(reference, recognized)
            rows.append({"image_id": image_id, "lang": lang, **counts, **error_rates(counts)})
    return rows, {lang: _summary([row for row in rows if row["lang"] == lang]) for lang in languages}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, default=ROOT / ".docs/data-samples/collections")
    parser.add_argument("--folder", default=OCR_FOLDER, help="subfolder gambar dalam --data-dir")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "docs/evaluasi")
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument("--list-unlabeled", action="store_true")
    selection.add_argument("--pick-pilot", type=int, metavar="N")
    selection.add_argument("--cache-pilot", action="store_true")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--lang", type=parse_languages, default=["eng"],
                        help="daftar bahasa Tesseract dipisahkan koma (eng,ind,eng+ind)")
    args = parser.parse_args()
    data_dir = args.data_dir.resolve()
    population = (data_dir / args.folder).resolve()
    if not population.is_relative_to(data_dir) or not population.is_dir():
        parser.error("--folder harus menunjuk direktori dalam --data-dir")
    manifest = ROOT / "tmp/eval-run/pilot-images.csv"
    if args.cache_pilot:
        os.environ["OMP_THREAD_LIMIT"] = str(max(1, (os.cpu_count() or 1) // 2))
        cache = OcrCache()
        selected = pilot_images(manifest, data_dir, population=args.folder)
        for index, image in enumerate(selected, 1):
            for lang in LANGUAGES:
                cache.read(image, lang)
            print(f"Cache siap untuk gambar {index}/{len(selected)} dalam tiga bahasa.", flush=True)
        return 0
    images = image_files(population)
    if args.pick_pilot is not None:
        if not 1 <= args.pick_pilot <= len(images):
            parser.error("--pick-pilot harus antara 1 dan jumlah gambar")
        write_pilot_images(images, data_dir, manifest, args.pick_pilot, args.seed)
        print(f"{args.pick_pilot} gambar dipilih; daftar tersimpan di {manifest.relative_to(ROOT)}")
        return 0
    if args.list_unlabeled:
        destination = ROOT / "tmp/eval-run/unlabeled.csv"
        count = write_unlabeled(images, data_dir, destination)
        print(f"{count} gambar belum berlabel; daftar tersimpan di {destination.relative_to(ROOT)}")
        return 0

    rows, summaries = evaluate(population, args.lang, images=images, cache=OcrCache())
    args.output_dir.mkdir(parents=True, exist_ok=True)
    columns = ["image_id", "lang", "char_edits", "reference_chars", "cer", "word_edits", "reference_words", "wer"]
    with (args.output_dir / "hasil-ocr.csv").open("w", encoding="utf-8", newline="") as output:
        writer = csv.DictWriter(output, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)
    metadata = _metadata()
    scope = "gambar nota" if population == data_dir / OCR_FOLDER else "gambar dari folder yang dipilih"
    report = args.output_dir / "hasil-ocr.md"
    report.write_text(
        "# Hasil evaluasi OCR\n\n"
        f"- Populasi evaluasi OCR: {len(images)} {scope}.\n"
        f"- Tanggal: {metadata['date']}\n- Tesseract: {metadata['tesseract']}\n"
        f"- Bahasa yang diuji: {', '.join(args.lang)}; terpasang: {metadata['languages']}\n"
        f"- Model embedding: {metadata['embedding']}\n"
        f"- k dan c RRF: tidak berlaku untuk OCR\n- Berkas berlabel per bahasa: {summaries[args.lang[0]]['n_files']}\n"
        f"- Commit: {metadata['commit']}\n- Working tree: {metadata['working_tree']}\n\n"
        + _comparison_table(summaries, compare_cer(rows))
        + ("\nHasil pada data riil belum tersedia. Kebenaran dasar belum dilabeli.\n"
           if not rows else ""),
        encoding="utf-8",
    )
    print(f"{summaries[args.lang[0]]['n_files']} gambar berlabel per bahasa; hasil di {args.output_dir}")
    return 0


def _comparison_table(summaries: dict[str, dict[str, object]], comparisons: dict[str, dict[str, int]]) -> str:
    lines = ["| Bahasa | Gambar | CER rata-rata | CER median | CER gabungan | WER rata-rata | WER median | WER gabungan | Membaik vs eng | Memburuk vs eng | Tetap |",
             "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|"]
    for lang, summary in summaries.items():
        counts = comparisons.get(lang, {})
        values = [summary[name] for name in ("mean_cer", "median_cer", "cer", "mean_wer", "median_wer", "wer")]
        formatted = ["–" if value is None else f"{value:.6f}" for value in values]
        change = ["–" if counts.get(key) is None else str(counts[key])
                  for key in ("improved", "worsened", "unchanged")]
        lines.append(f"| {lang} | {summary['n_files']} | " + " | ".join(formatted + change) + " |")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    sys.exit(main())
