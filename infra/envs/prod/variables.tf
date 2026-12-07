variable "project" {
  type    = string
  default = "nextgen"
}

variable "region" {
  type    = string
  default = "ap-south-1"
}

variable "domain_name" {
  description = "Optional custom domain. Leave empty to use the CloudFront domain."
  type        = string
  default     = ""
}

variable "alternate_domain_names" {
  type    = list(string)
  default = []
}

variable "hosted_zone_name" {
  type    = string
  default = ""
}

variable "local_dev_origins" {
  description = "Origins allowed for local admin development (CORS)."
  type        = list(string)
  default     = ["http://localhost:3000"]
}

variable "admin_site_origins" {
  description = "Site origins allowed to call the admin API, e.g. the CloudFront URL when no custom domain is set."
  type        = list(string)
  default     = []
}

variable "admin_mfa_required" {
  description = "Require an authenticator app (TOTP) for admin sign-in."
  type        = bool
  default     = true
}

variable "alert_email" {
  description = "Email for budget and error alerts. Not stored in the repo: set TF_VAR_alert_email locally; CI reads the ALERT_EMAIL secret."
  type        = string
  default     = ""
  sensitive   = true
}

variable "monthly_budget_usd" {
  description = "Monthly AWS budget; you are emailed at 80% of actual and 100% of forecast spend."
  type        = number
  default     = 5
}
