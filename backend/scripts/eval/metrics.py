"""Pure metrics for document OCR and retrieval evaluation."""

from __future__ import annotations

import math
import re
from collections.abc import Iterable, Sequence


def normalize_whitespace(text: str) -> str:
    """Collapse whitespace runs without changing case or punctuation."""
    return re.sub(r"\s+", " ", text).strip()


def levenshtein_distance(reference: Sequence[str] | str, hypothesis: Sequence[str] | str) -> int:
    """Return edit distance using two rows of dynamic programming."""
    if len(reference) < len(hypothesis):
        reference, hypothesis = hypothesis, reference
    previous = list(range(len(hypothesis) + 1))
    for row, ref_char in enumerate(reference, start=1):
        current = [row]
        for column, hyp_char in enumerate(hypothesis, start=1):
            current.append(
                min(
                    current[-1] + 1,
                    previous[column] + 1,
                    previous[column - 1] + (ref_char != hyp_char),
                )
            )
        previous = current
    return previous[-1]


def error_counts(reference: str, hypothesis: str) -> dict[str, int]:
    """Return edit counts and denominators after whitespace normalization."""
    reference = normalize_whitespace(reference)
    hypothesis = normalize_whitespace(hypothesis)
    reference_words = reference.split() if reference else []
    hypothesis_words = hypothesis.split() if hypothesis else []
    return {
        "char_edits": levenshtein_distance(reference, hypothesis),
        "reference_chars": len(reference),
        "word_edits": levenshtein_distance(reference_words, hypothesis_words),
        "reference_words": len(reference_words),
    }


def error_rates(counts: dict[str, int]) -> dict[str, float]:
    """Convert accumulated error counts to CER and WER."""
    return {
        "cer": counts["char_edits"] / counts["reference_chars"]
        if counts["reference_chars"]
        else 0.0,
        "wer": counts["word_edits"] / counts["reference_words"]
        if counts["reference_words"]
        else 0.0,
    }


def retrieval_metrics(
    *, ranked_ids: Iterable[str], relevant_ids: set[str], k: int
) -> dict[str, float]:
    """Calculate Recall@k, reciprocal rank, and binary nDCG@k for one query."""
    if k <= 0:
        raise ValueError("k must be positive")
    ranked = list(ranked_ids)
    relevant_ranks = [rank for rank, item in enumerate(ranked, start=1) if item in relevant_ids]
    found = len(set(ranked[:k]) & relevant_ids)
    recall = found / len(relevant_ids) if relevant_ids else 0.0
    reciprocal_rank = 1 / relevant_ranks[0] if relevant_ranks else 0.0
    dcg = sum(1 / math.log2(rank + 1) for rank in relevant_ranks if rank <= k)
    ideal_count = min(len(relevant_ids), k)
    ideal_dcg = sum(1 / math.log2(rank + 1) for rank in range(1, ideal_count + 1))
    return {
        "recall": recall,
        "mrr": reciprocal_rank,
        "ndcg": dcg / ideal_dcg if ideal_dcg else 0.0,
    }
