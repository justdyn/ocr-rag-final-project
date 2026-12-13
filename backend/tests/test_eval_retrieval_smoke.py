from __future__ import annotations

import json
import os
from pathlib import Path
import sys
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.eval.eval_retrieval import load_queries


def test_load_queries_counts_only_verified_rows(tmp_path: Path):
    path = tmp_path / "queries.jsonl"
    path.write_text("\n".join(json.dumps(row) for row in [
        {"query_id": "q01", "query": "verified", "verified": True,
         "relevant": [{"file": "a.pdf", "must_contain": "verified"}]},
        {"query_id": "q02", "query": "draft", "verified": False, "relevant": []},
    ]), encoding="utf-8")
    assert [row["query_id"] for row in load_queries(path)] == ["q01"]


def test_bm25_retrieves_synthetic_relevant_chunk():
    from app.services.retrieval.bm25_cache import bm25_rank, build_bm25_entry

    chunks = [
        SimpleNamespace(id="receipt", file_id="file-a", text="taxi transport receipt"),
        SimpleNamespace(id="office", file_id="file-b", text="printer paper supplies"),
        SimpleNamespace(id="hotel", file_id="file-c", text="hotel lodging stay"),
        SimpleNamespace(id="fuel", file_id="file-d", text="fuel vehicle petrol"),
    ]
    entry = build_bm25_entry(chunks)
    assert bm25_rank(entry, "taxi transport", top_n=2)[0] == "receipt"


def _embedding_cached() -> bool:
    model = os.getenv("EMBEDDING_MODEL", "all-MiniLM-L6-v2")
    normalized = model.replace("/", "--")
    roots = [Path(os.getenv("HF_HOME", Path.home() / ".cache/huggingface")) / "hub"]
    return any((root / f"models--sentence-transformers--{normalized}").is_dir() for root in roots)


@pytest.mark.skipif(not _embedding_cached(), reason="model embedding belum tersedia di cache lokal; tes tidak mengunduh model")
def test_embedding_model_loads_from_local_cache():
    from app.services.embeddings import get_embedding_model

    assert get_embedding_model() is not None
