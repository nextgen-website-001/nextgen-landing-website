# Admin sign-in: Cognito user pool with managed login (Hosted UI v2),
# Authorization Code + PKCE, self sign-up disabled, TOTP MFA.
terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.86, < 7.0"
    }
  }
}

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

locals {
  domain_prefix = "${var.project}-admin-${data.aws_caller_identity.current.account_id}"
  scope         = "${var.resource_server_id}/${var.scope_name}"
}

resource "aws_cognito_user_pool" "admin" {
  name                = "${var.project}-admin"
  user_pool_tier      = "ESSENTIALS" # managed login v2; free up to 10,000 MAU
  deletion_protection = var.deletion_protection ? "ACTIVE" : "INACTIVE"

  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]

  # Only an administrator (you, via the CLI) can create users.
  admin_create_user_config {
    allow_admin_create_user_only = true
    invite_message_template {
      email_subject = "Your ${var.project} admin account"
      email_message = "Your admin username is {username} and your temporary password is {####}. Sign in at ${var.site_url}/admin/ and you will be asked to set a new password and an authenticator app."
      sms_message   = "Your username is {username} and temporary password is {####}."
    }
  }

  password_policy {
    minimum_length                   = 12
    require_lowercase                = true
    require_uppercase                = true
    require_numbers                  = true
    require_symbols                  = false
    temporary_password_validity_days = 3
  }

  mfa_configuration = var.mfa_required ? "ON" : "OPTIONAL"
  software_token_mfa_configuration { enabled = true }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  email_configuration { email_sending_account = "COGNITO_DEFAULT" }
}

resource "aws_cognito_user_group" "admins" {
  name         = var.admin_group
  user_pool_id = aws_cognito_user_pool.admin.id
  description  = "Can edit and publish site content"
}

# Custom scope required by every admin API route.
resource "aws_cognito_resource_server" "api" {
  identifier   = var.resource_server_id
  name         = "${var.project}-admin-api"
  user_pool_id = aws_cognito_user_pool.admin.id
  scope {
    scope_name        = var.scope_name
    scope_description = "Read, save and publish site content; upload images"
  }
}

# Public SPA client: no secret, code flow only (PKCE is enforced by the client;
# Cognito requires code_verifier whenever a code_challenge was sent).
resource "aws_cognito_user_pool_client" "admin" {
  name         = "${var.project}-admin-web"
  user_pool_id = aws_cognito_user_pool.admin.id

  generate_secret                      = false
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code"]
  allowed_oauth_scopes                 = ["openid", "email", local.scope]
  supported_identity_providers         = ["COGNITO"]
  callback_urls                        = var.callback_urls
  logout_urls                          = var.logout_urls
  explicit_auth_flows                  = ["ALLOW_REFRESH_TOKEN_AUTH"]

  prevent_user_existence_errors = "ENABLED"
  enable_token_revocation       = true

  access_token_validity  = 60
  id_token_validity      = 60
  refresh_token_validity = 12
  token_validity_units {
    access_token  = "minutes"
    id_token      = "minutes"
    refresh_token = "hours"
  }

  depends_on = [aws_cognito_resource_server.api]
}

resource "aws_cognito_user_pool_domain" "admin" {
  domain                = local.domain_prefix
  user_pool_id          = aws_cognito_user_pool.admin.id
  managed_login_version = 2
}

resource "aws_cognito_managed_login_branding" "admin" {
  user_pool_id                = aws_cognito_user_pool.admin.id
  client_id                   = aws_cognito_user_pool_client.admin.id
  use_cognito_provided_values = true
}
