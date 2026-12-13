import math

from backend.scripts.eval.metrics import (
    error_counts,
    levenshtein_distance,
    normalize_whitespace,
    retrieval_metrics,
)


def test_levenshtein_kitten_sitting_is_three_edits() -> None:
    assert levenshtein_distance("kitten", "sitting") == 3


def test_error_counts_normalize_whitespace_only() -> None:
    counts = error_counts("Total Rp 150.000", "Total  Rp 15O.000")
    assert counts == {
        "char_edits": 1,
        "reference_chars": 16,
        "word_edits": 1,
        "reference_words": 3,
    }
    assert normalize_whitespace("A\t\nB") == "A B"
    assert error_counts("Rp 150", "rp 150")["char_edits"] == 1


def test_retrieval_metrics_for_relevant_ranks_one_and_three() -> None:
    result = retrieval_metrics(
        ranked_ids=["relevant-a", "other", "relevant-b"],
        relevant_ids={"relevant-a", "relevant-b"},
        k=3,
    )
    assert result["recall"] == 1.0
    assert result["mrr"] == 1.0
    expected_ndcg = (1 + 1 / math.log2(4)) / (1 + 1 / math.log2(3))
    assert result["ndcg"] == expected_ndcg


def test_retrieval_metrics_relevant_at_rank_three() -> None:
    result = retrieval_metrics(
        ranked_ids=["a", "b", "relevant"], relevant_ids={"relevant"}, k=5
    )
    assert result == {"recall": 1.0, "mrr": 1 / 3, "ndcg": 0.5}


def test_empty_retrieval_relevance_is_zero() -> None:
    assert retrieval_metrics(ranked_ids=[], relevant_ids={"x"}, k=2) == {
        "recall": 0.0,
        "mrr": 0.0,
        "ndcg": 0.0,
}

