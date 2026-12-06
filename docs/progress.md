# Project Progress

Living status board for the AI-powered service marketplace. Every agent or developer updates this file at the end of each task. Read `AGENTS.md` before working.

**Last updated:** 2026-12-06
**Current focus:** M7.1 — Completion OTP
**Overall status:** Documentation baseline complete; M1–M6 done; M7 not started.

## Milestones

| ID | Milestone | Status | Notes |
|---|---|---|---|
| M1 | Foundation | Done | M1.1–M1.11 done; CI and test harness in place |
| M2 | Authentication and authorization | Done | M2.1–M2.13 done; admin MFA enforced in UI |
| M3 | Provider applications and verification | Done | M3.1–M3.7, M3.8a–M3.8c, and M3.9 admin review UI done |
| M4 | AI-assisted task creation | Done | M4.1–M4.7 complete; Hindi/English description validation; correction retry & fallback; publish gated by customer approval |
| M5 | Matching and offers | Done | M5.1–M5.8 done (ADR-113 geo helper; hard eligibility filters; ranking v1; match runs/candidates + batched notification job; offers CRUD/withdraw; accept/decline with atomic assignment and idempotency; rematch + match trace; M5 integration acceptance tests) |
| M6 | Scheduling and communication | Done | M6.1–M6.6 done (weekly availability/exceptions; booking create/read/cancel with UTC storage, availability checks, and DB overlap exclusion; task conversations/messages with participant authorization and rate limiting; private task/message attachments through the R2 adapter with participant-checked downloads; notification inbox/read endpoints plus Resend adapter and retryable PostgreSQL jobs; business-event notification/email fan-out and M6 acceptance coverage) |
| M7 | Completion, disputes, reviews, support | Not started | Phases M7.1–M7.6 |
| M8 | Financial simulation | Not started | Phases M8.1–M8.6 |
| M9 | Operational readiness | Not started | Phases M9.1–M9.6 |
| M10 | Controlled Agra pilot | Not started | Phases M10.1–M10.5 |

Status values: `Not started`, `In progress`, `Blocked`, `Done`. Phase definitions live in `docs/04-implementation-plan.md` §3.

## Phase plan

One phase = one agent task, sized for roughly 80% of a context window. Mark `[x]` only after tests pass and this file is updated.

### M1 — Foundation
- [x] M1.1 Repository scaffold (Next.js 16 JS/JSX, Tailwind v4, lint, `.env.example`)
- [x] M1.2 Config and API base (env validation, request ID, envelope, health)
- [x] M1.3 Database plumbing (drizzle config, client, schema index, migration command)
- [x] M1.4 Schema: users/sessions/admin/audit/tokens
- [x] M1.5 Schema: providers/categories/skills/areas/verification
- [x] M1.6 Schema: tasks/matching/offers/assignments
- [x] M1.7 Schema: availability/bookings/completion/messaging/notifications
- [x] M1.8 Schema: payments/ledger/commission/idempotency/reconciliation
- [x] M1.9 Schema: reviews/moderation/disputes/support/jobs/AI usage/settings
- [x] M1.10 Migrations and seed (custom constraint SQL, up/down verified)
- [x] M1.11 Test and CI harness (Vitest, Playwright placeholder, Actions, build)

### M2 — Authentication and authorization
- [x] M2.1 Users/sessions data layer and password hashing
- [x] M2.2 Register/login/logout/me with secure cookies
- [x] M2.3 Email verification tokens and endpoints
- [x] M2.4 Password reset (expiry, single use, session revocation)
- [x] M2.5 Shared DB-backed rate limiting
- [x] M2.6 Authorization core (status guard, ownership helpers)
- [x] M2.7 Admin bootstrap and admin profiles
- [x] M2.8 TOTP MFA enroll/confirm/verify/recovery
- [x] M2.9 Audit log and account deletion requests
- [x] M2.10 M2 tests (positive and negative paths)
- [x] M2.11 UI shell (route groups, nav, session guard, responsive tokens)
- [x] M2.12 Auth screens (split into M2.12a / M2.12b)
  - [x] M2.12a Login, register, logout, and current profile screens
  - [x] M2.12b Email verification and password reset screens
- [x] M2.13 Admin MFA screens (enroll/confirm/verify/recovery)

### M3 — Provider applications and verification
- [x] M3.1 Categories/skills public reads and admin management
- [x] M3.2 Provider application submit and status
- [x] M3.3 Verification requirements and records
- [x] M3.4 R2 storage adapter (presign, complete, authorized short-lived download)
- [x] M3.5 Admin application review with audited decisions
- [x] M3.6 Service areas and availability endpoints
- [x] M3.7 Qualification expiry enforcement and M3 tests
- [x] M3.8 Role dashboard data and forms (split into M3.8a / M3.8b / M3.8c)
  - [x] M3.8a Role dashboard data surfaces
  - [x] M3.8b Provider application form
  - [x] M3.8c Admin category, skill, and requirement forms
- [x] M3.9 Admin provider-review UI (pending list → detail → approve/reject)

### M4 — AI-assisted task creation
- [x] M4.1 Gemini adapter (timeout, mock, structured parsing)
- [x] M4.2 `POST /tasks/interpret` with schema validation
- [x] M4.3 Task draft create/update/read preserving original text
- [x] M4.4 State machine and publish with customer approval
- [x] M4.5 AI usage records, limits, rate limiting
- [x] M4.6 Correction retry then manual fallback
- [x] M4.7 M4 tests

### M5 — Matching and offers
- [x] M5.1 Resolve ADR-113 and implement geo helper
- [x] M5.2 Hard eligibility filters
- [x] M5.3 Ranking v1 with score breakdown
- [x] M5.4 Match runs/candidates and batched notifications
- [x] M5.5 Offers create/list/read/update/withdraw
- [x] M5.6 Accept/decline with atomic assignment and idempotency
- [x] M5.7 Rematch and no-offer path
- [x] M5.8 M5 tests (eligibility, remote, concurrency, ranking trace)

### M6 — Scheduling and communication
- [x] M6.1 Weekly availability and exceptions
- [x] M6.2 Booking create/cancel with DB conflict constraint
- [x] M6.3 Conversations and messages with participant authorization
- [x] M6.4 Attachments via R2 with validation
- [x] M6.5 Notifications and Resend email jobs
- [x] M6.6 M6 tests

### M7 — Completion, disputes, reviews, support
- [ ] M7.1 Completion OTP (expiry, single use, rate limits)
- [ ] M7.2 Reminder/escalation jobs
- [ ] M7.3 Disputes with evidence and admin resolution
- [ ] M7.4 Mutual reviews, reports, moderation
- [ ] M7.5 Support tickets
- [ ] M7.6 M7 tests

### M8 — Financial simulation
- [ ] M8.1 Payment adapter interface and simulator
- [ ] M8.2 Payment/refund records with idempotency
- [ ] M8.3 Ledger and commission calculation
- [ ] M8.4 Payout simulation
- [ ] M8.5 Reconciliation runs and exceptions
- [ ] M8.6 M8 tests

### M9 — Operational readiness
- [ ] M9.1 Structured logging and redaction
- [ ] M9.2 Health checks and job monitoring
- [ ] M9.3 Backup script and restore drill
- [ ] M9.4 CI/CD and migration runbook
- [ ] M9.5 Security/privacy review
- [ ] M9.6 Operational drills

### M10 — Controlled Agra pilot
- [ ] M10.1 Pilot seed data
- [ ] M10.2 Critical E2E journeys
- [ ] M10.3 Monitoring dashboards and alerts
- [ ] M10.4 Support/incident runbook and feedback
- [ ] M10.5 Launch readiness review (payments simulated)

## Current blockers

- `npm audit` reports 0 production vulnerabilities; 4 moderate dev-only advisories (espresso via `drizzle-kit` / `@esbuild-kit` loader).
- ADR-113 resolved to numeric coordinates + application-level haversine; revisit PostGIS geometry at scale.
- `admin.test.js` assumes no pre-existing admin profile; park and restore the local super admin around full integration runs.
- API spec has no service-area endpoint payload schemas; M3.6 endpoints are documented in the M3.6 work log and OpenAPI remains an outstanding item.
- ADR-115 defines M3 expiry gating for availability writes; M5 hard filters remain responsible for task-specific eligibility.
- M6.2 bookings must fall within one local day and inside the provider's weekly schedule (or a covering available exception); multi-day appointments are not supported yet.
- Booking creation leaves `address_revealed_at` unset, so precise task addresses remain private until a later reveal workflow; bookings do not change task status. M6.6 now enqueues a `booking_confirmed` notification and email.
- M6.3 customer reads return a flat message list across all provider conversations for a task; there is no dedicated conversation-list, unread-count, or read-receipt endpoint yet, and POST requires customers to include `providerProfileId` in the body.
- Message sending is capped at 30 per minute per user and now creates a `message_received` notification for the other participant. Message editing/deletion and conversation closing remain future work.
- M6.4 allows PDF/JPEG/PNG/WebP attachments up to 10 MB, validates the declared MIME type and size at presign, checks object existence at complete, and caps messages at five attachments. It does not inspect magic bytes, scan for malware, or clean up abandoned uploads.
- Message bodies remain required, so attachment-only messages are unsupported. Task attachments are visible only to the task owner through `GET /tasks/{id}`; providers and assigned participants cannot read them yet.
- M6.5 processes jobs through the `jobs:run` CLI; Vercel Cron/scheduled invocation and Resend bounce/webhook handling are not wired yet. Without `RESEND_API_KEY`/`EMAIL_FROM` the email adapter uses an in-process mock.
- Notification fan-out now covers `message_received` (no email), `offer_received` (no email), `offer_accepted` (email), and `booking_confirmed` (email). Admin actions are not wired yet. Email failure is isolated from the committed business operation and covered by an M6.6 acceptance test.
- Vendor checks pending: Vercel plan, Gemini terms/quotas, R2, Resend, Sentry. Neon verification done 2026-12-04: PostgreSQL 18.7, PostGIS available but not installed.
- Integration suite takes about seven to eight minutes against the Neon dev branch; use a 600s command timeout.

## Test status

Test harness is available from M1.11; record runs here:

| Date | Command | Result | Notes |
|---|---|---|---|
| 2026-11-18 | `npm run lint` | Pass | 0 errors, 0 warnings |
| 2026-11-18 | `npm run build` | Pass | Next.js 16.4.6; `/api/v1/health` is dynamic (`ƒ`) |
| 2026-11-18 | `next start` + `curl /api/v1/health` | Pass | 200 envelope, `x-request-id` header, client ID honored |
| 2026-11-19 | `npm run lint` | Pass | 0 errors, 0 warnings |
| 2026-11-19 | `npm run build` | Pass | Next.js 16.4.6; `/api/v1/health` still dynamic |
| 2026-11-19 | Node DB client checks | Pass | Missing/invalid `DATABASE_URL` → `ConfigError`; valid URL → lazy singleton, `closeDb()` clears it |
| 2026-11-19 | `drizzle.config.js` import | Pass | Postgres dialect, schema index and `./drizzle` output resolved |
| 2026-11-19 | Schema index import | Pass | 7 tables and 4 enums exported from `src/lib/db/schema/index.js` |
| 2026-11-19 | `drizzle-kit generate` to temp dir | Pass | 7 tables, correct FKs, lowercase-email check, partial unique pending-deletion index; repo migrations untouched |
| 2026-11-19 | Provider schema import | Pass | 14 tables and 6 enums exported from `src/lib/db/schema/index.js` |
| 2026-11-19 | `drizzle-kit generate` (M1.5) to temp dir | Pass | 14 tables, geo ranges, experience/validity checks, composite provider-skill key; repo migrations untouched |
| 2026-11-19 | Task schema import | Pass | 22 tables and 14 enums exported from `src/lib/db/schema/index.js` |
| 2026-11-19 | `drizzle-kit generate` (M1.6) to temp dir | Pass | 22 tables, ADR-112 task enum, canonical-state partial uniques, budget/schedule checks; repo migrations untouched |
| 2026-11-19 | Booking/messaging schema import | Pass | 31 tables and 20 enums exported from `src/lib/db/schema/index.js` |
| 2026-11-19 | `drizzle-kit generate` (M1.7) to temp dir | Pass | 31 tables, one active booking per task, single-use OTP fields, conversation/message constraints; repo migrations untouched |
| 2026-11-19 | Payments schema import | Pass | 40 tables and 29 enums exported from `src/lib/db/schema/index.js` |
| 2026-11-19 | `drizzle-kit generate` (M1.8) to temp dir | Pass | 40 tables, integer minor units, simulator flags, idempotency scope/key uniqueness, commission policy/version; repo migrations untouched |
| 2026-11-19 | Quality/ops schema import | Pass | 51 tables and 42 enums exported from `src/lib/db/schema/index.js` |
| 2026-11-19 | `drizzle-kit generate` (M1.9) to temp dir | Pass | 51 tables, one review per task/participant, one active dispute per task, job idempotency, AI usage metadata; repo migrations untouched |
| 2026-11-19 | `drizzle-kit check` | Pass | Migration journal and snapshots consistent for 0000–0002 |
| 2026-11-19 | `npm run lint` / `npm run build` | Pass | M1.10 migration and seed files do not affect lint or production build |
| 2026-11-19 | Migration up against Neon dev branch | Pass | 51 tables, 42 enums, 3 migration rows, `btree_gist`, 4 custom functions; seed 8 categories / 16 skills / 10 requirements / 4 settings |
| 2026-11-19 | Custom constraint negative checks | Pass | Booking overlap rejected (23P01); unbalanced ledger, ledger update/delete, over-refund, and cumulative over-refund rejected (P0001); valid balanced ledger and refund accepted |
| 2026-11-19 | Migration down against Neon dev branch | Pass | 0 tables, 0 enums, 0 migration rows, `btree_gist` removed, 0 custom functions |
| 2026-11-19 | Migration re-up against Neon dev branch | Pass | `migrations applied successfully!`; final state restored |
| 2026-11-19 | Final M1.10 checks | Pass | `npx drizzle-kit check`, `npm run lint`, and `npm run build` pass after down-migration cleanup edit |
| 2026-11-19 | Pinned test dependencies | Pass | `vitest@4.1.12` and `@playwright/test@1.65.1` installed as exact dev dependencies; lockfile updated |
| 2026-11-19 | `npm test` | Pass | 2 unit test files, 5 tests; request ID and API envelope covered |
| 2026-11-19 | `npm run test:integration` without `DATABASE_URL` | Pass | 1 integration test skipped as designed |
| 2026-11-19 | `npm run test:integration` with `DATABASE_URL` | Pass | 1 integration test passed; `select 1` against Neon dev branch |
| 2026-11-19 | `npm run test:e2e -- --list` | Pass | 1 Playwright health smoke test discovered; browser install deferred |
| 2026-11-19 | M1.11 final checks | Pass | `npm run lint`, `npm test`, `npm run test:integration`, Playwright list, and `npm run build` all pass |
| 2026-11-20 | `npm ci` with npm 10 (CI parity) | Pass | Clean install succeeds after regenerating `package-lock.json` with npm 10; npm 11 also succeeds |
| 2026-11-20 | Full CI sequence | Pass | `npm run lint`, `npm test`, `npm run test:integration`, Playwright list, and `npm run build` all pass |
| 2026-11-20 | `npm ci` with npm 10 after `bcryptjs` | Pass | Clean install succeeds with the npm 10-generated lockfile |
| 2026-11-20 | `npm test` (M2.1) | Pass | 5 unit test files, 16 tests; password hashing, session tokens, and email normalization covered |
| 2026-11-20 | `npm run test:integration` (M2.1) | Pass | 4 users/sessions tests passed against Neon dev branch; 1 legacy smoke test skipped |
| 2026-11-20 | M2.1 final checks | Pass | `npm run lint`, `npm run test:e2e -- --list`, and `npm run build` pass; integration test timeout raised to 20s for Neon latency |
| 2026-11-20 | `npm test` (M2.2) | Pass | 7 unit test files, 25 tests; validation, session cookies, request envelope, hashing, and tokens covered |
| 2026-11-20 | `npm run test:integration` (M2.2) | Pass | 5 auth route tests passed against Neon dev branch; 4 M2.1 tests passed, 1 legacy smoke test skipped |
| 2026-11-20 | M2.2 production build | Pass | Four new `/api/v1/auth/*` route handlers compile as dynamic routes; Playwright discovery unchanged |
| 2026-11-20 | `npm test` (M2.3) | Pass | 8 unit test files, 30 tests; verification tokens and confirm validation covered |
| 2026-11-20 | `npm run test:integration` (M2.3) | Pass | 3 email verification tests passed against Neon dev branch; 9 earlier integration tests passed, 1 skipped |
| 2026-11-20 | M2.3 production build | Pass | Two new verification routes compile as dynamic routes; Playwright discovery unchanged |
| 2026-11-21 | `npm test` (M2.4) | Pass | 8 unit test files, 34 tests; password reset request/confirm validation covered |
| 2026-11-21 | `npm run test:integration` (M2.4) | Pass | 4 password reset tests passed against Neon dev branch; 12 earlier tests passed, 1 skipped |
| 2026-11-21 | M2.4 production build | Pass | Two new `/api/v1/auth/password-reset*` routes compile as dynamic routes; Playwright discovery unchanged |
| 2026-11-21 | `npx drizzle-kit check` | Pass | Journal and snapshots consistent through `0003_rate_limit_counters` |
| 2026-11-21 | `npm run db:migrate` | Pass | 0003 applied to Neon dev branch; `rate_limit_counters` and indexes created |
| 2026-11-21 | `npm test` (M2.5, parallel run) | Fail | bcrypt unit test timed out at 5s under concurrent lint/drizzle/migration load; no code change |
| 2026-11-21 | `npm test` (M2.5, isolated rerun) | Pass | 9 unit test files, 40 tests |
| 2026-11-21 | `npm run test:integration` (M2.5) | Pass | 3 rate limit tests passed against Neon dev branch; 16 earlier tests passed, 1 skipped |
| 2026-11-21 | M2.5 production build | Pass | Six auth routes compile with rate limiting; Playwright discovery unchanged |
| 2026-11-21 | `npm test` (M2.6) | Pass | 10 unit test files, 45 tests |
| 2026-11-21 | `npm run test:integration` (M2.6) | Pass | 5 authorization guard tests passed against Neon dev branch; 19 earlier tests passed, 1 skipped |
| 2026-11-21 | M2.6 production build | Pass | Auth routes compile with shared session guard; Playwright discovery unchanged |
| 2026-11-21 | `npx drizzle-kit check` | Pass | Journal and snapshots consistent through `0004_admin_super_admin_unique` |
| 2026-11-21 | `npm run db:migrate` | Pass | 0004 applied to Neon dev branch; one-super-admin partial unique index created |
| 2026-11-21 | `npm test` (M2.7) | Pass | 11 unit test files, 49 tests |
| 2026-11-21 | `npm run test:integration` (M2.7, first run) | Fail | Pre-existing rate-limit route test crossed a 15-minute window boundary; no production code change |
| 2026-11-21 | `npm run test:integration` (M2.7, rerun) | Pass | 3 admin tests passed against Neon dev branch with serial files and 60s MFA timeouts; 27 earlier tests passed, 1 skipped |
| 2026-11-21 | M2.7 production build | Pass | Node alias loader and CLI script added; Playwright discovery unchanged |
| 2026-11-21 | `npx drizzle-kit check` | Pass | Journal and snapshots consistent through `0005_session_mfa_verified_at` |
| 2026-11-21 | `npm run db:migrate` | Pass | 0005 applied to Neon dev branch; `user_sessions.mfa_verified_at` added |
| 2026-11-21 | `npm test` (M2.8) | Pass | 12 unit test files, 57 tests |
| 2026-11-21 | `npm run test:integration` (M2.8, first run) | Fail | Admin bootstrap test raced with MFA test inserting a profile; MFA tests exceeded 20s from Neon transaction latency |
| 2026-11-21 | `npm run test:integration` (M2.8, rerun) | Pass | 3 MFA tests passed against Neon dev branch with serial files and 60s MFA timeouts; 27 earlier tests passed, 1 skipped |
| 2026-11-21 | M2.8 production build | Pass | Four MFA routes compile as dynamic routes; Playwright discovery unchanged |
| 2026-11-22 | `npm ci` with npm 10 (CI parity) | Pass (after fix) | Initial failure: lockfile produced by npm 11 lacked nested `esbuild@0.28.2` peer entries required by npm 10; regenerated lock with npm 10 on Node 20 |
| 2026-11-22 | Full CI sequence | Pass | `npm ci` parity, `npm run lint`, `npm test` (12 files / 57 tests), integration in CI-like no-DB env (31 skipped), Playwright list, and `npm run build` all pass |
| 2026-11-22 | `npm test` (M2.9) | Pass | 13 unit test files, 63 tests; deletion validation, public mapping, and audit event fields covered |
| 2026-11-22 | `npm run test:integration` (M2.9, targeted) | Pass | 3 audit/deletion tests passed against Neon dev branch; request uniqueness, status read, and MFA audit covered |
| 2026-11-22 | `npm run test:integration` (M2.9, full suite) | Pass | 33 tests passed, 1 skipped against Neon dev branch; admin/MFA regression paths included |
| 2026-11-22 | M2.9 production build | Pass | Two new `/api/v1/account/deletion-requests*` routes compile as dynamic routes; Playwright discovery unchanged |
| 2026-11-22 | `npm test` (M2.10, first run) | Fail | New handler test used `req-123`, which fails the request ID pattern; no production code change |
| 2026-11-22 | `npm test` (M2.10, rerun) | Pass | 14 unit test files, 67 tests; handler error mapping, MFA rate-limit scopes, and deletion reason validation covered |
| 2026-11-22 | `npm run test:integration` (M2.10, first run) | Fail | New MFA audit test passed a promise from `generate()` instead of awaiting the TOTP string; no production code change |
| 2026-11-22 | `npm run test:integration` (M2.10, targeted) | Pass | 6 M2 negative-path tests passed against Neon dev branch after awaiting TOTP generation |
| 2026-11-22 | `npm run test:integration` (M2.10, full suite) | Pass | 39 tests passed, 1 skipped against Neon dev branch; M2.9 regression paths included |
| 2026-11-22 | M2.10 lint, Playwright list, and production build | Pass | `npm run lint`, `npm run test:e2e -- --list`, and `npm run build` pass; Playwright discovery unchanged |
| 2026-11-23 | `npm run lint` (M2.11) | Pass | 0 errors, 0 warnings |
| 2026-11-23 | `npm test` (M2.11) | Pass | 15 unit test files, 73 tests; shell navigation and session guard mapping covered |
| 2026-11-23 | `npm run test:integration` (M2.11, first run) | Timeout | Hit the 180s command timeout; no code change |
| 2026-11-23 | `npm run test:integration` (M2.11, rerun) | Pass | 39 tests passed, 1 skipped against Neon dev branch in 251.6s with a 600s timeout |
| 2026-11-23 | `npm run build` (M2.11) | Pass | `/dashboard`, `/provider/dashboard`, and `/admin` compile as dynamic routes |
| 2026-11-23 | `npm run test:e2e -- --list` (M2.11) | Pass | 1 Playwright health smoke test discovered; browsers not installed locally |
| 2026-11-23 | `npm run lint` (M2.12a) | Pass | 0 errors, 0 warnings |
| 2026-11-23 | `npm test` (M2.12a) | Pass | 16 unit test files, 78 tests; safe redirect, envelope errors, and JSON posting covered |
| 2026-11-23 | `npm run test:integration` (M2.12a) | Pass | 39 tests passed, 1 skipped against Neon dev branch in 232s with a 600s timeout |
| 2026-11-23 | `npm run build` (M2.12a) | Pass | `/login`, `/register`, `/logout`, and `/me` compile alongside the shell routes |
| 2026-11-23 | `npm run test:e2e -- --list` (M2.12a) | Pass | 1 Playwright health smoke test discovered; browsers still not installed locally |
| 2026-11-23 | `npm run lint` (M2.12b) | Pass | 0 errors, 0 warnings |
| 2026-11-23 | `npm test` (M2.12b) | Pass | 16 unit test files, 81 tests; query token parsing covered |
| 2026-11-23 | `npm run test:integration` (M2.12b) | Pass | 39 tests passed, 1 skipped against Neon dev branch in 237s with a 600s timeout |
| 2026-11-23 | `npm run build` (M2.12b) | Pass | `/verify-email`, `/password-reset`, and `/password-reset/confirm` added to the route list |
| 2026-11-23 | `npm run test:e2e -- --list` (M2.12b) | Pass | 1 Playwright health smoke test discovered; browsers still not installed locally |
| 2026-11-23 | `npm run lint` (M2.13) | Pass | 0 errors, 0 warnings |
| 2026-11-23 | `npm test` (M2.13) | Pass | 16 unit test files, 83 tests; MFA redirect and admin setup guard covered |
| 2026-11-23 | `npm run test:integration` (M2.13) | Pass | 39 tests passed, 1 skipped against Neon dev branch in 230s with a 600s timeout |
| 2026-11-23 | `npm run build` (M2.13) | Pass | `/mfa/enroll`, `/mfa/verify`, and `/mfa/recovery` added to the route list |
| 2026-11-23 | `npm run test:e2e -- --list` (M2.13) | Pass | 1 Playwright health smoke test discovered; browsers still not installed locally |
| 2026-11-25 | `npm run lint` (M2.13 pre-push) | Pass | 0 errors, 0 warnings |
| 2026-11-25 | `npm test` (M2.13 pre-push) | Pass | 16 unit test files, 83 tests |
| 2026-11-25 | `npm run test:integration` (M2.13 pre-push) | Pass | 39 tests passed, 1 skipped against Neon dev branch in 234s with a 600s timeout |
| 2026-11-25 | `npm run build` (M2.13 pre-push) | Pass | Production build succeeds with the three MFA screens |
| 2026-11-25 | `npm run test:e2e -- --list` (M2.13 pre-push) | Pass | 1 Playwright health smoke test discovered; browsers still not installed locally |
| 2026-11-25 | `npm run lint` (M3.1) | Pass | 0 errors, 0 warnings |
| 2026-11-25 | `npm test` (M3.1, first run) | Fail | Two new unit assertions expected wrong messages; test-only fixes |
| 2026-11-25 | `npm test` (M3.1, rerun) | Pass | 17 unit test files, 93 tests |
| 2026-11-25 | `npm run test:integration` (M3.1, first run) | Fail | Register assertion expected 200 instead of 201, and the locally bootstrapped super admin blocked `admin.test.js`; test fix plus temporary profile park |
| 2026-11-25 | `npm run test:integration` (M3.1, second run) | Fail | Setup hook hit the default 10s timeout; hook timeout raised to 60s |
| 2026-11-25 | `npm run test:integration` (M3.1, third run) | Fail | Audit actor key was wrong and non-admin code expectation was incorrect; production and test fixes |
| 2026-11-25 | `npm run test:integration` (M3.1, final run) | Pass | 44 tests passed, 1 skipped in 292s with a 600s timeout |
| 2026-11-25 | `npm run build` (M3.1) | Pass | Four new admin/catalog routes compile as dynamic routes |
| 2026-11-25 | `npm run test:e2e -- --list` (M3.1) | Pass | 1 Playwright health smoke test discovered; browsers still not installed locally |
| 2026-11-26 | `npm run lint` (M3.2) | Pass | 0 errors, 0 warnings |
| 2026-11-26 | `npm test` (M3.2) | Pass | 18 unit test files, 103 tests |
| 2026-11-26 | `npm run test:integration` (M3.2) | Pass | 49 tests passed, 1 skipped in 309s with a 600s timeout; real super admin parked during the run |
| 2026-11-26 | `npm run build` (M3.2) | Pass | Three new application/profile routes compile as dynamic routes |
| 2026-11-26 | `npm run test:e2e -- --list` (M3.2) | Pass | 1 Playwright health smoke test discovered; browsers still not installed locally |
| 2026-11-26 | `npm run lint` (M3.3) | Pass | 0 errors, 0 warnings |
| 2026-11-26 | `npm test` (M3.3, first run) | Fail | Two new unit assertions used the wrong audit field name and regenerated timestamp fixtures; test-only fixes |
| 2026-11-26 | `npm test` (M3.3, rerun) | Pass | 19 unit test files, 114 tests |
| 2026-11-26 | `npm run test:integration` (M3.3, first run) | Fail | `admin.test.js` failed because the local super admin was present; no code change |
| 2026-11-26 | `npm run test:integration` (M3.3, rerun) | Pass | 55 tests passed, 1 skipped in 370s with a 600s timeout; local super admin parked and restored |
| 2026-11-26 | `npm run build` (M3.3) | Pass | Three new public/provider/admin requirement routes compile as dynamic routes |
| 2026-11-26 | `npm run test:e2e -- --list` (M3.3) | Pass | 1 Playwright health smoke test discovered; browsers still not installed locally |
| 2026-11-26 | `npm run lint` (M3.4) | Pass | 0 errors, 0 warnings |
| 2026-11-26 | `npm test` (M3.4) | Pass | 20 unit test files, 124 tests |
| 2026-11-26 | `npm run test:integration` (M3.4, first run) | Fail | New download test omitted route context; oversized upload returned 422; `admin.test.js` saw the local super admin |
| 2026-11-26 | `npm run test:integration` (M3.4, rerun) | Pass | 57 tests passed, 1 skipped in 395s with a 600s timeout; local super admin parked and restored |
| 2026-11-26 | `npm run build` (M3.4) | Pass | Three new upload/download routes compile as dynamic routes |
| 2026-11-26 | `npm run lint` (M3.5) | Pass | 0 errors, 0 warnings |
| 2026-11-26 | `npm test` (M3.5) | Fail | New validation module re-exported `parsePagination` without a local binding; fixed with an explicit import |
| 2026-11-26 | `npx vitest run --config vitest.integration.config.js tests/integration/application-review.test.js` (first run) | Fail | Test passed a token string where a request was expected; test-only fix |
| 2026-11-26 | `npx vitest run --config vitest.integration.config.js tests/integration/application-review.test.js` (rerun) | Pass | 3 review endpoint tests |
| 2026-11-26 | `npm run test:integration` (M3.5) | Pass | 60 tests passed, 1 skipped in 439s with a 600s timeout; local super admin parked and restored |
| 2026-11-26 | `npm run build` (M3.5) | Pass | Four new admin review routes compile as dynamic routes |
| 2026-11-27 | `npm run lint` (M3.6) | Pass | 0 errors, 0 warnings |
| 2026-11-27 | `npm test` (M3.6, first run) | Fail | Fake DB mutation stubs recorded updates only on `returning()`; test-only fixes |
| 2026-11-27 | `npm test` (M3.6, rerun) | Pass | 22 unit test files, 140 tests |
| 2026-11-27 | `npx vitest run --config vitest.integration.config.js tests/integration/provider-settings.test.js` | Pass | 5 provider settings endpoint tests |
| 2026-11-27 | `npm run test:integration` (M3.6) | Pass | 65 tests passed, 1 skipped in 463.7s with a 600s timeout; local super admin parked and restored |
| 2026-11-27 | `npm run build` (M3.6) | Pass | Four new provider service-area/availability routes compile as dynamic routes |
| 2026-11-27 | `npm run test:e2e -- --list` (M3.6) | Pass | 1 Playwright health smoke test discovered; browsers still not installed locally |
| 2026-11-27 | `npm run lint` (M3.7) | Pass | 0 errors, 0 warnings |
| 2026-11-27 | `npm test` (M3.7, first run) | Pass | 23 unit test files, 145 tests |
| 2026-11-27 | `npx vitest run --config vitest.integration.config.js tests/integration/qualification.test.js` | Pass | 3 qualification endpoint tests |
| 2026-11-27 | `npm run test:integration` (M3.7, first run) | Fail | Short-future fixture became expired; registration cascades left three test users and one admin profile to clean up |
| 2026-11-27 | `npm run test:integration` (M3.7, second run) | Fail | Leftover admin profile from the first failed run blocked super-admin bootstrap; local artifacts cleaned again |
| 2026-11-27 | `npm run test:integration` (M3.7, third run) | Pass | 68 tests passed, 1 skipped in 521.26s with a 600s timeout; local super admin parked and restored |
| 2026-11-27 | `npm run lint` (M3.7, rerun) | Pass | 0 errors, 0 warnings |
| 2026-11-27 | `npm test` (M3.7, concurrent rerun) | Fail | Bcrypt tests timed out under CPU contention with the concurrent build |
| 2026-11-27 | `npm run test:e2e -- --list` (M3.7) | Pass | 1 Playwright health smoke test discovered; browsers still not installed locally |
| 2026-11-27 | `npm run build` (M3.7) | Pass | New qualification policy module compiles; all routes remain dynamic where expected |
| 2026-11-27 | `npm test` (M3.7, standalone rerun) | Pass | 23 unit test files, 145 tests |
| 2026-11-27 | M3.7 file/endpoint recheck: `npm run lint` | Pass | 0 errors, 0 warnings |
| 2026-11-27 | M3.7 file/endpoint recheck: `npm test` | Pass | 23 unit test files, 145 tests |
| 2026-11-27 | M3.7 file/endpoint recheck: focused M3 integration set | Fail | `provider-settings.test.js` `beforeAll` timed out after 60s; 14 other tests passed |
| 2026-11-27 | M3.7 file/endpoint recheck: `npx vitest run --config vitest.integration.config.js tests/integration/provider-settings.test.js` | Pass | 5 provider settings endpoint tests; no leftover rows |
| 2026-11-27 | M3.7 file/endpoint recheck: `npm run build` | Pass | All M3.7-related routes compile |
| 2026-11-27 | M3.7 file/endpoint recheck: `npm run test:e2e -- --list` | Pass | 1 Playwright health smoke test discovered |
| 2026-11-27 | `npm run lint` (M3.8a) | Pass | 0 errors, 0 warnings |
| 2026-11-27 | `npm test` (M3.8a) | Pass | 24 unit test files, 150 tests |
| 2026-11-27 | `npm run build` (M3.8a) | Pass | Customer, provider, and admin dashboards compile with dynamic session data |
| 2026-11-27 | `npm run test:e2e -- --list` (M3.8a) | Pass | 1 Playwright health smoke test discovered; browsers still not installed locally |
| 2026-11-27 | `npm run lint` (M3.8b) | Pass | 0 errors, 0 warnings |
| 2026-11-27 | `npm test` (M3.8b initial) | Fail | 1 expected navigation assertion still assumed one provider link |
| 2026-11-27 | `npm test` (M3.8b) | Pass | 25 unit test files, 154 tests |
| 2026-11-27 | `npm run build` (M3.8b) | Pass | `/provider/apply` compiles as a dynamic route |
| 2026-11-27 | `npm run test:e2e -- --list` (M3.8b) | Pass | 1 Playwright health smoke test discovered; browsers still not installed locally |
| 2026-11-27 | Focused unit tests for login 503 fix | Pass | 2 files / 6 tests; DB client and sanitized 503 envelope covered |
| 2026-11-27 | `npm run lint`, `npm test`, `npm run build` | Pass | 0 lint errors; 27 files / 157 tests; production build succeeds |
| 2026-11-27 | `next start` login probe on port 3100 | Pass | Login returns 503 `SERVICE_UNAVAILABLE` with a sanitized message instead of generic 500 |
| 2026-11-27 | App DB client `select 1` after IPv4 fix | Pass | Neon connection succeeds over IPv4-forced `ws` |
| 2026-11-27 | `npx vitest run --config vitest.integration.config.js tests/integration/auth-routes.test.js` | Pass | 5 auth route tests including valid login and suspended-user rejection |
| 2026-11-27 | `next start` login probe after IPv4 fix | Pass | Dummy credentials return 401 `INVALID_CREDENTIALS`; no 503 or generic 500 |
| 2026-11-27 | Local dev user verification flag update | Pass | `selected local test account` now has `email_verified_at`; no code changes |
| 2026-11-28 | `npm run lint` (M3.8c) | Pass | 0 errors, 0 warnings |
| 2026-11-28 | `npm test` (M3.8c) | Pass | 28 unit test files, 167 tests; admin payload builders and catalog data aggregation covered |
| 2026-11-28 | `npm run build` (M3.8c) | Pass | `/admin/catalog` compiles as a dynamic route; all M3 routes unchanged |
| 2026-11-28 | `npm run test:e2e -- --list` (M3.8c) | Pass | 1 Playwright health smoke test discovered; browsers still not installed locally |
| 2026-12-01 | `npm run lint` (M4.1) | Pass | 0 errors, 0 warnings |
| 2026-12-01 | `npm test` (M4.1) | Pass | 29 unit test files, 180 tests; AI adapter, structured-output validation, timeout, and mock covered |
| 2026-12-01 | `npm run build` (M4.1) | Pass | Production build succeeds; no route changes |
| 2026-12-01 | `npm run lint` (M4.2) | Pass | 0 errors, 0 warnings |
| 2026-12-01 | `npm test` (M4.2) | Pass | 30 unit test files, 192 tests; interpretation schema, prompt guard, request validation, and mock adapter covered |
| 2026-12-01 | `npx vitest run --config vitest.integration.config.js tests/integration/task-interpretation.test.js` (M4.2) | Pass | 3 tests: verified-customer interpretation, invalid body 422, unauthenticated 401 |
| 2026-12-01 | `npm run build` (M4.2) | Pass | `/api/v1/tasks/interpret` compiles as a dynamic route |
| 2026-12-01 | `npm run lint` (M4.3) | Pass | 0 errors, 0 warnings |
| 2026-12-01 | `npm test` (M4.3) | Pass | 31 unit test files, 201 tests; draft validation, status filter, and DTO mapping covered |
| 2026-12-01 | `npx vitest run --config vitest.integration.config.js tests/integration/task-drafts.test.js` (M4.3) | Pass | 7 tests: create/read/list/update, ownership 404, non-draft 409, invalid reference 422, unauthenticated 401 |
| 2026-12-01 | `npm run build` (M4.3) | Pass | `/api/v1/tasks` and `/api/v1/tasks/[id]` compile as dynamic routes |
| 2026-12-01 | `npm run lint` (M4.4) | Pass | 0 errors, 0 warnings |
| 2026-12-01 | `npm test` (M4.4) | Pass | 32 unit test files, 209 tests; canonical transitions, explicit approval validation, and cancel reason validation covered |
| 2026-12-01 | `npx vitest run --config vitest.integration.config.js tests/integration/task-transitions.test.js` (M4.4) | Pass | 6 tests: approval-gated publish, repeat publish, ownership, authentication, audited cancel, terminal-state rejection |
| 2026-12-01 | `npm run build` (M4.4) | Pass | `/api/v1/tasks/[id]/publish` and `/api/v1/tasks/[id]/cancel` compile as dynamic routes |
| 2026-12-01 | `npm run test:integration` (M4.4) | Pass | 85 tests passed across 21 files in 534.45s; local admin profiles parked and restored field-for-field |
| 2026-12-01 | `npm run test:e2e -- --list` (M4.4) | Pass | 1 Playwright health smoke test discovered; browsers not installed locally |
| 2026-12-01 | `npm run lint` (M4.5) | Pass | 0 errors, 0 warnings |
| 2026-12-01 | `npm test` (M4.5) | Pass | 33 unit test files, 218 tests; token reservation, per-user scope checks, outcome classification, ledger rows, and blocked-call behavior covered |
| 2026-12-01 | `npx vitest run --config vitest.integration.config.js tests/integration/ai-usage.test.js` (M4.5) | Pass | 3 tests: success ledger with counters, invalid-body bypass, injected low-limit rejection with rate-limited ledger row |
| 2026-12-01 | `npm run test:integration` (M4.5) | Pass | 88 tests passed across 22 files in 551.99s; local admin profiles parked and restored field-for-field |
| 2026-12-01 | `npm run build` (M4.5) | Pass | `/api/v1/tasks/interpret` remains a dynamic route; production build succeeds |
| 2026-12-01 | `npm run test:e2e -- --list` (M4.5) | Pass | 1 Playwright health smoke test discovered; browsers not installed locally |
| 2026-12-03 | `npm run lint` (M4.6) | Pass | 0 errors, 0 warnings |
| 2026-12-03 | `npm test` (M4.6) | Pass | 33 unit test files, 223 tests; correction retry, correction prompt, aggregated usage, non-correctable errors, and fallback ledger covered |
| 2026-12-03 | `npx vitest run --config vitest.integration.config.js tests/integration/ai-usage.test.js tests/integration/task-interpretation.test.js` (M4.6) | Pass | 8 tests: route interpret paths plus correction-success and manual-fallback ledger rows |
| 2026-12-03 | `npm run test:integration` (M4.6) | Pass | 89 tests passed, 1 skipped across 22 files in 758.29s; local admin profile, MFA credential, and 5 audit links parked and restored field-for-field |
| 2026-12-03 | `npm run build` (M4.6) | Pass | `/api/v1/tasks/interpret` remains a dynamic route; production build succeeds |
| 2026-12-03 | `npm run lint` (M3.9) | Pass | 0 errors, 0 warnings |
| 2026-12-03 | `npm test` (M3.9) | Pass | 33 unit test files, 215 tests; approve/reject payload builders and admin pending-limit covered |
| 2026-12-03 | `npx vitest run --config vitest.integration.config.js tests/integration/application-review.test.js` (M3.9) | Pass | 3 tests: list/detail, approve, reject via existing audited endpoints |
| 2026-12-03 | `npm run build` (M3.9) | Pass | `/admin/applications/[id]` compiles as a dynamic route |
| 2026-12-03 | `npm run test:e2e -- --list` (M3.9) | Pass | 1 Playwright health smoke test discovered; browsers not installed locally |
| 2026-12-03 | `npm run lint` (M3.9 fix) | Pass | 0 errors, 0 warnings after merging `origin/main` (M4.5/M4.6) |
| 2026-12-03 | `npm test` (M3.9 fix) | Pass | 34 unit test files, 229 tests (M4.5/M4.6 + M3.9 combined) |
| 2026-12-03 | `npx vitest run --config vitest.integration.config.js tests/integration/application-review.test.js` (M3.9 merge) | Pass | 3 tests |
| 2026-12-03 | `npm run build` (M3.9 merge) | Pass | `/admin/applications/[id]` and interpret routes compile |
| 2026-12-03 | `npm run lint` (M3.9 merge) | Pass | 0 errors, 0 warnings after merging `origin/main` (M4.5/M4.6) |
| 2026-12-03 | `npm test` (M3.9 merge) | Pass | 34 unit test files, 229 tests (M4.5/M4.6 + M3.9 combined) |
| 2026-12-03 | `npx vitest run --config vitest.integration.config.js tests/integration/application-review.test.js` (M3.9 merge) | Pass | 3 tests |
| 2026-12-03 | `npm run build` (M3.9 merge) | Pass | `/admin/applications/[id]` and interpret routes compile |
| 2026-12-04 | Neon PostGIS probe (M5.1) | Pass | PostgreSQL 18.7; `postgis` present in `pg_available_extensions` but `installed_version` is null |
| 2026-12-04 | `npx vitest run tests/unit/geo.test.js` (M5.1) | Pass | 16 geo helper tests |
| 2026-12-04 | `npm run lint` (M5.1) | Pass | 0 errors, 0 warnings |
| 2026-12-04 | `npm test` (M5.1) | Pass | 2 unit test files, 38 tests |
| 2026-12-04 | `npm run build` (M5.1) | Pass | Production build succeeds; no route changes |
| 2026-12-05 | `npx vitest run tests/unit/eligibility.test.js` (M5.2) | Pass | 16 eligibility tests |
| 2026-12-05 | `npm run lint` (M5.2) | Pass | 0 errors, 0 warnings |
| 2026-12-05 | `npm test` (M5.2) | Pass | 36 unit test files, 263 tests |
| 2026-12-05 | `npm run build` (M5.2) | Pass | Production build succeeds; no route changes |
| 2026-12-05 | `npx vitest run tests/unit/ranking.test.js tests/unit/eligibility.test.js` (M5.3) | Pass | 17 ranking + 16 eligibility tests |
| 2026-12-05 | `npm run lint` (M5.3) | Pass | 0 errors, 0 warnings |
| 2026-12-05 | `npm test` (M5.3) | Pass | 37 unit test files, 280 tests |
| 2026-12-05 | `npm run build` (M5.3) | Pass | Production build succeeds; no route changes |
| 2026-12-05 | `npx vitest run tests/unit/match-runs.test.js` (M5.4) | Pass | 8 match-run persistence + notification tests |
| 2026-12-05 | `npm run lint` (M5.4) | Pass | 0 errors, 0 warnings |
| 2026-12-05 | `npm test` (M5.4) | Pass | 38 unit test files, 288 tests (one bcrypt password-test timeout under load passed on rerun and in isolation) |
| 2026-12-05 | `npm run build` (M5.4) | Pass | Production build succeeds; no route changes |
| 2026-12-05 | `npx vitest run tests/unit/offers.test.js` (M5.5) | Pass | 26 offer validation + service tests |
| 2026-12-05 | `npm run lint` (M5.5) | Pass | 0 errors, 0 warnings |
| 2026-12-05 | `npm test` (M5.5) | Pass | 39 unit test files, 314 tests (first run hit the known bcrypt password-test load timeout; rerun all green) |
| 2026-12-05 | `npm run build` (M5.5) | Pass | Production build succeeds; adds `/api/v1/tasks/[id]/offers`, `/api/v1/offers/[id]`, `/api/v1/offers/[id]/withdraw` |
| 2026-12-05 | `npx vitest run tests/unit/offer-selection.test.js` (M5.6) | Pass | 18 accept/decline, idempotency, and concurrency tests |
| 2026-12-05 | `npm run lint` (M5.6) | Pass | 0 errors, 0 warnings |
| 2026-12-05 | `npm test` (M5.6) | Pass | 40 unit test files, 332 tests (first run hit the known bcrypt password-test load timeout; rerun all green) |
| 2026-12-05 | `npm run build` (M5.6) | Pass | Production build succeeds; adds `/api/v1/offers/[id]/accept` and `/api/v1/offers/[id]/decline` |
| 2026-12-05 | `npx vitest run tests/unit/rematch.test.js` (M5.7) | Pass | 12 match-trace, rematch guard, ownership, and audit tests |
| 2026-12-05 | `npm run lint` (M5.7) | Pass | 0 errors, 0 warnings |
| 2026-12-05 | `npm test` (M5.7) | Pass | 41 unit test files, 344 tests |
| 2026-12-05 | `npm run build` (M5.7) | Pass | Production build succeeds; adds `/api/v1/tasks/[id]/matches` and `/api/v1/tasks/[id]/rematch` |
| 2026-12-05 | `npx vitest run --config vitest.integration.config.js tests/integration/matching.test.js` (M5.8) | Pass | 3 DB-backed acceptance tests: eligibility exclusion, remote exemption, persisted ranking trace, concurrent acceptance (56s) |
| 2026-12-05 | `npm run lint` (M5.8) | Pass | 0 errors, 0 warnings |
| 2026-12-05 | `npm test` (M5.8) | Pass | 41 unit test files, 344 tests |
| 2026-12-05 | `npm run build` (M5.8) | Pass | Production build succeeds; no app-code changes |
| 2026-12-05 | `npx vitest run tests/unit/provider-settings.test.js` (M6.1) | Pass | 12 validation/service tests including exception create/delete and no booking mutation on toggle |
| 2026-12-05 | `npx vitest run --config vitest.integration.config.js tests/integration/provider-settings.test.js` (M6.1) | Pass | 6 endpoint tests including exception create/read/delete, ownership, validation, and unapproved rejection (51s) |
| 2026-12-05 | `npm run lint` (M6.1) | Pass | 0 errors, 0 warnings |
| 2026-12-05 | `npm test` (M6.1) | Pass | 41 unit test files, 347 tests (hit the known bcrypt password-test load timeout twice; passed in isolation and on the final full rerun) |
| 2026-12-05 | `npm run build` (M6.1) | Pass | Production build succeeds; adds `/api/v1/providers/me/availability/exceptions` and `/api/v1/providers/me/availability/exceptions/[id]` |
| 2026-12-05 | `npm test -- tests/unit/booking-availability.test.js tests/unit/bookings.test.js` (M6.2) | Pass | 35 availability, validation, create/read/cancel, authorization, and DB-error mapping tests |
| 2026-12-05 | `npm run test:integration -- tests/integration/bookings.test.js` (M6.2) | Pass | 3 DB-backed tests: overlap rejected, non-overlap accepted, active duplicate rejected, provider read/cancel/rebook, concurrent overlap single winner (44s) |
| 2026-12-05 | `npm run lint` (M6.2) | Pass | 0 errors, 0 warnings |
| 2026-12-05 | `npm test` (M6.2, first run) | Fail | Known bcrypt password-test load timeout only; all 380 other tests passed |
| 2026-12-05 | `npx vitest run tests/unit/password.test.js` (M6.2) | Pass | Known flake passes in isolation |
| 2026-12-05 | `npm test` (M6.2, full rerun) | Pass | 43 unit test files, 382 tests |
| 2026-12-05 | `npm run build` (M6.2) | Pass | Production build succeeds; adds `/api/v1/tasks/[id]/booking` and `/api/v1/bookings/[id]/cancel` |
| 2026-12-05 | `npx vitest run tests/unit/messaging.test.js` (M6.3) | Pass | 21 message validation, participant authorization, conversation reuse, closed/cancelled guards, and rate-limit tests |
| 2026-12-05 | `npm run test:integration -- tests/integration/messaging.test.js` (M6.3) | Pass | 4 DB-backed tests: provider/customer threads, cross-provider isolation, non-participant rejection, cancelled-task block, and withdrawn-offer history (45s) |
| 2026-12-05 | `npm run lint` (M6.3) | Pass | 0 errors, 0 warnings |
| 2026-12-05 | `npm test` (M6.3, first run) | Fail | Known bcrypt password-test load timeout only; all 402 other tests passed |
| 2026-12-05 | `npx vitest run tests/unit/password.test.js` (M6.3) | Pass | Known flake passes in isolation |
| 2026-12-05 | `npm test` (M6.3, full rerun) | Pass | 44 unit test files, 403 tests |
| 2026-12-05 | `npm run build` (M6.3) | Pass | Production build succeeds; adds `/api/v1/tasks/[id]/messages` |
| 2026-12-06 | `npx vitest run tests/unit/storage.test.js tests/unit/messaging.test.js` (M6.4) | Pass | 38 validation, authorization, attachment-linking, and download-guard tests |
| 2026-12-06 | `npm run test:integration -- tests/integration/messaging.test.js` (M6.4) | Pass | 5 DB-backed tests including task attachment read, message attachment send/list, and participant-only downloads (66s) |
| 2026-12-06 | `npm run test:integration -- tests/integration/uploads.test.js` (M6.4) | Pass | Existing verification upload/download regression suite (2 tests, 49s) |
| 2026-12-06 | `npm run test:integration -- tests/integration/task-drafts.test.js` (M6.4) | Pass | Task detail regression with attachment join (7 tests, 42s) |
| 2026-12-06 | `npm run lint` (M6.4) | Pass | 0 errors, 0 warnings |
| 2026-12-06 | `npm test` (M6.4) | Pass | 44 unit test files, 410 tests; no bcrypt flake |
| 2026-12-06 | `npm run build` (M6.4) | Pass | Production build succeeds; no new routes |
| 2026-12-06 | `npx vitest run tests/unit/email.test.js tests/unit/jobs.test.js tests/unit/notifications.test.js` (M6.5) | Pass | 16 adapter, template, retry-policy, notification-create/list/read tests |
| 2026-12-06 | `npx vitest run --config vitest.integration.config.js tests/integration/notifications.test.js` (M6.5) | Pass | 2 DB-backed tests: inbox/read plus persisted notification after failed email, job retry, then successful send (25s) |
| 2026-12-06 | `npm run lint` (M6.5) | Pass | 0 errors, 0 warnings |
| 2026-12-06 | `npm test` (M6.5) | Pass | 47 unit test files, 426 tests; no bcrypt flake |
| 2026-12-06 | `npm run build` (M6.5) | Pass | Production build succeeds; adds `/api/v1/notifications` and `/api/v1/notifications/[id]/read` |
| 2026-12-06 | `npx vitest run tests/unit/messaging.test.js tests/unit/bookings.test.js tests/unit/offers.test.js tests/unit/offer-selection.test.js` (M6.6) | Pass | 95 tests, including new notification/email assertions for messages, offers, acceptance, and bookings |
| 2026-12-06 | `npx vitest run --config vitest.integration.config.js tests/integration/m6-acceptance.test.js tests/integration/bookings.test.js tests/integration/matching.test.js tests/integration/messaging.test.js` (M6.6) | Pass | 12 DB-backed tests; includes booking email failure isolation and event fan-out cleanup (239s) |
| 2026-12-06 | `npx vitest run --config vitest.integration.config.js tests/integration/provider-settings.test.js tests/integration/uploads.test.js` (M6.6) | Pass | 8 DB-backed exception and authorization/download tests (113s) |
| 2026-12-06 | `npm run lint` (M6.6) | Pass | 0 errors, 0 warnings |
| 2026-12-06 | `npm test` (M6.6) | Pass | 47 unit test files, 426 tests; no bcrypt flake |
| 2026-12-06 | `npm run build` (M6.6) | Pass | Production build succeeds; no new routes |

## Work log

Newest entries at the top. Do not delete history; append corrections instead.

### 2026-12-06 — M6.6 — Business-event fan-out and M6 acceptance tests

- Changed: on `feat/m6.6-m6-tests`, wired `createNotification` into M6 business operations. Messaging now notifies the other conversation participant (`message_received`, no email); offer creation notifies the task customer (`offer_received`, no email); offer acceptance notifies the selected provider (`offer_accepted`, email); booking creation notifies the provider (`booking_confirmed`, email). Added an M6 acceptance integration test (`tests/integration/m6-acceptance.test.js`) proving a confirmed booking survives a failed notification email, retries, and later sends. Added `tests/integration/notification-cleanup.js` and used it in booking/matching cleanup. Updated unit fakes/assertions in `tests/unit/bookings.test.js`, `messaging.test.js`, `offers.test.js`, and `offer-selection.test.js`. Updated `docs/03-api-specification.md` §10 and its generated mirror.
- Tests: focused unit 95 pass; M6.6 + bookings/matching/messaging integration 12 pass (239s); provider-settings/uploads integration 8 pass (113s); `npm run lint` pass; `npm test` pass (47 files / 426 tests); `npm run build` pass.
- Blockers: admin actions still do not emit notifications. Vercel Cron/scheduled invocation, Resend bounce/webhooks, and production email credentials remain open. Full integration suite was not rerun; focused M6 files were run.
- Next step: M7.1 — completion OTP with expiry, single use, and rate limits. Do not commit/push until asked.

### 2026-12-06 — M6.5 — In-app notifications and retryable email jobs

- Changed: on `feat/m6.5-notifications`, added `src/infrastructure/email/index.js` (Resend adapter over `fetch`, `RESEND_API_KEY`/`EMAIL_FROM`, development mock fallback, sanitized `EmailSendError`) and `src/infrastructure/email/templates.js` (plain-text notification email with optional `APP_URL` link). Added `src/modules/jobs/jobs.service.js` (`enqueueJob`, transactional `claimNextJob` with `FOR UPDATE SKIP LOCKED`, `completeJob`, `failJob`, exponential backoff capped at one hour, sanitized errors), `src/modules/jobs/job-worker.service.js` (bounded runner with handlers for `email.send` and `matching.notify_candidates`), `src/modules/notifications/email-delivery.service.js` (queued `email_deliveries` + idempotent `email.send` job, send processing, attempt tracking), and `src/modules/notifications/notifications.service.js` (server-side notification creation with optional email, user inbox paging/unread count, idempotent mark-read, ownership 404). Added routes `src/app/api/v1/notifications/route.js` (GET) and `src/app/api/v1/notifications/[id]/read/route.js` (POST). Added `scripts/run-jobs.js` and the `jobs:run` package script. Updated `docs/03-api-specification.md` §10 and mirrored it into the generated complete documentation.
- Tests: `npx vitest run tests/unit/email.test.js tests/unit/jobs.test.js tests/unit/notifications.test.js` pass (16 tests); `npx vitest run --config vitest.integration.config.js tests/integration/notifications.test.js` pass (2 tests, ~25s); `npm run lint` pass; `npm test` pass (47 files / 426 tests); `npm run build` pass.
- Blockers: business-event fan-out is not wired yet; messaging, offers, bookings, and admin actions do not call `createNotification`. Only the existing match notification job is processed by the worker. Vercel Cron/scheduled invocation and Resend bounce/webhooks remain open. The runner is CLI-driven (`npm run jobs:run`) and the mock adapter is used when Resend credentials are absent. Full integration suite was not rerun, only the new notifications file.
- Next step: M6.6 — wire notification/email events into M6 business operations and add M6 acceptance tests for overlap rejection, exceptions, authorization, and email failure isolation.

### 2026-12-06 — M6.4 — Private task and message attachments

- Changed: on `feat/m6.4-attachments`, extended `src/modules/storage/uploads.validation.js` to accept `task_attachment` and `message_attachment` purposes, PDF/JPEG/PNG/WebP files, and a 10 MB limit. `uploads.service.js` now resolves purpose-specific targets and server-generated keys (`task-attachments/...`, `message-attachments/...`), enforces task ownership for task files, and enforces customer/provider offer-or-conversation eligibility for message files. Task uploads insert a `task_attachments` row on completion; message uploads are linked to a message when sent. `src/modules/messaging/messaging.service.js` accepts `attachmentUploadIds` (max five), verifies each upload is completed, owned by the sender, scoped to the same task, and unused, then inserts `message_attachments` and returns attachment metadata with `uploadId`. Message lists now include attachments. `getUploadDownloadUrl` authorizes non-owners by upload purpose: MFA admin for verification documents, conversation participants for message files, and task owner for task files. `src/modules/tasks/task-drafts.service.js` includes task attachments (with `uploadId`) in `GET /tasks/{id}`. Updated `docs/03-api-specification.md` and mirrored the payload/purpose details into the generated complete documentation.
- Tests: `npx vitest run tests/unit/storage.test.js tests/unit/messaging.test.js` pass (38 tests); `npm run test:integration -- tests/integration/messaging.test.js` pass (5 tests, ~66s); `npm run test:integration -- tests/integration/uploads.test.js` pass (2 tests, ~49s); `npm run test:integration -- tests/integration/task-drafts.test.js` pass (7 tests, ~42s); `npm run lint` pass; `npm test` pass (44 files / 410 tests); `npm run build` pass.
- Blockers: no magic-byte/content inspection, malware scanning, or abandoned-upload cleanup; declared size/type are validated at presign and completion only checks object existence. Messages still require non-empty text, so attachment-only messages are unsupported. Task attachments are owner-only on task read and have no dedicated upload/list route or provider visibility. The full integration suite was not rerun, only the three affected files. R2 bucket lifecycle/retention remains a vendor item.
- Next step: M6.5 — in-app notifications and Resend email adapter with retryable jobs.

### 2026-12-05 — M6.3 — Task conversations and messages

- Changed: created `feat/m6.3-messaging` from `feat/m6.2-booking`. Added `src/modules/messaging/messaging.validation.js` (trimmed 1–4000 character body, optional customer-supplied provider UUID, pagination) and `messaging.service.js` (`listTaskMessages`, `sendTaskMessage`). Messaging requires a provider offer in `submitted`/`accepted`, approved provider status for new sends, and either an existing conversation or an eligible offer for reads; customers must name a provider in POST, while providers derive their own profile. Conversations are keyed by task + provider and created atomically with `ON CONFLICT DO NOTHING` plus reselect, so concurrent first messages converge on one thread. Customers read a flat message list across all provider conversations for the task; providers read only their own thread. Closed conversations and cancelled tasks reject new sends, while history remains readable after an offer is withdrawn. POST is rate-limited to 30 messages/minute per user. Added `src/app/api/v1/tasks/[id]/messages/route.js` (GET/POST), `tests/unit/messaging.test.js`, and `tests/integration/messaging.test.js`. No schema, migration, spec, ADR, audit, or notification changes; message bodies are not logged.
- Tests: `npx vitest run tests/unit/messaging.test.js` pass (21 tests); `npm run test:integration -- tests/integration/messaging.test.js` pass (4 tests, ~45s); `npm run lint` pass; `npm test` pass on full rerun (44 files / 403 tests; first run hit only the known bcrypt timeout and the isolated password file passed); `npm run build` pass.
- Blockers: the API spec lists only GET/POST endpoints, so the customer POST `providerProfileId` payload and the flat customer message response are documented here and remain candidates for the OpenAPI pass. No conversation-list/unread-count/read-receipt endpoint, message editing/deletion, attachment handling (M6.4), notification/email delivery (M6.5), or conversation-close workflow yet. The per-user rate limit is fixed at 30/minute. Full integration suite was not rerun, only the messaging file.
- Next step: M6.4 — message/task attachments via the R2 adapter with size/type validation.

### 2026-12-05 — M6.2 — Booking create/cancel with DB conflict constraint

- Changed: created `feat/m6.2-booking` from `feat/m6.1-availability`. Added `src/modules/bookings/booking-availability.js` (`evaluateBookingWindow`: provider toggle check, unavailable exceptions override weekly slots, fully covering available exceptions override the schedule, each weekly slot evaluated in its own timezone, same-local-day enforcement), `bookings.validation.js` (explicit-offset ISO start/end, IANA timezone, ordered window, optional notes ≤1000), and `bookings.service.js` (`createBookingForTask`, `getTaskBooking`, `cancelBooking`). Creation requires the verified customer owner, `assigned` task, active assignment, approved/available provider, no active booking for the task, an available window, and stores UTC `Date` values plus the display timezone; the insert relies on the existing `bookings_no_overlap` exclusion constraint and `bookings_one_active_per_task_unique` index, mapping `23P01` to `BOOKING_CONFLICT` and `23505` to `BOOKING_EXISTS`. Reads allow the task customer or assigned provider. Cancellation allows either participant, is idempotent for `cancelled`, and rejects `completed`; both actions audit through new `BOOKING_CREATED` / `BOOKING_CANCELLED` actions. Added routes `src/app/api/v1/tasks/[id]/booking/route.js` (GET/POST) and `src/app/api/v1/bookings/[id]/cancel/route.js` (POST), plus `tests/unit/booking-availability.test.js`, `tests/unit/bookings.test.js`, and `tests/integration/bookings.test.js`. No schema, migration, spec, or ADR changes.
- Tests: `npm test -- tests/unit/booking-availability.test.js tests/unit/bookings.test.js` pass (35 tests); `npm run test:integration -- tests/integration/bookings.test.js` pass (3 tests, ~44s); `npm run lint` pass; `npm test` pass on full rerun (43 files / 382 tests; first run hit only the known bcrypt timeout and the isolated password file passed); `npm run build` pass.
- Blockers: booking windows must be within one local day and inside a weekly slot (or a fully covering available exception), so multi-day appointments are unsupported; unavailable exceptions block overlapping windows but exception precedence is not otherwise reconciled. Booking creation does not set `address_revealed_at`, change task status, or enqueue notifications/email. `bookings_no_overlap` is enforced only for `confirmed`/`in_progress`, matching the migration; cancelled bookings free the slot. Full integration suite was not rerun, only the new bookings file.
- Next step: M6.3 — conversations and messages with participant authorization.

### 2026-12-05 — M6.1 — Weekly availability and exceptions

- Changed: created `feat/m6.1-availability` from `feat/m5.8-m5-tests`. Reused the existing weekly-slot/toggle implementation and added availability exceptions: `validateAvailabilityExceptionCreate` in `provider-settings.validation.js` (absolute ISO `startsAt`/`endsAt`, `endsAt > startsAt`, optional boolean `isAvailable` defaulting false, optional trimmed reason up to 500 chars), `createOwnAvailabilityException` and `deleteOwnAvailabilityException` in `provider-settings.service.js` (owned profile required, approved provider required, qualification-expiry check only when creating an `isAvailable: true` extra window; delete is scoped by both exception id and provider id), and `toAvailabilityException`. `GET /providers/me/availability` now returns `exceptions` in addition to `isAvailable` and `weeklySlots`. Added routes `src/app/api/v1/providers/me/availability/exceptions/route.js` (POST) and `src/app/api/v1/providers/me/availability/exceptions/[id]/route.js` (DELETE). The disable toggle still updates only `provider_profiles.isAvailable`; it does not cancel or delete bookings or weekly slots. No schema, migration, spec, or ADR changes.
- Tests: `npx vitest run tests/unit/provider-settings.test.js` pass (12 tests); `npx vitest run --config vitest.integration.config.js tests/integration/provider-settings.test.js` pass (6 tests, ~51s); `npm run lint` pass; `npm test` pass (41 files / 347 tests; the known bcrypt load timeout hit twice, passed in isolation and on the final full rerun); `npm run build` pass.
- Blockers: exception overlap is not rejected, so conflicting available/unavailable windows can coexist and consumers must define precedence; the spec only defines POST/DELETE, so exceptions are listed through `GET /availability` rather than a dedicated GET route. The toggle's booking-preservation is enforced by not touching booking tables and is asserted at the unit level; a real booking-row assertion waits for M6.2 when booking creation exists. Full integration suite was not rerun, only the provider-settings file.
- Next step: M6.2 — booking create/cancel with timezone handling and DB conflict constraint.

### 2026-12-05 — M5.8 — M5 acceptance tests

- Changed: created `feat/m5.8-m5-tests` from `feat/m5.7-rematch-no-offer`. Added `tests/integration/matching.test.js`, a DB-backed suite seeded with one unique category/skill, seven provider profiles, one on-site task with a qualification requirement, one remote task, and one concurrency task with two submitted offers. It verifies (1) on-site eligibility exclusion for out-of-area, missing-skill, and expired-qualification providers, with pending providers never loaded, plus remote eligibility and null distance for no-area/out-of-area providers; (2) `createMatchRunForTask` + `getTaskMatches` persistence with ordered ranks, full score breakdowns, and remote location credit; (3) two concurrent `acceptOffer` calls resolve to exactly one winner, one active assignment, one accepted offer, one declined offer, and an `assigned` task, accepting any of the timing-dependent conflict codes (`TASK_ALREADY_ASSIGNED`, `INVALID_STATE_TRANSITION`, `OFFER_NOT_ACCEPTABLE`). Cleanup removes idempotency records, assignments, offers, match data, audits, task children, tasks, provider data, catalog rows, and users. No app-code, schema, migration, spec, or ADR changes.
- Tests: `npx vitest run --config vitest.integration.config.js tests/integration/matching.test.js` pass (3 tests, ~56s); `npm run lint` pass; `npm test` pass (41 files / 344 tests); `npm run build` pass.
- Blockers: the full integration suite was not run this phase, only the new matching file; CI still skips DB-backed tests when `DATABASE_URL` is absent. The concurrency assertion allows several valid conflict codes because the loser may observe `assigned`, `declined`, or the unique-assignment conflict depending on scheduling. Integration fixtures use direct inserts (not auth routes) and best-effort cleanup; full-suite ordering assumptions remain unchanged.
- Next step: M6.1 — weekly availability and exceptions.

### 2026-12-05 — M5.7 — Rematch and no-offer customer-control path

- Changed: created `feat/m5.7-rematch-no-offer` from `feat/m5.6-accept-decline`. Added `src/modules/matching/rematch.service.js` with `getTaskMatches` (customer-owner read of the latest `match_runs` row and its ranked `match_candidates`, joining provider display names; returns an empty trace when no run exists) and `rematchTask` (customer-owner, verified-customer route; allows `published`, `matching`, and `offers_received`; delegates to `createMatchRunForTask`; records `AUDIT_ACTIONS.TASK_REMATCH` with the actor and candidate count). Extended `match-runs.service.js` so `createMatchRunForTask` accepts `offers_received` but rejects it with `MATCH_RUN_HAS_ACTIVE_OFFERS` (409) while any `submitted` offer remains; this preserves customer control without reverting task state or violating ADR-112. Added routes `src/app/api/v1/tasks/[id]/matches/route.js` (GET) and `src/app/api/v1/tasks/[id]/rematch/route.js` (POST), plus `tests/unit/rematch.test.js`. Score values are returned as numbers. No schema, migration, spec, or ADR changes.
- Tests: `npx vitest run tests/unit/rematch.test.js` pass (12 tests); `npm run lint` pass; `npm test` pass (41 files / 344 tests); `npm run build` pass.
- Blockers: initial matching is still customer-triggered through `POST /tasks/{id}/rematch`; publishing does not auto-enqueue a match run, so batched/scheduled matching must be wired before launch (M9 scheduler or a later M5/M6 integration). Rematch has no cooldown or per-customer rate limit yet, so repeated calls can enqueue duplicate notification jobs and send repeat opportunities (revisit before pilot). Rematching an `offers_received` task intentionally stays in `offers_received`; if product wants the task to re-enter `matching`, ADR-112 and the state machine need an explicit transition. Candidate traces expose score breakdowns and distances only to the task customer (no provider contact details or precise addresses). The notification job still waits for the M9.2 worker. No integration test added (needs a disposable database; M5.8 covers concurrency/trace).
- Next step: M5.8 — M5 tests (eligibility, remote, concurrency, ranking trace).

### 2026-12-05 — M5.6 — Accept/decline with atomic assignment and idempotency

- Changed: created `feat/m5.6-accept-decline` from `feat/m5.5-offers`. Added `src/modules/offers/offer-selection.service.js` with `acceptOffer` and `declineOffer`. Acceptance requires an `Idempotency-Key` header (new `requireIdempotencyKey` in `offers.validation.js`), claims a scoped `idempotency_records` row inside the transaction (`ON CONFLICT DO NOTHING` then fingerprint check), replays completed results, rejects reused keys and in-progress duplicates, verifies task ownership and the `offers_received → assigned` transition, re-runs eligibility (`findEligibleProvidersForTask`) so revoked/rejected/expired providers cannot be selected, inserts one active `task_assignments` row (partial unique index + `ON CONFLICT DO NOTHING` for concurrency), marks the offer accepted with agreed amount/currency, assigns the task, auto-declines remaining submitted offers, audits via new `AUDIT_ACTIONS.TASK_ASSIGNED`, and completes the idempotency record with the stored result. Decline requires the task customer, is idempotent for already-declined offers, only declines `submitted` offers, and audits via new `AUDIT_ACTIONS.OFFER_DECLINED`. Added routes `src/app/api/v1/offers/[id]/accept/route.js` and `src/app/api/v1/offers/[id]/decline/route.js`. Added `tests/unit/offer-selection.test.js`. No schema, migration, spec, or ADR changes.
- Tests: `npx vitest run tests/unit/offer-selection.test.js` pass (18 tests); `npm run lint` pass; `npm test` pass (40 files / 332 tests); `npm run build` pass.
- Blockers: acceptance reuses full M5.2 eligibility, including service-area distance, so a provider whose service area shrinks after offering may be rejected (intentional but could surprise; revisit if product wants acceptance-only qualification checks). Idempotency records are only used for accept, not decline. No notification/email on acceptance yet (M6.5). No integration test added (needs a disposable database; M5.8 covers concurrency).
- Next step: M5.7 — rematch and no-offer customer-control path.

### 2026-12-05 — M5.5 — Offers create/list/read/update/withdraw

- Changed: created `feat/m5.5-offers` from `feat/m5.4-match-runs`. Added `src/modules/offers/offers.validation.js` (`validateOfferCreate`/`validateOfferUpdate`: positive integer minor units, INR-only, trimmed/optional message, ISO `validUntil`, plain-object `terms`) and `src/modules/offers/offers.service.js` (`createOffer`, `listTaskOffers`, `getOffer`, `updateOffer`, `withdrawOffer`). Creation requires an approved provider profile, rejects offering on one's own task, requires the task in `matching`/`offers_received`, blocks a second `submitted` offer per provider (pre-check plus unique-index mapping), transitions `matching → offers_received`, audits via new `AUDIT_ACTIONS.TASK_OFFERS_RECEIVED`, and marks the provider's `match_candidates` rows `offered`. Listing is customer-owner only; single reads allow the task customer or the owning provider; updates/withdraw are provider-owner only and limited to `submitted` offers (withdraw is idempotent for already-withdrawn offers). Added routes `src/app/api/v1/tasks/[id]/offers/route.js` (GET/POST), `src/app/api/v1/offers/[id]/route.js` (GET/PATCH), `src/app/api/v1/offers/[id]/withdraw/route.js` (POST). Added `tests/unit/offers.test.js`. No schema, migration, spec, or ADR changes.
- Tests: `npx vitest run tests/unit/offers.test.js` pass (26 tests); `npm run lint` pass; `npm test` pass (39 files / 314 tests); `npm run build` pass.
- Blockers: offer creation checks approved provider status and open task state but not full M5.2 eligibility / match-candidate membership (acceptance-time validation is M5.6). No notification is emitted when an offer arrives yet (deferred to M6.5 notifications). Withdrawing the last submitted offer does not revert the task state (M5.7 no-offer path). No integration test added (needs a disposable database).
- Next step: M5.6 — accept/decline with transactional assignment, idempotency, and concurrency safety.

### 2026-12-05 — M5.4 — Match runs/candidates and batched notifications

- Changed: created `feat/m5.4-match-runs` from `feat/m5.3-ranking-v1`. Added `src/modules/matching/match-runs.service.js` with `createMatchRunForTask`, which loads the task (reusing `TaskNotFoundError`), requires `published`/`matching` (else `MATCH_RUN_NOT_ALLOWED` 409), reuses `rankEligibleProvidersForTask`, then in one transaction inserts a `match_runs` row (`running` → `completed` with `startedAt`/`completedAt`), batch-inserts ranked `match_candidates` (rank, score, score breakdown, distance, `candidate` status), transitions `published → matching`, records an audit event via new `AUDIT_ACTIONS.TASK_MATCHING`, and enqueues a `matching.notify_candidates` `background_jobs` row keyed idempotently on the run id. Added `src/modules/matching/match-notifications.service.js` with `notifyMatchCandidates` (the job handler body), which joins candidates to provider users, inserts in-app `notifications` (type `system`, `data.kind = task_opportunity`) in batches of 100, marks candidates `notified` with `notifiedAt` per chunk transaction, and is idempotent across retries because only `candidate` rows are selected. Added `tests/unit/match-runs.test.js`. No schema, migration, route, spec, or ADR changes; the generic job claim/lease runner remains M9.2.
- Tests: `npx vitest run tests/unit/match-runs.test.js` pass (8 tests); `npm run lint` pass; `npm test` pass (38 files / 288 tests); `npm run build` pass.
- Blockers: match notifications use the existing `system` notification type with a `task_opportunity` data payload because the `notification_type` enum has no dedicated match value; adding one would need a migration (deferred). The notification job is enqueued but not executed until the M9.2 worker loop exists. No integration test added (needs a disposable database).
- Next step: M5.5 — offers create/list/read/update/withdraw.

### 2026-12-05 — M5.3 — Ranking v1 with score breakdown

- Changed: created `feat/m5.3-ranking-v1` from `feat/m5.2-eligibility-filters`. Added `src/modules/matching/ranking.js` with `RANKING_ALGORITHM_VERSION = "v1"`, `DEFAULT_RANKING_WEIGHTS` (skill 35%, relevant experience 20%, availability 15%, budget compatibility 15%, ratings/completed work 10%, location 5%), `resolveWeights` (validates non-negative weights summing to 1, `INVALID_RANKING_WEIGHTS`), component scorers, `scoreCandidate` (0–100 score plus weighted per-component breakdown with raw/weighted/detail), and `rankCandidates` (score-descending, deterministic provider-id tie-break, assigns rank). Reputation uses Bayesian smoothing toward a prior so new providers are not penalized for lacking reviews; remote tasks receive full location credit. Added `src/modules/matching/ranking.service.js` `rankEligibleProvidersForTask`, which loads the task, reuses M5.2 eligibility, then assembles skill/experience, availability, published-review, completed-assignment, and historical-amount features to return `{ taskId, mode, algorithmVersion, weights, ranked }`. Extended the M5.2 eligibility result with `serviceAreaRadiusMeters` so location scoring can use the covering area. Added `tests/unit/ranking.test.js`. No schema, migration, route, spec, or ADR changes.
- Tests: `npx vitest run tests/unit/ranking.test.js tests/unit/eligibility.test.js` pass (33 tests); `npm run lint` pass; `npm test` pass (37 files / 280 tests); `npm run build` pass.
- Blockers: ranking reads completed `task_assignments` and published `reviews` directly; no dedicated provider metrics rollup yet (fine at pilot scale). Availability scoring uses the `isAvailable` toggle plus active weekly-slot count, not scheduled-window matching (deferred to M6 scheduling). No integration test added this phase (needs a disposable database).
- Next step: M5.4 — match runs/candidates persistence and batched notification job.

### 2026-12-05 — M5.2 — Hard eligibility filters

- Changed: created `feat/m5.2-eligibility-filters` from `feat/m5.1-geo-helper`. Added `src/modules/matching/eligibility.js` with `evaluateProviderEligibility` and `ELIGIBILITY_REASON`: approval status, required skills (task primary skill plus required `skill` task requirements), required qualifications (task `qualification` requirements satisfied by an approved, unexpired provider verification via `effectiveVerificationStatus`), and service-area coverage for on-site tasks (via `matchServiceArea`). Remote tasks and on-site tasks without a service location skip geo filtering; optional requirements are ignored; every failing reason is collected. Added `src/modules/matching/eligibility.service.js` `findEligibleProvidersForTask`, which loads the task (reusing `TaskNotFoundError`), its requirements and primary `service` location, approved provider profiles, and related skills/verifications/service areas, returning `{ taskId, mode, evaluated, eligible, excluded }`. Added `tests/unit/eligibility.test.js`. No schema, migration, route, spec, or ADR changes.
- Tests: `npx vitest run tests/unit/eligibility.test.js` pass (16 tests); `npm run lint` pass; `npm test` pass (36 files / 263 tests); `npm run build` pass.
- Blockers: candidate prefiltering is done in application code (all approved providers plus related rows) rather than SQL skill/bbox predicates — acceptable at Agra pilot scale; revisit when M5.4 persists match candidates. No integration test added this phase (would need a disposable database).
- Next step: M5.3 — ranking v1 with stored weights and per-candidate score breakdown.

### 2026-12-04 — M5.1 — Resolve ADR-113 and implement geo helper

- Changed: created `feat/m5.1-geo-helper` from `main`. Verified the Neon dev branch: PostgreSQL 18.7, `postgis` listed in `pg_available_extensions` with `installed_version` null. Resolved ADR-113 to option (b), numeric `numeric(10,7)` latitude/longitude plus application-level haversine with a bounding-box prefilter, retaining the existing schema. Added `src/modules/matching/geo.js` with `normalizeCoordinate`, `haversineDistanceMeters` (mean Earth radius 6371008.8 m, meter unit), `isWithinRadius`, `boundingBoxForRadius` (pole and antimeridian handling), `isWithinBoundingBox`, and `matchServiceArea`, plus `GeoInputError` (`INVALID_GEO_INPUT`, 422). Updated ADR-113 and outstanding item 11 in `docs/06-architecture-decision-register.md`, section 8 and the test list in `docs/02-database-design.md`, the geographic bullets in `docs/01-architecture-specification.md`, and mirrored all of it into `docs/ai_service_marketplace_complete_documentation.md`. Added `tests/unit/geo.test.js`. No schema, migration, or route changes.
- Tests: Neon probe pass; geo unit pass (16 tests); `npm run lint` pass; `npm test` pass (2 files / 38 tests); `npm run build` pass.
- Blockers: none. Remote-task exemption and index-usage verification at scale are caller responsibilities (M5.2/M5.3); PostGIS remains a future option if candidate volume outgrows the bbox prefilter.
- Next step: M5.2 — hard eligibility filters (approval, skills, qualification, service area).

### 2026-12-03 — M3.9 — Merge origin/main (M4.5/M4.6)

- Changed: merged `origin/main` (which now includes M4.5 `4b8a535` and M4.6 `1a4e8be`, PRs #42/#43) into `feat/m3.9-admin-review-ui` to clear the divergence created by branching at M4.4. Only `docs/progress.md` conflicted; resolved by keeping both timelines: mainline focus is now M4.7 with M4.1–M4.6 done, the M3 note records M3.9, and the test-status/work-log history retains both M4.5/M4.6 and M3.9 entries. No source conflicts.
- Tests: lint pass; unit pass (34 files / 229 tests, combining M4.5/M4.6 and M3.9 coverage); focused application-review integration pass (3 tests); production build pass.
- Blockers: none. Mainline M4.7 remains the next focus after this branch merges; M3.9 is additive and does not alter M4 behavior.

### 2026-12-03 — M4.6 — One constrained correction retry, then manual fallback

- Changed: created `feat/m4.6-correction-retry` from `feat/m4.5-ai-usage-limits` because M4.5 was pushed but not yet merged into `origin/main`; this branch carries the M4.5 commit and will need a rebase if M4.5 lands first. Added `buildTaskInterpretationCorrectionPrompt` in `src/modules/tasks/task-interpretation.js`. Added `interpretTaskWithCorrection` in `src/modules/tasks/task-interpretation.service.js`: after a single `AiInvalidResponseError` it re-prompts once with the validation reason, aggregates usage, and returns `{ fallback: "manual", interpretation: null }` when the correction is also invalid; timeout/unavailable errors still throw without retrying. `interpretTaskWithUsage` now re-checks the token budget before the correction attempt via a new `enforceAiTokenBudget` helper in `src/modules/tasks/ai-usage.service.js`, records one ledger row per operation with outcome `success` or `fallback` plus `attempts`/`correctionAttempted` metadata, and aggregates attempt token usage. `POST /tasks/interpret` returns `{ fallback, reason }` when manual fallback is offered and the interpretation otherwise. Ledger metadata still excludes the customer description. No schema, migration, spec, or ADR changes.
- Tests: lint pass; unit pass (33 files / 223 tests); focused integration pass (8 tests); full integration pass (89 passed, 1 skipped across 22 files in 758.29s with the local admin profile, MFA credential, and 5 audit links parked and restored field-for-field); production build pass; Playwright discovery pass.
- Blockers: none. The first full integration run failed only in `admin.test.js` because a local super admin already exists; its profile, MFA credential, and 5 audit links were snapshotted, parked, restored, and verified. Correction retries apply only to invalid AI output; provider timeout/unavailable remains a thrown error. Consolidated M4 coverage remains deferred to M4.7.
- Next step: M4.7 — M4 tests (Hindi/English input, invalid AI output, no publish without approval).

### 2026-12-03 — M3.9 — Fix async route params (approve/reject "valid UUID" error)

- Changed: the M3.5 admin review route handlers read `context.params.id` synchronously, but Next 16 supplies `params` as a Promise, so the id was `undefined` and approve/reject failed with `VALIDATION_ERROR: A valid UUID is required`. Updated `src/app/api/v1/admin/provider-applications/[id]/approve/route.js`, `.../reject/route.js`, and `.../[id]/route.js` to `await params` and mirror the existing handler pattern (e.g. `admin/skills/[id]/route.js`). Applied the same one-line fix to the latent identical bug in `src/app/api/v1/files/[id]/download/route.js`. Integration test `tests/integration/application-review.test.js` now passes `params` as a Promise so the Next 16 contract is exercised.
- Tests: lint pass; unit pass (33 files / 215 tests); focused application-review integration pass (3 tests) with Promise-based params; production build pass.
- Blockers: none. No schema, API contract, spec, or ADR changes.

### 2026-12-03 — M3.9 — Admin provider-review UI

- Changed: created `feat/m3.9-admin-review-ui` from `origin/main`. Added `src/app/admin/applications/[id]/page.js`, a dynamic, admin-MFA-guarded detail page that loads `getApplication` and shows the applicant, profile, skills, and verification summaries (document presence only, no contents). Added `src/components/admin/application-review-actions.js` with Approve (optional note) and Reject (required reason) forms that post to the existing M3.5 endpoints via `postJson`, then return to `/admin`. Added `src/lib/ui/admin-application-form.js` with `buildApprovePayload`/`buildRejectPayload`. Updated `src/app/admin/page.js` so each pending review links to the detail page and shows a truncation hint, and raised the overview pending fetch to `limit: 100` in `src/lib/ui/dashboard-data.js`. Documented the phase in `docs/04-implementation-plan.md`. No schema, API, spec, or ADR changes.
- Tests: lint pass; unit pass (33 files / 215 tests); focused application-review integration pass (3 tests); production build pass with `/admin/applications/[id]` dynamic; Playwright discovery pass.
- Blockers: none. Viewing uploaded verification documents remains unavailable because no admin download endpoint exists; the detail page shows only whether a document was uploaded. This closes the M3.8 review-queue placeholder so M3 is now end-to-end usable from the admin dashboard.
- Next step: keep the mainline sequence on M4.5/M4.6 work already on their own branches.

### 2026-12-01 — M4.5 — AI usage records, per-user limits, rate limiting

- Changed: created `feat/m4.5-ai-usage-limits` from `origin/main` after M4.4 was merged via PR #41 (`b10d269`). Added `src/modules/tasks/ai-usage.service.js` with `AI_OPERATION`, fixed-window request/token budgets (20 requests per 15 minutes and 100,000 reserved tokens per day), conservative prompt-plus-output token reservation, outcome classification, and `ai_usage_records` persistence. Extended `consumeRateLimit` with an optional positive integer `increment` so token budgets can consume more than one unit atomically. Added `interpretTaskWithUsage` in `src/modules/tasks/task-interpretation.service.js` so the interpret route checks limits before calling the adapter, records success/error/validation/rate-limited outcomes, and keeps descriptions out of ledger metadata. `POST /tasks/interpret` now calls that wrapper with the authenticated user and request ID. Added `tests/unit/ai-usage.test.js`, wrapper coverage in `tests/unit/task-interpretation.test.js`, and `tests/integration/ai-usage.test.js`. No schema, migration, spec, or ADR changes.
- Tests: lint pass; unit pass (33 files / 218 tests); focused integration pass (3 tests); full integration pass (88 tests across 22 files in 551.99s with local admin profiles parked and restored field-for-field); production build pass; Playwright discovery pass.
- Blockers: none. The initial focused 429 test was rewritten to inject a two-request budget through the service because 21 live Neon round trips exceeded the 20s test timeout. Constrained retry and manual fallback remain deferred to M4.6; consolidated M4 coverage remains deferred to M4.7.
- Next step: M4.6 — one constrained correction retry, then manual fallback.

### 2026-12-01 — M4.4 — Task state machine and publish flow

- Changed: created `feat/m4.4-task-state-machine` from `origin/main` after M4.3 was merged via PR #40 (`ed3be57`). Added `src/modules/tasks/task-state-machine.js` with the ADR-112 transition map, `INVALID_STATE_TRANSITION` (409), and `CUSTOMER_APPROVAL_REQUIRED` (409); `src/modules/tasks/task-transitions.validation.js` with explicit `approved: true` publish validation and optional cancel reason; `src/modules/tasks/task-transitions.service.js` with owner-scoped, transactional transitions, optimistic status checks, timestamps, and audit metadata; and `POST /api/v1/tasks/{id}/publish` plus `POST /api/v1/tasks/{id}/cancel`. Added `TASK_PUBLISH` and `TASK_CANCEL` audit actions and exported `findOwnTask` for reuse. Publication cannot occur from any state other than `draft` or without explicit customer approval; clients cannot set `status` directly. Added `tests/unit/task-state-machine.test.js` and `tests/integration/task-transitions.test.js`. No schema, migration, spec, or ADR changes.
- Tests: lint pass; unit pass (32 files / 209 tests); focused integration pass (6 task-transition tests); full integration pass (85 tests across 21 files in 534.45s with local admin profiles parked and restored field-for-field); production build pass with both new task routes dynamic; Playwright discovery pass.
- Blockers: none. AI usage persistence and limits remain deferred to M4.5; constrained retry and manual fallback remain deferred to M4.6.
- Next step: M4.5 — AI usage records, per-user limits, and rate limiting.

### 2026-12-01 — M4.3 — Task drafts

- Changed: added `src/modules/tasks/task-drafts.validation.js` (create/update payload validation with minor-unit budget, INR-only currency, mode/status enums, nullable clears, and pagination/status-filter parsing); `src/modules/tasks/task-drafts.service.js` (owner-scoped `createTask`, `getOwnTask`, `listOwnTasks`, and `updateTask`; draft-only edits returning `TASK_NOT_EDITABLE`; active category/skill reference checks; and a `toCustomerTask` DTO that omits internal metadata); `src/app/api/v1/tasks/route.js` (`GET` list, `POST` create); and `src/app/api/v1/tasks/[id]/route.js` (`GET` read, `PATCH` update). Original and interpreted descriptions are stored in separate columns. Added `tests/unit/task-drafts.test.js` and `tests/integration/task-drafts.test.js`. No schema, migration, spec, or ADR changes.
- Tests: lint pass; unit pass (31 files / 201 tests); integration pass (7 task-draft tests against Postgres); production build pass with `/api/v1/tasks` and `/api/v1/tasks/[id]` dynamic.
- Blockers: none. Status is always `draft` on create and cannot be set through the API; publish/transition rules are deferred to M4.4, and AI usage persistence to M4.5.
- Next step: M4.4 — task state machine service and publish flow requiring explicit customer approval.

### 2026-12-01 — M4.2 — `POST /tasks/interpret`

- Changed: added `src/modules/tasks/task-interpretation.js` (Gemini-compatible JSON schema for task extraction, injection-guarded system prompt and description delimiter, and output normalization); `src/modules/tasks/task-interpretation.validation.js` (`description` required and capped at 2000 characters); `src/modules/tasks/task-interpretation.service.js` (`interpretTask` calling the provider-neutral adapter with schema, prompt, and 15s timeout, returning interpretation plus provider/model/usage for later persistence); and `src/app/api/v1/tasks/interpret/route.js` (verified-customer-only `POST` using the standard envelope). Extended the M4.1 structured-output validator with `nullable` and `maxItems` support, and aligned the AI mock default result with the interpretation schema. Added `tests/unit/task-interpretation.test.js` and `tests/integration/task-interpretation.test.js`. No schema, migration, API route, or ADR changes.
- Tests: lint pass; unit pass (30 files / 192 tests); integration pass (3 task-interpretation tests against Postgres); production build pass with `/api/v1/tasks/interpret` dynamic.
- Blockers: none. The endpoint returns the interpretation only; AI usage persistence is deferred to M4.5, task draft persistence to M4.3, and the constrained correction retry to M4.6.
- Next step: M4.3 — task draft create/update/read storing the original description separately from the interpretation.

### 2026-12-01 — M4.1 — Gemini adapter

- Changed: added `src/infrastructure/ai/errors.js` (`AiUnavailableError` 503, `AiTimeoutError` 504, `AiInvalidResponseError` 502); `src/infrastructure/ai/structured-output.js` (JSON parse plus a dependency-free JSON-schema-subset validator and `toGeminiSchema` reducer matching Gemini's supported keywords); `src/infrastructure/ai/index.js` (`getAiAdapter` factory with a provider-neutral `generateStructured` contract, Gemini REST adapter using the `x-goog-api-key` header and `responseMimeType: application/json` structured output, an `AbortController` timeout, usage-token mapping, and a deterministic in-memory mock refused in production). Extended `src/lib/config/env.js` with `AI_DRIVER` (`gemini`/`mock`) and `GEMINI_MODEL`, and documented them in `.env.example`. Added `tests/unit/ai-adapter.test.js`. No schema, migration, API route, or ADR changes.
- Tests: lint pass; unit pass (29 files / 180 tests); production build pass.
- Blockers: none. The mock's default result is a generic task-interpretation shape that M4.2 should align with the real interpretation schema.
- Next step: M4.2 — `POST /tasks/interpret` with prompt, schema validation, and invalid-shape rejection.

### 2026-11-28 — M3.8c — Admin category, skill, and requirement forms

- Changed: created `feat/m3.8c` from `origin/main` after M3.8b was merged. Added `src/app/admin/applications/[id]/page.js`, a dynamic, admin-MFA-guarded detail page that loads `getApplication` and shows the applicant, profile, skills, and verification summaries (document presence only, no contents). Added `src/components/admin/application-review-actions.js` with Approve (optional note) and Reject (required reason) forms that post to the existing M3.5 endpoints via `postJson`, then return to `/admin`. Added `src/lib/ui/admin-application-form.js` with `buildApprovePayload`/`buildRejectPayload`. Updated `src/app/admin/page.js` so each pending review links to the detail page and shows a truncation hint, and raised the overview pending fetch to `limit: 100` in `src/lib/ui/dashboard-data.js`. Documented the phase in `docs/04-implementation-plan.md`. No schema, API, spec, or ADR changes.
- Tests: lint pass; unit pass (33 files / 215 tests); focused application-review integration pass (3 tests); production build pass with `/admin/applications/[id]` dynamic; Playwright discovery pass.
- Blockers: none. Viewing uploaded verification documents remains unavailable because no admin download endpoint exists; the detail page shows only whether a document was uploaded. This closes the M3.8 review-queue placeholder so M3 is now end-to-end usable from the admin dashboard.
- Next step: keep the mainline sequence on M4.5/M4.6 work already on their own branches.

### 2026-11-28 — M3.8c — Fix assumed one provider link

- Changed: vitest could not parse JSX in the new `.js` component
- Tests: Vitest could not parse JSX in the new `.js` component; `npm test` (customer provider CTA) initial failure; `npm test` (customer provider CTA) Pass 26 unit test files, 155 tests; `npm run build` (customer provider CTA) Pass; Customer dashboard compiles with provider onboarding card.
- Next step: fix JSX parsing issue.

### 2026-11-27 — Focused unit tests for login 503 fix

- Changed: 2 files / 6 tests; DB client and sanitized 503 envelope covered
- Tests: 2 files / 6 tests; DB client and sanitized 503 envelope covered
- Next step: M2.13 admin MFA screens.

### 2026-11-27 — App DB client `select 1` after IPv4 fix

- Changed: Neon connection succeeds over IPv4-forced `ws`
- Tests: Neon connection succeeds over IPv4-forced `ws`
- Next step: Local dev user verification flag update.

### 2026-11-27 — Local dev user verification flag update

- Changed: `selected local test account` now has `email_verified_at`; no code changes
- Tests: no code changes
- Next step: `npm run lint`, `npm test`, `npm run build`.

### 2026-11-27 — `npm run lint`, `npm test`, `npm run build`

- Pass 0 lint errors; 27 files / 157 tests; production build succeeds
- Next step: `next start` login probe on port 3100.

### 2026-11-27 — Audit: production dependencies 0 vulnerabilities; 14 high-severity dev-only advisories in the typescript-eslint chain pulled by `eslint-config-next`.

- Production dependencies 0 vulnerabilities; 14 high-severity dev-only advisories in the typescript-eslint chain pulled by `eslint-config-next`.
- Next step: M1.1 repository scaffold (define the initial token set in the global stylesheet).

### 2026-11-18 — M1.1 — Initialized repository and pushed to GitHub

- Initialized a standalone git repository in `HIRE-IT` (the project was nested inside the `/Users/mac` repo) with `main` as the default branch.
- Committed the documentation baseline and scaffold (58 files), added remote `https://github.com/akash-kumar14/HIRE-IT.git`, pushed `main`.
- Tests: no code changes; previous `npm run lint` and `npm run build` results still apply.
- Next step: M1.2 — env validation, request ID, API response envelope helper, `GET /api/v1/health`.

### 2026-11-18 — M1.1 — Remove stale `.gitkeep` files

- Deleted `.gitkeep` from non-empty folders: `src/styles/` (has `globals.css`) and `drizzle/` (contains `meta/`). Kept `.gitkeep` only in the 34 truly empty directories.
- Tests: none needed (placeholder cleanup); `npm run lint` and `npm run build` unaffected.
- Next step: M1.2 — env validation, request ID, API response envelope helper, `GET /api/v1/health`.

### 2026-11-18 — M1.1 — Project skeleton created

- Created the folder structure from `docs/04-implementation-plan.md` §2: `src/app` route groups, `src/modules/*`, `src/infrastructure/*`, `src/lib/*`, `src/components`, `src/styles`, `drizzle/`, `tests/{unit,integration,e2e}`, `.github/workflows` (empty dirs keep `.gitkeep`).
- Added root files: `package.json` (scripts only, no dependencies yet), `.gitignore`, `.env.example` (names only), `drizzle.config.js`, `README.md`.
- Not done yet: dependency install, Next.js `layout.js`/`page.js`, Tailwind v4 setup, lint/test configs. M1.1 remains open.
- Tests: none available (docs-only repository).
- Next step: finish M1.1 by installing dependencies and adding the minimal Next.js + Tailwind app, then run `npm run build`.

### 2026-11-18 — Planning — CSS color token convention

- Added a convention to `AGENTS.md`: no hardcoded colors in CSS; define `--color-*` design tokens as CSS variables and reference them from Tailwind/theme and component CSS.
- Tests: none available (docs-only repository).
- Next step: M1.1 repository scaffold (define the initial token set in the global stylesheet).

### 2026-11-18 — Planning — Milestones split into phases

- Split M1–M10 into 72 agent-sized phases in `docs/04-implementation-plan.md` §3 (task sizing rule, ~10 files / ~80% context per phase) and mirrored the change in the generated documentation file.
- Added phase checkboxes and statuses to this file; `Current focus` is now the phase ID (`M1.1`).
- Updated `AGENTS.md` workflow: one phase per task, split phases that outgrow the budget, tick the phase checkbox on completion.
- Tests: none available (docs-only repository).
- Next step: M1.1 repository scaffold.

### 2026-11-18 — Documentation baseline

- Reconciled docs to JavaScript/JSX + Drizzle stack; ADR-003 now says JavaScript full-stack.
- Removed team/work-division assumptions: README, SPEC-001, SPEC-002, SPEC-004, SPEC-005, SPEC-006, package manifest now describe a solo developer + AI assistant.
- Added `AGENTS.md` (agent context, conventions, mandatory testing and progress-update workflow).
- Added `docs/progress.md` (this file).
- Tests: none available (docs-only repository).
- Next step: create the M1 scaffold (`package.json`, Next.js 16 App Router JS/JSX, Tailwind v4, Drizzle config, `.env.example`, lint/test scripts) and record results here.

## Entry template

```markdown
### YYYY-MM-DD — <phase ID, e.g. M2.4> — <short title>

- Changed: <what and why, with file paths>
- Tests: <commands run> → <pass/fail/skipped + reason>
- Blockers: <none or details>
- Next step: <single concrete next action>
```