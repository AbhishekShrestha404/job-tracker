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
- Profile menu with Google account photo (or initials for password accounts)
- Career profile for contact details, experience, skills, education, projects, achievements, and professional links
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

### Password recovery

Set `SMTP_URL` and `MAIL_FROM` on the server, plus `CLIENT_URL` for reset links. `SMTP_URL` is a Nodemailer SMTP connection URL; encode special characters in usernames and passwords. Reset links expire after one hour and can be used once. Password changes and resets invalidate earlier sessions.

### AI foundation

The server uses the official `@google/genai` SDK. AI is off by default. `AI_ENABLED=true`, `AI_PROVIDER=gemini`, and a server-only `GEMINI_API_KEY` enable it for IDs listed in `AI_ALLOWED_USER_IDS`. Public access additionally requires `AI_PUBLIC_RELEASE_APPROVED=true` with an empty allowlist; leave this false until provider terms, billing tier, regional eligibility, age restrictions, and actual project quotas have been reviewed. The default model is `gemini-3.5-flash-lite`; confirm its availability for the project before switching on AI. `AI_ENABLED=false` blocks new generation and regeneration while saved letters, manual edits, versions, copy, and download stay available. `AI_PAID_FALLBACK_ENABLED` must remain false, but this app flag cannot prevent billing on a Google Cloud project that already has billing enabled: verify the project's billing configuration independently.

Each user receives 10 non-rolling credits per UTC calendar month. Generation and regeneration each cost one credit on success. The server reserves credits before calling the provider, uses an idempotency key to prevent duplicate charges, and releases failed or abandoned reservations. Per-user concurrency, per-user and global request rates, global token capacity, token limits, credit amounts, and recovery timeout are configurable in `server/.env.example`. Set global limits to fit the actual quota on your Gemini account before enabling AI. All AI request limits use MongoDB so multiple API instances share them.

Users can open cover letters from an application's details, generate a draft, refine it with AI, preview or restore earlier versions, edit and save manually, copy it, download a UTF-8 plain-text file, or delete it. Job title and company come from the saved application. Manual saves, restores, copying, and downloads do not consume credits. The API requires an `Idempotency-Key` header for generation and regeneration; manual saves and restores require the current `baseVersion` to prevent overwriting newer work. The client presents a provider notice before each AI session. The server omits account name, email, phone, professional links, and job posting URL from the initial prompt, and removes known contact details from revision drafts. Users can add their name and contact details manually after drafting. Other free-form fields can still contain personal information; use synthetic data for restricted free-tier testing. Google states unpaid content can be used for product improvement and reviewed by humans, so do not enable public use on an unpaid project with applicant information. See the [Gemini API terms](https://aistudio.google.com/docs/terms).

`GET /api/ai/access` reports AI availability; `GET /api/ai/usage` reports monthly credits. `POST /api/applications/:jobId/cover-letters/generate` and `POST /api/cover-letters/:id/regenerate` require AI access. `GET /api/applications/:jobId/cover-letters`, `GET/PATCH/DELETE /api/cover-letters/:id`, and `GET /api/cover-letters/:id/versions`, `GET /api/cover-letters/:id/versions/:versionId`, `POST /api/cover-letters/:id/versions/:versionId/restore` require authentication and ownership but work when AI is off. `GET/PATCH /api/career-profile` manages the applicant profile. All AI writes use MongoDB transactions. Account or application deletion removes related letters and versions; account deletion removes usage and credit records. No automatic expiration applies to those records.

Run `npm run db:init-ai` in `server` against the target MongoDB database to create the AI collections and indexes. The Phase 3 migration replaces the old single-user credit balance index with a user-and-month index. The script preserves all existing balance documents.

### AI release and monitoring

Review the [current model list](https://aistudio.google.com/docs/models), [pricing](https://aistudio.google.com/docs/pricing), [terms](https://aistudio.google.com/docs/terms), [regions](https://aistudio.google.com/docs/available-regions), and the project's live rate limits in Google AI Studio. Google deprecated the previous `gemini-2.5-flash` default as of 1 December 2026. The unpaid API tier is unsuitable for applicant personal information under Google's published terms; public release therefore remains gated. In particular, Google restricts API clients likely to be accessed by under-18 users and requires Paid Services for users in the EEA, Switzerland, and UK. Confirm an appropriate provider and access policy before opening AI to the public.

For release, run the database initialization against the intended database, deploy the API with `AI_ENABLED=false`, configure the server-only key and quota/credit/token/timeout/concurrency variables from `server/.env.example`, deploy the client, and perform smoke tests with a restricted account and synthetic data. Verify successful and failed credit transactions, version persistence, rate limits, and usage logs. Set `AI_ALLOWED_USER_IDS` for a restricted rollout. Public release requires an explicit approval decision and `AI_PUBLIC_RELEASE_APPROVED=true`. Roll back generation with `AI_ENABLED=false`; saved content remains accessible.

AI requests emit JSON log records with request ID, feature, status, duration, token counts, and a limited error code. Failed requests also record the provider HTTP status and request stage. Raw provider errors, prompts, and letter content are excluded. From `server`, run `npm run ai:report` with a read-capable `MONGODB_URI` to get a 24-hour aggregate of success/failure, latency, token and credit consumption, provider rate-limit errors, abandoned reservations, and remaining configured global quota. This reports application-enforced quota, not Google's live account quota. Restrict access to logs and database credentials. Configure an external scheduler/alerting system for regular monitoring; none is provisioned by this repository.

### Checks

Run `npm test` in `server`, then `npm run build`, `npm run lint`, and `npm run test:e2e` in `client`. Server tests use Node's built-in test runner; browser tests use Playwright and a mock API. No real Gemini key or production database is needed. Database-backed integration and live provider smoke tests require a separate test database and test provider project; never point destructive tests at production. Google sign in and email delivery also need a configured test environment for live end-to-end checks.

## Known limitations and next steps
- Google sign in and password recovery require external provider configuration.
- Account export still requires manual support.
- Browser tests use a mock API; a live integration environment is still needed for Google and SMTP checks.
- AI has not been validated against a live Gemini project in this repository. Actual quotas, paid status, regional eligibility, and provider retention must be verified by the operator before public release.
