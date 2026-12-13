"""Evaluate BM25, dense, and weighted-RRF rankings against verified JSONL labels."""

from __future__ import annotations

import argparse
import asyncio
import csv
import sqlite3
import json
import importlib
import os
import pkgutil
import subprocess
import uuid
from hashlib import sha256
from time import perf_counter
from collections import Counter, defaultdict
from contextlib import closing
from datetime import date
from pathlib import Path
from typing import Any

from dotenv import dotenv_values
from sqlalchemy import select

ROOT = Path(__file__).resolve().parents[3]
CORPUS = ROOT / ".docs/data-samples/collections"
PILOT = ROOT / "tmp/eval-run/pilot"
K_VALUES = (1, 3, 5, 7, 10)
RRF_C_VALUES = (30, 60)


def pdf_files(folder: Path) -> list[Path]:
    return sorted(
        (path for path in folder.rglob("*") if path.is_file() and path.suffix.lower() == ".pdf"),
        key=lambda path: (path.as_posix().casefold(), path.as_posix()),
    )


def load_queries(path: Path) -> list[dict[str, Any]]:
    """Read verified evaluation rows; unverified template rows do not count."""
    queries = []
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        row = json.loads(line)
        if row.get("verified") is not True:
            continue
        if not row.get("query_id") or not row.get("query") or not row.get("relevant"):
            raise ValueError(f"Baris berlabel {line_number} harus memuat query_id, query, dan relevant")
        for item in row["relevant"]:
            if not item.get("file") or not item.get("must_contain"):
                raise ValueError(f"Bukti relevan pada baris {line_number} tidak lengkap")
        queries.append(row)
    return queries


def _runtime(run_dir: Path) -> tuple[Any, Any, Any, Any, Any, Any]:
    """Configure app services to use isolated SQLite and Chroma stores."""
    import sys

    sys.path.insert(0, str(ROOT / "backend"))
    run_dir = run_dir.resolve()
    if not run_dir.is_relative_to((ROOT / "tmp/eval-run").resolve()):
        raise ValueError("Basis data evaluasi harus berada di tmp/eval-run")
    database = run_dir / "eval.sqlite"
    os.environ.update(
        {
            "DATABASE_URL": f"sqlite+aiosqlite:///{database.as_posix()}",
            "DATA_DIR": str(run_dir / "data"),
            "UPLOAD_DIR": str(run_dir / "uploads"),
            "CHROMA_PERSIST_DIR": str(run_dir / "chroma"),
        }
    )
    from app.core.config import get_settings

    get_settings.cache_clear()
    from app.core.database import Base, AsyncSessionLocal, engine

    if engine.url.database != str(database.as_posix()):
        raise RuntimeError("Proses sudah membuka basis data lain")

    import app.models

    for module in pkgutil.iter_modules(app.models.__path__, "app.models."):
        importlib.import_module(module.name)

    from app.models.document_chunk import DocumentChunk
    from app.models.file import File
    from app.models.knowledge import Knowledge, KnowledgeFile
    from app.models.user import User
    from app.services.chroma_store import query_file_collections
    from app.services.embeddings import embed_texts, get_embedding_model
    from app.services.ingestion import run_ingestion
    from app.services.retrieval.bm25_cache import build_bm25_entry, bm25_rank
    from app.services.retrieval.rrf import weighted_rrf

    return (Base, AsyncSessionLocal, engine, (User, File, Knowledge, KnowledgeFile, DocumentChunk),
            (query_file_collections, embed_texts, get_embedding_model, run_ingestion),
            (build_bm25_entry, bm25_rank, weighted_rrf, get_settings()))


async def evaluate_corpus(run_dir: Path, corpus_dir: Path, queries: list[dict[str, Any]],
                         diagnostics: dict[str, Any] | None = None, *, reuse_only=False) -> dict[tuple[str, int], list[dict[str, float]]]:
    Base, sessions, engine, models, services, retrieval = _runtime(run_dir)
    try:
        file_ids, chunks = await prepare_corpus(run_dir, corpus_dir, (Base, sessions, engine, models, services, retrieval),
                                                reuse_only=reuse_only)
        return score_corpus(file_ids, chunks, queries, services, retrieval, diagnostics)
    finally:
        await engine.dispose()


async def prepare_corpus(run_dir, corpus_dir, runtime, *, limit=None, reuse_only=False):
    from chromadb.errors import NotFoundError
    from pypdf import PdfReader
    from app.services.chroma_store import collection_name_for_file, get_chroma_client

    Base, sessions, engine, models, services, _ = runtime
    User, File, Knowledge, KnowledgeFile, DocumentChunk = models
    _, _, get_embedding_model, ingest = services
    pdfs = pdf_files(corpus_dir)
    if not pdfs or len({pdf.name.casefold() for pdf in pdfs}) != len(pdfs):
        raise ValueError("Korpus harus memuat PDF dengan nama unik")
    get_embedding_model()
    chroma = get_chroma_client()
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
    file_ids = {
        pdf.name: str(uuid.uuid5(uuid.NAMESPACE_URL, pdf.resolve().as_uri())) for pdf in pdfs
    }
    new_files = 0
    report = {}
    workers = max(1, (os.cpu_count() or 1) // 2)
    columns = ["file", "pages", "method", "seconds", "workers", "thread_limit"]
    async with sessions() as db:
        if not reuse_only and await db.get(User, "eval-user") is None:
            db.add(User(id="eval-user", name="Evaluation", email="eval@example.invalid", created_at=1, updated_at=1))
            db.add(Knowledge(id="eval-knowledge", user_id="eval-user", name="Evaluation", created_at=1, updated_at=1))
            await db.commit()
        for index, pdf in enumerate(pdfs, start=1):
            digest = sha256(pdf.read_bytes()).hexdigest()
            file_id = file_ids[pdf.name]
            row = await db.get(File, file_id)
            indexed = row is not None and row.status == "ready" and row.hash == digest
            if indexed:
                try:
                    collection = chroma.get_collection(collection_name_for_file(file_id))
                    indexed = collection.count() == (row.meta or {}).get("chunk_count")
                except NotFoundError:
                    indexed = False
            if not indexed:
                if reuse_only:
                    raise ValueError("Indeks pilot belum lengkap atau PDF berubah. Jalankan ingest pilot.")
                if limit is not None and new_files >= limit:
                    continue
                pages = len(PdfReader(pdf).pages)
                if row is None:
                    row = File(id=file_id, user_id="eval-user", filename=pdf.name, path=str(pdf),
                               status="pending", created_at=1, updated_at=1)
                    db.add(row)
                    db.add(KnowledgeFile(id=file_id, knowledge_id="eval-knowledge", file_id=file_id, created_at=1))
                row.hash = digest
                row.status = "pending"
                row.meta = {"pilot_pages": pages, "pilot_thread_limit": workers}
                await db.commit()
                started = perf_counter()
                print(f"Memproses PDF {index}/{len(pdfs)} ({pages} halaman)", flush=True)
                await ingest(db, file_id)
                await db.refresh(row)
                if row.status != "ready":
                    raise RuntimeError(f"Ingest gagal pada PDF {index} ({(row.meta or {}).get('error', row.status)})")
                row.meta = {**row.meta, "pilot_seconds": round(perf_counter() - started, 3)}
                await db.commit()
                new_files += 1
            meta = row.meta or {}
            report[pdf.name] = [pdf.name, meta.get("pilot_pages", meta.get("page_count", "")),
                                row.extraction_method, meta.get("pilot_seconds", ""),
                                1, meta.get("pilot_thread_limit", workers)]
            if not reuse_only and run_dir == PILOT:
                pending = run_dir / "ingest-log.tmp"
                with pending.open("w", encoding="utf-8", newline="") as output:
                    writer = csv.writer(output)
                    writer.writerow(columns)
                    # Preserve checkpoints from the rest of the corpus during a resumed batch.
                    previous = run_dir / "ingest-log.csv"
                    saved = {}
                    if previous.exists():
                        with previous.open(encoding="utf-8", newline="") as old:
                            saved = {item[0]: item for item in list(csv.reader(old))[1:] if item[0] in file_ids}
                    saved.update(report)
                    writer.writerows(saved[name] for name in file_ids if name in saved)
                pending.replace(previous)
        if not reuse_only and run_dir == PILOT:
            print(f"Ingest siap: {len(report)}/{len(pdfs)} PDF, {sum(int(row[1]) for row in report.values())} halaman", flush=True)
        chunks = list((await db.scalars(
            select(DocumentChunk).where(DocumentChunk.file_id.in_(file_ids.values()))
            .order_by(DocumentChunk.file_id, DocumentChunk.chunk_index)
        )).all())
    return file_ids, chunks


def score_corpus(file_ids, chunks, queries, services, retrieval, diagnostics):
    from scripts.eval.metrics import normalize_whitespace, retrieval_metrics

    query_collections, embed_texts, _, _ = services
    build_bm25_entry, bm25_rank, weighted_rrf, settings = retrieval
    filename_by_file_id = {file_id: filename for filename, file_id in file_ids.items()}
    file_id_by_chroma_id = {chunk.chroma_id: chunk.id for chunk in chunks}
    file_id_by_chunk_id = {chunk.id: chunk.file_id for chunk in chunks}
    chunk_counts = Counter(chunk.file_id for chunk in chunks)
    normalized_chunks = [(chunk, normalize_whitespace(chunk.text)) for chunk in chunks]
    bm25_entry = build_bm25_entry(chunks)
    result_rows: dict[tuple[str, int], list[dict[str, float]]] = defaultdict(list)
    candidate_limit = max(K_VALUES) * 4
    for query_number, query in enumerate(queries, 1):
        query_detail: dict[str, Any] = {"modes": {}}
        bm25_ids = bm25_rank(bm25_entry, query["query"], top_n=candidate_limit) if bm25_entry else []
        query_embedding = embed_texts([query["query"]])[0]
        dense_hits = []
        for document_number, file_id in enumerate(file_ids.values(), 1):
            hits = query_collections(file_ids=[file_id], query_embedding=query_embedding,
                                     n_results=candidate_limit)
            if len(hits) != min(candidate_limit, chunk_counts[file_id]) or any(
                hit["chroma_id"] not in file_id_by_chroma_id for hit in hits
            ):
                raise RuntimeError(f"Indeks Chroma tidak lengkap untuk PDF {document_number}.")
            dense_hits.extend(hits)
        dense_hits.sort(key=lambda hit: hit["distance"])
        dense_ids = [file_id_by_chroma_id[hit["chroma_id"]] for hit in dense_hits[:candidate_limit]]
        relevant_ids = set()
        for evidence in query["relevant"]:
            phrase = normalize_whitespace(evidence["must_contain"])
            matches = {
                chunk.id for chunk, text in normalized_chunks
                if phrase and filename_by_file_id[chunk.file_id] == evidence["file"] and phrase in text
            }
            if not matches:
                raise ValueError(f"Bukti kueri {query_number} tidak cocok dengan korpus yang dipakai.")
            relevant_ids.update(matches)
        for k in K_VALUES:
            pool = max(k * 4, 20)
            rankings = {
                "bm25_only": bm25_ids[:pool],
                "vector_only": dense_ids[:pool],
            }
            for c in RRF_C_VALUES:
                rankings[f"rrf_c{c}"] = [chunk_id for chunk_id, _score in weighted_rrf(
                    [bm25_ids[:pool], dense_ids[:pool]],
                    [settings.bm25_weight, settings.vector_weight], c=c,
                )]
            if diagnostics is not None:
                query_detail["components"] = {
                    "bm25": [file_id_by_chunk_id[item] for item in bm25_ids[:pool]],
                    "dense": [file_id_by_chunk_id[item] for item in dense_ids[:pool]],
                }
                query_detail["modes"][str(k)] = {
                    mode: [file_id_by_chunk_id[item] for item in ranked[:k]]
                    for mode, ranked in rankings.items()
                }
            for mode, ranked in rankings.items():
                result_rows[(mode, k)].append(
                    retrieval_metrics(ranked_ids=ranked, relevant_ids=relevant_ids, k=k)
                )
        if diagnostics is not None:
            diagnostics[query["query_id"]] = query_detail
    return result_rows


def _metadata() -> dict[str, str]:
    try:
        import pytesseract

        tess = str(pytesseract.get_tesseract_version()).splitlines()[0]
        langs = ", ".join(pytesseract.get_languages(config="")) or "tidak tersedia"
    except Exception:
        tess, langs = "tidak tersedia", "tidak tersedia"
    commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT,
                            capture_output=True, text=True).stdout.strip() or "tidak tersedia"
    dirty = bool(subprocess.run(["git", "status", "--porcelain"], cwd=ROOT,
                                capture_output=True, text=True).stdout)
    return {"tesseract": tess, "languages": langs, "commit": commit,
            "embedding": os.getenv("EMBEDDING_MODEL") or dotenv_values(ROOT / "backend/.env").get("EMBEDDING_MODEL") or "all-MiniLM-L6-v2",
            "working_tree": "kotor" if dirty else "bersih"}


def configure_pilot_runtime() -> int:
    workers = max(1, (os.cpu_count() or 1) // 2)
    os.environ.update(
        HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", ANONYMIZED_TELEMETRY="False",
        EMBEDDING_MODEL="all-MiniLM-L6-v2", OMP_THREAD_LIMIT=str(workers),
        OMP_NUM_THREADS=str(workers), MKL_NUM_THREADS=str(workers),
        OPENBLAS_NUM_THREADS=str(workers), RAYON_NUM_THREADS=str(workers),
    )
    return workers


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--queries", type=Path, default=ROOT / "docs/evaluasi/templat-kueri.jsonl")
    parser.add_argument("--corpus-dir", type=Path, default=ROOT / ".docs/data-samples/collections")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "docs/evaluasi")
    parser.add_argument("--work-dir", type=Path, help="direktori sementara terisolasi")
    parser.add_argument("--diagnostics-output", type=Path, help=argparse.SUPPRESS)
    parser.add_argument("--list-corpus", action="store_true")
    parser.add_argument("--ingest-pilot", action="store_true")
    parser.add_argument("--limit", type=int)
    args = parser.parse_args()
    if args.ingest_pilot:
        workers = configure_pilot_runtime()
        if args.limit is not None and args.limit < 1:
            parser.error("--limit harus positif")
        PILOT.mkdir(parents=True, exist_ok=True)
        print(f"Ingest memakai 1 pekerja PDF, batas {workers} utas komputasi.", flush=True)

        async def ingest_pilot():
            runtime = _runtime(PILOT)
            try:
                await prepare_corpus(PILOT, CORPUS, runtime, limit=args.limit)
            finally:
                await runtime[2].dispose()

        with closing(sqlite3.connect(PILOT / "ingest-lock.sqlite", timeout=0)) as lock:
            try:
                lock.execute("BEGIN IMMEDIATE")
            except sqlite3.OperationalError as error:
                raise SystemExit("Ingest pilot sudah berjalan atau direktori pilot terkunci.") from error
            asyncio.run(ingest_pilot())
        return 0
    if args.list_corpus:
        destination = ROOT / "tmp/eval-run/pilot-corpus.csv"
        destination.parent.mkdir(parents=True, exist_ok=True)
        pdfs = pdf_files(args.corpus_dir)
        with destination.open("w", encoding="utf-8", newline="") as output:
            writer = csv.writer(output)
            writer.writerow(["file", "relative_path"])
            writer.writerows((pdf.name, pdf.relative_to(args.corpus_dir).as_posix()) for pdf in pdfs)
        print(f"{len(pdfs)} PDF tersedia; daftar tersimpan di {destination.relative_to(ROOT)}")
        return 0
    queries = load_queries(args.queries)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    rows: list[dict[str, object]] = []
    if queries:
        run_dir = (args.work_dir or (ROOT / "tmp/eval-run" / f"retrieval-{date.today().isoformat()}-{uuid.uuid4().hex[:8]}"))
        run_dir.mkdir(parents=True, exist_ok=False)
        diagnostics: dict[str, Any] = {}
        aggregate = asyncio.run(evaluate_corpus(run_dir, args.corpus_dir, queries, diagnostics))
        if args.diagnostics_output:
            args.diagnostics_output.parent.mkdir(parents=True, exist_ok=True)
            args.diagnostics_output.write_text(json.dumps(diagnostics, sort_keys=True), encoding="utf-8")
        for (mode, k), values in sorted(aggregate.items()):
            rows.append({
                "mode": mode, "k": k,
                **{metric: sum(row[metric] for row in values) / len(values)
                   for metric in ("recall", "mrr", "ndcg")},
                "n_queries": len(values),
            })
    columns = ["mode", "k", "recall", "mrr", "ndcg", "n_queries"]
    with (args.output_dir / "hasil-retrieval.csv").open("w", encoding="utf-8", newline="") as output:
        writer = csv.DictWriter(output, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)
    metadata = _metadata()
    report_lines = [
        "# Hasil evaluasi retrieval", "", f"- Tanggal: {date.today().isoformat()}",
        f"- Tesseract: {metadata['tesseract']}; bahasa aplikasi: eng; "
        f"bahasa terpasang: {metadata['languages']}",
        f"- Model embedding: {metadata['embedding']}",
        f"- k: {', '.join(map(str, K_VALUES))}",
        f"- c RRF: {', '.join(map(str, RRF_C_VALUES))}",
        f"- Kueri terverifikasi: {len(queries)}",
        f"- Commit: {metadata['commit']}", f"- Working tree: {metadata['working_tree']}", "",
    ]
    if not queries:
        report_lines.append(
            "Hasil pada data riil belum tersedia. Kebenaran dasar belum dilabeli "
            "(disarankan minimal 33 kueri, satu untuk setiap PDF)."
        )
    else:
        report_lines.extend(["| Mode | k | Recall@k | MRR | nDCG@k | Kueri |",
                             "|---|---:|---:|---:|---:|---:|"])
        report_lines.extend(
            f"| {row['mode']} | {row['k']} | {row['recall']:.6f} | {row['mrr']:.6f} | {row['ndcg']:.6f} | {row['n_queries']} |"
            for row in rows
        )
    (args.output_dir / "hasil-retrieval.md").write_text("\n".join(report_lines) + "\n", encoding="utf-8")
    print(f"{len(queries)} kueri terverifikasi; hasil di {args.output_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
