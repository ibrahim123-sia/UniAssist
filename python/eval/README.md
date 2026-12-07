# UniAssist RAG evaluation

Measures how well the chatbot's retrieval and answers work on the real
knowledge base (the local ChromaDB in `python/chroma_db`, imported from
jinnah.edu). Latest measured numbers: [`results/latest_summary.md`](results/latest_summary.md).

## Important: this is a silver set, not a gold set

`eval_set.jsonl` was **generated from knowledge-base chunks** by reading
sampled chunks and writing a question whose answer is in that chunk. Nobody
from the team has reviewed it yet. Until a human has gone through it, treat
the numbers as indicative only:

- some questions may be ambiguous, or answered by other pages too;
- key facts are short strings copied from the chunk, which may be too strict
  (a correct answer phrased differently scores as a miss) or too loose;
- the KB itself mixes MAJU pages with copied pages from sister universities
  (CUST, UCP), old intakes and test pages, so "the right page" is sometimes debatable;
- the 30 unanswerable questions were checked by keyword search to not be
  answered in the KB, but a human should confirm each one.

## What is in the set

183 questions: 153 answerable (99 English, 54 Roman Urdu / mixed variants
of English questions) and 30 unanswerable (24 English, 6 Roman Urdu / mixed:
other universities, general knowledge, MAJU facts that are not in the KB).
Topics: admissions, fees, programs, departments, contacts, scholarships,
policies, faculty, academic calendar, courses, events.

Each line is one JSON object:

| Field | Meaning |
|---|---|
| `id` | `q001`; variants are `q001-ru1` (Roman Urdu) / `q001-mx1` (mixed); unanswerable `u001` |
| `question` | as a student would type it |
| `language` | `en`, `roman_urdu` or `mixed` |
| `topic` | coarse topic label |
| `answerable` | `false` = the KB does not contain the answer |
| `key_facts` | short strings a correct answer must contain; `a\|b` = alternatives |
| `anchor_chunk_ids` | the Chroma chunk(s) the question was written from |
| `expected_source_urls` | pages that count as a correct retrieval (anchor page + near-duplicate copies) |
| `variant_of` | the English question a Roman-Urdu/mixed variant translates |

## How to review (for the team)

1. Open `eval_set.jsonl` and, for each answerable question, look at the
   anchor chunk (admin panel > Knowledge base, or `GET /chunks/{id}`).
   Check that the question is clear, that the chunk really answers it, and
   that `key_facts` are what a correct answer must say. Edit or delete freely.
2. For each unanswerable question, confirm the KB does not answer it
   (search the admin panel). If it does, set `answerable: true` and fill in
   `key_facts` / `anchor_chunk_ids`.
3. Add real student questions from the admin "Unanswered Questions" tab and
   chat logs — those are better than generated ones.
4. Run `python eval/check_eval_set.py --write` to validate the key facts
   against the KB and rebuild `expected_source_urls`.
5. Re-run the evaluation and commit `results/latest_summary.md`.
   Once reviewed, update this section to say who reviewed it and when.

## Running

From `python/` (uses the local KB; the embedding model must be available):

```bash
# Free: retrieval metrics + threshold calibration, no LLM calls
python eval/run_eval.py --mode retrieval

# Spends LLM quota: full /ask pipeline on a small stratified sample
python eval/run_eval.py --mode e2e --limit 20 --provider groq
python eval/run_eval.py --mode e2e --limit 20 --provider groq --judge   # + LLM-as-judge
```

`--mode retrieval` reports Hit@1/3/5/8 and MRR@8 per language for dense-only,
keyword-only, hybrid and hybrid + Roman-Urdu expansion (production), and a
threshold table (answerable kept vs unanswerable rejected) for `RAG_MIN_SCORE`.

`--mode e2e` reports key-fact coverage, a grounding check (emails, phone
numbers, dates and multi-digit numbers in the answer must appear in the
retrieved context or the question; the unsupported-claim rate is a
hallucination proxy, not proof), correct refusals on unanswerable questions,
and latency p50/p95 per provider. On Groq's free tier it waits 35 s after
each LLM call (8K tokens/minute); keep `--limit` at 30 or less.

Raw outputs go to `results/` (git-ignored); `results/latest_summary.md` is
regenerated on every run and is the only committed result file.
