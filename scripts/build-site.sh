#!/usr/bin/env bash
# Builds the deployable copy of site/ into ./dist:
#  - drops dev-only files (palette page, local content/, media/)
#  - replaces __SITE_URL__ with the real site URL (canonical, OG, sitemap, robots)
# Usage: scripts/build-site.sh https://dxxxx.cloudfront.net
set -euo pipefail
SITE_URL="${1:?usage: $0 <site-url>}"
SITE_URL="${SITE_URL%/}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
rm -rf "$ROOT/dist"
rsync -a --exclude '_palette.html' --exclude 'content/' --exclude 'media/' --exclude '.DS_Store' "$ROOT/site/" "$ROOT/dist/"
grep -rl '__SITE_URL__' "$ROOT/dist" | while read -r f; do
  sed -i.bak "s|__SITE_URL__|${SITE_URL}|g" "$f" && rm -f "$f.bak"
done
echo "Built dist/ for $SITE_URL"
