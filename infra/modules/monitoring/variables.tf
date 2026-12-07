variable "project" {
  type = string
}

variable "alert_email" {
  description = "Where alerts go. Kept out of the repo: pass it as TF_VAR_alert_email (GitHub secret ALERT_EMAIL in CI)."
  type        = string
  default     = ""
  sensitive   = true
}

variable "monthly_budget_usd" {
  type    = number
  default = 5
}

variable "lambda_function_name" {
  type = string
}

variable "api_id" {
  type = string
}
