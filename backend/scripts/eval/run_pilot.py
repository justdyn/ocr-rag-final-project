"""Jalankan bagian pilot yang sudah memiliki cukup label manual."""
from __future__ import annotations

import argparse
import asyncio
import csv
import os
import random
import sqlite3
import statistics
import sys
from datetime import date
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from scripts.eval import eval_ocr, eval_retrieval
from scripts.eval.labeler import atomic_text, indexed_chunks, query_rows, validate_queries
from scripts.eval.pilot_paths import (
    CORPUS, MIN_LABELS, OCR_FOLDER, OUTPUT, PILOT, QUERIES, pilot_images, read_reference,
)


def bootstrap_interval(rows, statistic) -> str:
    if len(rows) < MIN_LABELS:
        return "n terlalu kecil untuk interval"
    rng = random.Random(42)
    values = [statistic(rng.choices(rows, k=len(rows))) for _ in range(1000)]
    percentiles = statistics.quantiles(values, n=200, method="inclusive")
    lower, upper = percentiles[4], percentiles[194]
    return f"[{lower:.6f}, {upper:.6f}]"


def corpus_size() -> tuple[int, int]:
    from pypdf import PdfReader

    pdfs = eval_retrieval.pdf_files(CORPUS)
    return len(pdfs), sum(len(PdfReader(pdf).pages) for pdf in pdfs)


def heading(title: str, n_images: int, n_queries: int, corpus: tuple[int, int]) -> str:
    metadata = eval_ocr._metadata()
    pdfs, pages = corpus
    ks = ", ".join(map(str, eval_retrieval.K_VALUES))
    cs = ", ".join(map(str, eval_retrieval.RRF_C_VALUES))
    return (
        f"# Uji awal (pilot) {title}\n\n"
        f"- Tanggal: {date.today().isoformat()}\n"
        f"- Tesseract: {metadata['tesseract']}. Bahasa terpasang: {metadata['languages']}.\n"
        "- Bahasa OCR gambar: eng, ind, eng+ind. Bahasa ingest PDF: eng.\n"
        f"- Model embedding: all-MiniLM-L6-v2\n"
        f"- k: {ks}. c RRF: {cs}.\n"
        f"- Korpus retrieval: {pdfs} PDF, {pages} halaman\n"
        f"- Gambar berlabel: {n_images}. Kueri terverifikasi: {n_queries}.\n"
        f"- Commit: {metadata['commit']}. Working tree: {metadata['working_tree']}.\n"
        "- Interval kepercayaan 95%: persentil 2,5 dan 97,5 dari 1.000 resampel *bootstrap*, benih 42.\n\n"
    )


def write_results(output: Path, kind: str, report: str, rows: list[dict]) -> None:
    import io

    csv_text = io.StringIO(newline="")
    writer = csv.DictWriter(csv_text, fieldnames=list(rows[0]))
    writer.writeheader()
    writer.writerows(rows)
    output.mkdir(parents=True, exist_ok=True)
    atomic_text(output / f"hasil-{kind}.csv", csv_text.getvalue())
    atomic_text(output / f"hasil-{kind}.md", report)


def report_ocr(images: list[Path], n_queries: int, output: Path, *, sample_size: int) -> None:
    os.environ["OMP_THREAD_LIMIT"] = str(max(1, (os.cpu_count() or 1) // 2))
    rows, summaries = eval_ocr.evaluate(CORPUS, list(eval_ocr.LANGUAGES),
                                        images=images, cache=eval_ocr.OcrCache())
    n = len(images)
    if any(summary["n_files"] != n for summary in summaries.values()):
        raise ValueError("Label OCR berubah saat evaluasi. Jalankan ulang setelah label stabil.")
    comparisons = eval_ocr.compare_cer(rows)
    report = heading("OCR", n, n_queries, corpus_size())
    population_size = len(eval_ocr.image_files(CORPUS / OCR_FOLDER))
    report += (
        f"Populasi evaluasi OCR: {population_size} gambar nota. "
        f"Sampel pilot: {sample_size} gambar dari tiga tersil jumlah piksel. "
        "Jumlah piksel digunakan sebagai pendekatan mutu citra.\n\n"
    )
    report += (
        "Rasio gabungan membagi total edit dengan jumlah unit acuan. "
        "Perubahan dihitung per gambar terhadap CER bahasa eng.\n\n"
        f"Uji awal (pilot), n = {n} gambar; tidak untuk generalisasi.\n\n"
        + eval_ocr._comparison_table(summaries, comparisons).replace("| Gambar |", "| n gambar |")
        + f"\nUji awal (pilot), n = {n} gambar; tidak untuk generalisasi.\n\n"
        "| Bahasa | n gambar | IK 95% CER gabungan |\n|---|---:|---|\n"
    )
    for lang in eval_ocr.LANGUAGES:
        sample = [row for row in rows if row["lang"] == lang]
        interval = bootstrap_interval(
            sample, lambda subset: sum(row["char_edits"] for row in subset)
            / sum(row["reference_chars"] for row in subset),
        )
        report += f"| {lang} | {n} | {interval} |\n"
    write_results(output, "ocr", report, [{**row, "n_images": n} for row in rows])


def report_retrieval(queries: list[dict], n_images: int, output: Path) -> None:
    eval_retrieval.configure_pilot_runtime()
    scores = asyncio.run(eval_retrieval.evaluate_corpus(PILOT, CORPUS, queries, reuse_only=True))
    n = len(queries)
    pdfs, pages = corpus_size()
    report = heading("temu kembali", n_images, n, (pdfs, pages))
    report += (
        f"Uji awal (pilot), n = {n} kueri pada korpus {pdfs} PDF; tidak untuk generalisasi.\n\n"
        "MRR memakai peringkat relevan pertama dalam seluruh daftar kandidat untuk setiap pengaturan k.\n\n"
        "| Konfigurasi | k | Recall@k [IK 95%] | MRR [IK 95%] | nDCG@k [IK 95%] | n kueri | PDF/halaman |\n"
        "|---|---:|---|---|---|---:|---|\n"
    )
    rows = []
    for (mode, k), values in sorted(scores.items()):
        metrics = []
        for key in ("recall", "mrr", "ndcg"):
            average = statistics.mean(row[key] for row in values)
            interval = bootstrap_interval(values, lambda subset: statistics.mean(row[key] for row in subset))
            metrics.append(f"{average:.6f} {interval}")
        report += f"| {mode} | {k} | " + " | ".join(metrics) + f" | {n} | {pdfs}/{pages} |\n"
        rows.extend({"query_id": f"q{index:02d}", "mode": mode, "k": k, **row,
                     "n_queries": n} for index, row in enumerate(values, 1))
    write_results(output, "retrieval", report, rows)


def run(images: list[Path], queries_path: Path, database: Path, output: Path) -> int:
    labeled = [image for image in images if read_reference(image).strip()]
    marked = sum(isinstance(row, dict) and row.get("verified") is True
                 for _, row in query_rows(queries_path))
    status = 0
    if len(labeled) >= MIN_LABELS:
        print(f"OCR: {len(labeled)} gambar berlabel. Evaluasi dimulai.", flush=True)
        try:
            report_ocr(labeled, marked, output, sample_size=len(images))
        except (OSError, RuntimeError, ValueError) as error:
            print(f"Evaluasi OCR gagal: {error}", file=sys.stderr)
            status = 1
    else:
        print(f"OCR: {len(labeled)} dari minimal {MIN_LABELS} label "
              f"(kurang {MIN_LABELS - len(labeled)}). Hasil lama dipertahankan.")
    if marked >= MIN_LABELS:
        try:
            verified, errors = validate_queries(queries_path, indexed_chunks(database))
            if errors:
                for error in errors:
                    print(error)
                raise ValueError("Perbaiki baris bermasalah dengan alat pelabelan.")
            print(f"Temu kembali: {len(verified)} kueri terverifikasi. Evaluasi dimulai.", flush=True)
            report_retrieval(verified, len(labeled), output)
        except (OSError, RuntimeError, ValueError, sqlite3.Error) as error:
            print(f"Evaluasi temu kembali gagal: {error}", file=sys.stderr)
            status = 1
    else:
        print(f"Temu kembali: {marked} dari minimal {MIN_LABELS} kueri terverifikasi "
              f"(kurang {MIN_LABELS - marked}). Hasil lama dipertahankan.")
    return status


def main() -> int:
    argparse.ArgumentParser(description=__doc__).parse_args()
    return run(pilot_images(), QUERIES, PILOT / "eval.sqlite", OUTPUT)


if __name__ == "__main__":
    raise SystemExit(main())
