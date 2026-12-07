#!/usr/bin/env bash
# Creates an admin user and adds them to the "admins" group.
# Cognito emails a temporary password; on first sign-in at /admin/ the user sets
# a new password and links an authenticator app (MFA).
#
# Usage: scripts/create-admin.sh you@example.com
# Needs AWS credentials for the account (e.g. AWS_PROFILE=nextgen).
set -euo pipefail
EMAIL="${1:?usage: $0 <email>}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TF="terraform -chdir=$ROOT/infra/envs/prod"
POOL="$($TF output -raw cognito_user_pool_id)"
GROUP="$($TF output -raw admin_group)"
REGION="${AWS_REGION:-ap-south-1}"

aws cognito-idp admin-create-user --region "$REGION" \
  --user-pool-id "$POOL" --username "$EMAIL" \
  --user-attributes Name=email,Value="$EMAIL" Name=email_verified,Value=true \
  --desired-delivery-mediums EMAIL >/dev/null
aws cognito-idp admin-add-user-to-group --region "$REGION" \
  --user-pool-id "$POOL" --username "$EMAIL" --group-name "$GROUP"

echo "Created $EMAIL in group '$GROUP'. A temporary password is on its way by email."
echo "Sign in at: $($TF output -raw site_url)/admin/"
