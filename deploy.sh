#!/usr/bin/env bash
# Redeploy IdeaVerge BPM to https://workflow.idverge.com.ng
#
# The Angular build runs locally: the target server has ~1GB of RAM and cannot
# build it. Everything else (deps, service restart) happens over SSH.
#
# The host is deliberately not defaulted. IdeaVerge BPM may end up beside
# another app on an existing box, and a script that guesses would happily
# rsync over whatever is already in APP_DIR. Set it explicitly:
#
#   IDEAVERGE_HOST=ubuntu@203.0.113.10 ./deploy.sh
#
# or export it once in your shell profile.
set -euo pipefail

HOST="${IDEAVERGE_HOST:-}"
APP_DIR="${IDEAVERGE_DIR:-/opt/ideaverge-bpm}"
SERVICE="${IDEAVERGE_SERVICE:-ideaverge-bpm}"
PORT="${IDEAVERGE_PORT:-4300}"
URL="${IDEAVERGE_URL:-https://workflow.idverge.com.ng}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ -z "$HOST" ]; then
  echo "IDEAVERGE_HOST is not set — refusing to guess which server to deploy to." >&2
  echo "Usage: IDEAVERGE_HOST=ubuntu@<ip> ./deploy.sh" >&2
  exit 1
fi

echo "==> Building client"
(cd "$ROOT/client" && npm ci --silent && npx ng build --configuration production)

echo "==> Syncing server code"
# .env is excluded: it holds the JWT secret and mail credentials, and lives
# only on the server. New environment variables have to be added there by hand.
rsync -az --delete --exclude node_modules --exclude .env --exclude .git \
  "$ROOT/server/src" "$ROOT/server/package.json" "$ROOT/server/package-lock.json" \
  "$HOST:$APP_DIR/"

echo "==> Syncing client bundle"
rsync -az --delete "$ROOT/client/dist/client/browser/" "$HOST:$APP_DIR/public/"

echo "==> Installing dependencies and restarting"
ssh "$HOST" "set -e
  cd '$APP_DIR'
  npm ci --omit=dev --silent
  sudo chgrp -R '$SERVICE' '$APP_DIR' 2>/dev/null || true
  sudo systemctl restart '$SERVICE'"

echo "==> Health check"
sleep 5
ssh "$HOST" "curl -fsS http://127.0.0.1:$PORT/api/health" && echo
echo "Deployed: $URL"
