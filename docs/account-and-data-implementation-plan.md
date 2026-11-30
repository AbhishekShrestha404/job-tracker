# Account and data implementation plan

JobTracker currently supports email and password accounts and personal application records. The work below adds account controls and data lifecycle features without treating planned controls as already available. Deliver and review one feature at a time, with a separate commit after each accepted feature.

## Verified baseline

- The server stores a name, email, and bcrypt password hash in MongoDB. Application records reference a user ID and contain role, company, URL, status, deadline, salary range, location, notes, position, and timestamps.
- Registration and login issue a signed JWT that expires after seven days. The client keeps it in `localStorage` and sends it as a bearer token. Logout deletes the browser copy, but the server cannot revoke an issued token.
- Application endpoints require authentication and scope individual record operations to the current user. The reorder endpoint filters writes by user but does not reject a request containing another user's ID; improve that validation before relying on its success response.
- Express logs API requests with Morgan's `dev` format and logs unhandled errors. Login and registration use an IP-based, in-memory rate limit of 20 requests per 15 minutes.
- No Google sign-in, password reset, account settings, account deletion, data export, terms acceptance record, or legal version history is implemented.
- Local configuration points to a MongoDB Atlas cluster and a Vercel client origin. The README names Vercel and Render for deployment. Production project settings, regions, logs, and backups have not been verified.

## Implementation sequence

### 1. Confirm provider and retention settings

Verify production hosting projects, database region, provider subprocessors, log settings, backup schedules, and support workflow. Choose documented retention periods for accounts, applications, API logs, rate-limit data, deleted records, and backups. Update the Privacy Policy only after these settings are known.

### 2. Establish revocable sessions

Resolve the current cross-site Vercel and Render deployment arrangement before choosing cookie settings. Prefer a same-site API origin or proxy, then use `Secure`, `HttpOnly`, and appropriate `SameSite` cookies with CSRF protection, consistent with [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html). Store hashed refresh-session identifiers server-side, rotate them, and revoke them on logout, password change, account deletion, or suspected compromise. Keep access tokens short-lived. Migrate existing clients without losing user accounts, and test browser behavior across deployed origins.

### 3. Add Account Settings and personal information controls

Create `/app/settings` with profile, sign-in methods, privacy and data sections. Add authenticated `GET /api/me` and `PATCH /api/me` operations for name and email. Preserve existing `name` data while introducing optional first and last names. Require email verification before changing the primary email; keep the old address until verification succeeds. Validate input and prevent duplicate email addresses.

### 4. Add password management

Add a current-password check for password changes, a password-reset flow with short-lived single-use tokens, rate limits, and an email provider. Hash reset tokens in storage and revoke active sessions after a password change or reset. Ensure a Google-only account can set a password before removing Google as its only sign-in method.

### 5. Add Google account management

Configure a Google OAuth client and [verify Google ID tokens on the server](https://developers.google.com/identity/sign-in/web/backend-auth). Store Google's stable subject identifier separately from email. Require a recently authenticated session to connect or disconnect Google; never link an existing password account merely because the email matches. Do not allow a user to remove their last usable sign-in method. Test with controlled Google responses, not personal credentials.

### 6. Record terms acceptance and legal versions

Give each legal document a stable version and effective date, and archive prior text. During registration, require an unchecked Terms acceptance checkbox linked to the current version; validate acceptance on the server and store the version and acceptance timestamp. Existing users should see material updates before continued use where required. Keep the acceptance record minimal and document its retention.

### 7. Export and delete account data

Add authenticated `GET /api/me/export` for a downloadable JSON export of profile and application records; exclude password hashes, tokens, and other users' data. Add account deletion with recent reauthentication, clear confirmation, and an opportunity to export first. Delete the user and owned application records together, revoke sessions, and remove related reset and provider-link records. Verify retry behavior and account ownership. Document what can persist in provider logs and backups until their scheduled expiry.

### 8. Stabilize and publish data practices

Add integration tests for profile edits, email verification, password flows, Google linking, terms version enforcement, export contents, deletion cleanup, and cross-user access. Add browser tests for settings and registration. Update the legal pages, setup instructions, and provider inventory to match verified production behavior before marking new features available.

## Expected data and API changes

- Extend `User` without discarding existing names or password hashes. Add verified email state, Google subject (unique when present), and timestamps for account lifecycle events.
- Add a revocable session collection with a hashed token identifier and expiry index; add short-lived reset and email-verification token records. Store legal version and acceptance timestamp in a small acceptance record or subdocument.
- Introduce `/api/me` profile, password, export, and deletion endpoints; dedicated verification and reset endpoints; Google connect and disconnect endpoints; and a read-only current-legal-version endpoint. Keep all mutations authenticated and validate ownership on the server.
- Use server-side whitelists and consistent error responses. Treat email change, password change, provider unlink, export, and deletion as sensitive actions requiring recent authentication or another suitable identity check.

## Information requiring manual confirmation

| Area | Confirm before implementation or policy update |
| --- | --- |
| Hosting | Live Vercel and Render projects, domains, regions, logs, retention periods, and subprocessors. |
| Database | MongoDB Atlas region, access policy, backup and snapshot retention, deletion behavior, and restore procedure. |
| Other services | Any analytics, monitoring, email, Google OAuth, or other production integrations configured outside this repository. |
| Retention | Account inactivity policy, deletion request turnaround, API log retention, backup expiry, and treatment of legal acceptance records. |
| Legal operations | Review the proposed Nepal law and Kathmandu venue wording against the [Privacy Act, 2075](https://lawcommission.gov.np/content/12261/the-privacy-act-2075/) and other applicable law with Nepal counsel; confirm any minimum-age policy and the process for responding to privacy requests at the published contact address. |

No production configuration or user data should be changed until the relevant provider settings and migration path are confirmed.
