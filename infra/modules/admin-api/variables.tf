variable "project" {
  type = string
}

variable "source_dir" {
  description = "Folder with the Lambda source (index.mjs + modules)."
  type        = string
}

variable "bucket_name" {
  type = string
}

variable "bucket_arn" {
  type = string
}

variable "distribution_id" {
  type = string
}

variable "distribution_arn" {
  type = string
}

variable "jwt_issuer" {
  type = string
}

variable "jwt_audience" {
  description = "Cognito app client ID."
  type        = string
}

variable "required_scope" {
  type = string
}

variable "admin_group" {
  type    = string
  default = "admins"
}

variable "allowed_origins" {
  description = "Browser origins allowed to call the API (CORS)."
  type        = list(string)
  validation {
    condition     = length(var.allowed_origins) > 0 && alltrue([for o in var.allowed_origins : can(regex("^https?://[^/]+$", o))])
    error_message = "allowed_origins must be non-empty and each entry an origin like https://example.com (no path or trailing slash)."
  }
}

variable "log_retention_days" {
  type    = number
  default = 30
}
