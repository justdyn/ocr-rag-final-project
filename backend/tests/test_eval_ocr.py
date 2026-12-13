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
