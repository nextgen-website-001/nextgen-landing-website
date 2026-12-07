terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.86, < 7.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = ">= 2.4, < 3.0"
    }
  }

  # Partial config: values come from backend.hcl (see backend.hcl.example).
  # use_lockfile = true gives native S3 state locking (no DynamoDB table).
  backend "s3" {}
}
