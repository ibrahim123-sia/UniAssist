"""
========================================================
CONFIG.PY - Central Configuration for the RAG Pipeline
========================================================

This file holds ALL settings for the entire pipeline.
When you want to add a new website to scrape, just add
a new entry to the WEBSITES list below. Everything else
will adapt automatically.

HOW TO ADD A NEW WEBSITE:
    1. Add a new dictionary to the WEBSITES list
    2. Set the sitemap_url, allowed_domain, and base_url
    3. Run: python run.py scrape
    4. Run: python run.py build
    That's it! The RAG system will now include that site.
"""

import os             # For interacting with the operating system environment variables and paths
from dotenv import load_dotenv  # For loading environment variables from a .env file


# Load API keys from .env file
load_dotenv()

# Directory containing this file (python/). Data and ChromaDB paths are
# anchored here so they resolve the same no matter which directory the
# process was started from — running from the repo root used to create a
# stray ./chroma_db there.
BASE_DIR = os.path.dirname(os.path.abspath(__file__))


# =============================================================
# WEBSITES TO SCRAPE
# =============================================================
# Each website needs:
#   - name:           A short label (used in logs)
#   - sitemap_url:    The sitemap XML URL to discover pages
#   - allowed_domain: Only scrape URLs containing this domain
#   - base_url:       The homepage (used as fallback reference)
#
# To add a new website, just copy one block and change the values.

WEBSITES = [
    {
        "name": "MAJU",
        "sitemap_url": "https://jinnah.edu/sitemap_index.xml",
        "allowed_domain": "jinnah.edu",
        "base_url": "https://jinnah.edu",
    },
    # Example: To add another university, uncomment below:
    # {
    #     "name": "Another University",
    #     "sitemap_url": "https://example-university.edu/sitemap.xml",
    #     "allowed_domain": "example-university.edu",
    #     "base_url": "https://example-university.edu",
    # },
]


# =============================================================
# SCRAPING SETTINGS
# =============================================================
# These control how web pages are fetched and processed.

REQUEST_TIMEOUT = 10            # Seconds to wait before giving up on a page
MIN_TEXT_LENGTH = 50            # Pages shorter than this are skipped


# =============================================================
# CHUNKING SETTINGS
# =============================================================
# Chunks are built structurally (heading -> paragraph), not by raw
# character count. These act as soft bounds, not hard cuts.
#   - TARGET_CHUNK_SIZE: pack paragraphs into a chunk until we hit this.
#   - MAX_CHUNK_SIZE:    if a single section is bigger, split on paragraph
#                        boundaries. A paragraph is never cut in half.
#   - MIN_CHUNK_LENGTH:  chunks below this are merged with the next one
#                        (so a one-line section doesn't become its own
#                        useless chunk).
#
# Legacy CHUNK_SIZE / CHUNK_OVERLAP are kept as fallbacks for code that
# still references them, but the new pipeline uses the structural sizes.

TARGET_CHUNK_SIZE = 900         # Soft target: aim for chunks ~this size
MAX_CHUNK_SIZE = 1600           # Hard ceiling before forcing a paragraph split
MIN_CHUNK_LENGTH = 120          # Below this -> merged with neighbour
CHUNK_SIZE = TARGET_CHUNK_SIZE  # Back-compat alias
CHUNK_OVERLAP = 150             # Used only by legacy splitters


# =============================================================
# URL FILTERING
# =============================================================
# URLs matching these patterns are skipped during scraping.
# This prevents downloading images, PDFs, and other non-text files.

BLACKLIST_EXTENSIONS = [
    ".jpg", ".jpeg", ".png", ".gif", ".svg", ".webp",  # Images
    ".pdf", ".doc", ".docx", ".xls", ".xlsx",           # Documents
    ".zip", ".rar", ".tar", ".gz",                       # Archives
    ".mp3", ".mp4", ".avi", ".mov",                      # Media
]

BLACKLIST_URL_KEYWORDS = [
    "wp-content/uploads",   # WordPress media uploads
    "/gallery/",            # Photo galleries
    "/image/",              # Image directories
    "/photo/",              # Photo directories
]


# =============================================================
# HTML CLEANUP
# =============================================================
# These HTML elements are removed before extracting text.
# This keeps the scraped content clean and relevant.

UNWANTED_HTML_TAGS = [
    "script", "style", "nav", "footer", "header",
    "noscript", "aside", "sidebar", "share", "pagination",
    "form", "iframe", "button",
]

UNWANTED_CSS_CLASSES = [
    "share", "pagination", "navigation", "breadcrumb",
    "related-posts", "post-navigation", "widget",
    "comments", "social-share", "meta", "tags",
    "recent-posts", "popular-posts", "post-meta",
    "author-bio", "author-info", "post-author",
    "site-footer", "site-header", "main-navigation",
    "menu", "sub-menu", "search-form", "sidebar",
]

UNWANTED_HTML_IDS = [
    "comments", "sidebar", "related-posts", "navigation",
    "secondary", "site-navigation", "masthead", "colophon",
    "search", "respond",
]

# WordPress-style URL fragments that mark "listing" pages (author archives,
# tag clouds, paginated post lists). Pages whose URL contains any of these
# are skipped — they're not real content, they're indexes of other content.
LISTING_URL_PATTERNS = [
    "/author/",
    "/tag/",
    "/category/",
    "/page/",
    "/feed",
    "/search/",
    "?s=",
    "/comments/",
    "/archive/",
    "/archives/",
]

# Text patterns removed from the final scraped content
UNWANTED_TEXT_PATTERNS = [
    "WhatsApp us",
    "Share:",
    "Previous post",
    "Next post",
    "You may also like",
    "Read More",
    "Home ",
    "Archives - Muhammad Ali Jinnah University",
    "- Muhammad Ali Jinnah University",
]


# =============================================================
# EMBEDDING & VECTOR DATABASE
# =============================================================
# The embedding model converts text into numbers (vectors).
# ChromaDB stores these vectors for fast similarity search.

EMBEDDING_MODEL = "all-MiniLM-L6-v2"   # Lightweight, fast, 384 dimensions
EMBEDDING_DIMENSION = 384               # Output size of the embedding model
CHROMA_DB_PATH = os.path.join(BASE_DIR, "chroma_db")  # Where ChromaDB stores its files
COLLECTION_NAME = "university_chunks"   # Name of the vector collection
BATCH_SIZE = 100                        # Chunks processed at a time during build


# =============================================================
# LLM (LARGE LANGUAGE MODEL) SETTINGS
# =============================================================
# One switch picks the backend — USE_LOCAL_LLM in python/.env:
#   false -> cloud (default): Workers AI, Groq, then Gemini, in CLOUD_LLM_ORDER
#            (needs GROQ_API_KEY and/or GEMINI_API_KEY)
#   true  -> local Ollama daemon at OLLAMA_HOST (no cloud calls). Install
#            Ollama, run `ollama pull llama3.2:3b` (or set OLLAMA_MODEL /
#            OLLAMA_MODEL_SIZE=1b), and keep it running before booting this
#            service.
# Every other OLLAMA_* / GROQ_* / GEMINI_* setting can stay in .env either way;
# only the backend selected by the flag is used.

USE_LOCAL_LLM = os.getenv("USE_LOCAL_LLM", "false").strip().lower() in ("1", "true", "yes", "on")

# Convenience presets: set OLLAMA_MODEL_SIZE=1b or 3b to pick a Llama 3.2 variant
# without typing the full model id. OLLAMA_MODEL still wins if explicitly set to
# something custom (e.g. mistral, qwen, etc.).
_OLLAMA_SIZE_PRESETS = {
    "1b": "llama3.2:1b",
    "3b": "llama3.2:3b",
}
_ollama_size = os.getenv("OLLAMA_MODEL_SIZE", "").strip().lower()

OLLAMA_HOST = os.getenv("OLLAMA_HOST", "http://localhost:11434")
OLLAMA_MODEL = (
    os.getenv("OLLAMA_MODEL")
    or _OLLAMA_SIZE_PRESETS.get(_ollama_size)
    or "llama3.2:3b"
)

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
GROQ_API_KEY_2 = os.getenv("GROQ_API_KEY_2", "")
# llama-3.3-70b-versatile is decommissioned on the project key (HTTP 404), so
# the default is gpt-oss-120b. gpt-oss is a reasoning model: its hidden
# reasoning tokens count against the completion budget, so we keep reasoning
# effort low and give it a larger budget than LLM_MAX_TOKENS — otherwise a
# long think can consume the whole budget and return empty content.
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
GROQ_REASONING_EFFORT = os.getenv("GROQ_REASONING_EFFORT", "low")
# Groq counts the whole requested budget against the per-minute token limit
# (8K TPM on the free tier) before generating, so a large budget throttles
# students even though real answers use ~300-600 tokens.
GROQ_MAX_COMPLETION_TOKENS = int(os.getenv("GROQ_MAX_COMPLETION_TOKENS", "1000"))

# Ordered list of Groq API keys. When the primary key hits its rate/quota
# limit (HTTP 429) the client automatically rolls over to the next key —
# typically a key from a second free-tier account. Add as many as you like
# via GROQ_API_KEY, GROQ_API_KEY_2, GROQ_API_KEY_3 ... Empty slots are
# skipped, and duplicates are de-duped so a left-over copy doesn't waste a
# retry. Order is preserved (primary first).
GROQ_API_KEYS = []
for _gk in (GROQ_API_KEY, GROQ_API_KEY_2, os.getenv("GROQ_API_KEY_3", "")):
    _gk = (_gk or "").strip()
    if _gk and _gk not in GROQ_API_KEYS:
        GROQ_API_KEYS.append(_gk)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

# Cloudflare Workers AI (optional). It is only used within a daily budget of
# "neurons" (Cloudflare's billing unit) so it stays inside the free daily
# allocation (10,000 neurons per account): once the budget is used, requests
# go to the next provider until 00:00 UTC. See cloudflare_ai.py.
CLOUDFLARE_ACCOUNT_ID = os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip()
CLOUDFLARE_AI_TOKEN = os.getenv("CLOUDFLARE_AI_TOKEN", "").strip()
CLOUDFLARE_AI_MODEL = os.getenv("CLOUDFLARE_AI_MODEL", "@cf/openai/gpt-oss-120b").strip()
# Below the 10,000 free neurons, leaving room for other apps on the account.
CLOUDFLARE_DAILY_NEURON_BUDGET = max(0, min(10000, int(os.getenv("CLOUDFLARE_DAILY_NEURON_BUDGET", "8000"))))
CLOUDFLARE_MAX_TOKENS = int(os.getenv("CLOUDFLARE_MAX_TOKENS", "1200"))
CLOUDFLARE_USAGE_FILE = os.getenv(
    "CLOUDFLARE_USAGE_FILE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "cloudflare_usage.json")
)

# Fallback order for cloud LLMs: Cloudflare Workers AI while its free daily
# budget lasts, then Groq, then Gemini as the last resort. Providers without
# keys are skipped. Override via the CLOUD_LLM_ORDER env var.
CLOUD_LLM_ORDER = [
    m.strip().lower()
    for m in os.getenv("CLOUD_LLM_ORDER", "cloudflare,groq,gemini").split(",")
    if m.strip()
]

# Active model name used by callers/logging — picks the backend's model.
if USE_LOCAL_LLM:
    LLM_MODEL = OLLAMA_MODEL
else:
    # Reflects the model of whichever provider is tried FIRST in CLOUD_LLM_ORDER.
    _FIRST = CLOUD_LLM_ORDER[0] if CLOUD_LLM_ORDER else "groq"
    LLM_MODEL = {"gemini": GEMINI_MODEL, "cloudflare": CLOUDFLARE_AI_MODEL}.get(_FIRST, GROQ_MODEL)

LLM_TEMPERATURE = 0.3                       # Lower = more focused answers (0-1)
# Increased max tokens to 1000 to allow complete and comprehensive long answers
LLM_MAX_TOKENS = 1000                       # Max length of generated answer (Ollama `num_predict`)
LLM_REQUEST_TIMEOUT = int(os.getenv("OLLAMA_TIMEOUT", "300"))  # seconds; 3B on CPU is slow (cold start ~30-60s + generation)
# Cloud providers (Groq / Gemini) answer in seconds; a request that hangs for
# OLLAMA_TIMEOUT's 5 minutes would just tie up a worker. Per request.
CLOUD_LLM_TIMEOUT = int(os.getenv("CLOUD_LLM_TIMEOUT", "60"))  # seconds
# Pass to Ollama's `keep_alive` so the model stays in RAM between requests.
# Default is 5 min — every cold-after-idle request then pays the ~30-60s reload.
LLM_KEEP_ALIVE = os.getenv("OLLAMA_KEEP_ALIVE", "24h")
TOP_K_RESULTS = 8                            # Number of chunks to retrieve per question (increased for more context)
KEYWORD_BOOST_TOP_K = 8                      # Extra chunks pulled by keyword fallback before merging
# Minimum relevance of the BEST retrieved chunk (hybrid score: cosine
# similarity + normalised keyword score, roughly 0-2.5). Below it the question
# gets the "no information" reply with answered=false (Node files it under
# Unanswered Questions) without calling the LLM. 0 disables the gate.
# Calibrated on python/eval/eval_set.jsonl — see python/eval/results/latest_summary.md.
RAG_MIN_SCORE = float(os.getenv("RAG_MIN_SCORE", "0.55"))


# =============================================================
# API
# =============================================================
# FastAPI's /docs, /redoc and /openapi.json list every internal and admin
# endpoint, so they are off unless explicitly enabled (local development).
ENABLE_API_DOCS = os.getenv("ENABLE_API_DOCS", "false").strip().lower() in ("1", "true", "yes", "on")


# =============================================================
# ADMIN SCRAPING: LISTINGS (/listings/extract) + KB INGESTION (/kb/*)
# =============================================================
# Node calls /listings/extract with a 60 s timeout, so the whole extraction
# (fetch <= 20 s + LLM) is kept under LISTING_TOTAL_BUDGET; an LLM that is
# slower than LISTING_LLM_TIMEOUT is abandoned for the heuristic result.
LISTING_TOTAL_BUDGET = int(os.getenv("LISTING_TOTAL_BUDGET", "50"))        # seconds
LISTING_LLM_TIMEOUT = int(os.getenv("LISTING_LLM_TIMEOUT", "40"))          # seconds
LISTING_LLM_MAX_CHARS = 12000        # page text sent to a cloud LLM
LISTING_LLM_MAX_CHARS_LOCAL = 6000   # Ollama's default 2k-4k token context can't take 12k chars
# gpt-oss spends hidden reasoning tokens from this budget too; at 1500 a long
# job description was cut off mid-JSON (finish_reason "length") 2 times in 3.
LISTING_LLM_MAX_TOKENS = 3000

# Career helper drafts (cover letter, CV tips, SOP outline, checklist) for a
# student on the jobs / scholarships pages. gpt-oss spends part of the budget
# on hidden reasoning, so this is larger than the ~300-word answer itself.
CAREER_ASSIST_MAX_TOKENS = int(os.getenv("CAREER_ASSIST_MAX_TOKENS", "1800"))
# Career Assistant turns (JSON reply + suggested actions).
CAREER_AGENT_MAX_TOKENS = int(os.getenv("CAREER_AGENT_MAX_TOKENS", "1400"))
# Staff inbox: AI reply draft for a student issue.
STAFF_DRAFT_MAX_TOKENS = int(os.getenv("STAFF_DRAFT_MAX_TOKENS", "900"))
LISTING_JOB_WORKERS = 4              # background /listings/extract-jobs running at once
LISTING_JOB_TTL = 15 * 60            # seconds a finished extract job stays pollable
LISTING_JOB_MAX = 200                # extract jobs kept in memory (oldest finished dropped first)

KB_INGEST_DEFAULT_PAGES = 50         # /kb/ingest-url maxPages default
KB_INGEST_MAX_PAGES = 2500           # hard ceiling for one site crawl (jinnah.edu lists ~2,100 pages)
KB_CRAWL_DELAY = float(os.getenv("KB_CRAWL_DELAY", "0.5"))  # polite pause between page fetches (s)
KB_MAX_RUNNING_JOBS = 5              # queued+running ingest jobs at once (only 1 may be a site crawl)
# A site import skips pages it already stored within this many hours, so an
# import cut off by a restart/redeploy just continues when started again.
# 0 = always re-import every page.
KB_RESUME_HOURS = float(os.getenv("KB_RESUME_HOURS", "24"))


# =============================================================
# SPEECH-TO-TEXT (replaces AssemblyAI)
# =============================================================
# Local Whisper via `faster-whisper`. The model is downloaded on first use
# and cached in ~/.cache/huggingface. `base` (~145MB) is a good speed/quality
# tradeoff on CPU; switch to `tiny` (~75MB) for faster, `small` (~470MB) for
# better accuracy.

WHISPER_MODEL = os.getenv("WHISPER_MODEL", "base")
WHISPER_DEVICE = os.getenv("WHISPER_DEVICE", "cpu")   # "cpu" or "cuda"
WHISPER_COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")  # int8 = fastest on CPU


# =============================================================
# DATA FILE PATHS
# =============================================================
# Where scraped data is saved on disk.

DATA_DIR = os.path.join(BASE_DIR, "data")
URLS_FILE = os.path.join(DATA_DIR, "urls.txt")
CLEAN_PAGES_FILE = os.path.join(DATA_DIR, "clean_pages.json")
CHUNKS_FILE = os.path.join(DATA_DIR, "chunks.json")


# =============================================================
# IMPORTANT KEYWORDS
# =============================================================
# Pages containing these keywords are kept even if they're short.
# This ensures we don't lose critical contact/admission info.

IMPORTANT_KEYWORDS = [
    "admission", "apply", "deadline", "fee", "contact",
    "email", "phone", "office", "registrar",
    "exam", "scholarship",
    "course", "program", "faculty", "curriculum", "syllabus", "department", "subject", "outline",
    "bs", "ms", "phd", "cs", "se", "ee", "bba", "mba"
]
