output "api_url" {
  value = aws_apigatewayv2_api.admin.api_endpoint
}

output "function_name" {
  value = aws_lambda_function.api.function_name
}

output "api_id" {
  value = aws_apigatewayv2_api.admin.id
}
