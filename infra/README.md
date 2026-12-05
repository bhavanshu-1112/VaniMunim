# VaniMunim Cloud Infrastructure Guide

This directory contains production deployment and teardown scripts for Google Cloud Platform (`us-central1`, ADR-005).

## Security & Budget Design

1. **Application Default Credentials Only**: No service-account JSON key files are stored or mounted anywhere. Cloud Run runs under dedicated `vanimunim-run-sa` with strictly 3 least-privilege roles:
   - `roles/aiplatform.user` (Gemini Live Vertex AI inference)
   - `roles/cloudsql.client` (Cloud SQL proxy socket access)
   - `roles/secretmanager.secretAccessor` (`vanimunim-jwt-secret`, `vanimunim-db-url`)
2. **Scale-to-Zero Guardrails**:
   - Cloud Run `--min-instances=0`, `--max-instances=3`, `--cpu=1`, `--memory=512Mi`.
   - Application spend guard enforces `SPEND_CAP_USD=15` and `DAILY_LIVE_MINUTES_CAP=60` before opening Vertex Gemini Live sessions.
   - Billing budget alerts at 50%, 80%, and 100% of `$50`.
3. **Zero Idle Leakage**: Run `./infra/teardown.sh` immediately after judging/demoing to delete Cloud SQL (`db-f1-micro` bills hourly while running) and Cloud Run artifacts.
