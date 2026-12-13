import json
import subprocess
import sys
from pathlib import Path
from unittest.mock import Mock

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.eval import labeler


@pytest.mark.parametrize(("excerpt", "expected"), [("nomor \t surat", 0), ("surat", 1), ("absen", None)])
def test_evidence_matches_normalized_chunk(excerpt, expected):
    chunks = {"a.pdf": ["nomor surat"], "b.pdf": ["surat lain"]}
    if expected is None:
        with pytest.raises(ValueError, match="tidak ditemukan"):
            labeler.evidence_matches(chunks, "a.pdf", excerpt)
    else:
        assert labeler.evidence_matches(chunks, "a.pdf", excerpt) == expected


def test_validate_queries_cli_prints_bad_line(tmp_path, monkeypatch, capsys):
    path = tmp_path / "queries.jsonl"
    path.write_text('\n' + json.dumps({
        "query_id": "q01", "query": "Apa nomornya?", "verified": True,
        "relevant": [{"file": "a.pdf", "must_contain": "tidak ada"}],
    }), encoding="utf-8")
    monkeypatch.setattr(labeler, "indexed_chunks", lambda _: {"a.pdf": ["nomor surat"]})
    assert labeler.main(["--validate-queries"], queries=path) == 1
    assert "Baris 2: must_contain tidak ditemukan" in capsys.readouterr().out


def test_ocr_editor_clears_and_rejects_prefill():
    editor = Mock()
    labeler.reset_transcription(editor)
    assert editor.mock_calls == [("delete", ("1.0", "end"), {})]
    result = subprocess.run(
        [sys.executable, labeler.__file__, "--mode", "ocr", "--prefill", "ocr"],
        capture_output=True, text=True,
    )
    assert result.returncode == 2
    assert "unrecognized arguments: --prefill" in result.stderr


def test_query_labeler_requests_question_first_and_confirms_ambiguous_evidence(tmp_path):
    path = tmp_path / "queries.jsonl"
    path.write_text('{"query_id":"q01","verified":false}\n', encoding="utf-8")
    ask = Mock(side_effect=["Apa nomornya?", "nomor surat"])
    choose = Mock(side_effect=lambda files: files[0] if ask.call_count == 1 else None)
    confirm = Mock(side_effect=[True, False])
    chunks = {"a.pdf": ["nomor surat 1"], "b.pdf": ["nomor surat 2"]}
    labeler.label_queries(path, chunks, ask, choose, confirm, Mock())
    rows, errors = labeler.validate_queries(path, chunks)
    assert not errors
    assert confirm.call_args_list[0].args[0].startswith("Potongan ini juga ditemukan pada 1 PDF lain")
    assert rows[0]["relevant"] == [
        {"file": "a.pdf", "must_contain": "nomor surat", "confirmed_ambiguous": True}
    ]
