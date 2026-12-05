# ADR-001: Architecture and Core Technology Stack

**Date:** 2026-12-05
**Status:** Accepted

## Context

VaniMunim is a real-time, voice-first agentic workflow system for Indian kirana and MSME merchants. It requires:

- Low-latency bidirectional WebSocket audio streaming between browser (`AudioWorklet`) and server, and server to Gemini Live API.
- Strict transactional integrity (atomic credit ledger + inventory updates) with human-in-the-loop confirmation and owner approval.
- Single-source-of-truth validation schemas shared across server and client.
- Strong static checks (`strict` TypeScript, `noUncheckedIndexedAccess`, zero `any`, complexity <= 10, max 300 lines/file, no circular dependencies) and WCAG 2.2 AA accessibility.

## Decision

1. **Monorepo**: `npm` workspaces with `packages/shared`, `apps/server`, and `apps/web`.
2. **Backend**: Node.js LTS + TypeScript + Fastify (`@fastify/websocket`, `@fastify/cookie`, `@fastify/helmet`, `@fastify/cors`, `@fastify/rate-limit`) + `pino` structured logging.
3. **Database**: PostgreSQL 16 (with `pg_trgm` extension for fuzzy multilingual alias matching) accessed via `kysely` + versioned SQL migrations (`db/migrations/`).
4. **Validation**: `zod` schemas in `packages/shared` for all WebSocket messages, tool arguments/results, and error codes.
5. **Frontend**: React + TypeScript + Vite with plain CSS design tokens (keeping initial JS gzipped <= 200 KB and avoiding heavy UI runtime overhead).
6. **Gemini Live SDK**: `@google/genai` (server-side only; model ID configurable via `GEMINI_LIVE_MODEL`; `GEMINI_BACKEND=vertex` default with API key fallback).
7. **Layered Architecture in `apps/server`**:
   - `domain/` (pure functions & types, zero I/O, never imports other layers)
   - `application/` (use cases, tool executor, confirmation gate, RBAC)
   - `infrastructure/` (Postgres/Kysely, Redis/Postgres ports, GeminiLiveAdapter, ScriptedAdapter, pino)
   - `interface/` (Fastify HTTP & WS handlers)

## Consequences

- Shared `zod` schemas eliminate drift between client UI, WS transport, and Gemini tool contracts.
- Plain CSS with design tokens guarantees WCAG 2.2 AA control (contrast, `prefers-reduced-motion`, `prefers-color-scheme`, Devanagari/Tamil font stacks) and keeps the bundle well under 200 KB gzipped.
- Keeping Gemini Live behind a server-side `LiveSession` interface enables deterministic CI testing via `ScriptedAdapter`.
