import csv
import json
import sys
from pathlib import Path
from unittest.mock import Mock

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.eval import run_pilot
from scripts.eval.pilot_paths import pilot_images, reference_path


def test_pilot_main_counts_only_labels_in_manifest(tmp_path, monkeypatch, capsys):
    nota = tmp_path / "nota"
    nota.mkdir()
    images = [nota / f"{i}.png" for i in range(13)]
    for image in images:
        image.touch()
    for image in [*images[:9], images[12]]:
        reference_path(image).write_text("label", encoding="utf-8")
    manifest = tmp_path / "pilot-images.csv"
    manifest.write_text("filename\n" + "".join(f"nota/{image.name}\n" for image in images[:12]))
    queries = tmp_path / "queries.jsonl"
    queries.touch()
    monkeypatch.setattr(sys, "argv", ["run_pilot"])
    monkeypatch.setattr(run_pilot, "pilot_images", lambda: pilot_images(manifest, tmp_path))
    monkeypatch.setattr(run_pilot, "QUERIES", queries)
    monkeypatch.setattr(run_pilot, "OUTPUT", tmp_path / "reports")
    report = Mock()
    monkeypatch.setattr(run_pilot, "report_ocr", report)
    assert run_pilot.main() == 0
    report.assert_not_called()
    assert "OCR: 9 dari minimal 10 label" in capsys.readouterr().out

    reference_path(images[9]).write_text("label", encoding="utf-8")
    assert run_pilot.main() == 0
    report.assert_called_once_with(images[:10], 0, run_pilot.OUTPUT, sample_size=12)


@pytest.mark.parametrize(("n_images", "n_queries"), [(7, 0), (10, 4), (3, 10), (10, 10)])
def test_run_only_updates_eligible_reports(n_images, n_queries, tmp_path, monkeypatch, capsys):
    output = tmp_path / "reports"
    output.mkdir()
    for kind in ("ocr", "retrieval"):
        (output / f"hasil-{kind}.md").write_text("previous", encoding="utf-8")
    images = [tmp_path / f"{i}.jpg" for i in range(n_images)]
    for image in images:
        reference_path(image).write_text("label", encoding="utf-8")
    queries = tmp_path / "queries.jsonl"
    queries.write_text("".join(json.dumps({
        "query_id": f"q{i:02d}", "query": "Question?", "verified": True,
        "relevant": [{"file": "a.pdf", "must_contain": "answer"}],
    }) + "\n" for i in range(n_queries)), encoding="utf-8")
    ocr = Mock()
    retrieval = Mock()
    monkeypatch.setattr(run_pilot, "report_ocr", ocr)
    monkeypatch.setattr(run_pilot, "report_retrieval", retrieval)
    monkeypatch.setattr(run_pilot, "indexed_chunks", lambda _: {"a.pdf": ["the answer"]})
    assert run_pilot.run(images, queries, tmp_path / "db", output) == 0
    assert ocr.call_count == int(n_images >= 10)
    assert retrieval.call_count == int(n_queries >= 10)
    assert all(path.read_text(encoding="utf-8") == "previous" for path in output.iterdir())
    assert capsys.readouterr().out.count("Hasil lama dipertahankan") == (n_images < 10) + (n_queries < 10)


def test_bootstrap_reports_small_sample_and_constant_interval():
    assert run_pilot.bootstrap_interval([1] * 9, sum) == "n terlalu kecil untuk interval"
    assert run_pilot.bootstrap_interval([1] * 10, sum) == "[10.000000, 10.000000]"


def test_retrieval_report_exports_anonymous_rows_and_intervals(tmp_path, monkeypatch):
    monkeypatch.setattr(run_pilot, "corpus_size", lambda: (33, 669))
    monkeypatch.setattr(run_pilot, "heading", lambda *args: "# Pilot\n\n")
    monkeypatch.setattr(run_pilot.eval_retrieval, "configure_pilot_runtime", Mock())

    async def evaluate(*args, **kwargs):
        assert kwargs["reuse_only"]
        return {("rrf_c30", 5): [{"recall": 0.5, "mrr": 0.5, "ndcg": 0.5}] * 10}

    monkeypatch.setattr(run_pilot.eval_retrieval, "evaluate_corpus", evaluate)
    run_pilot.report_retrieval([{"query_id": "private-id", "query": "private query"}] * 10, 0, tmp_path)
    with (tmp_path / "hasil-retrieval.csv").open(encoding="utf-8", newline="") as source:
        rows = list(csv.DictReader(source))
    assert [row["query_id"] for row in rows] == [f"q{i:02d}" for i in range(1, 11)]
    assert all(row["n_queries"] == "10" for row in rows)
    report = (tmp_path / "hasil-retrieval.md").read_text(encoding="utf-8")
    assert "n = 10 kueri pada korpus 33 PDF" in report
    assert "[0.500000, 0.500000]" in report
    assert "private" not in report
