#!/usr/bin/env bash
set -euo pipefail

export PATH="/opt/homebrew/share/google-cloud-sdk/bin:/opt/homebrew/bin:${HOME}/google-cloud-sdk/bin:${PATH}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v gcloud >/dev/null 2>&1; then
  echo "Error: gcloud CLI not found in PATH." >&2
  echo "Install Google Cloud SDK or add it to PATH and re-run." >&2
  exit 1
fi

ACTIVE_ACCOUNT="$(gcloud auth list --filter=status:ACTIVE --format="value(account)" | head -n 1 || true)"
if [[ -z "$ACTIVE_ACCOUNT" ]]; then
  echo "Error: No active gcloud account found." >&2
  echo "Run: gcloud auth login" >&2
  exit 1
fi

PROJECT_ID="$(gcloud config get-value project 2>/dev/null || true)"
if [[ -z "$PROJECT_ID" || "$PROJECT_ID" == "(unset)" ]]; then
  PROJECT_ID="$(gcloud projects list --filter="projectNumber=534600203268" --format="value(projectId)" | head -n 1 || true)"
  if [[ -z "$PROJECT_ID" ]]; then
    echo "Error: Could not resolve GCP project (projectNumber=534600203268)." >&2
    echo "Run: gcloud config set project <YOUR_PROJECT_ID>" >&2
    exit 1
  fi
  gcloud config set project "$PROJECT_ID" >/dev/null
fi

ENV_FILE="${ROOT_DIR}/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "Error: ${ENV_FILE} not found. Copy .env.example to .env and configure GEMINI_API_KEY." >&2
  exit 1
fi

TMP_ENV_DIR="$(mktemp -d "${TMPDIR:-/tmp}/yearzine-cloudrun-env.XXXXXX")"
chmod 700 "$TMP_ENV_DIR"
TMP_ENV="${TMP_ENV_DIR}/env.yaml"
touch "$TMP_ENV"
chmod 600 "$TMP_ENV"
trap 'rm -rf "$TMP_ENV_DIR"' EXIT

python3 - "$ENV_FILE" "$TMP_ENV" <<'PY'
import json
import sys

env_path, out_path = sys.argv[1], sys.argv[2]
allowed_keys = [
    "GEMINI_API_KEY",
    "GEMINI_FLASH_MODEL",
    "GEMINI_PRO_MODEL",
    "PRINT_TRIM_SIZE",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
]

parsed = {}
with open(env_path, "r", encoding="utf-8") as f:
    for raw_line in f:
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].strip()
        if "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip()
        if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
            val = val[1:-1]
        else:
            hash_idx = val.find(" #")
            if hash_idx != -1:
                val = val[:hash_idx].strip()
        if key in allowed_keys and val:
            parsed[key] = val

if not parsed.get("GEMINI_API_KEY"):
    print("Error: GEMINI_API_KEY must be set to a non-empty value in .env before deploying.", file=sys.stderr)
    sys.exit(1)

with open(out_path, "w", encoding="utf-8") as out:
    for key in allowed_keys:
        if key in parsed:
            out.write(f"{key}: {json.dumps(parsed[key])}\n")
PY

echo "Deploying Yearzine to Cloud Run (project: ${PROJECT_ID}, region: asia-southeast1)..."

gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  --project "$PROJECT_ID" \
  --quiet

gcloud run deploy yearzine \
  --source . \
  --project "$PROJECT_ID" \
  --region asia-southeast1 \
  --allow-unauthenticated \
  --memory 2Gi \
  --cpu 2 \
  --timeout 300 \
  --max-instances 1 \
  --concurrency 80 \
  --session-affinity \
  --env-vars-file "$TMP_ENV" \
  --quiet

SERVICE_URL="$(gcloud run services describe yearzine --project "$PROJECT_ID" --region asia-southeast1 --format='value(status.url)')"
echo ""
echo "Deployed URL: ${SERVICE_URL}"
echo "Checking health endpoint..."
curl -sf "${SERVICE_URL}/api/health"
echo ""
echo "Reminder: Add ${SERVICE_URL} to Authorized JavaScript Origins in your Google Cloud OAuth Client if using Google Photos Picker."
