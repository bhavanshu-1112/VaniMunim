#!/usr/bin/env bash
set -euo pipefail

# VaniMunim GCP teardown script to halt all paid cloud compute and database charges
# Usage: PROJECT_ID=my-gcp-project REGION=us-central1 ./infra/teardown.sh

PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID}"
REGION="${REGION:-us-central1}"
SERVICE_NAME="${SERVICE_NAME:-vanimunim}"
SQL_INSTANCE="${SQL_INSTANCE:-vanimunim-pg}"

echo "[teardown] Deleting Cloud Run service ${SERVICE_NAME}..."
gcloud run services delete "${SERVICE_NAME}" --region="${REGION}" --project="${PROJECT_ID}" --quiet || true

echo "[teardown] Deleting Cloud SQL instance ${SQL_INSTANCE} (stops continuous billing)..."
gcloud sql instances delete "${SQL_INSTANCE}" --project="${PROJECT_ID}" --quiet || true

echo "[teardown] Cleaning Cloud Build / Artifact Registry run-source images..."
gcloud artifacts repositories delete cloud-run-source-deploy --location="${REGION}" --project="${PROJECT_ID}" --quiet || true

echo "[teardown] Teardown complete. Record final billing ledger items in docs/COST_LEDGER.md."
