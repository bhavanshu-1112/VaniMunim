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

## Quickstart (Local)

1. Copy `.env.example` to `.env` (for deterministic local mode without Gemini credentials, keep `LIVE_ADAPTER=scripted`).
2. Install dependencies and run the app:
   ```bash
   npm install
   npm run dev
   ```
   _(If Docker is available, `npm run dev` starts Postgres + Redis via `docker-compose.yml`, then runs server and web. Without Docker, set `USE_PGLITE=true` and `STORAGE_PROFILE=postgres` in `.env` to run on embedded PostgreSQL.)_

## Quality Gate

```bash
npm run verify
```

Runs: ESLint (zero warnings, `no-explicit-any`, `complexity <= 10`, `max-lines <= 300`), Prettier, TypeScript `strict` check, circular dependency scan (`dpdm`), unit tests, integration tests, Playwright E2E + `@axe-core/playwright` accessibility tests, `npm audit`, secrets scan, JS bundle size check (`<= 200 KB` gzipped), and production builds.
