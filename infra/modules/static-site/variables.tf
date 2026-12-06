variable "project" {
  description = "Name prefix for resources."
  type        = string
}

variable "domain_name" {
  description = "Custom domain (e.g. www.example.com). Empty = use the default *.cloudfront.net domain."
  type        = string
  default     = ""
}

variable "alternate_domain_names" {
  description = "Extra aliases on the same certificate (e.g. the apex domain)."
  type        = list(string)
  default     = []
}

variable "hosted_zone_name" {
  description = "Route 53 public hosted zone. Defaults to domain_name."
  type        = string
  default     = ""
}

variable "price_class" {
  description = "PriceClass_200 includes India edge locations at lower cost than PriceClass_All."
  type        = string
  default     = "PriceClass_200"
}

variable "noncurrent_version_days" {
  type    = number
  default = 90
}

variable "csp_connect_src" {
  description = "Extra origins for CSP connect-src (admin API, Cognito domain)."
  type        = list(string)
  default     = []
}

variable "csp_form_action" {
  description = "Extra origins for CSP form-action (Cognito hosted UI)."
  type        = list(string)
  default     = []
}

variable "extra_cors_origins" {
  description = "Extra origins allowed to POST uploads to the bucket (e.g. http://localhost:3000)."
  type        = list(string)
  default     = []
}
