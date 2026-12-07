# Offline: mocked AWS provider.
mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }
  mock_data "aws_region" {
    defaults = { region = "ap-south-1", name = "ap-south-1" }
  }
}

variables {
  project       = "nextgen"
  site_url      = "https://d123.cloudfront.net"
  callback_urls = ["https://d123.cloudfront.net/admin/", "http://localhost:3000/admin/"]
  logout_urls   = ["https://d123.cloudfront.net/admin/"]
}

run "secure_defaults" {
  command = plan

  assert {
    condition     = aws_cognito_user_pool.admin.admin_create_user_config[0].allow_admin_create_user_only
    error_message = "Self sign-up must be disabled."
  }
  assert {
    condition     = aws_cognito_user_pool.admin.mfa_configuration == "ON"
    error_message = "MFA should be required by default."
  }
  assert {
    condition     = aws_cognito_user_pool_client.admin.generate_secret == false && tolist(aws_cognito_user_pool_client.admin.allowed_oauth_flows) == tolist(["code"])
    error_message = "Public client using the authorization code flow only."
  }
  assert {
    condition     = tolist(aws_cognito_user_pool_client.admin.explicit_auth_flows) == tolist(["ALLOW_REFRESH_TOKEN_AUTH"])
    error_message = "No password-based auth flows on the app client."
  }
  assert {
    condition     = contains(aws_cognito_user_pool_client.admin.allowed_oauth_scopes, "admin-api/content")
    error_message = "Client must be allowed the admin API scope."
  }
  assert {
    condition     = output.domain_url == "https://nextgen-admin-123456789012.auth.ap-south-1.amazoncognito.com"
    error_message = "Domain URL must be computable before apply."
  }
}

run "mfa_optional" {
  command = plan
  variables { mfa_required = false }
  assert {
    condition     = aws_cognito_user_pool.admin.mfa_configuration == "OPTIONAL"
    error_message = "mfa_required = false should make MFA optional."
  }
}
