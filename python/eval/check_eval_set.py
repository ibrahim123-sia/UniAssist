"""
CHECK_EVAL_SET.PY - Validate eval_set.jsonl against the local knowledge base
============================================================================

For every answerable question:
  - each `anchor_chunk_ids` entry must exist in the local Chroma store;
  - each key fact must appear in the anchor chunk text (so the "right
    answer" really is in the KB);
  - `expected_source_urls` is rebuilt as the anchor pages PLUS every
    near-duplicate page (jinnah.edu publishes the same text on several URLs:
    a chunk counts when it contains all key facts and shares >= 60% of its
    words with an anchor chunk).

Unanswerable questions are not checked automatically: deciding that the KB
really does not answer them needs a human (see README.md).

Usage (from python/):
    python eval/check_eval_set.py          # report problems only
    python eval/check_eval_set.py --write  # also rewrite expected_source_urls

Needs the local ChromaDB (python/chroma_db); no embedding model, no LLM.
"""

import argparse
import gc
import os
import re
import shutil
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from common import fact_present, load_eval_set, normalize_text, save_eval_set  # noqa: E402

NEAR_DUP_JACCARD = 0.6
_WORD_RE = re.compile(r"[a-z0-9]+")


def _body_words(doc):
    # Drop the "Page title - Muhammad Ali Jinnah University" prefix line so
    # two pages with different titles but the same paragraph still match.
    lines = (doc or "").split("\n\n", 1)
    body = lines[1] if len(lines) > 1 else lines[0]
    return set(_WORD_RE.findall(body.lower()))


def _read_kb():
    """Every chunk (ids, documents, metadatas) in the local Chroma store, or
    None when there is no knowledge base.

    Opening a PersistentClient rewrites chroma.sqlite3 even when only reading,
    so the store is read from a throwaway copy and python/chroma_db is never
    opened by Chroma here.
    """
    import config
    import database  # local import: needs chromadb
    from kb_snapshot import _copy_consistent  # SQLite-safe copy of chroma_db/

    source = config.CHROMA_DB_PATH
    if not os.path.isdir(source):
        return None
    tmp = tempfile.mkdtemp(prefix="uniassist-eval-chroma-")
    try:
        config.CHROMA_DB_PATH = os.path.join(tmp, "chroma_db")
        _copy_consistent(source, config.CHROMA_DB_PATH)
        col = database.get_existing_collection()
        return None if col is None else col.get(include=["documents", "metadatas"])
    finally:
        config.CHROMA_DB_PATH = source
        # Release the client on the copy so its files can be deleted (Windows
        # refuses to remove a SQLite file that is still open).
        client = database._client[1] if database._client else None
        database._client = None
        if client is not None and hasattr(client, "clear_system_cache"):
            client.clear_system_cache()
        client = col = None
        gc.collect()
        shutil.rmtree(tmp, ignore_errors=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--write", action="store_true", help="rewrite expected_source_urls in eval_set.jsonl")
    args = parser.parse_args()

    data = _read_kb()
    if data is None:
        sys.exit("No local knowledge base (python/chroma_db) - nothing to check against.")
    docs = dict(zip(data["ids"], data["documents"]))
    metas = dict(zip(data["ids"], [m or {} for m in data["metadatas"]]))
    words = {cid: _body_words(d) for cid, d in docs.items()}
    norm_docs = {cid: normalize_text(d) for cid, d in docs.items()}

    items = load_eval_set()
    problems = 0
    for item in items:
        if not item.get("answerable"):
            continue
        anchors = item.get("anchor_chunk_ids") or []
        missing = [a for a in anchors if a not in docs]
        if missing or not anchors:
            print(f"[{item['id']}] missing anchor chunk(s): {missing or '(none given)'}")
            problems += 1
            continue
        anchor_text = "\n".join(docs[a] for a in anchors)
        absent = [f for f in item.get("key_facts", []) if not fact_present(f, anchor_text)]
        if absent:
            print(f"[{item['id']}] key fact(s) not in anchor text: {absent}")
            problems += 1

        urls = []
        for a in anchors:
            url = metas[a].get("source")
            if url and url not in urls:
                urls.append(url)
        facts = item.get("key_facts", [])
        for cid, doc in docs.items():
            url = metas[cid].get("source")
            if not url or url in urls or cid in anchors:
                continue
            if facts and not all(fact_present(f, norm_docs[cid], normalized=True) for f in facts):
                continue
            w = words[cid]
            for a in anchors:
                aw = words[a]
                union = len(w | aw)
                if union and len(w & aw) / union >= NEAR_DUP_JACCARD:
                    urls.append(url)
                    break
        item["expected_source_urls"] = urls

    n_ans = sum(1 for i in items if i.get("answerable"))
    print(f"{len(items)} questions ({n_ans} answerable), {problems} problem(s).")
    if args.write:
        save_eval_set(items)
        print("expected_source_urls rewritten.")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
