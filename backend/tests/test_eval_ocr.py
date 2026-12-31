from __future__ import annotations

import csv
from collections import Counter

from pathlib import Path
import sys

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.eval.eval_ocr import compare_cer, evaluate, parse_languages
from scripts.eval import eval_ocr


def test_pick_pilot_uses_only_nota_tertiles_and_is_repeatable(tmp_path, monkeypatch):
    corpus = tmp_path / "collections"
    for folder in ("nota", "toko", "barang"):
        (corpus / folder).mkdir(parents=True)
        for size in range(1, 16):
            suffix = (".png", ".jpg", ".jpeg")[size % 3]
            Image.new("RGB", (size, 10)).save(corpus / folder / f"{size:02d}{suffix}")
    (corpus / "nota" / "synthetic.pdf").touch()
    monkeypatch.setattr(eval_ocr, "ROOT", tmp_path)
    monkeypatch.setattr(sys, "argv", [
        "eval_ocr", "--data-dir", str(corpus), "--pick-pilot", "12", "--seed", "42",
    ])
    manifest = tmp_path / "tmp/eval-run/pilot-images.csv"
    assert eval_ocr.main() == 0
    first = manifest.read_bytes()
    assert eval_ocr.main() == 0
    assert manifest.read_bytes() == first
    rows = list(csv.DictReader(first.decode().splitlines()))
    assert Counter(row["stratum"] for row in rows) == {"rendah": 4, "sedang": 4, "tinggi": 4}
    ranges = {"rendah": range(10, 51), "sedang": range(60, 101), "tinggi": range(110, 151)}
    for row in rows:
        assert Path(row["filename"]).parts[0] == "nota"
        assert Path(row["filename"]).suffix in {".png", ".jpg", ".jpeg"}
        assert int(row["pixels"]) in ranges[row["stratum"]]


def test_parse_language_list():
    assert parse_languages("eng, ind,eng+ind") == ["eng", "ind", "eng+ind"]


def test_evaluate_forwards_each_language_to_ocr(monkeypatch, tmp_path: Path):
    image_path = tmp_path / "receipt.png"
    Image.new("RGB", (2, 2), "white").save(image_path)
    (tmp_path / "receipt.png.gt.txt").write_text("amount 150", encoding="utf-8")
    seen: list[str] = []

    def fake_ocr(_image, lang):
        seen.append(lang)
        return "amount 150"

    monkeypatch.setattr("scripts.eval.eval_ocr.ocr_image_language", fake_ocr)
    rows, summaries = evaluate(tmp_path, ["eng", "ind", "eng+ind"])
    assert seen == ["eng", "ind", "eng+ind"]
    assert len(rows) == 3
    assert all(summary["n_files"] == 1 for summary in summaries.values())


def test_compare_cer_counts_hand_calculated_changes():
    rows = [
        {"image_id": "img01", "lang": "eng", "cer": 0.2},
        {"image_id": "img01", "lang": "ind", "cer": 0.1},
        {"image_id": "img01", "lang": "eng+ind", "cer": 0.2},
        {"image_id": "img02", "lang": "eng", "cer": 0.1},
        {"image_id": "img02", "lang": "ind", "cer": 0.3},
        {"image_id": "img02", "lang": "eng+ind", "cer": 0.05},
    ]
    compared = compare_cer(rows)
    assert compared["ind"] == {"improved": 1, "worsened": 1, "unchanged": 0}
    assert compared["eng+ind"] == {"improved": 1, "worsened": 0, "unchanged": 1}


def _labelled_corpus(tmp_path: Path, labels: int, drafts: int = 0) -> Path:
    corpus = tmp_path / "collections"
    (corpus / "nota").mkdir(parents=True)
    for index in range(labels + drafts):
        image = corpus / "nota" / f"n{index:02d}.png"
        Image.new("RGB", (4, 4), "white").save(image)
        suffix = ".gt.txt" if index < labels else ".draft.txt"
        (image.parent / f"{image.name}{suffix}").write_text("TOTAL 45.500", encoding="utf-8")
    return corpus


def test_ablation_refuses_below_ten_verified_labels(tmp_path, monkeypatch, capsys):
    corpus = _labelled_corpus(tmp_path, labels=9, drafts=5)
    monkeypatch.setattr(eval_ocr, "ocr_image", lambda *_a, **_k: (_ for _ in ()).throw(AssertionError("ran OCR")))
    monkeypatch.setattr(sys, "argv", ["eval_ocr", "--data-dir", str(corpus), "--output-dir", str(tmp_path / "out"),
                                      "--variant", "baseline", "kf03", "kf03_kf12"])
    assert eval_ocr.main() == 2
    assert "baru ada 9" in capsys.readouterr().out
    assert not (tmp_path / "out").exists()


def test_ablation_writes_metrics_only_table(tmp_path, monkeypatch):
    corpus = _labelled_corpus(tmp_path, labels=10)
    seen = []

    class Result:
        def __init__(self, text):
            self.text = text

    def fake_ocr(_image, **variant):
        seen.append(variant)
        return Result("TOTAL 45.500" if variant["orientation"] else "T0TAL 45.5OO")

    monkeypatch.setattr(eval_ocr, "ocr_image", fake_ocr)
    monkeypatch.setattr(eval_ocr, "_metadata", lambda: dict.fromkeys(
        ("date", "tesseract", "languages", "commit", "working_tree"), "x"))
    monkeypatch.setattr(sys, "argv", ["eval_ocr", "--data-dir", str(corpus), "--output-dir", str(tmp_path / "out"),
                                      "--variant", "baseline", "kf03", "kf03_kf12"])
    assert eval_ocr.main() == 0
    report = (tmp_path / "out" / "hasil-ocr-ablation.md").read_text(encoding="utf-8")
    assert "| baseline | 10 | 25.00 | 100.00 |" in report
    assert "| kf03 | 10 | 0.00 | 0.00 |" in report and "| kf03_kf12 | 10 | 0.00 | 0.00 |" in report
    assert "45.500" not in report  # label text never reaches public docs/
    assert seen[0] == {"lang": "eng", "orientation": False, "preprocess": False}
    assert seen[-1] == {"lang": None, "orientation": True, "preprocess": True}
