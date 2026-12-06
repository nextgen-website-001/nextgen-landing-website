#!/usr/bin/env bash
# One-time seed: uploads seed/content.json to s3://<bucket>/content/content.json
# ONLY if that object does not exist yet. Safe to run repeatedly; it never
# overwrites content managed from the admin panel.
#
# Usage: scripts/seed-content.sh <bucket-name> [distribution-id]
set -euo pipefail

BUCKET="${1:?usage: $0 <bucket-name> [distribution-id]}"
DIST_ID="${2:-}"
KEY="content/content.json"
SRC="$(cd "$(dirname "$0")/.." && pwd)/seed/content.json"

if aws s3api head-object --bucket "$BUCKET" --key "$KEY" >/dev/null 2>&1; then
  echo "s3://$BUCKET/$KEY already exists - not touching it."
  exit 0
fi

# Validate JSON and drop the "_demo" marker (the API rejects unknown fields).
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
jq --arg now "$(date -u +%Y-%m-%dT%H:%M:%S.000Z)" 'del(._demo) | .updatedAt = $now' "$SRC" > "$TMP"

aws s3api put-object \
  --bucket "$BUCKET" --key "$KEY" --body "$TMP" \
  --content-type "application/json; charset=utf-8" \
  --cache-control "public, max-age=60" >/dev/null
echo "Seeded s3://$BUCKET/$KEY from seed/content.json"

if [[ -n "$DIST_ID" ]]; then
  aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/$KEY" >/dev/null
  echo "Invalidated /$KEY"
fi
