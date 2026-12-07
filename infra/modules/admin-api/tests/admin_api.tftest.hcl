# Offline: mocked AWS provider; the real archive provider zips the Lambda source.
mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/nextgen-app-admin-api" }
  }
  mock_resource "aws_cloudwatch_log_group" {
    defaults = { arn = "arn:aws:logs:ap-south-1:123456789012:log-group:/aws/lambda/nextgen-admin-api" }
  }
  mock_resource "aws_lambda_function" {
    defaults = { invoke_arn = "arn:aws:apigateway:ap-south-1:lambda:path/2015-03-31/functions/arn:aws:lambda:ap-south-1:123456789012:function:nextgen-admin-api/invocations" }
  }
  mock_resource "aws_apigatewayv2_api" {
    defaults = { execution_arn = "arn:aws:execute-api:ap-south-1:123456789012:abc123", api_endpoint = "https://abc123.execute-api.ap-south-1.amazonaws.com" }
  }
}

variables {
  project          = "nextgen"
  source_dir       = "../../../lambda/admin-api/src"
  bucket_name      = "nextgen-site-123456789012"
  bucket_arn       = "arn:aws:s3:::nextgen-site-123456789012"
  distribution_id  = "E123"
  distribution_arn = "arn:aws:cloudfront::123456789012:distribution/E123"
  jwt_issuer       = "https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_x"
  jwt_audience     = "client123"
  required_scope   = "admin-api/content"
  allowed_origins  = ["https://d123.cloudfront.net", "http://localhost:3000"]
}

run "least_privilege_and_auth" {
  command = apply

  assert {
    condition     = length(aws_apigatewayv2_route.routes) == 4 && alltrue([for r in aws_apigatewayv2_route.routes : r.authorization_type == "JWT" && tolist(r.authorization_scopes) == tolist(["admin-api/content"])])
    error_message = "Every route needs the JWT authorizer and the admin scope."
  }
  assert {
    condition     = toset(data.aws_iam_policy_document.lambda.statement[0].actions) == toset(["s3:GetObject", "s3:PutObject"]) && length(data.aws_iam_policy_document.lambda.statement) == 3
    error_message = "Lambda may only get/put objects."
  }
  assert {
    condition     = toset(data.aws_iam_policy_document.lambda.statement[1].actions) == toset(["cloudfront:CreateInvalidation"]) && toset(data.aws_iam_policy_document.lambda.statement[1].resources) == toset(["arn:aws:cloudfront::123456789012:distribution/E123"])
    error_message = "Lambda may only invalidate this distribution."
  }
  assert {
    condition     = toset(data.aws_iam_policy_document.lambda.statement[0].resources) == toset(["arn:aws:s3:::nextgen-site-123456789012/content/*", "arn:aws:s3:::nextgen-site-123456789012/media/*"])
    error_message = "Lambda S3 access must be limited to content/* and media/*."
  }
  assert {
    condition     = aws_lambda_function.api.runtime == "nodejs22.x"
    error_message = "Node.js 22.x runtime required."
  }
  assert {
    condition     = aws_cloudwatch_log_group.lambda.retention_in_days == 30 && aws_cloudwatch_log_group.api.retention_in_days == 30
    error_message = "Logs kept for 30 days."
  }
  assert {
    condition     = toset(aws_apigatewayv2_api.admin.cors_configuration[0].allow_origins) == toset(["https://d123.cloudfront.net", "http://localhost:3000"])
    error_message = "CORS must allow only the configured origins."
  }
}

run "rejects_bad_origin" {
  command = plan
  variables { allowed_origins = ["https://d123.cloudfront.net/"] }
  expect_failures = [var.allowed_origins]
}
