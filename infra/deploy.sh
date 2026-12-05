#!/usr/bin/env bash
set -euo pipefail

# VaniMunim GCP deployment script (Application Default Credentials only; no SA key files)
# Usage: PROJECT_ID=my-gcp-project REGION=us-central1 BILLING_ACCOUNT=XXXXXX-XXXXXX-XXXXXX ./infra/deploy.sh

PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID}"
REGION="${REGION:-us-central1}"
SERVICE_NAME="${SERVICE_NAME:-vanimunim}"
SQL_INSTANCE="${SQL_INSTANCE:-vanimunim-pg}"
DB_NAME="${DB_NAME:-vanimunim}"
SA_NAME="vanimunim-run-sa"
SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
GEMINI_LIVE_MODEL="${GEMINI_LIVE_MODEL:-gemini-live-2.5-flash-native-audio}"

echo "[deploy] Enabling required GCP APIs..."
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  aiplatform.googleapis.com \
  secretmanager.googleapis.com \
  cloudbuild.googleapis.com \
  billingbudgets.googleapis.com \
  --project="${PROJECT_ID}"

echo "[deploy] Creating dedicated least-privilege Cloud Run service account..."
if ! gcloud iam service-accounts describe "${SA_EMAIL}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud iam service-accounts create "${SA_NAME}" \
    --display-name="VaniMunim Cloud Run Least-Privilege SA" \
    --project="${PROJECT_ID}"
fi

for ROLE in roles/aiplatform.user roles/cloudsql.client; do
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="${ROLE}" \
    --quiet
done

echo "[deploy] Provisioning Cloud SQL PostgreSQL 16 micro instance (single zone, low cost)..."
if ! gcloud sql instances describe "${SQL_INSTANCE}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud sql instances create "${SQL_INSTANCE}" \
    --database-version=POSTGRES_16 \
    --tier=db-f1-micro \
    --region="${REGION}" \
    --storage-type=HDD \
    --storage-size=10GB \
    --no-assign-ip \
    --project="${PROJECT_ID}"
  gcloud sql databases create "${DB_NAME}" --instance="${SQL_INSTANCE}" --project="${PROJECT_ID}"
fi

echo "[deploy] Ensuring Secret Manager secrets (JWT_SECRET, DATABASE_URL, PINs)..."
if ! gcloud secrets describe vanimunim-jwt-secret --project="${PROJECT_ID}" >/dev/null 2>&1; then
  openssl rand -hex 32 | gcloud secrets create vanimunim-jwt-secret --data-file=- --project="${PROJECT_ID}"
fi
for REQ_SECRET in vanimunim-db-url vanimunim-shopkeeper-pin vanimunim-owner-pin; do
  if ! gcloud secrets describe "${REQ_SECRET}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
    echo "Create secret '${REQ_SECRET}' in Secret Manager before deploying."
    exit 1
  fi
done

for SEC in vanimunim-jwt-secret vanimunim-db-url vanimunim-shopkeeper-pin vanimunim-owner-pin; do
  gcloud secrets add-iam-policy-binding "${SEC}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="roles/secretmanager.secretAccessor" \
    --project="${PROJECT_ID}" \
    --quiet
done

if [[ -n "${BILLING_ACCOUNT:-}" ]]; then
  echo "[deploy] Creating $50 credit budget alerts (50%, 80%, 100%)..."
  gcloud billing budgets create \
    --billing-account="${BILLING_ACCOUNT}" \
    --display-name="vanimunim-50usd-guard" \
    --budget-amount=50USD \
    --filter-projects="projects/${PROJECT_ID}" \
    --threshold-rule=percent=0.5 \
    --threshold-rule=percent=0.8 \
    --threshold-rule=percent=1.0 || true
fi

CONNECTION_NAME="$(gcloud sql instances describe "${SQL_INSTANCE}" --project="${PROJECT_ID}" --format='value(connectionName)')"
S_JWT="vanimunim-jwt-secret:latest"
S_DB="vanimunim-db-url:latest"
S_SK="vanimunim-shopkeeper-pin:latest"
S_OW="vanimunim-owner-pin:latest"

echo "[deploy] Deploying Cloud Run service (scale to zero, cost-guarded)..."
gcloud run deploy "${SERVICE_NAME}" \
  --source=. \
  --region="${REGION}" \
  --project="${PROJECT_ID}" \
  --service-account="${SA_EMAIL}" \
  --add-cloudsql-instances="${CONNECTION_NAME}" \
  --min-instances=0 \
  --max-instances=3 \
  --cpu=1 \
  --memory=512Mi \
  --timeout=300 \
  --concurrency=40 \
  --allow-unauthenticated \
  --set-env-vars="NODE_ENV=production,HOST=0.0.0.0,LIVE_ADAPTER=vertex,GOOGLE_CLOUD_PROJECT=${PROJECT_ID},GOOGLE_CLOUD_LOCATION=${REGION},GEMINI_LIVE_MODEL=${GEMINI_LIVE_MODEL},SPEND_CAP_USD=15,DAILY_LIVE_MINUTES_CAP=60,USE_PGLITE=false" \
  --update-secrets="JWT_SECRET=${S_JWT}" \
  --update-secrets="DATABASE_URL=${S_DB}" \
  --update-secrets="SHOPKEEPER_PIN=${S_SK}" \
  --update-secrets="OWNER_PIN=${S_OW}"

SERVICE_URL="$(gcloud run services describe "${SERVICE_NAME}" --region="${REGION}" --project="${PROJECT_ID}" --format='value(status.url)')"
if [[ -n "${SERVICE_URL}" ]]; then
  echo "[deploy] Locking CORS_ORIGIN to deployed URL (${SERVICE_URL})..."
  gcloud run services update "${SERVICE_NAME}" \
    --region="${REGION}" \
    --project="${PROJECT_ID}" \
    --update-env-vars="CORS_ORIGIN=${SERVICE_URL}"
fi
echo "[deploy] Complete. Service URL: ${SERVICE_URL}"
