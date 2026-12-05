"""Career helpers for the jobs / scholarships / events pages (Node calls these).

- similarity(): how close a student's profile text is to each listing, using
  the same all-MiniLM-L6-v2 embeddings as the chatbot (no LLM tokens).
  Listing embeddings are cached by text, so re-scoring a feed is cheap.
- assist(): an LLM draft that helps a student apply: cover letter, CV tips,
  SOP outline, or a document checklist for one listing.
"""

import hashlib
import threading
from collections import OrderedDict

import config
import rag

_CACHE_MAX = 3000
_cache = OrderedDict()   # sha1(text) -> embedding (list of floats)
_cache_lock = threading.Lock()


def _key(text):
    return hashlib.sha1(text.encode("utf-8", errors="ignore")).hexdigest()


def _embed_many(model, texts):
    """Embeddings for `texts`, encoding only the ones not cached yet."""
    keys = [_key(t) for t in texts]
    missing = []
    with _cache_lock:
        out = []
        for k, t in zip(keys, texts):
            vec = _cache.get(k)
            if vec is None:
                missing.append((k, t))
            else:
                _cache.move_to_end(k)
            out.append(vec)
    if missing:
        vectors = model.encode([t for _, t in missing], normalize_embeddings=True, batch_size=32)
        with _cache_lock:
            for (k, _), vec in zip(missing, vectors):
                _cache[k] = vec
                _cache.move_to_end(k)
            while len(_cache) > _CACHE_MAX:
                _cache.popitem(last=False)
        fresh = {k: vec for (k, _), vec in zip(missing, vectors)}
        out = [vec if vec is not None else fresh[k] for k, vec in zip(keys, out)]
    return out


def similarity(model, profile_text, items):
    """→ {id: cosine similarity in [-1, 1]} for items [{id, text}]."""
    items = [i for i in items if i.get("id") and (i.get("text") or "").strip()]
    if not (profile_text or "").strip() or not items:
        return {}
    profile_vec = model.encode([profile_text], normalize_embeddings=True)[0]
    vectors = _embed_many(model, [i["text"][:2000] for i in items])
    return {
        item["id"]: round(float(sum(a * b for a, b in zip(profile_vec, vec))), 4)
        for item, vec in zip(items, vectors)
    }


# ------------------------------------------------------------------ assist

TASKS = {
    "cover_letter": (
        "Write a short, specific cover letter (max 250 words) from this student for this opportunity. "
        "Use only facts from the student profile; where a detail is missing, leave a clear "
        "[placeholder] instead of inventing it. No generic filler."
    ),
    "cv_tips": (
        "Give 5-7 concrete tips to tailor this student's CV for this opportunity: which of their "
        "skills/projects to put first, which keywords from the ad to include, and what is missing "
        "(with a quick way to close each gap, e.g. a small project or a free course). Bullet points."
    ),
    "sop": (
        "Give an outline for a Statement of Purpose for this scholarship: 5-6 sections, each with "
        "1-2 lines on what this student should write, based on their profile and the scholarship's "
        "aims. Then 3 common mistakes to avoid. Bullet points, max 300 words."
    ),
    "checklist": (
        "Make a checklist of the documents and steps this student needs to apply for this "
        "opportunity (e.g. transcripts, degree, English test, recommendation letters, SOP, CV, "
        "passport, application form), based on the listing. Mark anything the listing doesn't "
        "state as 'usually required — confirm on the official page'. Then a suggested order with "
        "rough timing. Bullet points, max 250 words."
    ),
}

_SYSTEM = (
    "You are UniAssist's career helper for students of Muhammad Ali Jinnah University (MAJU), "
    "Karachi, Pakistan. Be practical and honest. Never invent facts about the student or the "
    "listing (deadlines, amounts, requirements) — use only what is given. Plain text with simple "
    "bullet points; no tables."
)


def _block(title, data):
    lines = [f"{k}: {v}" for k, v in data.items() if v not in (None, "", [], {})]
    return f"{title}:\n" + ("\n".join(lines) if lines else "(nothing given)")


def assist(task, profile, listing, language="english"):
    if task not in TASKS:
        raise ValueError("task must be one of: " + ", ".join(TASKS))
    lang_rule = (
        "Answer in Roman Urdu (Urdu written in English letters), keeping technical terms in English."
        if language == "roman_urdu" else "Answer in English."
    )
    listing = dict(listing or {})
    for key in ("description", "requirements", "eligibility"):
        if listing.get(key):
            listing[key] = str(listing[key])[:2500]
    user = (
        f"{TASKS[task]}\n{lang_rule}\n\n"
        f"{_block('STUDENT PROFILE', profile or {})}\n\n"
        f"{_block('OPPORTUNITY', listing)}"
    )
    messages = [{"role": "system", "content": _SYSTEM}, {"role": "user", "content": user}]
    return rag._llm_chat(messages, 0.3, config.CAREER_ASSIST_MAX_TOKENS).strip()
