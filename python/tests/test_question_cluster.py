"""Grouping of similar unanswered questions (fake embedding model)."""

import numpy as np

import question_cluster as qc


class FakeModel:
    """Bag-of-words embedding: questions sharing most words are similar."""

    def encode(self, texts, **_kwargs):
        vocab = sorted({w for t in texts for w in t.split()})
        rows = []
        for t in texts:
            v = np.array([t.split().count(w) for w in vocab], dtype=np.float32)
            rows.append(v / (np.linalg.norm(v) or 1.0))
        return np.vstack(rows)


class SameVectorModel:
    """Every question embeds identically — only the conflict guard separates them."""

    def encode(self, texts, **_kwargs):
        return np.ones((len(texts), 4), dtype=np.float32) / 2.0


def test_normalisation_translates_roman_urdu_and_expands_codes():
    assert qc.normalize_question("BSCS fee kitni hai?") == "bs computer science fee how much"
    assert qc.normalize_question("What is the fee for BSCS") == "what is the fee for bs computer science"


def test_paraphrases_grouped_and_every_id_once():
    texts = ["BSCS fee kitni hai", "bscs fee how much", "library timings", "Library timings?"]
    groups = qc.cluster_texts(texts, FakeModel(), threshold=0.7)
    members = sorted(i for _rep, m in groups for i in m)
    assert members == [0, 1, 2, 3]
    as_sets = [set(m) for _rep, m in groups]
    assert {0, 1} in as_sets and {2, 3} in as_sets


def test_conflicting_programs_never_grouped():
    texts = ["BSCS fee", "MSCS fee", "PhD CS fee", "admission deadline"]
    groups = qc.cluster_texts(texts, SameVectorModel(), threshold=0.5)
    for _rep, members in groups:
        levels = {qc._signature(qc.normalize_question(texts[i]))[0] for i in members}
        named = [lv for lv in levels if lv]
        assert len(named) <= 1, f"conflicting levels grouped: {[texts[i] for i in members]}"


def test_blank_questions_are_singletons_and_empty_input():
    groups = qc.cluster_texts(["???", "fee"], FakeModel())
    assert sorted(i for _r, m in groups for i in m) == [0, 1]
    assert qc.cluster_texts([], FakeModel()) == []
