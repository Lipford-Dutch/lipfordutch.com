#!/usr/bin/env bash
set -euo pipefail

# Deploy the static site and Docker Compose config to ubuntu:/srv/lipfordutch.
# Assumes /srv/lipfordutch/.env on ubuntu already contains TUNNEL_TOKEN.

HOST="${DEPLOY_HOST:-ubuntu}"
DEST="${DEPLOY_DIR:-/srv/lipfordutch}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "Syncing site files to ${HOST}:${DEST}..."
ssh -o ConnectTimeout=8 "$HOST" "mkdir -p '${DEST}/site'"

# Extract in place so the bind-mounted directory inode stays intact for nginx.
tar -C "$REPO_ROOT" -cf - \
  index.html \
  design-system \
  techat \
  datum \
  cairn \
  onq \
  rapport \
  penciled \
  css \
  js \
  assets \
  | ssh -o ConnectTimeout=8 "$HOST" "find '${DEST}/site' -mindepth 1 -delete && tar -C '${DEST}/site' -xf -"

scp -q -o ConnectTimeout=8 \
  "${REPO_ROOT}/deploy/compose.yml" \
  "${REPO_ROOT}/deploy/nginx.conf" \
  "${REPO_ROOT}/deploy/cairn-docs-build.sh" \
  "${HOST}:${DEST}/"

echo "Starting containers on ${HOST}..."
ssh -o ConnectTimeout=8 "$HOST" "cd '${DEST}' && chmod +x cairn-docs-build.sh && docker compose up -d && docker compose exec -T web nginx -s reload >/dev/null 2>&1 || true && docker compose ps"
