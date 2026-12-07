provider "aws" {
  region = var.region
  default_tags {
    tags = { Project = var.project, Environment = "prod", ManagedBy = "terraform" }
  }
}

# CloudFront certificates must live in us-east-1.
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
  default_tags {
    tags = { Project = var.project, Environment = "prod", ManagedBy = "terraform" }
  }
}

module "static_site" {
  source = "../../modules/static-site"
  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }

  project                = var.project
  domain_name            = var.domain_name
  alternate_domain_names = var.alternate_domain_names
  hosted_zone_name       = var.hosted_zone_name
  extra_cors_origins     = var.local_dev_origins
  # The browser talks to the admin API and to Cognito's token endpoint.
  csp_connect_src = [module.admin_api.api_url, module.auth.domain_url]
  csp_form_action = []
}

locals {
  # The API's CORS list cannot read the CloudFront domain directly: the site's
  # CSP already depends on the API URL, and Terraform does not allow the cycle.
  # With a custom domain the origin is known up front; otherwise list the
  # CloudFront URL in admin_site_origins (the check below catches a mismatch).
  site_origins = distinct(concat(
    var.domain_name != "" ? concat(["https://${var.domain_name}"], [for d in var.alternate_domain_names : "https://${d}"]) : [],
    var.admin_site_origins,
  ))
}

module "auth" {
  source = "../../modules/auth"

  project       = var.project
  site_url      = module.static_site.site_url
  callback_urls = concat(["${module.static_site.site_url}/admin/"], [for o in var.local_dev_origins : "${o}/admin/"])
  logout_urls   = concat(["${module.static_site.site_url}/admin/"], [for o in var.local_dev_origins : "${o}/admin/"])
  mfa_required  = var.admin_mfa_required
}

module "admin_api" {
  source = "../../modules/admin-api"

  project          = var.project
  source_dir       = "${path.root}/../../../lambda/admin-api/src"
  bucket_name      = module.static_site.bucket_name
  bucket_arn       = module.static_site.bucket_arn
  distribution_id  = module.static_site.distribution_id
  distribution_arn = module.static_site.distribution_arn
  jwt_issuer       = module.auth.issuer
  jwt_audience     = module.auth.client_id
  required_scope   = module.auth.scope
  admin_group      = module.auth.admin_group
  allowed_origins  = concat(local.site_origins, var.local_dev_origins)
}

check "admin_cors_includes_site" {
  assert {
    condition     = contains(local.site_origins, module.static_site.site_url)
    error_message = "The admin API will reject the site (CORS): add \"${module.static_site.site_url}\" to admin_site_origins in terraform.tfvars and apply again."
  }
}

module "monitoring" {
  source = "../../modules/monitoring"

  project              = var.project
  alert_email          = var.alert_email
  monthly_budget_usd   = var.monthly_budget_usd
  lambda_function_name = module.admin_api.function_name
  api_id               = module.admin_api.api_id
}
