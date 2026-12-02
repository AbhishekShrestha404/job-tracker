# JobTracker performance and technical SEO audit

**Date:** 2 December 2026 (Asia/Kathmandu)
**Scope:** Vite/React frontend on Vercel and Express/Mongoose API on Render. No deployment was made.

## Baseline and resulting measurements

The browser measurements used a local Vite production preview, headless Chromium, a fresh browser context for each viewport, and `networkidle`. The same method was used before and after the changes. Baseline timing was captured once; the changed site was measured three times to show local variance. These unthrottled local timings are not production Core Web Vitals scores. The reusable command is `npm run audit:browser` in `client/` while the production preview is running.

| Measure | Before | After | What changed |
| --- | ---: | ---: | --- |
| Landing JavaScript loaded | 456.89 KB / 141.97 KB gzip | 332.38 KB / 107.93 KB gzip | 27% less raw, 24% less gzip; account and board code load on demand |
| Landing CSS loaded | 43.78 KB / 9.23 KB gzip | 26.68 KB / 6.15 KB gzip | Route CSS is split |
| Desktop LCP, 1440 × 900 | 240 ms | 148–280 ms | Local runs overlap the baseline; no proven LCP change |
| Mobile LCP, 390 × 844 | 172 ms | 132–192 ms | Local runs overlap the baseline; no proven LCP change |
| CLS, both viewports | 0 | 0 | No observed shifts in these runs |
| Landing API requests | 1 (`/api/auth/me`) | 0 | Public content no longer waits for Render |
| Desktop DOMContentLoaded | 107 ms | 123–245 ms | Larger prerendered HTML and run-to-run variance |
| Mobile DOMContentLoaded | 69 ms | 112–163 ms | Same trade-off |

The initial HTML grew from about 0.6 KB to 8.3 KB because it now includes the landing content. The dashboard has its own 83.51 KB JavaScript chunk (25.39 KB gzip), downloaded only when visiting that route. The total code for users who visit every page is not reduced by the same percentage as landing code. Local LCP varied enough that bundle and request improvements should not be presented as a measured LCP win.

**Unavailable measurements:** Real-user LCP, INP, and CLS; a Lighthouse score; production Render cold-start duration; MongoDB query plans and p95 endpoint latency; and Gemini service latency. No production telemetry, database credentials, or deployed version of these changes was available. INP cannot be inferred from a page-load-only run. Browser testing used PerformanceObserver and Playwright as the available browser audit equivalent.

## Changes and why they help

- **Split code by route.** Dashboard, documents, account forms, settings, and legal pages now load when visited. This keeps drag-and-drop and document UI out of the public landing bundle, reducing download, parse, and execution work for visitors.
- **Avoid the public session request.** The landing and legal pages no longer call `/api/auth/me`. This removes a request waterfall and lets those pages render while a free Render instance is asleep. Login and private routes still check the session. Their loading text now explains a possible wake-up delay.
- **Prerender public HTML at build time.** The landing, privacy, and terms pages have real headings and copy in their built HTML, allowing crawlers to read them without executing React. Vercel rewrites direct legal-page requests to their individual HTML files. The local Vite preview does not emulate these Vercel rewrites, so the deployed rewrite behavior still needs verification after a manual deployment.
- **Add search metadata and crawl controls.** Public pages have page-specific titles, descriptions, canonical URLs, Open Graph data, a favicon, and a sitemap. The landing page includes `WebApplication` structured data. Private and authentication routes have `X-Robots-Tag: noindex, nofollow` in Vercel configuration and client-side robots metadata. `robots.txt` allows those paths to be fetched so crawlers can actually see their noindex response, while it excludes API URLs. The client renders no user data into static HTML.
- **Reduce application-list query work.** The board query now sorts by `status` and `position`, matching the existing `{ user, status, position }` index. It uses Mongoose `lean()` and omits `user` and `__v` from list responses. This avoids document hydration and sending fields the board does not use. No new index was added, avoiding extra write and storage cost on the free database tier.
- **Trim cover-letter list responses.** The documents list now fetches metadata only; full letter text is requested when a letter is opened. This avoids sending potentially large content fields for every saved letter on initial load.
- **Cache immutable assets.** Vercel is configured to cache hashed `/assets/` files for one year. The API retains `no-store`, authentication, origin checks, rate limits, and security headers.

## Audit findings and trade-offs

- The landing uses a system font stack and a small SVG logo. There is no external web-font request. Old assets such as `hero.png` and Vite icons are not imported and do not enter the production bundle; deleting them would not improve page load.
- Documents already fetches resumes and cover letters concurrently. Dashboard loads applications and AI access independently. There is no obvious initial request waterfall on these routes beyond the required session check.
- The board is a full-board API, so its response and drag-and-drop render work grow with each user's application count. Pagination would conflict with moving cards across all columns. Add windowing or a board-specific paging model only after real account sizes and interaction traces justify it.
- The AI path calls `countTokens` before generation, adding a provider round trip to enforce the configured input-token limit. Removing it without another reliable limit would change safety and billing behavior. The current timeout, single retry policy, credit controls, and telemetry were retained.
- MongoDB connection pooling was left at driver defaults. There was no pool-exhaustion or production query-plan evidence to justify tuning it. Render cannot serve the API until the MongoDB connection succeeds, so login and private pages can still wait during a cold start.
- Static public HTML improves crawlability, but social previews for direct legal-page links and Vercel response headers should be checked after deployment. The SPA still handles interactive navigation; no framework migration was needed. Open Graph metadata has no dedicated raster preview image yet.

## Validation

- `client/npm run build`: passed, including static prerender.
- `client/npm run lint`: passed with two existing React warnings (`Dashboard` effect and shared `AuthContext` export).
- `client/npm run test:e2e`: 13 passed.
- `server/npm test`: 12 Node tests and 2 Vitest tests passed. Tests that open local HTTP ports required running outside the filesystem sandbox.
- `git diff --check`: passed.
- Direct generated `privacy/index.html` served by local preview with its own title and `<h1>`. `robots.txt` served as a static file. Vercel-specific rewrites and headers cannot be confirmed in Vite preview.

## Remaining recommendations

1. After a manual deployment, inspect HTTP responses for `/`, `/privacy`, `/terms`, `/app`, `/app/settings`, `robots.txt`, and `sitemap.xml`; verify legal-page HTML and private-route `X-Robots-Tag` at the edge.
2. Collect production Core Web Vitals and endpoint timing over time. Prioritize real mobile p75 LCP and INP, Render wake-up time, and MongoDB `explain()` for the board and cover-letter lists before further tuning.
3. If social sharing matters, add a branded 1200 × 630 raster Open Graph image and validate previews on major platforms.
