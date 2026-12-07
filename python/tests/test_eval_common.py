"""Text matching / grounding helpers used by the evaluation harness."""

from common import extract_claims, fact_coverage, fact_present, grounding_check, looks_like_refusal, percentile


def test_fact_matching_normalises_numbers_and_markdown():
    assert fact_present("3,000", "The fee is **PKR 3000**.")
    assert fact_present("7 years", "Maximum: 7.0 years")
    assert fact_present("December 12, 2026|12 December 2026", "Apply by 12 December 2026")
    assert fact_present("0348-1116258", "call 0348‑1116258")


def test_short_alternatives_must_stand_alone():
    assert fact_present("2|two", "up to 2 courses")
    assert not fact_present("2|two", "costs 25,000")
    assert not fact_present("no", "not now")


def test_fact_coverage():
    assert fact_coverage(["8:30", "4:30"], "Classes run 8:30 am to 4:30 pm") == 1.0
    assert fact_coverage(["8:30", "4:30"], "Classes start at 8:30") == 0.5
    assert fact_coverage([], "anything") == 1.0


def test_claim_extraction_skips_list_markers_and_single_digits():
    claims = extract_claims("1. Fee is Rs 10,000 per credit hour\n2. Email admissions@jinnah.edu\n3. It takes 4 years")
    kinds = {(k, v) for k, v in claims}
    assert ("number", "10000") in kinds
    assert ("email", "admissions@jinnah.edu") in kinds
    assert all(v not in ("1", "2", "3", "4") for _k, v in claims)


def test_grounding_check_flags_unsupported_claims():
    context = ["Admission fee PKR 20,000. Contact admissions@jinnah.edu or +92-21-111-87-87-87. "
               "Last date to apply: Saturday, December 12, 2026."]
    ok, bad = grounding_check(
        "The admission fee is **PKR 20,000**; apply by December 12, 2026. Call 021-111-878787 "
        "or email admissions@jinnah.edu. The hostel costs Rs 15,000 and the deadline is March 3, 2027.",
        context,
    )
    assert ("number", "15000") in bad
    assert any(k == "date" and "march" in v for k, v in bad)
    assert {k for k, _v in ok} >= {"number", "date", "email", "phone"}


def test_refusal_detection():
    assert looks_like_refusal("I don't have information about that in my database.")
    assert looks_like_refusal("Mujhe iss baare mein database mein koi maloomat nahi mili.")
    assert looks_like_refusal("I can only help with questions about MAJU.")
    assert not looks_like_refusal("The fee is PKR 10,000 per credit hour.")


def test_percentile_nearest_rank():
    assert percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 50) == 5
    assert percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95) == 10
    assert percentile([], 50) is None
