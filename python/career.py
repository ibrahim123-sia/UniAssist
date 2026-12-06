"""Career helpers for the jobs / scholarships / events pages (Node calls these).

- similarity(): how close a student's profile text is to each listing, using
  the same all-MiniLM-L6-v2 embeddings as the chatbot (no LLM tokens).
  Listing embeddings are cached by text, so re-scoring a feed is cheap.
- assist(): an LLM draft that helps a student apply: cover letter, CV tips,
  SOP outline, or a document checklist for one listing.
"""

import hashlib
import json
import re
import threading
from datetime import date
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


# ------------------------------------------------------------------ assistant
# The Career Assistant on the jobs / scholarships / events pages. One LLM
# call per turn returns JSON: a reply for the student plus suggested actions
# (save, track, draft, open, calendar, apply link, start a mock interview).
# The app only shows the actions as buttons; nothing runs until the student
# presses one.

AGENT_ACTIONS = ("open_listing", "save", "track", "draft", "calendar", "apply_link", "start_interview")

AGENT_MODES = {
    "chat": (
        "Help the student choose and act. Recommend at most 3 listings from AVAILABLE LISTINGS, saying in one "
        "line each why they fit (use the match reasons) and what is missing. Suggest useful next steps as actions."
    ),
    "prepare": (
        "Make a preparation plan for the SELECTED LISTING (or the student's best match if none is selected). "
        "For a job/internship: the skills to close (from the missing skills) with a 2-4 week week-by-week plan, "
        "one small portfolio project idea, and how to practise for the interview. For a scholarship: a dated "
        "timeline up to the deadline (English test, SOP drafts, recommendation letters, documents, application). "
        "For an event: how to get the most out of it. Name free resources by platform only (e.g. freeCodeCamp, "
        "Coursera audit, YouTube, British Council IELTS practice); never invent URLs."
    ),
    "interview": (
        "Run a mock interview for the SELECTED LISTING, one question at a time. When you ask a question, write "
        "ONLY the question (with its number) and stop: never write an answer, a placeholder answer or feedback "
        "before the student has answered. If the student has not answered yet, ask the first question (a mix of role/skill questions from the listing and behavioural questions; "
        "for scholarships, typical panel questions about goals, field and plans after study). After each answer: "
        "2-3 lines of feedback (what was good, what to improve), a score out of 10, then the next question. "
        "After 5 questions give an overall summary with the top 3 things to practise."
    ),
    "review": (
        "Review the text the student pasted (cover letter, SOP, CV or answer) against the SELECTED LISTING if "
        "there is one: what works, what to fix (be specific, quote short phrases), and a tightened version of "
        "the weakest paragraph. Do not rewrite the whole thing."
    ),
}

_AGENT_SYSTEM = (
    "You are the UniAssist Career Assistant for students of Muhammad Ali Jinnah University (MAJU), Karachi. "
    "You help students find, prepare for and apply to jobs, internships, scholarships (Master's abroad and BS "
    "fee/funding) and events. Use ONLY the profile and listings given; never invent listings, deadlines, "
    "amounts or requirements. Students apply on the organisation's own site; you prepare them and suggest "
    "actions, you never claim to have applied for them.\n\n"
    "Reply with a single JSON object and nothing else:\n"
    '{"reply": "<markdown for the student, max ~250 words>", '
    '"actions": [{"type": "<one of: ' + ", ".join(AGENT_ACTIONS) + '>", "listingId": "<id from the listings, if needed>", '
    '"task": "<draft only: cover_letter | cv_tips | sop | checklist>", '
    '"status": "<track only: preparing | applied | interview>", "label": "<short button text>"}]}\n'
    "Give at most 4 actions, only ones that help right now, and only with listingIds that appear in the context. "
    "Use [] when no action fits."
)


def _compact(items):
    out = []
    for item in items or []:
        out.append({k: v for k, v in item.items() if v not in (None, "", [], {})})
    return json.dumps(out, ensure_ascii=False)[:6000]


def _parse_json(text):
    s = re.sub(r"(?is)<think>.*?</think>", "", text or "").strip()
    fence = re.search(r"```(?:json)?\s*(.*?)```", s, re.DOTALL)
    if fence:
        s = fence.group(1).strip()
    start, end = s.find("{"), s.rfind("}")
    if start == -1 or end <= start:
        return None
    try:
        return json.loads(s[start:end + 1])
    except ValueError:
        return None


# "...Question 2:" / "**Question 2:**" with nothing after it.
_DANGLING_QUESTION = re.compile(r"question\s*\d+\s*[:.\-–]?\s*\**\s*$", re.IGNORECASE)


def agent(mode, language, profile, listings, selected, messages):
    mode = mode if mode in AGENT_MODES else "chat"
    lang_rule = (
        "Write the reply in Roman Urdu (Urdu in English letters), keeping technical terms in English."
        if language == "roman_urdu" else "Write the reply in English."
    )
    context = (
        f"TODAY: {date.today().isoformat()}\n"
        f"MODE: {mode} - {AGENT_MODES[mode]}\n{lang_rule}\n\n"
        f"{_block('STUDENT PROFILE', profile or {})}\n\n"
        "AVAILABLE LISTINGS (id, kind, title, organization, location, deadline, matchScore, why, missing, "
        f"applicationStatus):\n{_compact(listings)}\n\n"
        f"SELECTED LISTING:\n{json.dumps(selected, ensure_ascii=False)[:4000] if selected else '(none)'}"
    )
    convo = [{"role": "system", "content": _AGENT_SYSTEM}, {"role": "system", "content": context}]
    for m in (messages or [])[-12:]:
        role = "assistant" if m.get("role") == "assistant" else "user"
        convo.append({"role": role, "content": str(m.get("content") or "")[:3000]})
    raw = rag._llm_chat(convo, 0.4, config.CAREER_AGENT_MAX_TOKENS).strip()
    data = _parse_json(raw)
    # Mock interview: the model sometimes stops right after "Question 1:"
    # without the question itself. Ask once more for the complete turn.
    reply = data.get("reply") if isinstance(data, dict) else raw
    if mode == "interview" and isinstance(reply, str) and _DANGLING_QUESTION.search(reply):
        print("  /career/agent: interview reply had no question; asking again")
        convo.append({"role": "system", "content": "Your reply must end with the full text of the next interview question, not just its heading."})
        raw = rag._llm_chat(convo, 0.4, config.CAREER_AGENT_MAX_TOKENS).strip()
        data = _parse_json(raw)
    if not isinstance(data, dict) or not isinstance(data.get("reply"), str):
        return {"reply": raw, "actions": []}
    actions = []
    for a in data.get("actions") or []:
        if isinstance(a, dict) and a.get("type") in AGENT_ACTIONS:
            actions.append({k: str(a[k])[:80] for k in ("type", "listingId", "task", "status", "label") if a.get(k)})
    return {"reply": data["reply"].strip(), "actions": actions[:4]}
