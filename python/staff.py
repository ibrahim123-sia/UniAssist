"""AI help for staff: a reply draft for a student's issue.

The draft is grounded in the knowledge base (the same chunks the chatbot
answers from) and is only ever a suggestion: staff read and edit it before
sending, nothing is posted automatically.
"""

import config
import rag
from language_detect import detect_language

_SYSTEM = (
    "You draft replies for staff of Muhammad Ali Jinnah University (MAJU), Karachi, answering a student's "
    "issue/complaint in the university's support inbox. Write as the staff member, politely and to the point "
    "(80-160 words), plain text without headings or markdown. Acknowledge the problem, answer what the "
    "student asked, and say clearly what happens next. Use facts (fees, dates, rules, offices, contacts) ONLY "
    "from the UNIVERSITY INFORMATION given; never invent them. Where the reply needs something only the staff "
    "member can confirm (a date, an amount, a decision), leave a short placeholder in square brackets, e.g. "
    "[confirm the refund date]. You have NOT looked at the student's account, records, payments or systems: "
    "never say what the records show or that something was checked; put such findings in square brackets for "
    "the staff member to fill, e.g. [what the payment record shows]. Mention an email, phone number, room or "
    "office only if it appears in the UNIVERSITY INFORMATION. Do not promise outcomes beyond the department's "
    "role. Do not add a subject line."
)


def _context_chunks(query):
    try:
        collection = rag._initialize()
        chunks, _sources, _scores = rag._retrieve(query, None, collection)
        return chunks[:4]
    except Exception as exc:  # empty/rebuilt KB: draft without it
        print(f"  staff draft: retrieval skipped ({type(exc).__name__}: {exc})")
        return []


def draft_reply(issue, staff):
    replies = issue.get("replies") or []
    student_text = " ".join(
        [issue.get("title") or "", issue.get("description") or ""]
        + [r.get("message") or "" for r in replies if r.get("role") == "student"][-2:]
    ).strip()
    lang = detect_language(student_text or "hello")["language"]
    roman = lang in ("roman_urdu", "mixed")

    chunks = _context_chunks(f"{issue.get('title') or ''}. {issue.get('description') or ''}"[:600])
    info = "\n\n".join(f"- {str(c)[:900]}" for c in chunks) or "(nothing relevant found)"
    thread = "\n".join(
        f"{'Student' if r.get('role') == 'student' else 'Staff'}: {str(r.get('message') or '')[:700]}"
        for r in replies[-6:]
    ) or "(no replies yet)"
    user = (
        f"STAFF MEMBER: {staff.get('name') or 'Staff'}, {staff.get('title') or 'Staff'}, "
        f"{staff.get('department') or 'their department'}\n"
        f"STUDENT: {(issue.get('studentName') or 'Student').split()[0]} (address them by this first name)\n"
        f"ISSUE ({issue.get('category') or 'General'}, status {issue.get('status') or 'Pending'}): "
        f"{issue.get('title') or ''}\n{str(issue.get('description') or '')[:2000]}\n\n"
        f"CONVERSATION SO FAR:\n{thread}\n\n"
        f"UNIVERSITY INFORMATION:\n{info}\n\n"
        + (
            "Write the reply in Roman Urdu (Urdu in English letters), keeping official terms in English. "
            "Never use Urdu script."
            if roman else "Write the reply in English."
        )
        + " Write only the reply text."
    )
    messages = [{"role": "system", "content": _SYSTEM}, {"role": "user", "content": user}]
    text = rag._llm_chat(messages, 0.3, config.STAFF_DRAFT_MAX_TOKENS).strip()
    text = rag._drop_unverified_contacts(text, chunks, None)
    if roman and rag._has_forbidden_script(text):
        text = rag._strip_forbidden_script(text)
    return {"text": text, "usedKnowledgeBase": bool(chunks), "language": "roman_urdu" if roman else "english"}
