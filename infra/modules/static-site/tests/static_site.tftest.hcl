# Offline tests (no AWS credentials needed): terraform init && terraform test
mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  mock_resource "aws_s3_bucket" {
    defaults = { bucket_regional_domain_name = "nextgen-site-123456789012.s3.ap-south-1.amazonaws.com", arn = "arn:aws:s3:::nextgen-site-123456789012" }
  }
  mock_resource "aws_cloudfront_function" {
    defaults = { arn = "arn:aws:cloudfront::123456789012:function/nextgen-index-rewrite" }
  }
  mock_resource "aws_acm_certificate_validation" {
    defaults = { certificate_arn = "arn:aws:acm:us-east-1:123456789012:certificate/abc" }
  }
  mock_resource "aws_cloudfront_distribution" {
    defaults = { domain_name = "d111111abcdef8.cloudfront.net", arn = "arn:aws:cloudfront::123456789012:distribution/E1", hosted_zone_id = "Z2FDTNDATAQYW2" }
  }
}

mock_provider "aws" {
  alias = "us_east_1"
  mock_resource "aws_acm_certificate_validation" {
    defaults = { certificate_arn = "arn:aws:acm:us-east-1:123456789012:certificate/abc" }
  }
  mock_resource "aws_acm_certificate" {
    defaults = {
      arn                       = "arn:aws:acm:us-east-1:123456789012:certificate/abc"
      domain_validation_options = [{ domain_name = "www.example.com", resource_record_name = "_x.www.example.com.", resource_record_type = "CNAME", resource_record_value = "_y.acm-validations.aws." }]
    }
  }
}

run "default_cloudfront_domain" {
  command = apply
  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }
  variables {
    project = "nextgen"
  }

  assert {
    condition     = aws_s3_bucket.site.bucket == "nextgen-site-123456789012"
    error_message = "Bucket name should include the account id."
  }
  assert {
    condition     = output.site_url == "https://d111111abcdef8.cloudfront.net"
    error_message = "Without a domain the site URL is the CloudFront domain."
  }
  assert {
    condition     = length(aws_acm_certificate.site) == 0 && length(aws_route53_record.alias) == 0
    error_message = "No certificate or DNS records without a domain."
  }
  assert {
    condition     = aws_cloudfront_distribution.site.http_version == "http2and3" && aws_cloudfront_distribution.site.default_root_object == "index.html"
    error_message = "HTTP/2+3 and index.html root object required."
  }
  assert {
    condition     = aws_cloudfront_cache_policy.content.max_ttl == 60 && aws_cloudfront_cache_policy.html.max_ttl == 300 && aws_cloudfront_cache_policy.assets.default_ttl == 86400
    error_message = "TTLs must be 60s content / 5m HTML / 1d assets."
  }
  assert {
    condition     = one([for r in aws_s3_bucket_lifecycle_configuration.site.rule : r.noncurrent_version_expiration[0].noncurrent_days]) == 90
    error_message = "Noncurrent versions must expire after 90 days."
  }
  assert {
    condition     = aws_s3_bucket_versioning.site.versioning_configuration[0].status == "Enabled"
    error_message = "Versioning must be on."
  }
  assert {
    condition     = strcontains(aws_cloudfront_response_headers_policy.security.security_headers_config[0].content_security_policy[0].content_security_policy, "frame-src https://www.youtube-nocookie.com")
    error_message = "CSP must allow youtube-nocookie frames."
  }
  assert {
    condition     = strcontains(aws_cloudfront_response_headers_policy.security.security_headers_config[0].content_security_policy[0].content_security_policy, "https://nextgen-site-123456789012.s3.ap-south-1.amazonaws.com")
    error_message = "CSP connect-src must allow presigned POST uploads to the bucket."
  }
}

run "custom_domain" {
  command = apply
  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }
  variables {
    project     = "nextgen"
    domain_name = "www.example.com"
  }

  assert {
    condition     = output.site_url == "https://www.example.com"
    error_message = "Site URL should use the custom domain."
  }
  assert {
    condition     = length(aws_acm_certificate.site) == 1 && length(aws_route53_record.alias) == 2
    error_message = "Expect a certificate plus A and AAAA alias records."
  }
  assert {
    condition     = contains(aws_cloudfront_distribution.site.aliases, "www.example.com")
    error_message = "Distribution must carry the alias."
  }
}
