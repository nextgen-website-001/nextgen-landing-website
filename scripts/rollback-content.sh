#!/usr/bin/env bash
# Roll the live site content back to an earlier published version.
# Every publish creates a new S3 version of content/content.json; old versions
# are kept for 90 days.
#
#   scripts/rollback-content.sh                 list recent versions (newest first)
#   scripts/rollback-content.sh <version-id>    restore that version (asks first)
#   scripts/rollback-content.sh <version-id> --yes
#
# Restoring copies the old version over content/content.json AND content/draft.json
# (so the admin panel shows it and the next Publish does not bring the bad content
# back), then clears the CloudFront cache for content.json. Nothing is deleted:
# the replaced versions stay in the history and can be restored the same way.
# Needs AWS credentials (e.g. AWS_PROFILE=nextgen).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TF="terraform -chdir=$ROOT/infra/envs/prod"
BUCKET="${BUCKET:-$($TF output -raw site_bucket)}"
DIST_ID="${DIST_ID:-$($TF output -raw distribution_id)}"
LIVE=content/content.json
DRAFT=content/draft.json

if [[ $# -eq 0 ]]; then
  echo "Published versions of $LIVE (newest first; times in UTC):"
  aws s3api list-object-versions --bucket "$BUCKET" --prefix "$LIVE" --max-items 25 \
    --query "Versions[?Key=='$LIVE'].[IsLatest,LastModified,Size,VersionId]" --output text |
    awk '{ printf "  %-8s %s  %7s bytes  %s\n", ($1=="True" ? "LIVE" : ""), $2, $3, $4 }'
  echo
  echo "Restore one with: $0 <version-id>"
  exit 0
fi

VERSION="$1"
TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT
aws s3api get-object --bucket "$BUCKET" --key "$LIVE" --version-id "$VERSION" "$TMP" >/dev/null
node -e 'const c=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log(`Version ${process.argv[2]}: published ${c.updatedAt || "(unknown)"}, brand "${c.site?.brandName}", ${c.faq?.length ?? 0} FAQs, ${c.videos?.length ?? 0} videos`)' "$TMP" "$VERSION"

if [[ "${2:-}" != "--yes" ]]; then
  read -r -p "Make this the live content and the admin draft? Unsaved admin edits will be replaced. [y/N] " answer
  [[ "$answer" =~ ^[Yy]$ ]] || { echo "Cancelled."; exit 1; }
fi

copy() { # key cache-control
  aws s3api copy-object --bucket "$BUCKET" --key "$1" \
    --copy-source "$BUCKET/$LIVE?versionId=$VERSION" \
    --metadata-directive REPLACE --content-type "application/json; charset=utf-8" \
    --cache-control "$2" --query 'VersionId' --output text
}
echo "Live version now: $(copy "$LIVE" 'public, max-age=60')"
copy "$DRAFT" 'no-store' >/dev/null
aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/$LIVE" --query 'Invalidation.Id' --output text >/dev/null
echo "Restored. The site shows it within a minute; reload the admin panel to see it there."
