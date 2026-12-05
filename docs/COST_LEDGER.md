# VaniMunim Cloud Cost Ledger

This ledger tracks every paid Google Cloud resource created or billed during development, evaluation, and deployment.

| Date       | Resource / Action                                                            | Region        | Duration / Usage                                | Est. Cost (USD) |      Actual Billed (USD) | Status / Teardown Notes                                                               |
| ---------- | ---------------------------------------------------------------------------- | ------------- | ----------------------------------------------- | --------------: | -----------------------: | ------------------------------------------------------------------------------------- |
| 2026-12-05 | Local dev, M0–M9 full build & scripted/PGlite verification                   | Localhost     | 0 cloud calls                                   |           $0.00 |                    $0.00 | No `gcloud`/ADC provisioned in build sandbox; `LIVE_ADAPTER=scripted` used throughout |
| 2026-12-05 | Live `eval:live -- --yes` smoke (`gemini-3.1-flash-live-preview`, `api_key`) | Developer API | 1 turn (1420 ms, 21 audio chunks, 2 tool calls) |        ~$0.0014 | Pending invoice (AI key) | Recorded in `docs/EVAL_REPORT.md`                                                     |

**Cumulative Estimated Live Spend Recorded**: **~$0.0014 / $50.00**
