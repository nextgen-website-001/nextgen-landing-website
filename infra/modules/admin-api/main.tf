# Admin API: HTTP API + Cognito JWT authorizer -> one router Lambda (Node.js 22.x).
# The Lambda is zipped by Terraform straight from lambda/admin-api/src: it has
# no npm dependencies (the AWS SDK v3 ships with the runtime), so no build step.
terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.86, < 7.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = ">= 2.4, < 3.0"
    }
  }
}

data "aws_region" "current" {}

locals {
  name = "${var.project}-admin-api"
}

# ---------------------------------------------------------------- Lambda
data "archive_file" "lambda" {
  type             = "zip"
  source_dir       = var.source_dir
  output_path      = "${path.root}/.build/${local.name}.zip"
  output_file_mode = "0644" # same zip (and hash) on macOS and in CI
}

resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/${local.name}"
  retention_in_days = var.log_retention_days
}

data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

# Role name must match the deploy role's "${project}-app-*" permission boundary.
resource "aws_iam_role" "lambda" {
  name               = "${var.project}-app-admin-api"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

# Least privilege: read/write content/* and media/* in this bucket, invalidate
# this distribution, write to this function's log group. Nothing else.
data "aws_iam_policy_document" "lambda" {
  statement {
    sid       = "ContentAndMedia"
    actions   = ["s3:GetObject", "s3:PutObject"]
    resources = ["${var.bucket_arn}/content/*", "${var.bucket_arn}/media/*"]
  }
  statement {
    sid       = "InvalidateContent"
    actions   = ["cloudfront:CreateInvalidation"]
    resources = [var.distribution_arn]
  }
  statement {
    sid       = "Logs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.lambda.arn}:*"]
  }
}

resource "aws_iam_role_policy" "lambda" {
  name   = "admin-api"
  role   = aws_iam_role.lambda.id
  policy = data.aws_iam_policy_document.lambda.json
}

resource "aws_lambda_function" "api" {
  function_name    = local.name
  role             = aws_iam_role.lambda.arn
  runtime          = "nodejs22.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.lambda.output_path
  source_code_hash = data.archive_file.lambda.output_base64sha256
  memory_size      = 256
  timeout          = 10

  environment {
    variables = {
      BUCKET          = var.bucket_name
      DISTRIBUTION_ID = var.distribution_id
      ADMIN_GROUP     = var.admin_group
    }
  }

  logging_config {
    log_format = "Text" # the function writes one JSON object per line itself
    log_group  = aws_cloudwatch_log_group.lambda.name
  }

  depends_on = [aws_iam_role_policy.lambda]
}

# ---------------------------------------------------------------- HTTP API
resource "aws_apigatewayv2_api" "admin" {
  name          = local.name
  protocol_type = "HTTP"
  description   = "Admin content API"

  cors_configuration {
    allow_origins  = var.allowed_origins
    allow_methods  = ["GET", "PUT", "POST"]
    allow_headers  = ["authorization", "content-type", "if-match", "if-none-match"]
    expose_headers = ["etag", "x-content-source"]
    max_age        = 3600
  }
}

resource "aws_apigatewayv2_authorizer" "cognito" {
  api_id           = aws_apigatewayv2_api.admin.id
  name             = "cognito"
  authorizer_type  = "JWT"
  identity_sources = ["$request.header.Authorization"]
  jwt_configuration {
    issuer   = var.jwt_issuer
    audience = [var.jwt_audience]
  }
}

resource "aws_apigatewayv2_integration" "lambda" {
  api_id                 = aws_apigatewayv2_api.admin.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.api.invoke_arn
  payload_format_version = "2.0"
  timeout_milliseconds   = 10000
}

resource "aws_apigatewayv2_route" "routes" {
  for_each             = toset(["GET /content", "PUT /content", "POST /publish", "POST /upload-url"])
  api_id               = aws_apigatewayv2_api.admin.id
  route_key            = each.value
  target               = "integrations/${aws_apigatewayv2_integration.lambda.id}"
  authorization_type   = "JWT"
  authorizer_id        = aws_apigatewayv2_authorizer.cognito.id
  authorization_scopes = [var.required_scope]
}

resource "aws_cloudwatch_log_group" "api" {
  name              = "/aws/apigateway/${local.name}"
  retention_in_days = var.log_retention_days
}

resource "aws_apigatewayv2_stage" "default" {
  api_id      = aws_apigatewayv2_api.admin.id
  name        = "$default"
  auto_deploy = true

  default_route_settings {
    throttling_burst_limit = 20
    throttling_rate_limit  = 10
  }

  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.api.arn
    format = jsonencode({
      requestId   = "$context.requestId"
      ip          = "$context.identity.sourceIp"
      time        = "$context.requestTime"
      route       = "$context.routeKey"
      status      = "$context.status"
      latencyMs   = "$context.responseLatency"
      user        = "$context.authorizer.claims.sub"
      authError   = "$context.authorizer.error"
      integration = "$context.integrationErrorMessage"
    })
  }
}

resource "aws_lambda_permission" "apigw" {
  statement_id  = "AllowAdminApi"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.admin.execution_arn}/*/*"
}
