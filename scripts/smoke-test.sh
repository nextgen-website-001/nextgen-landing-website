#!/usr/bin/env bash
# Post-deploy smoke test against the live site and admin API (no credentials needed).
# Usage: scripts/smoke-test.sh <site-url> [api-url] [bucket-name]
# Exits non-zero if any check fails. Runs at the end of the site workflow.
set -uo pipefail
SITE="${1:?usage: $0 <site-url> [api-url] [bucket-name]}"; SITE="${SITE%/}"
API="${2:-}"; API="${API%/}"
BUCKET="${3:-}"
HOST="${SITE#https://}"
fails=0

pass() { printf '  ok    %s\n' "$1"; }
fail() { printf '  FAIL  %s\n' "$1"; fails=$((fails + 1)); }
check() { if [[ "$2" == "$3" ]]; then pass "$1"; else fail "$1 (expected '$3', got '$2')"; fi; }
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
header() { curl -s -D - -o /dev/null "${@:2}" | tr -d '\r' | grep -i "^$1:" | head -1 | cut -d' ' -f2-; }

echo "Site: $SITE"
check "HTTP redirects to HTTPS" "$(status "http://$HOST/")" "301"
check "home page" "$(status "$SITE/")" "200"
check "videos page (clean URL)" "$(status "$SITE/videos")" "200"
check "privacy page" "$(status "$SITE/privacy.html")" "200"
check "unknown page is a 404" "$(status "$SITE/no-such-page-$RANDOM")" "404"
check "/admin redirects to /admin/" "$(status "$SITE/admin")" "301"
check "admin page" "$(status "$SITE/admin/")" "200"
if curl -s "$SITE/admin/" | grep -q 'name="robots" content="noindex'; then pass "admin page is noindex"; else fail "admin page is noindex"; fi
if curl -s "$SITE/robots.txt" | grep -q 'Disallow: /admin/'; then pass "robots.txt disallows /admin/"; else fail "robots.txt disallows /admin/"; fi

H="$(curl -s -D - -o /dev/null "$SITE/" | tr -d '\r')"
for h in strict-transport-security content-security-policy x-content-type-options x-frame-options referrer-policy permissions-policy; do
  if grep -qi "^$h:" <<<"$H"; then pass "header $h"; else fail "header $h"; fi
done
grep -qi "^content-security-policy:.*frame-ancestors 'none'" <<<"$H" && pass "CSP blocks framing" || fail "CSP blocks framing"

C="$(curl -s "$SITE/content/content.json")"
if node -e 'const c=JSON.parse(process.argv[1]); if(!c.site||!c.updatedAt) process.exit(1)' "$C" 2>/dev/null; then pass "content.json is valid JSON with updatedAt"; else fail "content.json is valid JSON with updatedAt"; fi
check "draft.json is not public" "$(status "$SITE/content/draft.json")" "404"
grep -q "apiUrl: \"https://" <(curl -s "$SITE/js/config.js") && pass "config.js has the admin API URL" || fail "config.js has the admin API URL"

if [[ -n "$BUCKET" ]]; then
  check "S3 bucket is not public" "$(status "https://$BUCKET.s3.amazonaws.com/index.html")" "403"
fi

if [[ -n "$API" ]]; then
  echo "API: $API"
  check "API rejects requests without a token" "$(status "$API/content")" "401"
  check "API rejects a forged token" "$(status -H 'Authorization: Bearer eyJhbGciOiJSUzI1NiJ9.e30.x' "$API/content")" "401"
  check "API rejects unknown routes" "$(status -X DELETE "$API/content")" "404"
  check "CORS allows the site" "$(header access-control-allow-origin -X OPTIONS -H "Origin: $SITE" -H 'Access-Control-Request-Method: PUT' "$API/content")" "$SITE"
  check "CORS refuses other origins" "$(header access-control-allow-origin -X OPTIONS -H 'Origin: https://evil.example' -H 'Access-Control-Request-Method: PUT' "$API/content")" ""
fi

if (( fails )); then echo "$fails check(s) failed"; exit 1; fi
echo "All checks passed"
