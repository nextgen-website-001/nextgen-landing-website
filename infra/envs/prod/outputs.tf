output "site_bucket" {
  value = module.static_site.bucket_name
}

output "distribution_id" {
  value = module.static_site.distribution_id
}

output "cloudfront_domain" {
  value = module.static_site.cloudfront_domain
}

output "site_url" {
  value = module.static_site.site_url
}

output "admin_api_url" {
  value = module.admin_api.api_url
}

output "cognito_domain" {
  value = module.auth.domain_url
}

output "cognito_client_id" {
  value = module.auth.client_id
}

output "cognito_user_pool_id" {
  value = module.auth.user_pool_id
}

output "admin_scope" {
  value = module.auth.scope
}

output "admin_group" {
  value = module.auth.admin_group
}
