variable "project" {
  type = string
}

variable "site_url" {
  description = "Public site URL, used in the invitation email."
  type        = string
}

variable "callback_urls" {
  description = "Allowed redirect URLs after sign-in (the /admin/ page)."
  type        = list(string)
}

variable "logout_urls" {
  description = "Allowed redirect URLs after sign-out."
  type        = list(string)
}

variable "admin_group" {
  type    = string
  default = "admins"
}

variable "resource_server_id" {
  type    = string
  default = "admin-api"
}

variable "scope_name" {
  type    = string
  default = "content"
}

variable "mfa_required" {
  description = "Require an authenticator app (TOTP) for every admin sign-in."
  type        = bool
  default     = true
}

variable "deletion_protection" {
  type    = bool
  default = true
}
