# VaniMunim $50 Google Cloud Credit Budget Plan

Total available GCP credit budget: **$50.00**. All local development and automated test suites default to `LIVE_ADAPTER=scripted` and embedded PGlite / local Postgres (`$0.00` cloud spend).

## Allocation Envelope

| Category                      | Resource / Configuration                                                                                                | Estimated Budget | Guardrail                                                                                             |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------: | ----------------------------------------------------------------------------------------------------- |
| **Gemini Live (Vertex AI)**   | `gemini-live-2.5-flash-native-audio` (`us-central1`) smoke checks, `eval:live` benchmark, live demo rehearsal & judging |       **$15.00** | App `SPEND_CAP_USD=15`, `DAILY_LIVE_MINUTES_CAP=60`, `eval:live --yes` confirmation + `EVAL_MAX_RUNS` |
| **Cloud SQL (PostgreSQL 16)** | `db-f1-micro`, HDD 10GB, private VPC (`us-central1`, spun up only during deploy/demo window)                            |       **$12.00** | Spin up on demo week, teardown via `infra/teardown.sh` (~$0.015/hr active)                            |
| **Cloud Run & Cloud Build**   | 1 vCPU, 512Mi, `--min-instances=0`, `--max-instances=3`                                                                 |        **$3.00** | Free tier + scale to zero when idle                                                                   |
| **Secret Manager & Logs**     | 2 secrets (`JWT_SECRET`, `DATABASE_URL`), structured stdout logs                                                        |        **$1.00** | Retention capped; minimal secret versions                                                             |
| **Safety Reserve**            | Emergency headroom + unexpected traffic                                                                                 |       **$19.00** | Billing alert rules at **50% ($25)**, **80% ($40)**, **100% ($50)**                                   |
| **Total Envelope**            |                                                                                                                         |       **$50.00** | Hard stop + automatic keyboard/scripted fallback if spend cap reached                                 |
