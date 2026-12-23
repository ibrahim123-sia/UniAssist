"""Language detection, the Roman-Urdu output guards, and profanity moderation."""

import pytest

import rag
from language_detect import detect_language, normalize_for_prompt
from moderation import check_message


# ---------------------------------------------------------------- language

@pytest.mark.parametrize("text", [
    "What is the fee for BS Computer Science?",
    "When is the Montana scholarship deadline?",       # -ana ending, but English
    "Who is the head of the Indiana exchange office?",
])
def test_english_questions_are_english(text):
    assert detect_language(text)["language"] == "en"


@pytest.mark.parametrize("text", [
    "BSCS ki fee kitni hai?",
    "mujhe admission ki last date batao",
    "tm kon ho",
    "Spring 2027 ka admission test kab hoga?",
])
def test_roman_urdu_questions(text):
    assert detect_language(text)["language"] == "roman_urdu"


def test_mixed_english_and_roman_urdu():
    result = detect_language("What is the fee for BBA, mujhe batao kitni hai and when is the deadline?")
    assert result["language"] in ("mixed", "roman_urdu")
    assert "kitni" in result["matched_urdu_tokens"]


def test_urdu_and_hindi_script_map_to_roman_urdu_prompt():
    assert detect_language("آپ کیسے ہیں")["language"] == "ur"
    assert detect_language("आप कैसे हैं")["language"] == "hi"
    assert normalize_for_prompt("ur") == "roman_urdu"
    assert normalize_for_prompt("hi") == "roman_urdu"
    assert normalize_for_prompt("fr") == "en"


def test_empty_text_is_unknown():
    assert detect_language("   ")["language"] == "unknown"


# ---------------------------------------------------------------- Roman-Urdu output guards

def test_forbidden_script_detection_and_strip():
    assert rag._has_forbidden_script("Fee 10,000 hai कैसे")
    assert rag._has_forbidden_script("آپ")
    assert not rag._has_forbidden_script("Fee 10,000 hai, shukriya")
    assert rag._strip_forbidden_script("Fee hai कैसे") == "Fee hai"


def test_hindi_words_replaced_with_urdu_keeping_case():
    assert rag._replace_hindi_words("Vah sampark karein, dhanyavad") == "Woh raabta karein, shukriya"
    # whole words only: "samayra" is not "samay"
    assert rag._replace_hindi_words("samayra") == "samayra"


def test_roman_urdu_reply_retried_when_model_uses_devanagari(monkeypatch):
    monkeypatch.setattr(rag, "_initialize", lambda: object())
    monkeypatch.setattr(rag, "_retrieve", lambda q, h, c: (["Fee is 10,000 per credit hour."],
                                                           [{"source": "https://jinnah.edu/fee/"}], [1.4]))
    monkeypatch.setattr(rag, "get_llm_response", lambda *a, **k: "Fee 10,000 है")
    monkeypatch.setattr(rag, "_llm_chat", lambda *a, **k: "Fee 10,000 hai, vah per credit hour hai")
    answer, answered, _sources = rag.ask_detailed("BSCS ki fee kitni hai?", language="roman_urdu")
    assert answered
    assert not rag._has_forbidden_script(answer)
    assert "woh" in answer and "vah" not in answer


# ---------------------------------------------------------------- moderation

@pytest.mark.parametrize("text", [
    "you are a bitch",
    "this is fucking useless",
    "f.u.c.k this",
    "sh1t answer",
    "teri maa ki",
    "tum chutiya ho",
])
def test_abusive_messages_are_flagged(text):
    assert check_message(text)["flagged"]


@pytest.mark.parametrize("text", [
    "Is Lund University a partner?",
    "Hijra calendar holidays",
    "I want to talk to a property dalal",
    "teri book kahan hai",
    "I was pissed about my result",
    "What is the class timing?",
    "",
])
def test_innocent_messages_are_not_flagged(text):
    assert not check_message(text)["flagged"]


def test_moderation_reports_language_and_canonical_word():
    result = check_message("fucked up kutta")
    assert result["flagged"] and result["language"] == "mixed"
    assert "fuck" in result["matches"] and "kutta" in result["matches"]


# ---------------------------------------------------------------- voice language
from transcribe import choose_language, prefers_urdu


def test_voice_language_leans_english_by_default():
    # Accented English is often half-detected as Urdu/Hindi: still English.
    assert choose_language({"en": 0.4, "ur": 0.35, "hi": 0.15}) == "en"
    assert choose_language({"en": 0.1, "ur": 0.7, "hi": 0.1}) == "ur"


def test_voice_language_follows_a_roman_urdu_chat():
    mixed = {"en": 0.4, "ur": 0.35, "hi": 0.15}
    assert choose_language(mixed, prefer_urdu=True) == "ur"
    assert choose_language({"en": 0.8, "ur": 0.1}, prefer_urdu=True) == "en"


def test_prefers_urdu_reads_the_chat_text():
    assert prefers_urdu("admission ke liye kaun se documents chahiye?\nfee kitni hai")
    assert not prefers_urdu("What documents are required for admission?")
    assert not prefers_urdu("")
    assert not prefers_urdu(None)
