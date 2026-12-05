# VaniMunim — Engineering Plan

**Theme:** Voice-Driven Agentic Workflow Automation (Indian Kirana & MSME Counter Assistant)
**Status:** Active — Starting M0

---

## 1. System Architecture

VaniMunim is a voice-first, human-in-the-loop transactional workflow engine built as an npm workspaces monorepo:

- **`packages/shared`**: Single source of truth for `zod` schemas (WebSocket protocol messages, Gemini tool argument/result schemas, `DomainError` codes, workflow state enums, i18n keys, currency/unit formatters).
- **`apps/server`**: Fastify HTTP + WebSocket server following strict hexagonal/layered architecture:
  - `domain/` — Pure business logic, no I/O: money (integer paise), quantities (`numeric(12,3)` string/scaled integer), multilingual alias normalization, fuzzy matching, workflow state machine, business rules. **Never imports infrastructure.**
  - `application/` — Use cases, tool executor, confirmation gate, RBAC enforcement, spend guard, session orchestrator.
  - `infrastructure/` — Postgres (Kysely + `pg` / `@electric-sql/pglite` local fallback when Docker/Postgres is absent), Redis (`ioredis`) & Postgres-backed ports (`IdempotencyStore`, `LockManager`, `CatalogCache`), Gemini Live API adapter (`GeminiLiveAdapter` via `@google/genai` supporting Vertex AI ADC and API-key fallback) + deterministic `ScriptedAdapter`, structured logging (`pino`).
  - `interface/` — Fastify REST routes (auth, approvals, dashboard, statements, health) and WebSocket gateway (one-time ticket auth, origin check, audio streaming, events).
- **`apps/web`**: React + TypeScript + Vite SPA:
  - `AudioWorklet` capture (16 kHz PCM) & streaming playback (24 kHz PCM) with instant flush on barge-in.
  - Voice-first Counter screen with ARIA live captions, proposal card, keyboard/touch fallbacks, latency badge, noise indicator, and demo controls drawer.
  - Workflow Timeline, Owner Approvals (cross-tab / multi-device), Dashboard (ROI & telemetry), and Customer Statements / EOD Summary (P2).
- **`db/migrations`**: Versioned SQL migrations (PostgreSQL 16 + `pg_trgm`).
- **`scripts/`**: Seed runner, `verify` gate helpers (secrets scan, bundle budget check, cycle check), ROI model (`roi-model.ts`), load test (`perf`), cost estimator, audio fixture & noise mixer.
- **`infra/`**: Idempotent Google Cloud deployment (`deploy.sh`), teardown (`teardown.sh`), and documentation for Cloud Run + Cloud SQL + Secret Manager + Vertex AI.

### Layered Dependency Rule

```
interface  -->  application  -->  domain
    \              /
     v            v
     infrastructure  -->  domain (types/ports only)
```

Domain never imports `infrastructure`, `application`, or `interface`. Enforced by ESLint `no-restricted-imports` and `dpdm` circular-dependency check.

---

## 2. Milestone Breakdown

| Milestone | Scope                                                                                                                                                                                                                                                                                                                                                  | Priority | Gate Criteria                                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------- |
| **M0**    | Monorepo workspaces, TS strict, ESLint (`no-explicit-any`, `complexity<=10`, `max-lines<=300`), Prettier, Jest, Playwright, `docker-compose.yml`, CI, `.env.example`, `npm run verify`, `PLAN.md`, `docs/adr/001`, `docs/SCORECARD.md`                                                                                                                 | P0       | `npm run verify` green on skeleton; CI workflow matches; initial commit                                                    |
| **M1**    | Domain core: `money` (integer paise, 100% branch cov), `quantity` (milli-units / `numeric(12,3)`), multilingual alias normalization (Latin/Devanagari/Tamil), trigram/fuzzy matching, pure workflow state machine (100% branch cov), business rules, `DomainError`                                                                                     | P0       | Unit tests pass; 100% branch coverage on state machine & money                                                             |
| **M2**    | Persistence: SQL migrations (`pg_trgm` indexes, append-only ledger/stock, workflows, approvals, idempotency, usage_metrics), repositories, `SELECT ... FOR UPDATE` atomic commits, idempotency, undo compensating entries, seed script (15 customers, 25 items), `EXPLAIN` index tests                                                                 | P0       | Integration tests pass (concurrency last-unit race, idempotency, undo, EXPLAIN no seq scan on hot paths)                   |
| **M3**    | Tools & gates: 12 `zod` tool schemas, tool executor, confirmation gate (100% branch cov), RBAC (`shopkeeper`/`owner`), hard caps, approval creation, prompt-injection tests                                                                                                                                                                            | P0       | Security unit & contract tests pass                                                                                        |
| **M4**    | Live voice loop: Read official `@google/genai` & Vertex AI Live API docs; `LiveSession` interface, `GeminiLiveAdapter` (Vertex AI ADC default + API key fallback), `ScriptedAdapter`, WS protocol, server session manager, versioned `systemInstruction.ts`, barge-in, transcripts, session resumption, latency instrumentation. Security review pass. | P0       | S1–S3, S15 pass on scripted adapter; manual live smoke doc; security review findings fixed                                 |
| **M5**    | Web client: Auth login (PIN -> httpOnly cookie + WS ticket), Counter screen, `AudioWorklet` capture/playback, ARIA live captions, proposal card, keyboard/touch fallbacks, latency badge, noise indicator                                                                                                                                              | P0       | Playwright E2E + keyboard-only journey + `@axe-core/playwright` 0 serious/critical                                         |
| **M6**    | Exceptions & humans: Clarification options, low-confidence handling, duplicate warning, partial stock, credit-limit owner approval UI + spoken announcement on counter, Workflow Timeline view. A11y review pass.                                                                                                                                      | P0       | S4–S12 pass; two-tab owner approval E2E; a11y review findings fixed                                                        |
| **M7**    | Resilience & security hardening: IP/session rate limits, max concurrent sessions, duration & idle caps, WS frame caps, reconnect/resume without double commit (S14), helmet/CSP/CORS, PII log redaction, data retention, S13 injection suite, `docs/THREAT_MODEL.md`                                                                                   | P0       | Security test suite green; S13 & S14 pass; `THREAT_MODEL.md` complete                                                      |
| **M8**    | Metrics, ROI, performance: Dashboard screen, usage & cost meter, `scripts/roi-model.ts` -> `docs/ROI.md`, load test (`autocannon` 50 concurrent sessions) -> `docs/PERF_REPORT.md`, bundle budget `<=200 KB` gzipped                                                                                                                                   | P1       | `PERF_REPORT.md` & `ROI.md` generated; tool p95 < 150ms; bundle <= 200KB                                                   |
| **M9**    | Google Cloud deploy & budget guardrails: Postgres-backed port implementations (`IdempotencyStore`, `LockManager`, `CatalogCache`) with shared contract tests, `Dockerfile`, `infra/deploy.sh`, `infra/teardown.sh`, Secret Manager, least-privilege SA, spend guard (`SPEND_CAP_USD`, `DAILY_LIVE_MINUTES_CAP`), `COST_BUDGET.md`, `COST_LEDGER.md`    | P1       | Spend guard & dual-port contract tests pass; deploy/teardown scripts validated; public URL ready when gcloud/ADC available |
| **M10**   | Eval, polish, submission: `eval:live` + `cost:estimate`, synthetic noisy audio fixtures (15/10/5 dB), demo controls drawer, `docs/DEMO.md`, `docs/SUBMISSION.md`, `docs/TRACEABILITY.md`, `docs/A11Y_CHECKLIST.md`, final `SCORECARD.md`, fresh-clone verification, security/a11y review                                                               | P0/P1    | S1–S15 pass; all 6 quality gates evidenced in `SCORECARD.md`                                                               |
| **M11**   | Bonus: Per-customer multilingual khata statements + spoken end-of-day summary + Stryker domain mutation check (if time/budget permits)                                                                                                                                                                                                                 | P2       | Statements & EOD summary tested and demoable                                                                               |

---

## 3. Key Risks & Mitigations

| Risk                                                       | Impact                                          | Mitigation                                                                                                                                                                                                                                     |
| ---------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gemini Live API model ID / SDK shape drift                 | Adapter breaks or uses deprecated model         | Fetch live docs in M4 before writing adapter; pin `@google/genai` version; model ID in `GEMINI_LIVE_MODEL` env var.                                                                                                                            |
| Missing local Docker / Postgres / Redis in dev environment | Integration tests cannot connect to external DB | Provide `docker-compose.yml` for standard Postgres+Redis, AND support `@electric-sql/pglite` (real Postgres WASM with `pg_trgm`) + Postgres-backed port mode as seamless local fallback when `DATABASE_URL` is absent (documented in ADR-002). |
| Missing `GEMINI_API_KEY` / GCP ADC in CI or offline runs   | Tests fail or incur unexpected spend            | `ScriptedAdapter` executes all CI, unit, integration, E2E, and perf suites deterministically without network/API spend; `eval:live` requires explicit `--yes` after cost estimate.                                                             |
| Exceeding $50 Google Cloud credit                          | Account billed or credits exhausted mid-demo    | `SPEND_CAP_USD` & `DAILY_LIVE_MINUTES_CAP` app guard, no Memorystore Redis, `min-instances=0` default, strict `COST_BUDGET.md` & `COST_LEDGER.md`.                                                                                             |
| Code-switched Hinglish/Tanglish entity misrecognition      | Wrong customer or wrong item debited            | Multilingual aliases + `pg_trgm` fuzzy matching + confidence threshold + mandatory clarification + spoken read-back + `confirm_proposal` server gate.                                                                                          |
| Barge-in audio queue desync                                | Agent speaks over user after interruption       | Client immediately flushes `AudioWorklet` playback ring buffer on `interrupted` WS event; server drops stale audio chunks by turn epoch.                                                                                                       |

---

## 4. Planned ADRs

- `docs/adr/001-architecture-and-stack.md` — Monorepo workspaces, layered architecture, Fastify + Kysely + React + Vite + `@google/genai`
- `docs/adr/002-dual-profile-ports-and-local-db.md` — Redis vs Postgres ports (`IdempotencyStore`, `LockManager`, `CatalogCache`) and local PGlite fallback
- `docs/adr/003-money-and-quantity-representation.md` — Integer paise & fixed-point milli-units (`numeric(12,3)`)
- `docs/adr/004-confirmation-gate-and-untrusted-model.md` — Server-side workflow state machine, read-back proof, RBAC, prompt-injection boundaries
- `docs/adr/005-gemini-live-and-gcp-region.md` — Vertex AI Live API configuration, region selection, session resumption, and cost guardrails (authored in M4/M9 after doc verification)
