# UniAssist Mobile (Expo) — for students

<img src="../.github/assets/mobile-app.png" alt="UniAssist mobile app: sign in, jobs, MS-abroad scholarships and application tracking" width="100%" />

Student app for UniAssist at MAJU (Muhammad Ali Jinnah University). Expo SDK 58 /
React Native 0.88, React 19, TypeScript, React Navigation 7, Redux Toolkit + redux-persist.

- **Students only.** Staff and administrators use the UniAssist web portal. Signing
  in with a staff/admin account is refused before any token is stored ("UniAssist
  mobile is for students. Staff and administrators, please use the web portal."),
  and a stored non-student session is cleared on start-up.
- **Same backend as the web.** The app talks only to the Node server (`server/`)
  and calls exactly the endpoints the web client's student pages call, with the
  same methods, paths and fields. It never calls the Python service or any
  third-party feed, and there are no mobile-only endpoints.

## Setup

1. Start the backend first (see the root README): the Node server on port 3000
   (and the Python AI service it uses).
2. Configure and run the app:

   ```bash
   cd mobile
   cp .env.example .env   # set EXPO_PUBLIC_SERVER_URL
   npm install
   npx expo start -c      # -c so changed EXPO_PUBLIC_* values are re-inlined
   ```

3. Open it in Expo Go (scan the QR code) or an Android emulator (`a`).

| Variable | Required | Purpose |
| --- | --- | --- |
| `EXPO_PUBLIC_SERVER_URL` | yes | Node API base URL. On a physical device use your computer's LAN IP, e.g. `http://192.168.1.20:3000` (not `localhost`). Without it the app shows a "Server not configured" screen. |

### Plain-http servers and release builds

Android release builds block plain `http://` traffic by default, which would break
a LAN/dev server URL like the one above. `app.json` sets
`android.usesCleartextTraffic: true` through the `expo-build-properties` plugin so
`http://` server URLs keep working in `eas build` / `expo prebuild` builds. For a
production deployment, serve the API over `https://` and remove that setting.
(Expo Go and debug builds allow http already.) On Cloudflare the API is the
backend Worker's URL, e.g. `EXPO_PUBLIC_SERVER_URL=https://uniassist-api.<you>.workers.dev`.

### Building an Android APK

`eas.json` defines a **preview** profile that produces an installable APK. The
API URL is baked at build time, so set it in both `mobile/.env` and the
`preview.env.EXPO_PUBLIC_SERVER_URL` entry in `eas.json` to an address phones
can reach (the LAN IP while developing, a public https URL for a release):

```bash
cd mobile
eas build -p android --profile preview
```

The preview profile signs with the local `credentials.json` +
`uniassist-release.jks` (both git-ignored) — keep that keystore safe, because
updates must be signed with the same one. The **production** profile builds an
AAB for the Play Store.

### Publishing updates over the air (no reinstall)

Builds made from these profiles include `expo-updates` and are tied to the
`preview` / `production` channel. After changing JavaScript, styles, text or
assets — no native dependency or permission changes — publish an update:

```bash
cd mobile
eas update --branch preview --message "what changed"
```

An installed app checks for updates on launch, downloads them in the background
and applies them on the next start. The APK does **not** need to be downloaded
again. If a native dependency, permission, SDK or native `app.json` setting
changes, bump `expo.version` and create a new build: updates only apply to
builds with the same runtime version.

## What students can do

The floating bottom bar has four tabs, grouped like the web sidebar: Chats ·
My issues · Career (Jobs / Scholarships / Events) · Profile. The green highlight
slides to the current tab. Every tab header shows the page icon, a one-line
description and the notification bell (unread count polled every 30 s while the
app is in the foreground).

- **Account**: sign in, register with the MAJU student email (OTP verification,
  resend with cooldown), forgot/reset password. If the university email isn't
  configured yet the server's message ("Email service is not configured yet…") is
  shown. Unverified sign-ins get a fresh code and go to the OTP step.
- **Session**: the JWT is kept in `expo-secure-store` only. A 401 or a `blocked`
  403 on any protected call signs the student out. Results of requests that were
  still running when the student signed out are ignored. Signing out clears all
  cached data except the theme and the student's own unsent offline issues.
- **Chat** (`/api/chat`, `/api/message`): chat list with rename/delete (delete
  asks first, also from the "⋯" button), server-assigned chat names, and the
  web's "Hi, I'm UniAssist" welcome with starter questions on an empty chat. While a reply
  is awaited the chat shows a typing indicator and, after a couple of seconds, the
  stage ("Searching the knowledge base…", "Writing the answer…", then "Still
  working — the AI service is busy…") with elapsed seconds. Several chats can
  wait for replies at the same time. Voice is transcribe-only like the web:
  record 2–30 s, "Transcribing your voice… N s" is shown, and the text is added
  to whatever is already typed. When the bot couldn't answer and the question was
  forwarded, the reply says so (also after reloading the chat). Every bot reply
  has 👍 / 👎 (`POST /api/question/feedback`); 👎 sends the question to the
  university admin, and the admin's answer is added to the same chat (shown as
  "Answer from the university"; a `question_answered` notification opens that
  chat). Replies also have "Register a complaint" (a sheet with the department
  pre-selected from `GET /api/issue/department-suggestion`,
  `POST /api/issue/from-chat`; it can't be closed while the complaint is being
  registered).
- **Issues**: status filters (All / Pending / In Progress / Resolved / Closed /
  Rejected); create with department, category and up to 3 attachments
  (PDF/JPG/PNG/GIF/WebP, 5 MB each), follow-up replies, attachment links, 1–5 star
  feedback once Resolved/Closed. Text-only issues created offline are queued and
  sent when the device reconnects; if the session ended first they stay queued
  (for that student only) and are sent after they sign in again.
- **Career → Jobs / Scholarships**: published listings (`GET /api/listings?kind=job|scholarship`)
  with search, "Closes in N days" / "Closed" badge, "Show closed", "Best match" and
  "Saved" filters and a Save (Remind me for events) button on every card, a "Show closed" toggle
  (`includeExpired=true`, same as the web) and a detail view with an Apply button.
  Each listing can show a personal match score (skills, CGPA, eligibility reasons
  and missing skills) and be saved for later.
- **Career → Events**: published events (`GET /api/listings?kind=event`), Upcoming by default
  or Past (`past=true`), with poster, date, time, venue, organizer and Register.
- **Career tools** (Career tab → My applications / Career profile, and the
  floating Career Assistant button; MS abroad also shows "Your MS-abroad plan"): edit the career profile (semester, CGPA, skills, interests, cities,
  job types, English test, MS-abroad plans) and upload a CV for its skills
  (`POST /api/career/cv`), track applications through
  Preparing → Applied → Interview → Offer / Not selected / Withdrawn, and ask the
  AI assistant to prepare applications, review a CV against a listing, draft
  answers or run a mock interview (shared with the web's career pages).
- **Profile**: display name, avatar (JPG/PNG/GIF/WebP, max 2 MB; upload shows its
  progress), password change, Light / Dark appearance: Emerald Green Deep and
  Night Emerald, the same colors and Manrope font as the web.

There are no push notifications: the server doesn't send them.

## Layout

```
src/
├── api/          axios client (auth header, session-end interceptor) + per-resource calls
├── components/   Brand (glyph, mark, bot avatar), ScreenHeader, Segmented, AuthLayout,
│                 Card, Button, Input, IssueCard, IssueParts, ComplaintSheet, TypingIndicator, …
├── hooks/        useTheme, useConnectivity (offline outbox), useNotificationPolling,
│                 useFocusPolling, useCountdown, useElapsed
├── navigation/   RootNavigator (auth stack / student stack), StudentTabs + TabBar
├── redux/        store (persists theme, cached user, outbox) + slices
├── screens/      auth/, student/, common/
├── theme/        palette.ts (same tokens as client/src/theme/palettes.css + tokens.css), typography.tsx (Manrope)
└── utils/        validation (MAJU student email rule), toast
```

`assets/` contains the app icon (`icon.png`), the Android adaptive-icon
foreground (`adaptive-icon.png`) and the splash mark (`splash-icon.png`), all
the UniAssist glyph (graduation cap over a chat bubble) on Emerald Green Deep
(#1C875A). They are wired into `app.json`
(`icon`, `splash.image`, `android.adaptiveIcon.foregroundImage`), so APK and store
builds pick them up. Changing an icon is a native asset change: it needs a new
build, not an OTA update.
