# Job Application Tracker

A full-stack Kanban board for tracking job applications: statuses, deadlines, and notes in one place. I built it to manage my own job search.

**Live demo:** (https://track-my-job-2026.vercel.app/)
**Demo login:** testing@gmail.com / test@1234
> The API runs on a free tier and sleeps when idle, so the first load can take up to a minute.

<img width="1536" height="856" alt="image" src="https://github.com/user-attachments/assets/875a8203-2b18-473c-b3b7-7e40efe9ede9" />


## Features
- Register/login with an HTTP-only JWT session cookie and hashed passwords
- Google sign in when a Google Web OAuth client ID is configured
- Password recovery by email when SMTP is configured
- HTTP-only session cookies and account settings for name, password, and account deletion
- Profile menu with an optional uploaded photo, Google photo, or initials
- My Documents for reusable PDF/DOCX resumes and saved cover letters
- Kanban board (Wishlist, Applied, Interview, Offer, Rejected) with drag-and-drop that persists
- Add, edit, and delete applications with company, role, link, published date, deadline, structured salary, location, and notes
- Deadline highlighting for overdue and due-soon applications
- Live search across company, role, location, and notes
- Responsive layout with touch drag support (press and hold)

## Tech stack
**Frontend:** React (Vite), React Router, dnd-kit, Axios
**Backend:** Node.js, Express, Mongoose
**Database:** MongoDB Atlas
**Deployment:** Vercel (client), Render (API)

## Technical decisions
- Every query is scoped to the logged-in user, so users can only access their own data
- Request bodies are whitelisted to prevent mass assignment
- Drag-and-drop updates the UI instantly, then saves the full layout in one bulk write
- Rate limiting on auth routes, helmet security headers, and a restricted CORS origin
- Production client API requests use a same-origin Vercel rewrite so session cookies remain first party

## Run locally
```bash
git clone https://github.com/YOUR-USERNAME/job-tracker.git
cd job-tracker

# API
cd server && npm install
cp .env.example .env   # fill in MONGODB_URI and JWT_SECRET
npm run dev

# Client (new terminal)
cd client && npm install
cp .env.example .env
npm run dev
```

Set `CLIENT_URL` in the server environment to the exact client origin. Local development uses `http://localhost:5173` by default. The client uses `VITE_API_URL` only in development; production sends requests to `/api`, which `client/vercel.json` forwards to the Render API. Update that rewrite destination if the API hostname changes. Deploy the server and client together when switching from the old token storage to cookies; users will need to sign in again.

### Google sign in

Create a **Web application** OAuth client in Google Cloud Console and add the client site's origin to **Authorized JavaScript origins** (for example `http://localhost:5173` and your Vercel domain). Set the same client ID as `GOOGLE_CLIENT_ID` on the server and `VITE_GOOGLE_CLIENT_ID` on the client. The client ID is public; never put a client secret in frontend variables. The server verifies each Google ID token and keeps Google accounts separate from existing password accounts with the same email.

### AI eligibility and email verification

Manual registration emails a six-digit code and creates the user only after a correct code is submitted. Pending details expire after 10 minutes, codes allow five attempts, and resend has a one-minute cooldown. The pending password is stored only as a bcrypt hash; the code is stored only as a keyed hash. Existing unverified password accounts can still request a single-use verification link from Account settings. Configure server-only `RESEND_API_KEY` and `VERIFICATION_EMAIL_FROM` with a verified sending domain, plus `CLIENT_URL` for legacy verification links. When email delivery is unavailable, manual signup stops before creating a user. Google accounts are marked verified only after Google's verified-email ID token is checked. Known disposable email domains are blocked for new accounts and AI access. Email addresses are trimmed and lowercased; Gmail/Googlemail dot and plus aliases share a canonical key. Account profile changes do not alter the user ID or monthly credit balance.

Run `npm run db:init-ai-eligibility` from `server` against the intended database before deploying these changes. It backfills canonical email keys, creates the unique index, and prepares the short-lived pending registration collection. If two existing accounts collide, the command stops and reports their IDs; resolve the collision manually without merging credit balances automatically. This command needs database credentials and can safely be rerun when the schema changes.

For bot checks, configure `TURNSTILE_SECRET_KEY` and `TURNSTILE_ENABLED=true` on the server and `VITE_TURNSTILE_SITE_KEY` on the client, then deploy both. The client key is public; the secret stays on the server. The server verifies each login, registration, and Google sign-in token with Cloudflare, including action and hostname. Enable the switch only after both keys and `CLIENT_URL` are correct; enabled checks fail closed if validation is unavailable. Password reset keeps its separate SMTP setup.

AI requires verified email and checks `AI_ALLOWED_USER_IDS` or the public release gate as before. Admins listed by MongoDB ID in server-only `AI_ADMIN_USER_IDS` can suspend or restore AI access with `PATCH /api/admin/users/:userId/ai-access` and JSON `{ "suspended": true }` or `false`, using their existing authenticated session. Suspensions do not erase saved letters or credits. `AI_IP_REQUESTS_PER_MINUTE` adds an IP quota to existing per-user and global quotas; stored quota keys contain a keyed hash rather than a raw address. Keep the public release gate closed until the provider and release requirements described below are met.

### Password recovery

Set `SMTP_URL` and `MAIL_FROM` on the server, plus `CLIENT_URL` for reset links. `SMTP_URL` is a Nodemailer SMTP connection URL; encode special characters in usernames and passwords. Reset links expire after one hour and can be used once. Password changes and resets invalidate earlier sessions.

### AI foundation

The server uses the official `@google/genai` SDK. AI is off by default. `AI_ENABLED=true`, `AI_PROVIDER=gemini`, and a server-only `GEMINI_API_KEY` enable it for IDs listed in `AI_ALLOWED_USER_IDS`. Public access additionally requires `AI_PUBLIC_RELEASE_APPROVED=true` with an empty allowlist; leave this false until provider terms, billing tier, regional eligibility, age restrictions, and actual project quotas have been reviewed. The default model is `gemini-3.5-flash-lite`; confirm its availability for the project before switching on AI. `AI_ENABLED=false` blocks new generation and regeneration while saved letters, manual edits, versions, copy, and download stay available. `AI_PAID_FALLBACK_ENABLED` must remain false, but this app flag cannot prevent billing on a Google Cloud project that already has billing enabled: verify the project's billing configuration independently.

Each user receives 10 non-rolling credits per UTC calendar month. Generation and regeneration each cost one credit on success. The server reserves credits before calling the provider, uses an idempotency key to prevent duplicate charges, and releases failed or abandoned reservations. Per-user concurrency, per-user and global request rates, global token capacity, token limits, credit amounts, and recovery timeout are configurable in `server/.env.example`. Set global limits to fit the actual quota on your Gemini account before enabling AI. All AI request limits use MongoDB so multiple API instances share them.

My Documents holds uploaded PDF/DOCX resumes and saved cover letters. Resume originals are private MongoDB GridFS files; extracted text is cached in MongoDB after upload, with processing/ready/failed status and retry. The default upload limit is 5 MB (`RESUME_MAX_FILE_BYTES`); extraction runs in a memory-limited worker with a 15-second timeout. A ready default resume is selected in the four-step writer; without one, users must provide at least 150 characters and 20 words of professional facts. Resume upload is available in My Documents and the writing wizard. Account settings retain name, email, and an optional private profile picture (PNG/JPEG/WebP, up to 1 MB). Letter generation saves a job-linked record automatically; users can edit, copy, refine, and download PDF. Existing letter versions remain stored for edit conflict protection, but the MVP has no version history UI. Manual saves, copying, and downloads do not consume credits. The API requires an `Idempotency-Key` header for generation and refinement; manual saves require the current `baseVersion`.

The writer records acceptance of the current AI policy per account and asks again when the version changes. Generation uses the selected resume text, any manual facts, and the letter-only job details. Resume text can contain personal data, including names and contact information. On an unpaid Gemini project, restrict AI to synthetic test data and keep public access disabled. Google states unpaid content can be used for product improvement and reviewed by humans. See the [Gemini API terms](https://aistudio.google.com/docs/terms). Prompt rules instruct the model to treat CV and job descriptions as reference data and avoid fabricated claims, but users must review drafts.

`GET /api/ai/access` reports AI availability; `GET /api/ai/usage` reports monthly credits; `GET /api/ai/policy` and `POST /api/ai/policy/accept` manage consent. `GET/POST /api/resumes`, `PATCH/DELETE /api/resumes/:id`, `POST /api/resumes/:id/retry`, and `GET /api/resumes/:id/file` manage private resumes. `POST /api/applications/:jobId/cover-letters/generate` and `POST /api/cover-letters/:id/regenerate` require AI access. `GET /api/cover-letters` lists the user's job-linked letters; `GET /api/cover-letters/:id/pdf` exports an owned letter. The older career profile API remains for compatibility with existing stored records, but the career profile form is no longer in the UI. All AI writes use MongoDB transactions. Account deletion removes resumes, originals, cached text, letters, versions, usage and credit records.

Run `npm run db:init-ai` in `server` against the target MongoDB database to create collections and indexes, including `Resume`. The migration replaces the old single-user credit balance index with a user-and-month index and preserves existing balance documents. GridFS creates its private file collection when the first resume is uploaded. Take a database backup before applying the index migration to a deployed database.

### AI release and monitoring

Review the [current model list](https://aistudio.google.com/docs/models), [pricing](https://aistudio.google.com/docs/pricing), [terms](https://aistudio.google.com/docs/terms), [regions](https://aistudio.google.com/docs/available-regions), and the project's live rate limits in Google AI Studio. Google deprecated the previous `gemini-2.5-flash` default as of 1 December 2026. The unpaid API tier is unsuitable for applicant personal information under Google's published terms; public release therefore remains gated. In particular, Google restricts API clients likely to be accessed by under-18 users and requires Paid Services for users in the EEA, Switzerland, and UK. Confirm an appropriate provider and access policy before opening AI to the public.

For release, run the database initialization against the intended database, deploy the API with `AI_ENABLED=false`, configure the server-only key and quota/credit/token/timeout/concurrency variables from `server/.env.example`, deploy the client, and perform smoke tests with a restricted account and synthetic data. Verify successful and failed credit transactions, version persistence, rate limits, and usage logs. Set `AI_ALLOWED_USER_IDS` for a restricted rollout. Public release requires an explicit approval decision and `AI_PUBLIC_RELEASE_APPROVED=true`. Roll back generation with `AI_ENABLED=false`; saved content remains accessible.

AI requests emit JSON log records with request ID, feature, status, duration, token counts, and a limited error code. Failed requests also record the provider HTTP status and request stage. Raw provider errors, prompts, and letter content are excluded. From `server`, run `npm run ai:report` with a read-capable `MONGODB_URI` to get a 24-hour aggregate of success/failure, latency, token and credit consumption, provider rate-limit errors, abandoned reservations, and remaining configured global quota. This reports application-enforced quota, not Google's live account quota. Restrict access to logs and database credentials. Configure an external scheduler/alerting system for regular monitoring; none is provisioned by this repository.

### Checks

Run `npm test` in `server`, then `npm run build`, `npm run lint`, and `npm run test:e2e` in `client`. Server tests use Node's built-in test runner and Vitest; browser tests use Playwright and a mock API. No real Gemini key or production database is needed. Database-backed integration and live provider smoke tests require a separate test database and test provider project; never point destructive tests at production. Google sign in and email delivery also need a configured test environment for live end-to-end checks.

Opt-in integration checks are in `server/integration`. Run `TEST_LIVE_GEMINI=true node --test integration/gemini.live.test.js` with a configured server-side key to send one synthetic prompt. Run `TEST_MONGODB_URI='mongodb://127.0.0.1:27018/jobtracker_qa?directConnection=true' node --test integration/mongodb.test.js` against an isolated local MongoDB replica set. The MongoDB test rejects remote hosts and non-QA database names. Neither command is part of the default test suite.

## Known limitations and next steps
- Google sign in and password recovery require external provider configuration.
- Account export still requires manual support.
- Browser tests use a mock API; a live integration environment is still needed for Google and SMTP checks.
- AI has not been validated against a live Gemini project in this repository. Actual quotas, paid status, regional eligibility, and provider retention must be verified by the operator before public release.
