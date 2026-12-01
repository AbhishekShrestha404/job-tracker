# Job Application Tracker

A full-stack Kanban board for tracking job applications: statuses, deadlines, and notes in one place. I built it to manage my own job search.

**Live demo:** (https://track-my-job-2026.vercel.app/)
**Demo login:** me@example.com / password@1234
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

The server uses the official `@google/genai` SDK. Set `AI_ENABLED=true`, `AI_PROVIDER=gemini`, and `GEMINI_API_KEY` in the server environment to enable the service. Set `AI_ALLOWED_USER_IDS` to a comma-separated list of MongoDB user IDs for private access. An empty list exposes no cover letter routes. The generation route also has a shared limit of 20 requests per day while credit controls are pending. `AI_MODEL`, token limits, request timeout, and the additional-context length limit are configurable; see `server/.env.example`. Keep the Gemini key on the server.

Allowed users can open cover letters from an application's details, generate a draft, edit and save it, copy it, or delete it. Job title and company come from the saved application. A generation request creates a new letter and its initial version; manual saves create later versions without calling AI. Regeneration and credit deduction are not available yet.

Run `npm run db:init-ai` in `server` once against the target MongoDB database to create the career profile, cover letter, version, AI usage, and credit collections and indexes. This command adds missing structures without dropping existing indexes.

### Checks

Run `npm test` in `server`, then `npm run build`, `npm run lint`, and `npm run test:e2e` in `client`. API tests cover session cookies, access control, input validation, account linking, and origin checks. Playwright tests cover guest navigation, board workflows, account settings, password recovery screens, and a mobile layout using a mock API. Google sign in and email delivery also need a configured test environment for live end-to-end checks.

## Known limitations and next steps
- Google sign in and password recovery require external provider configuration.
- Account export still requires manual support.
- Browser tests use a mock API; a live integration environment is still needed for Google and SMTP checks.
