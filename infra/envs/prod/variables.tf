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
