# VaniMunim

**Voice-Driven Agentic Workflow Automation for Indian Kirana & MSME Merchants**

VaniMunim lets a busy shopkeeper speak naturally in Hindi, Hinglish, Tamil, Tanglish, or English to record credit sales (_udhaar_), payments received, stock updates, and undo reversals — backed by server-side validation, business rules, spoken read-back confirmation, owner approval workflows, and atomic PostgreSQL transactions.

## Architecture

```mermaid
flowchart LR
    Mic["Counter Mic / AudioWorklet (16kHz PCM)"] -->|"WebSocket (ticket + Origin)"| WS["Server WS Gateway"]
    UI["React Counter & Owner UI (WCAG 2.2 AA)"] <-->|"HTTP / WS Events"| WS
    WS -->|"LiveSession Port"| Adapter{"Live Adapter"}
    Adapter -->|"Vertex AI ADC (default) / API Key"| Gemini["Gemini Live API"]
    Adapter -->|"Deterministic CI / Demo"| Scripted["ScriptedAdapter"]
    Gemini -->|"Audio Out + Transcripts + Tool Calls"| WS
    WS -->|"zod Validate + RBAC + Confirmation Gate"| App["Application Use Cases & Domain Rules"]
    App -->|"SELECT ... FOR UPDATE + Append-only Ledger"| PG["PostgreSQL 16 (pg_trgm)"]
    App -->|"Idempotency / Locks / Cache Ports"| Ports["Redis (local) or Postgres Ports (GCP)"]
```

## Quickstart (<= 3 Commands, Local-First)

1. Configure environment (keep `LIVE_ADAPTER=scripted` for zero-cost offline mode, or set `LIVE_ADAPTER=vertex` / `GEMINI_API_KEY` for live Gemini):
   ```bash
   cp .env.example .env
   ```
   _(If Docker is unavailable locally, set `USE_PGLITE=true` and `STORAGE_PROFILE=postgres` in `.env` to run on embedded PostgreSQL WASM.)_
2. Install dependencies and launch server + web client:
   ```bash
   npm install
   npm run dev
   ```
3. Open `http://127.0.0.1:5173` (or `http://127.0.0.1:5173/?demo=1` for presenter controls). Sign in with Shopkeeper PIN `1234` or Owner PIN `9999`.

## Scripts & Documentation

- `npm run verify` — runs ESLint (0 warnings, `complexity <= 10`, `max-lines <= 300`, `no-explicit-any`), Prettier, `tsc --strict`, circular dependency check (`dpdm`), Jest unit/integration/security suites, Playwright E2E + `@axe-core/playwright`, bundle size (`<= 200 KB` gz), `npm audit`, and secrets scan.
- `npm run perf` — 50-session concurrent load benchmark generating [`docs/PERF_REPORT.md`](./docs/PERF_REPORT.md).
- `npm run roi` — commercial unit economics model generating [`docs/ROI.md`](./docs/ROI.md).
- `npm run cost:estimate` / `npm run eval:live` — dry-run cost estimator & gated Gemini Live evaluator (`--yes` required).
- `npm run deploy:gcp` / `npm run teardown:gcp` — Cloud Run + Cloud SQL (`us-central1`) deployment & teardown (`infra/`).

Key docs: [`docs/SUBMISSION.md`](./docs/SUBMISSION.md) | [`docs/DEMO.md`](./docs/DEMO.md) | [`docs/TRACEABILITY.md`](./docs/TRACEABILITY.md) | [`docs/SCORECARD.md`](./docs/SCORECARD.md) | [`docs/THREAT_MODEL.md`](./docs/THREAT_MODEL.md) | [`docs/A11Y_CHECKLIST.md`](./docs/A11Y_CHECKLIST.md) | [`docs/COST_BUDGET.md`](./docs/COST_BUDGET.md) | [`docs/COST_LEDGER.md`](./docs/COST_LEDGER.md) | [`docs/EVAL_REPORT.md`](./docs/EVAL_REPORT.md)
