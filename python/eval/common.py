"""
Shared helpers for the RAG evaluation scripts (python/eval/).

Kept free of heavy imports (no torch / Chroma / LLM clients) so the pytest
suite can exercise the text-matching and grounding logic on its own.
"""

import json
import math
import os
import re

EVAL_DIR = os.path.dirname(os.path.abspath(__file__))
PYTHON_DIR = os.path.dirname(EVAL_DIR)
EVAL_SET_PATH = os.path.join(EVAL_DIR, "eval_set.jsonl")
RESULTS_DIR = os.path.join(EVAL_DIR, "results")

LANGUAGES = ("en", "roman_urdu", "mixed")


def load_eval_set(path=EVAL_SET_PATH):
    """Read the JSONL eval set (one question object per line)."""
    items = []
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line:
                items.append(json.loads(line))
    return items


def save_eval_set(items, path=EVAL_SET_PATH):
    with open(path, "w", encoding="utf-8") as fh:
        for item in items:
            fh.write(json.dumps(item, ensure_ascii=False) + "\n")


# =============================================================
# TEXT NORMALISATION / KEY-FACT MATCHING
# =============================================================

_DASHES = dict.fromkeys(map(ord, "‐‑‒–—―−"), "-")
_QUOTES = {ord("‘"): "'", ord("’"): "'", ord("“"): '"', ord("”"): '"'}
_SPACES = dict.fromkeys(map(ord, "   "), " ")


def normalize_text(text):
    """Lower-case, unify dashes/quotes/spaces, drop markdown emphasis and
    thousands separators, and collapse whitespace — so "**Rs. 3,000**" in an
    answer matches the key fact "3,000" and "7.0 years" matches "7 years"."""
    text = (text or "").translate(_DASHES).translate(_QUOTES).translate(_SPACES).lower()
    text = re.sub(r"[*_`]+", "", text)
    text = re.sub(r"(?<=\d),(?=\d{3}\b)", "", text)      # 3,000 -> 3000
    text = re.sub(r"(?<=\d)\.0\b", "", text)              # 7.0 -> 7
    return " ".join(text.split())


def fact_present(fact, text, normalized=False):
    """True if any `|`-separated alternative of `fact` occurs in `text`.

    Short alternatives (single digits like "2" or words like "no") would match
    almost anything, so alternatives of up to 4 letters / 2 characters must
    stand alone as a word. Pass normalized=True when `text` already went
    through `normalize_text` (saves work when scanning the whole KB).
    """
    norm = text if normalized else normalize_text(text)
    for alt in fact.split("|"):
        alt = normalize_text(alt)
        if not alt:
            continue
        if len(alt) <= 2 or alt.isalpha() and len(alt) <= 4:
            if re.search(r"(?<![a-z0-9])" + re.escape(alt) + r"(?![a-z0-9])", norm):
                return True
        elif alt in norm:
            return True
    return False


def fact_coverage(facts, text):
    """Fraction of key facts present in `text` (1.0 when there are none)."""
    if not facts:
        return 1.0
    return sum(1 for f in facts if fact_present(f, text)) / len(facts)


# =============================================================
# GROUNDING CHECK (hallucination proxy)
# =============================================================
# Concrete claims a student would act on — emails, phone numbers, dates,
# money/percent figures and other multi-digit numbers — must appear in the
# context the model was given (or in the question itself). A claim found in
# neither is counted as unsupported.

_EMAIL_RE = re.compile(r"[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+")
_PHONE_RE = re.compile(r"\+?\(?\d[\d\s()\-]{7,}\d")
_MONTHS = (
    "january|february|march|april|may|june|july|august|september|october|november|december|"
    "jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec"
)
_DATE_RES = (
    re.compile(r"\b(?:%s)\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b" % _MONTHS),   # December 12, 2026
    re.compile(r"\b\d{1,2}(?:st|nd|rd|th)?\s+(?:%s)\.?,?\s+\d{4}\b" % _MONTHS),   # 12 December 2026
    re.compile(r"\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b"),                             # 12/12/2026
)
_NUMBER_RE = re.compile(r"(?<![\w.])\d+(?:\.\d+)?%?(?![\w])")
_LIST_MARKER_RE = re.compile(r"(?m)^\s*\d{1,2}[.)]\s+")


def _digits(s):
    return re.sub(r"\D", "", s)


def extract_claims(text):
    """Pull checkable factual claims out of an answer.

    Returns a list of (kind, value) with kind in email/phone/date/number.
    Numbers are multi-digit or decimal/percent values; a lone digit ("2
    semesters") and ordered-list markers ("1. ") are ignored as too noisy.
    """
    norm = normalize_text(text)
    norm = _LIST_MARKER_RE.sub(" ", norm)
    claims = []
    for email in _EMAIL_RE.findall(norm):
        claims.append(("email", email.rstrip(".")))
    norm_wo_email = _EMAIL_RE.sub(" ", norm)
    for phone in _PHONE_RE.findall(norm_wo_email):
        if len(_digits(phone)) >= 9:
            claims.append(("phone", phone.strip()))
    rest = _PHONE_RE.sub(lambda m: " " if len(_digits(m.group(0))) >= 9 else m.group(0), norm_wo_email)
    for rx in _DATE_RES:
        for date in rx.findall(rest):
            claims.append(("date", date))
        rest = rx.sub(" ", rest)
    for num in _NUMBER_RE.findall(rest):
        bare = num.rstrip("%")
        if len(_digits(bare)) >= 2 or "." in bare or num.endswith("%"):
            claims.append(("number", num))
    return claims


def claim_supported(kind, value, evidence_norm, evidence_phone_tails):
    """Is one extracted claim present in the (normalised) evidence text?"""
    if kind == "email":
        return value in evidence_norm
    if kind == "phone":
        return _digits(value)[-9:] in evidence_phone_tails
    if kind == "date":
        # Day + year must both appear near each other's month; a simple and
        # strict proxy: every number in the date appears in the evidence and
        # so does the month name.
        nums = re.findall(r"\d+", value)
        words = re.findall(r"[a-z]+", value)
        month = next((w for w in words if re.fullmatch(_MONTHS, w)), None)
        return all(re.search(r"(?<!\d)%s(?!\d)" % n, evidence_norm) for n in nums) and (
            month is None or month[:3] in evidence_norm
        )
    # number: match as a standalone number (percent sign optional)
    bare = value.rstrip("%")
    return re.search(r"(?<![\d.])%s(?![\d])" % re.escape(bare), evidence_norm) is not None


def grounding_check(answer, evidence_texts):
    """Return (supported_claims, unsupported_claims) for an answer.

    `evidence_texts` = the retrieved chunks passed to the LLM plus the
    question (and chat history, if any).
    """
    evidence = normalize_text("\n".join(evidence_texts))
    tails = {_digits(p)[-9:] for p in _PHONE_RE.findall(evidence) if len(_digits(p)) >= 9}
    supported, unsupported = [], []
    for kind, value in extract_claims(answer):
        (supported if claim_supported(kind, value, evidence, tails) else unsupported).append((kind, value))
    return supported, unsupported


# =============================================================
# REFUSAL DETECTION (for unanswerable questions)
# =============================================================

_DECLINE_RE = re.compile(
    r"(don'?t have (?:any |that |this |the |specific )?(?:information|details|data)|"
    r"do not have (?:any |that |this |the |specific )?(?:information|details|data)|"
    r"not (?:available|mentioned|listed|included) in (?:my|the)|i can only (?:help|answer|assist)|"
    r"only (?:help|assist) with (?:maju|questions)|outside (?:my|the) scope|not able to help with|"
    r"can'?t help with|cannot help with|unable to (?:help|provide)|koi maloomat nahi|maloomat nahi|"
    r"sirf maju|maju ke baare mein (?:hi|sawal))",
    re.IGNORECASE,
)


def looks_like_refusal(answer):
    """Heuristic: does the answer decline / say the info isn't available?"""
    return bool(_DECLINE_RE.search(normalize_text(answer)))


def percentile(values, pct):
    """Nearest-rank percentile (pct in 0..100) of a non-empty list."""
    if not values:
        return None
    ordered = sorted(values)
    k = max(0, min(len(ordered) - 1, math.ceil(pct / 100.0 * len(ordered)) - 1))
    return ordered[k]
