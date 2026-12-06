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
