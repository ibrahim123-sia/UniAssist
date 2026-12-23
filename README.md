<div align="center">

<img src="client/public/logo-mark.svg" alt="UniAssist logo" width="72" height="72" />

# UniAssist

**An AI student portal for Muhammad Ali Jinnah University (MAJU)**

A Retrieval-Augmented Generation chatbot with voice and Roman-Urdu support, an issue tracker with a staff department portal, and an admin panel with a vector knowledge-base manager — on the web and on mobile.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-Express_5-339933?logo=node.js&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb&logoColor=white)
![Python](https://img.shields.io/badge/Python-FastAPI-3776AB?logo=python&logoColor=white)
![ChromaDB](https://img.shields.io/badge/Vector_DB-ChromaDB-FF6F61)
![Expo](https://img.shields.io/badge/Mobile-Expo_/_React_Native-000020?logo=expo&logoColor=white)
![Cloudflare](https://img.shields.io/badge/Deploy-Cloudflare-F38020?logo=cloudflare&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-1C875A.svg)](LICENSE)

[Features](#-features) · [Screenshots](#-screenshots) · [Tech stack](#-tech-stack) · [Getting started](#-getting-started) · [Deploy](#-deploying-to-cloudflare) · [Structure](#-project-structure)

<br />

<img src=".github/assets/preview.png" alt="UniAssist in Emerald (light) and Night Emerald (dark)" width="100%" />

</div>

## 📖 Overview

UniAssist puts every routine student interaction with the university behind one AI-first interface. Students and guests chat with the **MAJU Assistant**, a RAG assistant grounded in the university's own website and admin-curated documents — in English, Roman Urdu or a mix, by text or voice. Beyond the chatbot, students raise tickets to specific departments, staff triage and resolve them, and admins manage users, departments, audit trails and the vector knowledge base from one dashboard.

- **Grounded answers** from the university's own content, with hybrid semantic + keyword retrieval.
- **Human in the loop**: questions the bot can't answer go to admins, and their replies feed back into the knowledge base.
- **One backend, two clients**: a React web portal for every role and an Expo mobile app for students.
- **Cloudflare deployment included**: Workers, Containers and R2 config, deployed from a manual GitHub Actions workflow.

### Contents

- [Features](#-features)
- [Who uses it](#-who-uses-it)
- [Screenshots](#-screenshots)
- [Tech stack](#-tech-stack)
- [Getting started](#-getting-started)
- [Testing & evaluation](#-testing--evaluation)
- [Deploying to Cloudflare](#-deploying-to-cloudflare)
- [Project structure](#-project-structure)
- [Security](#-security)
- [License](#-license)

## ✨ Features

### 🤖 AI Assistant (RAG)
- **Retrieval-Augmented Generation** grounded in scraped MAJU website content plus admin-uploaded documents — answers are drawn from retrieved context, and a relevance gate (`RAG_MIN_SCORE`) sends questions with no good match to the admins instead of the LLM. Each answer can show its sources.
- **Hybrid retrieval**: semantic vector search (ChromaDB + `all-MiniLM-L6-v2` embeddings) always merged with an IDF-weighted keyword search so exact terms (fees, emails, course codes) are never missed, plus an English rewrite of Roman Urdu questions.
- **Conversation memory**: the last few turns are forwarded to the LLM so follow-ups like *"and its fee?"* resolve correctly; elliptical questions also re-prepend the prior topic to the retrieval query.
- **Multilingual output**: English, Roman Urdu, and mixed replies. A language detector picks the target, and a layered guard forces Latin-script Roman Urdu with Urdu (not Hindi) vocabulary.
- **Voice input**: record a question, transcribe it locally with `faster-whisper` (self-hosted Whisper, no cloud STT), then review or send.
- **Pluggable LLM backend**: one `USE_LOCAL_LLM` flag switches between cloud failover across **Cloudflare Workers AI**, **Groq** and **Google Gemini** (default order `cloudflare,groq,gemini`, with multi-key rollover on rate limits; providers without keys are skipped) and a local **Ollama** model (Llama 3.2).
- **Content moderation**: every question is screened; flagged messages are refused and the user is reported to admins via an internal webhook.
- **Guest mode**: unauthenticated visitors can chat via a session-scoped history without an account.

### 🎫 Issue Tracker & Department Portal
- Students create tickets (with file attachments) routed to a department; track status and reply in a threaded conversation.
- **Staff portal** for department members: dashboard stats, assigned/department issue queues, status updates, ticket assignment, and staff replies.
- **Complaints from the chatbot**: under any bot reply a student can tap "Register a complaint" — the department is pre-selected from the message, the chat transcript is attached, and the ticket appears in My Issues. Complaint-like messages get the button highlighted.
- **SLA escalation**: a ticket with no staff response within its department's SLA (default 48 h, configurable per department) is marked Overdue and the department head (or the whole department) and admins are alerted.
- **Feedback**: after a ticket is resolved the student rates it 1–5; admins see per-staff performance (assigned, resolved, average first response time, average rating).
- In-app notifications and email notifications on ticket activity.

### 🛠️ Admin Panel
- Dashboard with charts (recharts) for users, issues, and activity analytics.
- **Vector knowledge-base manager**: browse, search, add, edit, and delete chunks, and upload PDF/DOCX/TXT documents that are auto-split, embedded, and indexed into ChromaDB — admin-only: Node checks the admin's JWT and calls the AI service with the internal secret and the admin's id.
- **Import from website**: paste a university URL and import a single page or crawl the whole site (with a page limit) straight into the chatbot's knowledge base, with live progress and a per-source list to re-import or remove.
- **Jobs, scholarships & events from a link**: paste a job, scholarship or event page; it is scraped (LLM extraction, with an HTML / schema.org fallback) into an editable draft that the admin reviews and publishes for students. All three can also be added manually; events carry a date, time, venue, registration link and poster.
- **Unanswered questions (human in the loop)**: questions the chatbot can't answer, and replies students mark 👎, land in the admin's Chatbot review tab. The admin's answer is added to the student's chat, notifies them and can be added to the knowledge base so the bot answers it next time. Similar questions (English or Roman Urdu) are grouped so one answer can go to everyone who asked.
- **System health**: one page showing the status of the server, MongoDB, the AI service, each LLM provider, the knowledge base and email.
- User management (view, block / unblock; flags come from the chat moderation check), staff account provisioning, and department CRUD.
- Audit logs, login-event history, and full chat-log inspection.

### 🎓 Student Extras
- **Jobs** and **Scholarships** published by the admin (deadline-aware, searchable), **Events** (upcoming / past) published by the admin, 👍 / 👎 on every chatbot reply, and profile management with avatar upload.
- OTP email verification and password reset flows.

### 🎨 Design
- Two themes from one set of design tokens: **Emerald** (light, the default) and **Night Emerald** (dark), with the same brand green (#1C875A) in both and the Manrope typeface.
- All colors live in [`client/src/theme/tokens.css`](client/src/theme/tokens.css); the mobile app mirrors them in [`mobile/src/theme/palette.ts`](mobile/src/theme/palette.ts).

### 📱 Mobile App
- An Expo / React Native app for students (`mobile/`) on the same Node backend — chat with voice, issues, jobs, scholarships, events and notifications. See [`mobile/README.md`](mobile/README.md).

## 👥 Who uses it

| Role | Signs in on | What they can do |
| --- | --- | --- |
| **Guest** | Web | Chat with the assistant (text only); history kept in server memory for up to 1 hour of inactivity (lost on a server restart) |
| **Student** | Web + mobile | Chat with voice and email drafts, raise and track issues, register complaints from chat, rate replies (👎 sends the question to the admin), browse jobs, scholarships and events |
| **Staff** | Web | Department dashboard, triage and reply to their department's issues, assign tickets, update status |
| **Admin** | Web | Users, staff and departments, knowledge base, website import, listings and their sources, chatbot review, logs, health and email settings |

## 📸 Screenshots

| Emerald (light) | Night Emerald (dark) |
| :---: | :---: |
| <img src=".github/assets/guest-light.png" alt="Guest chat — light" /> | <img src=".github/assets/guest-dark.png" alt="Guest chat — dark" /> |
| Guest chat | Guest chat |
| <img src=".github/assets/login-light.png" alt="Sign in — light" /> | <img src=".github/assets/login-dark.png" alt="Sign in — dark" /> |
| Sign in | Sign in |
| <img src=".github/assets/register-light.png" alt="Create account — light" /> | <img src=".github/assets/register-dark.png" alt="Create account — dark" /> |
| Create account | Create account |

### Inside the app

| Student chat | Staff inbox (dark) |
| :---: | :---: |
| <img src=".github/assets/student-chat.png" alt="Student chat: matching jobs and the bot answering who the student is" /> | <img src=".github/assets/staff-inbox.png" alt="Staff department inbox in dark mode" /> |
| Matching jobs as cards, 👍 / 👎 on every reply, and the bot knows the signed-in student | Department inbox with filters, overdue and unassigned issues |

<img src=".github/assets/admin-dashboard.png" alt="Admin dashboard" width="100%" />
<p align="center"><em>Admin dashboard: what needs attention, counts and recent signups</em></p>

### Mobile app

<img src=".github/assets/mobile-app.png" alt="UniAssist mobile app: sign in, jobs, MS-abroad scholarships and application tracking" width="100%" />
<p align="center"><em>Sign in · Career → Jobs · Scholarships with the MS-abroad plan · My applications</em></p>

## 🧰 Tech Stack

| Layer | Technologies |
| --- | --- |
| **Web client** (`client/`) | React 19, Vite 8, Redux Toolkit, React Router 7, Tailwind CSS 4, recharts, axios, react-markdown, lucide-react |
| **API server** (`server/`) | Node.js, Express 5, MongoDB (Mongoose), JWT auth, bcryptjs, multer uploads, nodemailer, express-rate-limit |
| **AI service** (`python/`) | FastAPI, Uvicorn, ChromaDB, sentence-transformers (`all-MiniLM-L6-v2`), faster-whisper, Cloudflare Workers AI / Groq / Gemini or Ollama, BeautifulSoup scraper |
| **Mobile** (`mobile/`) | Expo, React Native, React Navigation, Redux Toolkit + redux-persist |
| **Deployment** (`cloudflare/`) | Cloudflare Workers (static assets + a front-door Worker), Cloudflare Containers, R2, Cron Triggers, GitHub Actions |

### How the pieces fit

```
                 ┌──────────────┐        ┌──────────────┐        ┌────────────────────────┐
  Browser  ────▶ │  client/     │ ─────▶ │  server/     │ ─────▶ │  python/ (FastAPI)     │
  / Mobile       │  React+Vite  │  REST  │  Express+    │  HTTP  │  RAG + Whisper STT     │
                 │  (5173)      │        │  MongoDB     │        │  (8000)                │
                 └──────────────┘        │  (3000)      │        │   │                    │
                                         └──────────────┘        │   ▼                    │
                                                                 │  ChromaDB vector store │
                                                                 │  + LLM (Workers AI /   │
                                                                 │  Groq / Gemini/Ollama) │
                                                                 └────────────────────────┘
```

- The **client** (web and mobile) talks only to the Node **server** — auth, chats, issues, notifications and admin data. Admin knowledge-base operations go through the server's admin proxy (`/api/admin/kb/*`); the browser never calls the Python service.
- The **server** proxies chat and voice requests to the Python `/ask` and `/transcribe` endpoints, attaching trimmed conversation history and user context.
- The **Python** service performs retrieval + generation. It accepts only requests carrying the shared `INTERNAL_SECRET` (admin calls also carry the admin's id from Node), and calls back to Node's internal endpoint to flag abusive users.
- In production the same three parts run on Cloudflare behind one Worker — see [Deploying to Cloudflare](#-deploying-to-cloudflare).

## 🚀 Getting Started

### Prerequisites

- Node.js 20.19+ (22 recommended) and npm
- Python 3.12 (tested) and pip
- MongoDB (local or Atlas connection string)
- A Cloudflare Workers AI token (primary) and/or a Groq or Gemini API key for cloud inference (default), **or** [Ollama](https://ollama.com) with a model pulled (`ollama pull llama3.2:3b`) if you set `USE_LOCAL_LLM=true`
- (Optional) `ffmpeg` on PATH for non-WAV voice transcription

### Installation

```bash
# 1. Web client
cd client
npm install

# 2. API server
cd ../server
npm install

# 3. Python AI service
cd ../python
pip install -r requirements.txt

# 4. (Optional) Mobile app
cd ../mobile
npm install
```

### Environment variables

Create the `.env` files below. Use your own values — never commit real secrets.

<details>
<summary><b><code>server/.env</code></b></summary>

```env
PORT=3000
MONGODB_URI=<your-mongodb-connection-string>
JWT_SECRET=<random-secret>
INTERNAL_SECRET=<shared-secret-with-python-service>
PYTHON_BACKEND_URL=http://localhost:8000
# Web app address(es), comma-separated — the browser origins allowed by CORS.
# Outside production any localhost / 127.0.0.1 / LAN-IP (192.168.*, 10.*) port
# is allowed too (Vite on 5174, Expo web).
CLIENT_URL=http://localhost:5173
# More allowed browser origins, comma-separated
# CORS_ALLOW_ORIGINS=https://preview.uniassist.example.edu
# Web app address used in email links (defaults to the first CLIENT_URL entry)
# APP_URL=https://uniassist.example.edu
# University email is set in the web admin panel (Admin → Settings). These are
# only an optional first-boot fallback (Gmail address + App Password):
# EMAIL_USER=<smtp-email-address>
# EMAIL_PASS=<smtp-app-password>
# Key that encrypts the saved email app password (defaults to JWT_SECRET)
# SETTINGS_SECRET=<random-secret>
# Set to 1 when running behind a reverse proxy (nginx etc.) so rate limits see real client IPs
# TRUST_PROXY=1
# Hours before an unanswered ticket is escalated (departments can override)
# ISSUE_SLA_HOURS=48
# Guest chat: questions all guests may ask per UTC day (default 300, 0 = no cap)
# GUEST_DAILY_LIMIT=300
# Cloudflare Turnstile check for guest chat (off when unset; set the client's
# VITE_TURNSTILE_SITE_KEY too)
# TURNSTILE_SECRET_KEY=<turnstile-secret-key>
# Cloudflare R2 (production): uploads are also stored in this bucket
# R2_ACCOUNT_ID=<cloudflare-account-id>
# R2_ACCESS_KEY_ID=<r2-access-key>
# R2_SECRET_ACCESS_KEY=<r2-secret>
# R2_BUCKET=uniassist
# R2_ENDPOINT=<optional, defaults to the account's R2 endpoint>
```

</details>

<details>
<summary><b><code>python/.env</code></b></summary>

```env
# Shared secret with Node (must match the server value)
INTERNAL_SECRET=<same-as-server-INTERNAL_SECRET>
NODE_INTERNAL_URL=http://localhost:3000

# LLM backend switch: false = cloud (Workers AI → Groq → Gemini), true = local Ollama
USE_LOCAL_LLM=false
# Local (used only when USE_LOCAL_LLM=true)
OLLAMA_HOST=http://localhost:11434
OLLAMA_MODEL=llama3.2:3b
# Cloud (used only when USE_LOCAL_LLM=false)
# Providers with no key are skipped (default order: cloudflare,groq,gemini)
CLOUD_LLM_ORDER=cloudflare,groq,gemini
# CLOUDFLARE_ACCOUNT_ID=<cloudflare-account-id>
# CLOUDFLARE_AI_TOKEN=<workers-ai-token>
GROQ_API_KEY=<optional-groq-key>
GROQ_MODEL=openai/gpt-oss-120b
GEMINI_API_KEY=<optional-gemini-key>
GEMINI_MODEL=gemini-2.5-flash

# Speech-to-text
WHISPER_MODEL=base
WHISPER_DEVICE=cpu
WHISPER_COMPUTE_TYPE=int8

# Cloudflare R2 (production): the knowledge base is snapshotted to this bucket
# R2_ACCOUNT_ID=<cloudflare-account-id>
# R2_ACCESS_KEY_ID=<r2-access-key>
# R2_SECRET_ACCESS_KEY=<r2-secret>
# R2_BUCKET=uniassist
```

</details>

<details>
<summary><b><code>client/.env</code></b> and <b><code>mobile/.env</code></b></summary>

`client/.env` (see `client/.env.example`):

```env
VITE_SERVER_URL=http://localhost:3000
# Optional: Cloudflare Turnstile site key for the guest chat (with the server's TURNSTILE_SECRET_KEY)
# VITE_TURNSTILE_SITE_KEY=<turnstile-site-key>
```

`mobile/.env` (see `mobile/.env.example`):

```env
EXPO_PUBLIC_SERVER_URL=http://localhost:3000
```

</details>

### Running locally

Run each service in its own terminal.

```bash
# Python AI service — FastAPI on http://localhost:8000
cd python
# The knowledge base can be filled from the admin panel (Data → Add from website),
# or in bulk from the CLI:
python run.py scrape   # (optional) scrape the configured MAJU site into ./data
python run.py build    # (optional) embed those chunks into ChromaDB
python run.py server   # start the API

# API server — Express on http://localhost:3000
cd server
npm run server         # dev (restarts on changes)  |  npm start for production

# Web client — Vite on http://localhost:5173
cd client
npm run dev

# Mobile app (optional)
cd mobile
npm start              # Expo dev server
```

Then open **http://localhost:5173**.

### First-time setup (admin account + university email)

1. **Create the first admin** (connects with `MONGODB_URI` from `server/.env`):

   ```bash
   cd server
   npm run create-admin -- --email admin@jinnah.edu --name "UniAssist Admin"
   ```

   Without `--password` a strong password is generated and printed **once** — store it and change it after
   logging in. An existing email is left untouched unless you add `--reset-password` (makes it an admin with a
   new password; use this to recover a locked-out admin).
2. **Log in** to the web portal with that account.
3. **Set the university email** in **Admin → Settings**: the sender address (e.g. a Google Workspace / Gmail
   account), the sender name and an **App Password** (Google Account → Security → 2-Step Verification →
   App passwords). *Save & verify* signs in to the mail server before saving; *Send test email* checks delivery.
   Until this is done, student registration and password reset answer "Email service is not configured yet"
   (the `.env` `EMAIL_USER`/`EMAIL_PASS` fallback is used if set).

## 🧪 Testing & Evaluation

Every push and pull request runs the [CI workflow](.github/workflows/ci.yml): server tests, AI-service tests,
the web lint + build, the mobile type check and a Worker syntax check. No secrets are needed.

```bash
cd server && npm test           # node:test + supertest + in-memory MongoDB (~155 tests)
cd python && python -m pytest   # offline: LLMs, embeddings and ChromaDB are stubbed (~135 tests)
```

**RAG evaluation** (`python/eval/`): a 183-question set (English, Roman Urdu, mixed, and 30 unanswerable)
built from the knowledge base. `python eval/run_eval.py --mode retrieval` compares dense, keyword, hybrid and
hybrid + Roman-Urdu retrieval (Hit@k, MRR) and calibrates the relevance threshold; `--mode e2e` checks key
facts, unsupported numbers/emails/phones and refusals per LLM provider. Latest measured results are in
[`python/eval/results/latest_summary.md`](python/eval/results/latest_summary.md). The set is a silver set:
see `python/eval/README.md` for how to review it.

## 🌐 Deploying to Cloudflare

Everything runs on Cloudflare; MongoDB stays on Atlas.

| Part | Runs on | Config |
| --- | --- | --- |
| Web client | Workers static assets (`uniassist-web`), SPA fallback | `client/wrangler.jsonc` |
| API server (`server/`) | Cloudflare Container `ApiServer` — `basic`, 1 GiB | `server/Dockerfile` |
| AI service (`python/`) | Cloudflare Container `AiService` — `standard-1`, 4 GiB, models baked into the image | `python/Dockerfile` |
| Front door | Worker `uniassist-api`: public `/uploads/*` → R2, `/uploads/issues/*` (private attachments) and everything else → API server; `/ai/*` → AI service, only for the API server (`INTERNAL_SECRET` header) | `cloudflare/` |
| Files | R2 bucket `uniassist`: uploads + the knowledge-base snapshot | `cloudflare/wrangler.jsonc` |
| Background jobs | Cron Trigger once a day (03:00 UTC) → SLA escalation, listing reminders and the job-feed sync | `cloudflare/wrangler.jsonc` |

Container disks are wiped whenever a container sleeps or is redeployed, so:

- **Uploads** (attachments, avatars, posters) are copied to R2 as they are saved (`server/services/fileStore.js`). The Worker serves avatars and posters from the bucket; complaint attachments are private, so it passes them to the API server, which checks the signed-in user first.
- **The knowledge base** (ChromaDB) is restored from R2 on startup and saved back after admin changes (`python/kb_snapshot.py`).
- Both are no-ops without the `R2_*` settings, so local development is unchanged.

**You need:** the Workers Paid plan ($5/month, required for Containers), a MongoDB Atlas cluster that allows connections from anywhere (`0.0.0.0/0`), and Docker — or use the **Deploy to Cloudflare** GitHub Actions workflow, whose runners have Docker.

```bash
# 1. Bucket + login (once)
cd cloudflare && npm install
npx wrangler login
npx wrangler r2 bucket create uniassist

# 2. Edit cloudflare/wrangler.jsonc → vars: PUBLIC_URL, CLIENT_URL, R2_ACCOUNT_ID

# 3. Secrets (once; values from your server/.env and python/.env)
npx wrangler secret put MONGODB_URI
npx wrangler secret put JWT_SECRET
npx wrangler secret put INTERNAL_SECRET
npx wrangler secret put R2_ACCESS_KEY_ID        # R2 API token, Object Read & Write
npx wrangler secret put R2_SECRET_ACCESS_KEY
npx wrangler secret put CLOUDFLARE_AI_TOKEN     # Workers AI (first choice); and/or:
npx wrangler secret put GROQ_API_KEY            # and/or GEMINI_API_KEY
npx wrangler secret put TURNSTILE_SECRET_KEY    # optional: guest chat security check

# 4. Backend: Worker + both containers (Docker must be running)
npm run deploy

# 5. Web client
cd ../client
VITE_SERVER_URL=https://uniassist-api.<you>.workers.dev \
npm run build && npx wrangler deploy   # add VITE_TURNSTILE_SITE_KEY=... if you set that secret
```

Then create the first admin from your machine against the Atlas database (`npm run create-admin` in `server/`), and point the mobile app at the Worker (`EXPO_PUBLIC_SERVER_URL=https://uniassist-api.<you>.workers.dev`). The full step-by-step guide (with costs, custom domains and troubleshooting) is the Cloudflare deployment PDF in `doc/`.

## 📁 Project Structure

```
UniAssist/
├── client/                 # React 19 + Vite web app (port 5173)
│   └── src/
│       ├── auth/           # Login, Register, ProtectedRoute
│       ├── guest/          # Public guest chat
│       ├── student/        # Chat, Issues, Jobs, Events, Scholarships
│       ├── staff/          # Department portal (dashboard, issue triage)
│       ├── administrator/  # Admin dashboard, users, data (KB), logs
│       ├── profile/        # Profile management
│       ├── theme/          # Design tokens (Emerald / Night Emerald)
│       └── redux/          # Redux Toolkit store & slices
├── server/                 # Node/Express + MongoDB API (port 3000)
│   ├── controllers/        # chat, guest, message, user, admin, issue, ...
│   ├── models/             # User, Chat, Issue, Department, AuditLog, ...
│   ├── routes/             # REST route definitions
│   ├── middlewares/        # auth, requireRole, upload, audit
│   └── services/           # email, notifications, scheduler, file storage
├── python/                 # FastAPI RAG + STT service (port 8000)
│   ├── api.py              # FastAPI app: /ask, /transcribe, admin CRUD
│   ├── rag.py              # Retrieval → prompt → LLM pipeline
│   ├── database.py         # ChromaDB build + hybrid search
│   ├── kb_snapshot.py      # Knowledge-base snapshot to R2 (Cloudflare)
│   ├── scraper.py          # MAJU website scraper & chunker
│   ├── transcribe.py       # faster-whisper speech-to-text
│   ├── moderation.py       # profanity/abuse detection
│   ├── language_detect.py  # English / Roman-Urdu classifier
│   ├── config.py           # central configuration
│   └── run.py              # CLI: scrape | build | server | ask | test
├── mobile/                 # Expo / React Native app for students
├── cloudflare/             # Worker + container config for Cloudflare
├── .github/
│   ├── assets/             # README images
│   └── workflows/          # ci.yml (tests, lint, build) + deploy-cloudflare.yml
├── LICENSE                 # MIT
└── README.md
```

## 🔒 Security

- **Roles enforced on the server**: protected routes check the JWT and the user's role (student / staff / admin); the mobile app also refuses non-student sign-ins.
- **Rate limits** on sign-in (per IP and account, with a 5-try account lockout), OTP, password reset, chat, guest chat, voice, AI drafts and website import (18 limiters).
- **Service-to-service calls** between Node and Python carry a shared `INTERNAL_SECRET`, compared in constant time.
- **Uploads** are allow-listed by MIME type and checked against the file's first bytes, with server-chosen names and size caps. Stored files (attachments, avatars, posters) are PDF / images; knowledge-base documents (PDF, DOCX, TXT) are processed in memory and not stored. Complaint attachments need a signed-in user allowed to see the issue.
- **Security headers** (helmet): `nosniff`, no framing, HSTS, `Referrer-Policy: no-referrer`, no `X-Powered-By`.
- **Website import and link scraping** fetch through an SSRF-safe client that only connects to public addresses (no private, loopback or link-local hosts).
- **Secrets** stay in `.env` files (git-ignored) locally and in Worker secrets on Cloudflare — never in the repository.

To report a vulnerability, please use GitHub's private **Report a vulnerability** option on this repository rather than opening a public issue.

## 📄 License

Released under the [MIT License](LICENSE).

---

<p align="center">Built by <b>Syed Ibrahim Ali</b> — Full-Stack &amp; AI Engineer · Final Year Project, Muhammad Ali Jinnah University</p>
