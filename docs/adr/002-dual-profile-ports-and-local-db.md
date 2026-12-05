# ADR-002: Dual-Profile Infrastructure Ports & Embedded Local Postgres Fallback

**Date:** 2026-12-05
**Status:** Accepted

## Context

1. On Google Cloud, running an always-on Memorystore for Redis instance consumes a disproportionate share of a $50 credit budget.
2. In local developer/CI environments without a running Docker daemon (e.g., Windows hosts without Docker Desktop), integration tests and `npm run verify` still need real PostgreSQL query semantics (`pg_trgm`, `numeric(12,3)`, `SELECT ... FOR UPDATE`, `EXPLAIN`, transactions) rather than superficial mocks.

## Decision

1. **Port Abstractions in `apps/server/src/application/ports/`**:
   - `IdempotencyStore`
   - `LockManager`
   - `CatalogCache`
2. **Two Production Profiles (`STORAGE_PROFILE=redis|postgres`)**:
   - `redis` profile (local `docker-compose`): uses `ioredis` for idempotency keys, per-customer/item distributed locks, and catalog alias caching.
   - `postgres` profile (Google Cloud Run + Cloud SQL): uses Postgres `idempotency_keys` unique constraints, Postgres advisory locks (`pg_advisory_xact_lock`), and an in-process LRU/TTL `CatalogCache` invalidated on catalog updates. Both implementations pass identical contract tests.
3. **Database Driver Selection (`DATABASE_URL` vs Embedded PGlite)**:
   - When `DATABASE_URL` is configured and reachable, `apps/server` and integration tests connect to external PostgreSQL via `pg` + `Kysely`.
   - When `DATABASE_URL` is unset (or `USE_PGLITE=true`), local dev and integration tests boot `@electric-sql/pglite` (PostgreSQL compiled to WebAssembly with the `pg_trgm` extension loaded), running the exact same SQL migrations and `Kysely` dialect.

## Consequences

- Cloud deployment eliminates Memorystore Redis spend completely while preserving idempotency, concurrency locks, and caching guarantees.
- Local `npm run verify` executes real SQL migrations, `pg_trgm` queries, `EXPLAIN` plans, and concurrency tests even on machines without Docker installed.
- Any run using embedded PGlite instead of external Docker Postgres is explicitly reported in `docs/SCORECARD.md` and test output.
