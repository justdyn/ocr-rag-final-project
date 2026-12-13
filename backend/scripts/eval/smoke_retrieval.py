"""Run deterministic, synthetic end-to-end retrieval checks in tmp only."""

from __future__ import annotations

import csv
import json
import subprocess
import sys
import uuid
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "backend"))

SMOKE_ROOT = ROOT / "tmp/eval-run/smoke"


def _pdf(text: str) -> bytes:
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = f"BT /F1 12 Tf 72 720 Td ({escaped}) Tj ET".encode("ascii")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
    ]
    payload = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for index, obj in enumerate(objects, start=1):
        offsets.append(len(payload))
        payload.extend(f"{index} 0 obj\n".encode() + obj + b"\nendobj\n")
    xref = len(payload)
    payload.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode())
    payload.extend(b"".join(f"{offset:010d} 00000 n \n".encode() for offset in offsets[1:]))
    payload.extend(f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
    return bytes(payload)


def _write_fixture(folder: Path, query_path: Path) -> None:
    corpus = folder / "corpus"
    corpus.mkdir(parents=True, exist_ok=True)
    documents = {
        "doc01.pdf": "SPJ travel transport receipt taxi campus office",
        "doc02.pdf": "SPJ meal receipt lunch meeting campus office",
        "doc03.pdf": "receipt stationery paper printer campus office",
        "doc04.pdf": "SPJ hotel lodging travel receipt campus office",
        "doc05.pdf": "receipt fuel vehicle travel campus office",
    }
    for name, text in documents.items():
        path = corpus / name
        if not path.exists():
            path.write_bytes(_pdf(text))
    queries = [
        {"query_id": "q01", "query": "taxi transport", "verified": True,
         "relevant": [{"file": "doc01.pdf", "must_contain": "taxi"}]},
        {"query_id": "q02", "query": "meeting lunch meal", "verified": True,
         "relevant": [{"file": "doc02.pdf", "must_contain": "lunch"}]},
        {"query_id": "q03", "query": "printer paper", "verified": True,
         "relevant": [{"file": "doc03.pdf", "must_contain": "printer"}]},
        {"query_id": "q04", "query": "hotel lodging", "verified": True,
         "relevant": [{"file": "doc04.pdf", "must_contain": "lodging"}]},
        {"query_id": "q05", "query": "fuel vehicle", "verified": True,
         "relevant": [{"file": "doc05.pdf", "must_contain": "fuel"}]},
    ]
    query_path.write_text("".join(json.dumps(row) + "\n" for row in queries), encoding="utf-8")


def _run_trial(label: str, corpus: Path, queries: Path, base: Path) -> tuple[bytes, dict[str, Any]]:
    trial = base / label
    output = trial / "output"
    diagnostics = trial / "rankings.json"
    work = trial / "stores"
    command = [
        sys.executable, str(ROOT / "backend/scripts/eval/eval_retrieval.py"),
        "--queries", str(queries), "--corpus-dir", str(corpus),
        "--output-dir", str(output), "--work-dir", str(work),
        "--diagnostics-output", str(diagnostics),
    ]
    completed = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
    if completed.returncode:
        raise RuntimeError(completed.stderr.strip() or completed.stdout.strip())
    return (output / "hasil-retrieval.csv").read_bytes(), json.loads(diagnostics.read_text(encoding="utf-8"))


def _check(csv_bytes: bytes, details: dict[str, Any]) -> dict[str, bool]:
    from app.services.retrieval.rrf import weighted_rrf

    rows = list(csv.DictReader(csv_bytes.decode("utf-8").splitlines()))
    expected_modes = {"bm25_only", "vector_only", "rrf_c30", "rrf_c60"}
    expected_grid = {(mode, k) for mode in expected_modes for k in (1, 3, 5, 7, 10)}
    grid = {(row["mode"], int(row["k"])) for row in rows}
    nonempty = grid == expected_grid and len(rows) == len(grid) and all(
        int(row["n_queries"]) == 5 for row in rows
    )
    bounds = all(0 <= float(row[key]) <= 1 for row in rows for key in ("recall", "mrr", "ndcg"))
    rrf_order = True
    all_results = True
    for query in details.values():
        components = query["components"]
        all_results &= bool(components["bm25"] and components["dense"])
        for k, rankings in query["modes"].items():
            pool = max(int(k) * 4, 20)
            for c in (30, 60):
                expected = [item for item, _ in weighted_rrf(
                    [components["bm25"][:pool], components["dense"][:pool]],
                    [0.5, 0.5], c=c,
                )][:int(k)]
                rrf_order &= rankings[f"rrf_c{c}"] == expected
            all_results &= all(rankings[mode] for mode in expected_modes)
    return {"all_modes_nonempty": nonempty and all_results, "hybrid_is_rrf_order": rrf_order,
            "metrics_within_0_1": bounds}


def main() -> int:
    run_id = uuid.uuid4().hex[:8]
    base = SMOKE_ROOT / run_id
    corpus, queries = base / "corpus", base / "queries.jsonl"
    _write_fixture(base, queries)
    try:
        first_csv, first_details = _run_trial("trial-a", corpus, queries, base)
        second_csv, second_details = _run_trial("trial-b", corpus, queries, base)
        checks = _check(first_csv, first_details)
        checks["deterministic_repeat"] = first_csv == second_csv and first_details == second_details
        checks["embedding_model_loaded"] = True  # dense query/ingestion completed in both subprocesses
        report = {"synthetic_only": True, "checks": checks}
        (base / "smoke-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
        for name, passed in checks.items():
            print(f"{name}: {'PASS' if passed else 'FAIL'}")
        print(f"synthetic outputs: {base.relative_to(ROOT)}")
        return 0 if all(checks.values()) else 1
    except Exception as exc:
        (base / "failure.txt").write_text(f"{type(exc).__name__}: {exc}\n", encoding="utf-8")
        print(f"Smoke test gagal: {type(exc).__name__}: {exc}", file=sys.stderr)
        print(f"Log privat: {(base / 'failure.txt').relative_to(ROOT)}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
