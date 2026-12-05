"""Cloudflare Workers AI as an LLM provider, held to a daily neuron budget.

Workers AI bills in "neurons"; every account gets a free allocation each day
(reset at 00:00 UTC). This module never lets UniAssist spend more than
CLOUDFLARE_DAILY_NEURON_BUDGET in a UTC day:

  - before a call it reserves the worst case for that request (prompt tokens
    estimated from its length, plus the full max_tokens of output) and skips
    Cloudflare if that wouldn't fit — the caller then falls through to the
    next provider (Groq / Gemini);
  - after the call it books the neurons Cloudflare reports in `usage`;
  - if Cloudflare says the daily allocation is used up, Cloudflare is off
    until the next UTC day.

The running total is kept in a small JSON file so a restart doesn't reset it.
"""

import json
import os
import threading
from datetime import datetime, timezone

import requests

import config

_lock = threading.Lock()

# Neurons per token (Cloudflare's published per-model prices, converted at
# 1,000 neurons = USD 0.011). Unknown models use deliberately high rates.
_RATES = {
    "@cf/openai/gpt-oss-120b": (0.0319, 0.0682),
    "@cf/openai/gpt-oss-20b": (0.0182, 0.0273),
    "@cf/meta/llama-3.3-70b-instruct-fp8-fast": (0.0267, 0.2049),
    "@cf/meta/llama-3.1-8b-instruct-fast": (0.0040, 0.0350),
}
_DEFAULT_RATES = (0.06, 0.25)


class CloudflareBudgetExceeded(RuntimeError):
    """Today's budget can't cover this request — use the next provider."""


def configured():
    return bool(config.CLOUDFLARE_ACCOUNT_ID and config.CLOUDFLARE_AI_TOKEN)


def _today():
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def _load():
    try:
        with open(config.CLOUDFLARE_USAGE_FILE, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        data = {}
    if data.get("date") != _today():
        data = {"date": _today(), "neurons": 0.0, "reserved": 0.0, "exhausted": False, "calls": 0}
    data["reserved"] = 0.0 if data.get("reserved") is None else data["reserved"]
    return data


def _save(data):
    os.makedirs(os.path.dirname(config.CLOUDFLARE_USAGE_FILE), exist_ok=True)
    tmp = config.CLOUDFLARE_USAGE_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh)
    os.replace(tmp, config.CLOUDFLARE_USAGE_FILE)


def usage():
    """{date, neurons, budget, remaining, exhausted, calls} for the health page."""
    with _lock:
        data = _load()
    budget = config.CLOUDFLARE_DAILY_NEURON_BUDGET
    return {
        "date": data["date"],
        "neurons": round(data["neurons"], 1),
        "budget": budget,
        "remaining": round(max(0.0, budget - data["neurons"]), 1),
        "exhausted": bool(data.get("exhausted")) or data["neurons"] >= budget,
        "calls": data.get("calls", 0),
    }


def _worst_case(messages, max_tokens):
    rate_in, rate_out = _RATES.get(config.CLOUDFLARE_AI_MODEL, _DEFAULT_RATES)
    chars = sum(len(str(m.get("content") or "")) for m in messages)
    prompt_tokens = chars / 3.0 + 20 * len(messages)  # generous: ~4 chars per token
    return prompt_tokens * rate_in + max_tokens * rate_out


def _reserve(amount):
    with _lock:
        data = _load()
        budget = config.CLOUDFLARE_DAILY_NEURON_BUDGET
        if data.get("exhausted"):
            raise CloudflareBudgetExceeded("Cloudflare's free allocation is used up for today")
        if data["neurons"] + data["reserved"] + amount > budget:
            raise CloudflareBudgetExceeded(
                f"Cloudflare daily budget reached ({data['neurons']:.0f}/{budget} neurons used)"
            )
        data["reserved"] += amount
        _save(data)


def _settle(reserved, spent=None, exhausted=False):
    with _lock:
        data = _load()
        data["reserved"] = max(0.0, data["reserved"] - reserved)
        if spent is not None:
            data["neurons"] += spent
            data["calls"] = data.get("calls", 0) + 1
        if exhausted:
            data["exhausted"] = True
        _save(data)


def chat(messages, temperature, max_tokens, timeout=None):
    """Send a chat completion; returns the assistant text or raises."""
    if not configured():
        raise RuntimeError("Cloudflare Workers AI is not configured")
    max_tokens = min(int(max_tokens), config.CLOUDFLARE_MAX_TOKENS)
    reserve = _worst_case(messages, max_tokens)
    _reserve(reserve)
    model = config.CLOUDFLARE_AI_MODEL
    body = {"model": model, "messages": messages, "max_tokens": max_tokens, "temperature": temperature}
    if "gpt-oss" in model:
        body["reasoning_effort"] = "low"
    try:
        resp = requests.post(
            f"https://api.cloudflare.com/client/v4/accounts/{config.CLOUDFLARE_ACCOUNT_ID}/ai/v1/chat/completions",
            headers={"Authorization": f"Bearer {config.CLOUDFLARE_AI_TOKEN}", "Content-Type": "application/json"},
            json=body,
            timeout=timeout or config.CLOUD_LLM_TIMEOUT,
        )
    except Exception:
        # Unknown whether anything was charged; book the reservation to be safe.
        _settle(reserve, spent=reserve)
        raise
    if resp.status_code != 200:
        text = resp.text[:300]
        # Daily free allocation used up (error 4006) or rate limited: stop
        # using Cloudflare for the rest of the UTC day.
        used_up = resp.status_code == 429 or "4006" in text or "neurons" in text.lower()
        _settle(reserve, spent=0.0, exhausted=used_up)
        raise RuntimeError(f"Cloudflare HTTP {resp.status_code}: {text}")
    data = resp.json()
    used = data.get("usage") or {}
    neurons = used.get("neurons")
    if not isinstance(neurons, (int, float)):
        rate_in, rate_out = _RATES.get(model, _DEFAULT_RATES)
        neurons = (used.get("prompt_tokens") or 0) * rate_in + (used.get("completion_tokens") or max_tokens) * rate_out
    _settle(reserve, spent=float(neurons))
    choices = data.get("choices") or []
    content = ((choices[0].get("message") or {}).get("content") or "") if choices else ""
    if not content.strip():
        raise RuntimeError("Cloudflare returned empty content")
    return content
