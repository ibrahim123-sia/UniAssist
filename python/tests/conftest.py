"""
Shared pytest setup for the Python AI service.

The suite runs with NO network, NO LLM keys and NO model downloads:
  - every LLM call, the embedding model and Chroma are mocked per test;
  - heavy optional packages (torch-backed sentence-transformers, chromadb,
    ollama, groq, faster-whisper, boto3) are replaced by empty stub modules
    when they are not installed, so CI can skip installing them. When they
    ARE installed (a dev machine) the real modules are imported but never
    exercised.
"""

import os
import sys
import types

PYTHON_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, PYTHON_DIR)
sys.path.insert(0, os.path.join(PYTHON_DIR, "eval"))

# Deterministic settings, set before config/api read the environment
# (python-dotenv never overrides variables that already exist).
os.environ["ENABLE_API_DOCS"] = "false"
os.environ["RAG_MIN_SCORE"] = "0.55"
os.environ["USE_LOCAL_LLM"] = "false"


def _stub(name, **attrs):
    module = types.ModuleType(name)
    module.__dict__.update(attrs)
    sys.modules[name] = module
    return module


def _ensure_importable(name, **attrs):
    try:
        __import__(name)
    except ImportError:
        _stub(name, **attrs)


class _StubError(Exception):
    pass


def _unavailable(*_args, **_kwargs):
    raise RuntimeError("stubbed dependency: not available in the test environment")


_ensure_importable("chromadb", PersistentClient=_unavailable, Client=_unavailable)
_ensure_importable("ollama", Client=_unavailable, ResponseError=_StubError)
_ensure_importable("sentence_transformers", SentenceTransformer=_unavailable)
_ensure_importable("groq", Groq=_unavailable)
_ensure_importable("faster_whisper", WhisperModel=_unavailable, decode_audio=_unavailable)
