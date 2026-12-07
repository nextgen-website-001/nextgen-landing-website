mock_provider "aws" {}

variables {
  project              = "nextgen"
  lambda_function_name = "nextgen-admin-api"
  api_id               = "abc123"
}

run "without_email" {
  command = plan
  assert {
    condition     = length(aws_sns_topic_subscription.email) == 0 && length(aws_budgets_budget.monthly.notification) == 0
    error_message = "No email means no subscription and no budget notifications."
  }
  assert {
    condition     = length(aws_cloudwatch_metric_alarm.this) == 3
    error_message = "Three alarms expected."
  }
}

run "with_email" {
  command = plan
  variables {
    alert_email = "owner@example.com"
  }
  assert {
    condition     = length(aws_sns_topic_subscription.email) == 1 && length(aws_budgets_budget.monthly.notification) == 2
    error_message = "Email subscription and two budget notifications expected."
  }
  assert {
    condition     = aws_budgets_budget.monthly.limit_amount == "5.0"
    error_message = "Default budget is 5 USD."
  }
}
