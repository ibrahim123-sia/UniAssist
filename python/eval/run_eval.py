"""
========================================================
RUN_EVAL.PY - RAG evaluation harness
========================================================

Two modes, both run from python/ against the LOCAL knowledge base
(python/chroma_db) and the questions in eval/eval_set.jsonl:

  --mode retrieval   (free: local embeddings + Chroma, no LLM)
      Hit@1/3/5/8 and MRR@8 per language for four retrieval set-ups:
        dense       - embedding (cosine) search only
        keyword     - TF-IDF keyword search only (database._keyword_search)
        hybrid      - database.search (dense + keyword, one query)
        hybrid_ru   - rag._retrieve, i.e. production retrieval: hybrid plus
                      the Roman-Urdu -> English expansion query and the
                      intake-term re-ranking
      A hit is a retrieved chunk whose page URL is in expected_source_urls.
      Then a threshold analysis of the best retrieved score: answerable vs
      unanswerable separation across thresholds, used to pick RAG_MIN_SCORE.

  --mode e2e --limit N --provider groq[,gemini,...]
      Runs the full rag.ask_detailed pipeline (relevance gate, prompt, LLM,
      answer guards) on a stratified sample and measures:
        - key-fact coverage on answerable questions
        - grounding check: emails, phone numbers, dates and numbers in the
          answer that do NOT appear in the retrieved context or question
          (unsupported-claim rate = hallucination proxy)
        - correct refusal rate on unanswerable questions
        - latency p50/p95 per provider (LLM calls) + gate-only latency
      --judge adds an LLM-as-judge faithfulness verdict (same provider;
      off by default, it doubles the token use).
      This spends free-tier LLM quota: keep --limit small (<= 30).

Outputs JSON + Markdown into eval/results/ and refreshes
eval/results/latest_summary.md (the only committed result file).
"""

import argparse
import json
import os
import random
import sys
import time
from datetime import datetime, timezone

EVAL_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(EVAL_DIR))  # python/ (rag, config, database)
sys.path.insert(0, EVAL_DIR)

for _stream in (sys.stdout, sys.stderr):  # Windows consoles choke on Urdu/emoji
    try:
        _stream.reconfigure(errors="backslashreplace")
    except (AttributeError, ValueError, OSError):
        pass

from common import (  # noqa: E402
    LANGUAGES, RESULTS_DIR, fact_coverage, grounding_check, load_eval_set,
    looks_like_refusal, normalize_text, percentile,
)

K_VALUES = (1, 3, 5, 8)
SYSTEMS = ("dense", "keyword", "hybrid", "hybrid_ru")
# Target used to pick the recommended threshold: the highest threshold that
# still lets at least this share of ANSWERABLE questions through the gate.
MIN_ANSWERABLE_RECALL = 0.98


def _url_key(url):
    return (url or "").strip().rstrip("/").lower()


def _timestamp():
    return datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")


def _fmt(x, digits=3):
    return "-" if x is None else f"{x:.{digits}f}"


# =============================================================
# RETRIEVAL MODE
# =============================================================

def _rank_lists(question, collection, model):
    """{system: (metas, scores, seconds)} for one question."""
    import database
    import rag

    out = {}
    t = time.perf_counter()
    emb = model.encode(question).tolist()
    res = collection.query(query_embeddings=[emb], n_results=8, include=["metadatas", "distances"])
    space = database._collection_space(collection)
    out["dense"] = (
        res["metadatas"][0],
        [database._semantic_score(d, space) for d in res["distances"][0]],
        time.perf_counter() - t,
    )
    t = time.perf_counter()
    _c, metas, scores, _ids = database._keyword_search(question, collection, top_k=8)
    out["keyword"] = (metas, scores, time.perf_counter() - t)
    t = time.perf_counter()
    _c, metas, scores, _ids = database.search(question, collection, model, top_k=8)
    out["hybrid"] = (metas, scores, time.perf_counter() - t)
    t = time.perf_counter()
    _c, metas, scores = rag._retrieve(question, None, collection)
    out["hybrid_ru"] = (metas, scores, time.perf_counter() - t)
    return out


def _first_hit_rank(metas, expected):
    for i, meta in enumerate(metas or []):
        if _url_key((meta or {}).get("source")) in expected:
            return i + 1
    return None


def _hit_metrics(ranks):
    n = len(ranks)
    if not n:
        return {"n": 0}
    m = {"n": n}
    for k in K_VALUES:
        m[f"hit@{k}"] = sum(1 for r in ranks if r is not None and r <= k) / n
    m["mrr@8"] = sum(1.0 / r for r in ranks if r is not None) / n
    return m


def _threshold_table(rows, key):
    """Precision/recall of 'answerable' (best score >= t) across thresholds."""
    ans = [r[key] for r in rows if r["answerable"]]
    una = [r[key] for r in rows if not r["answerable"]]
    hi = max(ans + una) if ans or una else 1.0
    table = []
    t = 0.0
    while t <= hi + 1e-9:
        tp = sum(1 for s in ans if s >= t)
        fp = sum(1 for s in una if s >= t)
        recall = tp / len(ans) if ans else None
        rejection = (len(una) - fp) / len(una) if una else None
        precision = tp / (tp + fp) if tp + fp else None
        table.append({
            "threshold": round(t, 2),
            "answerable_recall": recall,
            "unanswerable_rejected": rejection,
            "precision": precision,
            "balanced_accuracy": (recall + rejection) / 2 if recall is not None and rejection is not None else None,
        })
        t += 0.05
    return table


def _recommend(table):
    """Highest threshold keeping >= MIN_ANSWERABLE_RECALL of answerable questions."""
    ok = [r for r in table if r["answerable_recall"] is not None and r["answerable_recall"] >= MIN_ANSWERABLE_RECALL]
    return max(ok, key=lambda r: r["threshold"]) if ok else None


def _dist(values):
    if not values:
        return {}
    return {
        "min": min(values), "p10": percentile(values, 10), "median": percentile(values, 50),
        "p90": percentile(values, 90), "max": max(values),
    }


def run_retrieval(args):
    import config
    import rag

    items = load_eval_set()
    collection = rag._initialize()
    model = rag.get_embedding_model()
    rag._retrieve("warm up", None, collection)  # builds the keyword index once

    rows = []
    for n, item in enumerate(items, 1):
        lists = _rank_lists(item["question"], collection, model)
        expected = {_url_key(u) for u in item.get("expected_source_urls") or []}
        row = {
            "id": item["id"], "question": item["question"], "language": item["language"],
            "topic": item.get("topic"), "answerable": item["answerable"],
            "bypasses_gate": rag.bypasses_relevance_gate(item["question"], None),
        }
        for system, (metas, scores, secs) in lists.items():
            row[f"{system}_rank"] = _first_hit_rank(metas, expected) if item["answerable"] else None
            row[f"{system}_top"] = max(scores) if scores else 0.0
            row[f"{system}_ms"] = secs * 1000
            row[f"{system}_top_urls"] = [(m or {}).get("source") for m in metas[:3]]
        rows.append(row)
        if n % 25 == 0:
            print(f"  {n}/{len(items)} questions")

    answerable = [r for r in rows if r["answerable"]]
    metrics = {}
    for system in SYSTEMS:
        metrics[system] = {"all": _hit_metrics([r[f"{system}_rank"] for r in answerable])}
        for lang in LANGUAGES:
            metrics[system][lang] = _hit_metrics([r[f"{system}_rank"] for r in answerable if r["language"] == lang])
        metrics[system]["latency_ms_mean"] = sum(r[f"{system}_ms"] for r in rows) / len(rows)

    topics = sorted({r["topic"] for r in answerable})
    by_topic = {
        t: _hit_metrics([r["hybrid_ru_rank"] for r in answerable if r["topic"] == t]) for t in topics
    }

    thresholds = {s: _threshold_table(rows, f"{s}_top") for s in ("hybrid_ru", "dense")}
    recommended = _recommend(thresholds["hybrid_ru"])
    current = config.RAG_MIN_SCORE
    cur_row = min(thresholds["hybrid_ru"], key=lambda r: abs(r["threshold"] - current))
    distributions = {
        "answerable": _dist([r["hybrid_ru_top"] for r in answerable]),
        "unanswerable": _dist([r["hybrid_ru_top"] for r in rows if not r["answerable"]]),
    }
    # Answerable questions the current threshold would gate (false refusals).
    gated_answerable = [
        {"id": r["id"], "question": r["question"], "top": r["hybrid_ru_top"]}
        for r in answerable if r["hybrid_ru_top"] < current and not r["bypasses_gate"]
    ]
    passed_unanswerable = [
        {"id": r["id"], "question": r["question"], "top": r["hybrid_ru_top"]}
        for r in rows if not r["answerable"] and r["hybrid_ru_top"] >= current
    ]

    result = {
        "mode": "retrieval", "timestamp": _timestamp(), "n_questions": len(rows),
        "n_answerable": len(answerable), "n_unanswerable": len(rows) - len(answerable),
        "language_counts": {lang: sum(1 for r in rows if r["language"] == lang) for lang in LANGUAGES},
        "kb_chunks": collection.count(), "top_k": config.TOP_K_RESULTS,
        "metrics": metrics, "by_topic_hybrid_ru": by_topic,
        "threshold_tables": thresholds, "recommended_threshold": recommended,
        "current_threshold": current, "current_threshold_row": cur_row,
        "top_score_distributions": distributions,
        "gated_answerable_at_current": gated_answerable,
        "passed_unanswerable_at_current": passed_unanswerable,
        "rows": rows,
    }
    md = _retrieval_markdown(result)
    _write_outputs("retrieval", result, md)
    print(md)


def _retrieval_markdown(res):
    lines = [
        "## Retrieval evaluation",
        "",
        f"Run {res['timestamp']} UTC on the local knowledge base ({res['kb_chunks']} chunks), "
        f"{res['n_questions']} questions: {res['n_answerable']} answerable, {res['n_unanswerable']} unanswerable "
        f"(en {res['language_counts']['en']}, roman_urdu {res['language_counts']['roman_urdu']}, "
        f"mixed {res['language_counts']['mixed']}). A hit = a retrieved chunk from one of the question's "
        "expected source pages. Silver eval set - see eval/README.md.",
        "",
        "### Hit rate and MRR (answerable questions, top-8)",
        "",
        "| System | Hit@1 | Hit@3 | Hit@5 | Hit@8 | MRR@8 | mean latency (ms) |",
        "|---|---|---|---|---|---|---|",
    ]
    names = {
        "dense": "dense only (embeddings)", "keyword": "keyword only (TF-IDF)",
        "hybrid": "hybrid (dense + keyword)", "hybrid_ru": "hybrid + Roman-Urdu expansion (production)",
    }
    for s in SYSTEMS:
        m = res["metrics"][s]["all"]
        lines.append(
            f"| {names[s]} | {_fmt(m['hit@1'])} | {_fmt(m['hit@3'])} | {_fmt(m['hit@5'])} | "
            f"{_fmt(m['hit@8'])} | {_fmt(m['mrr@8'])} | {res['metrics'][s]['latency_ms_mean']:.0f} |"
        )
    lines += ["", "### By language (Hit@1 / Hit@8 / MRR@8)", "",
              "| System | en | roman_urdu | mixed |", "|---|---|---|---|"]
    for s in SYSTEMS:
        cells = []
        for lang in LANGUAGES:
            m = res["metrics"][s][lang]
            cells.append(f"{_fmt(m.get('hit@1'), 2)} / {_fmt(m.get('hit@8'), 2)} / {_fmt(m.get('mrr@8'), 2)} (n={m['n']})")
        lines.append(f"| {names[s]} | " + " | ".join(cells) + " |")
    lines += ["", "### Production retrieval by topic", "", "| Topic | n | Hit@1 | Hit@8 | MRR@8 |", "|---|---|---|---|---|"]
    for t, m in res["by_topic_hybrid_ru"].items():
        lines.append(f"| {t} | {m['n']} | {_fmt(m['hit@1'], 2)} | {_fmt(m['hit@8'], 2)} | {_fmt(m['mrr@8'], 2)} |")

    d = res["top_score_distributions"]
    lines += [
        "", "### Relevance threshold (best hybrid score of production retrieval)", "",
        "| Questions | min | p10 | median | p90 | max |", "|---|---|---|---|---|---|",
    ]
    for name in ("answerable", "unanswerable"):
        x = d[name]
        lines.append(f"| {name} | {_fmt(x.get('min'), 2)} | {_fmt(x.get('p10'), 2)} | {_fmt(x.get('median'), 2)} | "
                     f"{_fmt(x.get('p90'), 2)} | {_fmt(x.get('max'), 2)} |")
    lines += ["", "| Threshold | answerable kept (recall) | unanswerable rejected | precision | balanced acc. |",
              "|---|---|---|---|---|"]
    for r in res["threshold_tables"]["hybrid_ru"]:
        if r["threshold"] > 1.6:
            break
        lines.append(f"| {r['threshold']:.2f} | {_fmt(r['answerable_recall'])} | {_fmt(r['unanswerable_rejected'])} | "
                     f"{_fmt(r['precision'])} | {_fmt(r['balanced_accuracy'])} |")
    rec = res["recommended_threshold"]
    cur = res["current_threshold_row"]
    lines += [
        "",
        f"Highest threshold keeping >= {MIN_ANSWERABLE_RECALL:.0%} of answerable questions: "
        + (f"**{rec['threshold']:.2f}** (rejects {_fmt(rec['unanswerable_rejected'])} of unanswerable)." if rec else "none."),
        f"Configured RAG_MIN_SCORE = {res['current_threshold']:.2f}: answerable kept {_fmt(cur['answerable_recall'])}, "
        f"unanswerable rejected {_fmt(cur['unanswerable_rejected'])}.",
        f"Answerable questions gated at the configured threshold: {len(res['gated_answerable_at_current'])}"
        + "".join(f"\n- {g['id']} ({g['top']:.2f}): {g['question']}" for g in res["gated_answerable_at_current"]),
        f"Unanswerable questions that still pass the gate (left to the LLM's own refusal): "
        f"{len(res['passed_unanswerable_at_current'])}"
        + "".join(f"\n- {g['id']} ({g['top']:.2f}): {g['question']}" for g in res["passed_unanswerable_at_current"]),
    ]
    return "\n".join(lines) + "\n"


# =============================================================
# END-TO-END MODE
# =============================================================

JUDGE_PROMPT = """You are grading a university helpdesk chatbot for FAITHFULNESS.
Decide whether every factual statement in the ANSWER is supported by the CONTEXT
(or is a generic courtesy / a statement that the information is unavailable).
Reply with JSON only: {{"faithful": true|false, "unsupported": ["short quote", ...]}}

<context>
{context}
</context>

<question>
{question}
</question>

<answer>
{answer}
</answer>"""


def _sample(items, limit, seed):
    """Stratified, deterministic sample: ~25% unanswerable, rest answerable
    spread over languages in proportion."""
    rng = random.Random(seed)
    unans = [i for i in items if not i["answerable"]]
    ans = [i for i in items if i["answerable"]]
    n_un = min(len(unans), max(1, round(limit * 0.25)))
    n_ans = min(len(ans), limit - n_un)
    picked = rng.sample(unans, n_un)
    by_lang = {lang: [i for i in ans if i["language"] == lang] for lang in LANGUAGES}
    quotas = {lang: round(n_ans * len(v) / len(ans)) for lang, v in by_lang.items()}
    while sum(quotas.values()) > n_ans:
        quotas[max(quotas, key=quotas.get)] -= 1
    while sum(quotas.values()) < n_ans:
        quotas["en"] += 1
    for lang, v in by_lang.items():
        picked += rng.sample(v, min(len(v), quotas[lang]))
    rng.shuffle(picked)
    return picked


def _judge(rag, question, chunks, answer):
    prompt = JUDGE_PROMPT.format(context="\n\n---\n\n".join(chunks), question=question, answer=answer)
    raw = rag._llm_chat([{"role": "user", "content": prompt}], 0.0, 600)
    start, end = raw.find("{"), raw.rfind("}")
    try:
        verdict = json.loads(raw[start:end + 1])
        return {"faithful": bool(verdict.get("faithful")), "unsupported": verdict.get("unsupported") or []}
    except (ValueError, TypeError):
        return {"faithful": None, "raw": raw[:300]}


def run_e2e(args):
    import config
    import rag
    from language_detect import detect_language, normalize_for_prompt

    items = _sample(load_eval_set(), args.limit, args.seed)
    providers = [p.strip().lower() for p in args.provider.split(",") if p.strip()]
    rag._initialize()
    config.USE_LOCAL_LLM = providers == ["ollama"]

    all_rows = []
    for provider in providers:
        if provider != "ollama":
            config.CLOUD_LLM_ORDER = [provider]
        sleep = args.sleep if args.sleep is not None else (35.0 if provider == "groq" else 5.0)
        print(f"\n=== provider {provider}: {len(items)} questions, {sleep:.0f}s pause after each LLM call ===")
        for n, item in enumerate(items, 1):
            lang = normalize_for_prompt(detect_language(item["question"])["language"])
            row = {"provider": provider, "id": item["id"], "question": item["question"],
                   "language": item["language"], "answerable": item["answerable"]}
            for attempt in range(args.retries + 1):
                trace = {}
                t = time.perf_counter()
                try:
                    answer, answered, sources = rag.ask_detailed(item["question"], language=lang, trace=trace)
                    row.update(answer=answer, answered=answered, sources=sources, error=None)
                except rag.LLMUnavailableError as exc:
                    row.update(answer=None, answered=None, sources=None, error=str(exc)[:300])
                row["seconds"] = time.perf_counter() - t
                row["gated"] = trace.get("gated", False)
                row["top_score"] = max(trace.get("scores") or [0.0])
                if row["error"] is None or attempt == args.retries:
                    break
                print(f"  [{item['id']}] LLM unavailable, retrying in 60s ({attempt + 1}/{args.retries})")
                time.sleep(60)

            chunks = trace.get("chunks") or []
            if row["answer"] is not None and not row["gated"]:
                ok, bad = grounding_check(row["answer"], chunks + [item["question"]])
                row["claims_supported"] = ok
                row["claims_unsupported"] = bad
                if args.judge and row["answered"]:
                    row["judge"] = _judge(rag, item["question"], chunks, row["answer"])
            if item["answerable"] and row["answer"] is not None:
                row["fact_coverage"] = fact_coverage(item.get("key_facts") or [], row["answer"])
            if not item["answerable"] and row["answer"] is not None:
                row["refused"] = row["answered"] is False or looks_like_refusal(row["answer"])
            status = "ERR" if row["error"] else ("gated" if row["gated"] else ("answered" if row["answered"] else "no-info"))
            print(f"  {n:>2}/{len(items)} [{item['id']}] {status} {row['seconds']:.1f}s")
            all_rows.append(row)
            if not row["gated"] and n < len(items):
                time.sleep(sleep)

    summary = {p: _e2e_summary([r for r in all_rows if r["provider"] == p]) for p in providers}
    result = {"mode": "e2e", "timestamp": _timestamp(), "providers": providers, "limit": args.limit,
              "seed": args.seed, "rag_min_score": config.RAG_MIN_SCORE, "judge": args.judge,
              "summary": summary, "rows": all_rows}
    md = _e2e_markdown(result)
    _write_outputs("e2e", result, md)
    print(md)


def rescore_e2e(path):
    """Recompute key-fact coverage, refusals and the summary of a saved e2e
    run (e.g. after fixing a key fact or the refusal detector) without
    calling the LLM again. Grounding results are kept as saved."""
    with open(path, encoding="utf-8") as fh:
        result = json.load(fh)
    items = {i["id"]: i for i in load_eval_set()}
    for row in result["rows"]:
        item = items.get(row["id"])
        if item is None or row.get("answer") is None:
            continue
        if item["answerable"]:
            row["fact_coverage"] = fact_coverage(item.get("key_facts") or [], row["answer"])
        else:
            row["refused"] = row["answered"] is False or looks_like_refusal(row["answer"])
    result["summary"] = {p: _e2e_summary([r for r in result["rows"] if r["provider"] == p]) for p in result["providers"]}
    result["rescored_at"] = _timestamp()
    md = _e2e_markdown(result)
    _write_outputs("e2e", result, md)
    print(md)


def _e2e_summary(rows):
    done = [r for r in rows if r["error"] is None]
    ans = [r for r in done if r["answerable"]]
    una = [r for r in done if not r["answerable"]]
    llm = [r for r in done if not r["gated"]]
    claims_ok = sum(len(r.get("claims_supported", [])) for r in llm)
    claims_bad = sum(len(r.get("claims_unsupported", [])) for r in llm)
    judged = [r["judge"]["faithful"] for r in done if r.get("judge") and r["judge"].get("faithful") is not None]
    llm_secs = [r["seconds"] for r in llm]
    gate_secs = [r["seconds"] for r in done if r["gated"]]
    return {
        "questions": len(rows), "errors": len(rows) - len(done),
        "answerable": len(ans), "unanswerable": len(una),
        "answerable_answered_rate": sum(1 for r in ans if r["answered"]) / len(ans) if ans else None,
        "answerable_gated": sum(1 for r in ans if r["gated"]),
        "key_fact_coverage_mean": sum(r.get("fact_coverage", 0) for r in ans) / len(ans) if ans else None,
        "key_fact_full_coverage_rate": sum(1 for r in ans if r.get("fact_coverage") == 1.0) / len(ans) if ans else None,
        "claims_checked": claims_ok + claims_bad,
        "unsupported_claim_rate": claims_bad / (claims_ok + claims_bad) if claims_ok + claims_bad else None,
        "answers_with_unsupported_claim": sum(1 for r in llm if r.get("claims_unsupported")),
        "llm_answers": len(llm),
        "unanswerable_correct_refusal_rate": sum(1 for r in una if r.get("refused")) / len(una) if una else None,
        "unanswerable_gated": sum(1 for r in una if r["gated"]),
        "judge_faithful_rate": sum(1 for j in judged if j) / len(judged) if judged else None,
        "latency_llm_p50_s": percentile(llm_secs, 50), "latency_llm_p95_s": percentile(llm_secs, 95),
        "latency_gated_p50_s": percentile(gate_secs, 50),
        "sources_attached_rate": (
            sum(1 for r in done if r["answered"] and r.get("sources")) / max(1, sum(1 for r in done if r["answered"]))
        ),
    }


def _e2e_markdown(res):
    lines = [
        "## End-to-end evaluation (sample)",
        "",
        f"Run {res['timestamp']} UTC, stratified sample of {res['limit']} questions (seed {res['seed']}), "
        f"RAG_MIN_SCORE {res['rag_min_score']:.2f}, LLM-as-judge {'on' if res['judge'] else 'off'}"
        + (f"; re-scored {res['rescored_at']} UTC without new LLM calls." if res.get("rescored_at") else "."),
        "",
        "| Metric | " + " | ".join(res["providers"]) + " |",
        "|---|" + "---|" * len(res["providers"]),
    ]
    rows = [
        ("questions (errors)", lambda s: f"{s['questions']} ({s['errors']})"),
        ("answerable / unanswerable", lambda s: f"{s['answerable']} / {s['unanswerable']}"),
        ("answerable: answered rate", lambda s: _fmt(s["answerable_answered_rate"])),
        ("answerable: wrongly gated", lambda s: str(s["answerable_gated"])),
        ("key-fact coverage (mean)", lambda s: _fmt(s["key_fact_coverage_mean"])),
        ("answers with all key facts", lambda s: _fmt(s["key_fact_full_coverage_rate"])),
        ("claims checked (numbers/dates/emails/phones)", lambda s: str(s["claims_checked"])),
        ("unsupported-claim rate (hallucination proxy)", lambda s: _fmt(s["unsupported_claim_rate"])),
        ("LLM answers with >= 1 unsupported claim", lambda s: f"{s['answers_with_unsupported_claim']} / {s['llm_answers']}"),
        ("unanswerable: correct refusal rate", lambda s: _fmt(s["unanswerable_correct_refusal_rate"])),
        ("unanswerable: refused by the gate", lambda s: str(s["unanswerable_gated"])),
        ("answered replies with sources", lambda s: _fmt(s["sources_attached_rate"])),
        ("LLM-judge faithful rate", lambda s: _fmt(s["judge_faithful_rate"])),
        ("latency p50 / p95, LLM answers (s)", lambda s: f"{_fmt(s['latency_llm_p50_s'], 1)} / {_fmt(s['latency_llm_p95_s'], 1)}"),
        ("latency p50, gated (no LLM) (s)", lambda s: _fmt(s["latency_gated_p50_s"], 2)),
    ]
    for label, fn in rows:
        lines.append(f"| {label} | " + " | ".join(fn(res["summary"][p]) for p in res["providers"]) + " |")
    bad = [(r["id"], r["claims_unsupported"]) for r in res["rows"] if r.get("claims_unsupported")]
    if bad:
        lines += ["", "Unsupported claims found (review manually - the check is a strict string match):"]
        lines += [f"- {i}: {', '.join(v for _k, v in c)}" for i, c in bad]
    return "\n".join(lines) + "\n"


# =============================================================
# OUTPUT
# =============================================================

def _write_outputs(mode, result, md):
    os.makedirs(RESULTS_DIR, exist_ok=True)
    stamp = result["timestamp"]
    with open(os.path.join(RESULTS_DIR, f"{mode}_{stamp}.json"), "w", encoding="utf-8") as fh:
        json.dump(result, fh, ensure_ascii=False, indent=2)
    for name in (f"{mode}_{stamp}.md", f"latest_{mode}.md"):
        with open(os.path.join(RESULTS_DIR, name), "w", encoding="utf-8") as fh:
            fh.write(md)
    _write_summary()
    print(f"\nWrote eval/results/{mode}_{stamp}.json/.md and refreshed latest_summary.md")


def _write_summary():
    parts = [
        "# UniAssist RAG evaluation - latest results",
        "",
        "Generated by `python eval/run_eval.py`; only measured numbers appear here. "
        "The eval set is a silver set generated from knowledge-base chunks and still "
        "needs human review (eval/README.md).",
        "",
    ]
    for mode in ("retrieval", "e2e"):
        path = os.path.join(RESULTS_DIR, f"latest_{mode}.md")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as fh:
                parts.append(fh.read())
        else:
            parts.append(f"## {mode}\n\nNot run yet.\n")
    with open(os.path.join(RESULTS_DIR, "latest_summary.md"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(parts))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--mode", choices=("retrieval", "e2e"), required=True)
    parser.add_argument("--limit", type=int, default=20, help="e2e: questions to run (keep <= 30 on free tiers)")
    parser.add_argument("--provider", default="groq", help="e2e: comma list of cloudflare,groq,gemini or ollama")
    parser.add_argument("--seed", type=int, default=7, help="e2e: sampling seed")
    parser.add_argument("--sleep", type=float, default=None,
                        help="e2e: seconds to wait after each LLM call (default 35 for groq's 8K tokens/min, else 5)")
    parser.add_argument("--retries", type=int, default=1, help="e2e: retries after an LLM failure (60 s apart)")
    parser.add_argument("--judge", action="store_true", help="e2e: add an LLM-as-judge faithfulness check")
    parser.add_argument("--rescore", metavar="E2E_JSON",
                        help="e2e: re-score a saved results/e2e_*.json without calling the LLM")
    args = parser.parse_args()
    if args.mode == "e2e" and args.rescore:
        rescore_e2e(args.rescore)
    elif args.mode == "retrieval":
        run_retrieval(args)
    else:
        run_e2e(args)


if __name__ == "__main__":
    main()
