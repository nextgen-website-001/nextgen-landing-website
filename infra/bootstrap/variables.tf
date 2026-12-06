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

variable "github_owner_id" {
  description = "Numeric GitHub owner ID. Set (with github_repo_id) when the repo uses immutable OIDC subjects: gh api repos/OWNER/REPO/actions/oidc/customization/sub"
  type        = string
  default     = "365647496"
}

variable "github_repo_id" {
  description = "Numeric GitHub repository ID (see github_owner_id)."
  type        = string
  default     = "1485981311"
}
