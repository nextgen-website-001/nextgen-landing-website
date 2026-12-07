#!/usr/bin/env bash
# Local admin development against the real AWS backend.
# Builds dist/ with the Terraform outputs for http://localhost:3000 and serves it.
# Needs AWS credentials that can read the Terraform state.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TF="terraform -chdir=$ROOT/infra/envs/prod"
export API_URL="$($TF output -raw admin_api_url)"
export COGNITO_DOMAIN="$($TF output -raw cognito_domain)"
export COGNITO_CLIENT_ID="$($TF output -raw cognito_client_id)"
export ADMIN_SCOPE="$($TF output -raw admin_scope)"
"$ROOT/scripts/build-site.sh" http://localhost:3000
mkdir -p "$ROOT/dist/content"
cp "$ROOT/seed/content.json" "$ROOT/dist/content/content.json"
exec npx -y serve "$ROOT/dist" -l 3000
