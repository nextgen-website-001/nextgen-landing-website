output "user_pool_id" {
  value = aws_cognito_user_pool.admin.id
}

output "user_pool_arn" {
  value = aws_cognito_user_pool.admin.arn
}

output "client_id" {
  value = aws_cognito_user_pool_client.admin.id
}

output "issuer" {
  value = "https://cognito-idp.${data.aws_region.current.region}.amazonaws.com/${aws_cognito_user_pool.admin.id}"
}

# Known before apply (built from the prefix), so other modules can use it
# without depending on the domain resource.
output "domain_url" {
  value = "https://${local.domain_prefix}.auth.${data.aws_region.current.region}.amazoncognito.com"
}

output "scope" {
  value = local.scope
}

output "admin_group" {
  value = aws_cognito_user_group.admins.name
}
