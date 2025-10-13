#!/usr/bin/env bash
set -euo pipefail
BASE=${1:-http://localhost:3000}

echo "Checking ${BASE}..."
for ep in /api/health /api/ready /api/connections /api/tunnels; do
  echo "GET ${ep}"
  curl -sS -w "\nHTTP_STATUS:%{http_code}\n" "${BASE}${ep}"
  echo
done
