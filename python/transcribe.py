"""
transcribe.py — Local speech-to-text via faster-whisper.

Replaces AssemblyAI for voice-message transcription. The model is loaded
once on first use and reused for subsequent requests.

Output:
  {
    "success": bool,
    "text": str,
    "language": "en" | "ur",   # "ur" = the text is Roman Urdu
    "duration": float,   # seconds
    "service": "whisper",
    "error": str | None,
  }
"""

from __future__ import annotations  # For modern typing annotations in older Python runtimes

import os             # For verifying if the audio file exists at the given path
import re             # For spotting Urdu/Hindi script in a transcript
import threading      # Guards the one-time Whisper model load against concurrent requests
from typing import Optional  # For using Optional type hint for the language parameter

import config         # Local application configuration for Whisper model parameters
from language_detect import detect_language  # Is the student's recent chat text Roman Urdu?



_model = None
_model_lock = threading.Lock()


def _get_model():
    """Lazy-load the Whisper model; cached for the process lifetime.

    /transcribe runs on FastAPI's threadpool, so two cold requests can arrive
    together; the lock (double-checked) makes sure only one of them loads the
    model instead of both paying the load and memory cost.
    """
    global _model
    if _model is not None:
        return _model

    with _model_lock:
        if _model is not None:
            return _model

        from faster_whisper import WhisperModel  # Local Whisper speech-to-text model for transcribing voice messages

        print(f"Loading Whisper model: {config.WHISPER_MODEL} "
              f"(device={config.WHISPER_DEVICE}, compute={config.WHISPER_COMPUTE_TYPE})")
        _model = WhisperModel(
            config.WHISPER_MODEL,
            device=config.WHISPER_DEVICE,
            compute_type=config.WHISPER_COMPUTE_TYPE,
        )
        print("  Whisper model ready")
        return _model


# The chatbot works in English and Roman Urdu only, so a voice message must
# come out in Latin letters. Two things go wrong with plain auto-detection:
#   - English spoken with a Pakistani accent is often detected as Urdu/Hindi,
#     and Whisper then writes it in Urdu (or Devanagari) script;
#   - Urdu speech is written in Urdu script, which the bot doesn't handle.
# So: detect the language ourselves, leaning towards English; English goes
# through as English; clear Urdu is transcribed in Urdu (most accurate) and
# then written in Roman Urdu. Anything still in a non-Latin script at the end
# is transliterated as well.

URDU_CODES = ("ur", "hi")  # Whisper labels Urdu speech as Hindi quite often
# Treat it as Urdu only when the detector is sure and English is unlikely.
URDU_MIN_PROB = 0.6
ENGLISH_MAX_PROB_FOR_URDU = 0.25

_NON_LATIN_RE = re.compile(r"[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿ऀ-ॿ]")


def has_non_latin_script(text: str) -> bool:
    return bool(_NON_LATIN_RE.search(text or ""))


def choose_language(probs: dict, prefer_urdu: bool = False) -> str:
    """'en' or 'ur' from Whisper's language probabilities.

    `prefer_urdu` (the student has been writing Roman Urdu in this chat)
    picks Urdu whenever it is at least as likely as English, so mixed
    speech like "BS CS ki fee kitni hai" isn't forced into English.
    """
    english = probs.get("en", 0.0)
    urdu = sum(probs.get(code, 0.0) for code in URDU_CODES)
    if prefer_urdu:
        return "ur" if urdu >= english else "en"
    if urdu >= URDU_MIN_PROB and english < ENGLISH_MAX_PROB_FOR_URDU:
        return "ur"
    return "en"


def prefers_urdu(context: Optional[str]) -> bool:
    """Is the student's recent chat text Roman Urdu (or mixed)?"""
    if not (context or "").strip():
        return False
    return detect_language(context)["language"] in ("roman_urdu", "mixed", "ur", "hi")


# Last-resort letter mapping when the LLM can't transliterate (rough, but
# readable and never in Urdu script).
_URDU_LETTERS = {
    "ا": "a", "آ": "aa", "أ": "a", "ب": "b", "پ": "p", "ت": "t", "ٹ": "t", "ث": "s", "ج": "j", "چ": "ch",
    "ح": "h", "خ": "kh", "د": "d", "ڈ": "d", "ذ": "z", "ر": "r", "ڑ": "r", "ز": "z", "ژ": "zh", "س": "s",
    "ش": "sh", "ص": "s", "ض": "z", "ط": "t", "ظ": "z", "ع": "a", "غ": "gh", "ف": "f", "ق": "q", "ک": "k",
    "ك": "k", "گ": "g", "ل": "l", "م": "m", "ن": "n", "ں": "n", "و": "o", "ہ": "h", "ھ": "h", "ة": "h",
    "ء": "", "ی": "i", "ي": "i", "ے": "e", "ۓ": "e", "ئ": "i", "ؤ": "o", "ۃ": "h", "َ": "a", "ِ": "i",
    "ُ": "u", "ّ": "", "ْ": "", "۔": ".", "،": ",", "؟": "?", "٪": "%",
}


def _rough_transliterate(text: str) -> str:
    out = "".join(_URDU_LETTERS.get(ch, ch) for ch in text)
    # Devanagari or anything else left: drop it rather than show the script.
    out = _NON_LATIN_RE.sub("", out)
    return re.sub(r"\s+", " ", out).strip()


def to_roman_urdu(text: str) -> str:
    """Urdu/Hindi-script text → Roman Urdu (Urdu in English letters)."""
    if not has_non_latin_script(text):
        return text
    try:
        import rag  # LLM helper; imported lazily (heavy)

        messages = [
            {
                "role": "system",
                "content": (
                    "You convert Urdu or Hindi script into Roman Urdu: the same words written in English "
                    "letters, the way Pakistani students type (e.g. 'mujhe fee structure ke baare mein batao'). "
                    "Do not translate. Keep English words as normal English. Output only the converted text."
                ),
            },
            {"role": "user", "content": text},
        ]
        roman = rag._llm_chat(messages, 0.0, 600, timeout=20).strip().strip('"')
        if roman and not has_non_latin_script(roman):
            return roman
    except Exception as exc:  # LLM unavailable — fall back to letter mapping
        print(f"  to_roman_urdu: LLM transliteration failed ({type(exc).__name__}); using letter mapping")
    return _rough_transliterate(text)


def transcribe_audio(file_path: str, language: Optional[str] = None, context: Optional[str] = None) -> dict:
    """Transcribe an audio file into English or Roman Urdu (Latin letters).

    `language` ("en" or "ur", the student's choice) skips detection.
    Otherwise `context` (the student's recent messages in the chat) can tilt
    detection towards Urdu. Returns `language` as "en" or "ur" (the latter
    meaning the text is Roman Urdu).
    """
    if not os.path.exists(file_path):
        return {
            "success": False,
            "text": "",
            "language": "",
            "duration": 0.0,
            "service": "whisper",
            "error": "Audio file not found",
        }

    try:
        from faster_whisper import decode_audio  # Reads any ffmpeg-supported format into 16 kHz samples

        model = _get_model()
        audio = decode_audio(file_path, sampling_rate=16000)
        if language not in ("en", "ur"):
            try:
                _, _, all_probs = model.detect_language(audio, vad_filter=True)
                language = choose_language(dict(all_probs), prefer_urdu=prefers_urdu(context))
            except Exception as exc:  # e.g. only silence — let transcription report it
                print(f"  Whisper language detection failed ({type(exc).__name__}); assuming English")
                language = "en"

        segments, info = model.transcribe(
            audio,
            language=language,
            beam_size=1,           # greedy; faster on CPU
            vad_filter=True,       # skip silence
        )
        text = " ".join(seg.text.strip() for seg in segments).strip()

        if not text:
            return {
                "success": False,
                "text": "",
                "language": language,
                "duration": float(info.duration) if info else 0.0,
                "service": "whisper",
                "error": "No speech detected",
            }

        if language == "ur" or has_non_latin_script(text):
            text = to_roman_urdu(text)

        return {
            "success": True,
            "text": text,
            "language": language,
            "duration": float(info.duration),
            "service": "whisper",
            "error": None,
        }
    except Exception as exc:
        return {
            "success": False,
            "text": "",
            "language": "",
            "duration": 0.0,
            "service": "whisper",
            "error": f"Transcription failed: {exc}",
        }
