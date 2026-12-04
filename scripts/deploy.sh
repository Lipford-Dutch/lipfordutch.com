#!/usr/bin/env bash
set -euo pipefail

# Deploy the static site and Docker Compose config to ubuntu:/srv/lipfordutch.
# Assumes /srv/lipfordutch/.env on ubuntu already contains TUNNEL_TOKEN.

HOST="${DEPLOY_HOST:-ubuntu}"
DEST="${DEPLOY_DIR:-/srv/lipfordutch}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CF_ZONE_ID="${CF_ZONE_ID:-240652617c3179595c093aa7ee93dbe2}"

echo "Syncing site files to ${HOST}:${DEST}..."
ssh -o ConnectTimeout=8 "$HOST" "mkdir -p '${DEST}/site'"

# Extract in place so the bind-mounted directory inode stays intact for nginx.
tar -C "$REPO_ROOT" -cf - \
  index.html \
  apps \
  infrastructure \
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

# Purge Cloudflare edge cache if the local API token is available.
if [ -r "$HOME/.config/cloudflare/api-token" ]; then
  echo "Purging Cloudflare edge cache for lipfordutch.com..."
  curl -fsS -X POST "https://api.cloudflare.com/client/v4/zones/${CF_ZONE_ID}/purge_cache" \
    -H "Authorization: Bearer $(cat "$HOME/.config/cloudflare/api-token")" \
    -H "Content-Type: application/json" \
    --data '{"purge_everything":true}' >/dev/null && echo "Cloudflare cache purged."
fi
