# JobTracker QA audit

**Date:** 2026-12-02

**Branches:** `qa/full-app-audit` (initial audit), `qa/live-integration-checks` (follow-up)

**Environment:** local source and mocked API for the initial audit. The follow-up used one configured Gemini key with synthetic text, Cloudflare's public test credentials, and an ephemeral local MongoDB container. No production database, Resend account, or deployed site was used.

## Architecture and inventory

The client is a React/Vite single-page app with React Router, Axios, and a dnd-kit board. Express serves the API, with Mongoose models in MongoDB. Session authentication uses an HTTP-only JWT cookie. Resume originals use private GridFS storage, and extracted text and application data use MongoDB. AI generation uses the server-side Gemini SDK and MongoDB-backed quota, reservation, transaction, and usage records. Resend handles registration codes and legacy verification links; Google OAuth and Turnstile are optional integrations.

Client routes inspected: `/`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/privacy`, `/terms`, `/app`, `/app/documents`, and `/app/settings`, plus legacy redirects. Server route modules inspected: authentication, admin, applications, career profile compatibility, resumes, AI policy, and cover letters. Models inspected include users, pending registrations, applications, resumes, career profiles, cover letters and versions, credit balances and transactions, AI requests, quotas, and usage logs. The main business flows are registration, board CRUD and ordering, document management, AI consent and generation, credit reservation/settlement, and account settings.

## Confirmed issues and fixes

| Severity | Issue | Cause and fix | Evidence |
| --- | --- | --- | --- |
| Medium | Legacy email verification could submit a one-use token twice and display an invalid-link error after a successful verification. | React Strict Mode reran the effect that posted the token. A ref now marks each token before posting so the same mounted page submits it once. | New Playwright regression failed with 2 requests before the fix and passed with 1 after it. |
| Medium | “Open job” beside a saved letter returned to the board without opening the linked application. | The link discarded the application ID. It now passes the ID through router state; the board selects that application after loading and clears the state. | New Playwright assertion failed before the fix and passed after it. |
| Medium | API search omitted location and notes even though the board searched them; an array search query caused a server error. | The API only built company/role regexes and assumed a string. It now validates a string of at most 200 characters and searches company, role, location, and notes while retaining the user scope. | New Vitest cases reproduced both defects before the fix; both pass after it. |
| Low | My Documents retained an error path for resume uploads during registration, a field removed from registration. | Removed the obsolete router-state error initializer. Resume uploads remain available in My Documents and the letter wizard. | Reviewed against the current registration form and the passing documents browser workflow. |

No database migration or existing record was changed. No secrets were added to source control.

## Automated coverage and results

| Area | Checks exercised | Result |
| --- | --- | --- |
| Public and protected pages | Landing, login, registration, recovery, reset, privacy, terms, board, documents, and settings at 390, 768, and 1280 px; horizontal overflow and uncaught page errors | Pass |
| Authentication | Protected redirect, manual registration and invalid/valid code, password login/logout, recovery and reset UI, server and network login failures, legacy verification single submission | Pass with mocked API; live OAuth and email delivery not tested |
| Applications | New/edit/delete, required fields in the form, drag to another status, persistence after reload, board search, linked job navigation | Pass with mocked API |
| Documents | Resume list, upload, rename, default selection, delete; saved letter edit and linked job opening | Pass with mocked API; real GridFS persistence not tested |
| AI and letters | Consent, prefilled job location, ready resume selection/upload, generation, edit, PDF download, refinement, credit display/exhaustion, copy, delete, and saved-letter use while AI is disabled | Pass with mocked API/provider; no live Gemini call |
| Backend authentication/security | Unauthorized routes, owner scoping, registration code lifecycle, email normalization/disposable domains, Turnstile validation, admin AI suspension, session and password changes | Pass in existing Node API/service tests with mocks |
| Backend AI | Configuration, provider parsing and timeout, grounded prompt, quota periods, credit settlement/release, idempotency, access restrictions, version conflicts, PDF export, AI failure paths | Pass in existing Node API/service tests with mocks |
| Backend search | User-scoped field coverage and malformed/oversized input | Pass in new Vitest tests |

Commands run on this branch:

- `cd server && npm test`: **12 Node tests and 2 Vitest tests passed**. The test script explicitly scopes Node's discovery to `test/*.test.js` so it does not try to execute Vitest files.
- `cd client && npm run test:e2e -- --reporter=dot`: **13 Playwright tests passed** in Chromium.
- `cd client && npm run lint`: **exit 0**, with two React warnings in `AuthContext.jsx` and `Dashboard.jsx`.
- `cd client && npm run build`: **pass**.
- `git diff --check`: **pass**.

The browser suite mocks API responses and uses synthetic job/resume data. Node tests mock email, Google, Gemini, and database operations where applicable. A passing mock test verifies application behavior against that mock; it does not prove the deployed integration works.

## Remaining issues and limitations

| Severity | Item | Next verification |
| --- | --- | --- |
| Medium, release gate | Live Google OAuth, Resend delivery, and a real Turnstile widget with its own configured site and secret keys remain untested. Provider configuration and behavior may differ from mocks. | Run a separate staging environment with test accounts, a test inbox, and provider keys. |
| Medium, coverage gap | The browser tests do not click every control or exercise every modal branch. In particular, avatar upload/removal, resume extraction retry and file download, all sort/filter combinations, keyboard/touch drag, editor restore/version conflicts, every validation message, and all mobile interaction states lack complete browser coverage. | Add targeted tests and manually review these paths before release. |
| Low | Lint reports two existing React warnings: a non-component export in `AuthContext.jsx` and state set during an effect in `Dashboard.jsx`. | Review during a separate refactor; neither warning failed the current build or observed tests. |
| Low | The test run used Chromium only; Safari/WebKit and Firefox were not run. | Add cross-browser jobs if those browsers are supported. |

## Manual release checks

1. In staging, create isolated password and Google accounts. Verify mail receipt, expiry, resend cooldown, duplicate/canonical email blocking, session renewal/invalidation, and account deletion. Do not use production accounts.
2. Validate Turnstile with the staging hostname and check rejected, expired, and absent tokens. Test rate limits from separate test IPs and across multiple API instances.
3. Upload genuine PDF and DOCX samples to private staging storage; confirm extraction status, retry, ownership, download, and deletion of both original and cached text.
4. With synthetic resume/job details and a controlled Gemini project, check generation/refinement, timeout and quota errors, credit reservation and release, idempotency, and usage records. Confirm policy and provider data handling before any real applicant data is submitted.
5. Check the deployed client/API origin, cookie settings, browser console and network panel, and layout and interaction on actual phone/tablet devices. Exercise network interruption and duplicate submits.

## Live integration follow-up

The follow-up used a separate branch and repeatable opt-in tests:

- **Gemini:** `TEST_LIVE_GEMINI=true node --test integration/gemini.live.test.js` passed with the locally configured key and model `gemini-3.5-flash-lite`. A synthetic `READY` prompt produced nonempty text and positive input, output, and total token counts. The direct connectivity probe returned 18 input, 1 output, and 19 total tokens. This verifies the provider service call, not the full deployed generation/credit flow.
- **MongoDB:** `TEST_MONGODB_URI='mongodb://127.0.0.1:27018/jobtracker_qa?directConnection=true' node --test integration/mongodb.test.js` passed against an ephemeral local MongoDB 8 replica set. It used real Mongoose indexes, user creation and canonical email uniqueness, authenticated application API ownership/search, GridFS write/read/delete, and transaction rollback. The test rejects any nonlocal URI or database name outside `jobtracker_qa`; it did not connect to the remote URI in `.env`.
- **Turnstile:** A request to the live Cloudflare Siteverify API with [Cloudflare's official dummy token and secret](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) returned HTTP 200 and `success: true`. The test response uses hostname `example.com` and omits `action`, so it cannot satisfy this app's hostname/action checks. The app's success path needs a staging widget and matching keys; the existing mocked middleware test covers those checks.
- **Google OAuth and Resend:** Not run live. A Google client ID is configured locally, but there is no staging OAuth test account or flow. `RESEND_API_KEY` and `VERIFICATION_EMAIL_FROM` are absent locally. The user confirmed there is no staging environment. These checks cannot be completed without that setup.

The follow-up made no production data mutations, did not deploy, and did not push changes.
