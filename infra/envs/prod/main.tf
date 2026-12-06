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
  # Phase 3 adds the admin API + Cognito origins here.
  csp_connect_src = []
  csp_form_action = []
}
