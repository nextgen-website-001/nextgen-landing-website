variable "project" {
  description = "Name prefix for all resources."
  type        = string
  default     = "nextgen"
}

variable "region" {
  type    = string
  default = "ap-south-1"
}

variable "github_owner" {
  description = "GitHub user or organisation that owns the repo."
  type        = string
  default     = "nextgen-website-001"
}

variable "github_repo" {
  type    = string
  default = "nextgen-landing-website"
}

variable "create_oidc_provider" {
  description = "Set false if this AWS account already has the GitHub OIDC provider (only one is allowed per account)."
  type        = bool
  default     = true
}
