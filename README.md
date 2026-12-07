# NextGen Institute website

Public landing page for the NextGen Institute DevOps program, plus a private admin panel for editing it without touching code. Everything runs serverless on AWS, is defined in Terraform and is deployed by GitHub Actions.

- Site: https://d19zhowqazzs1k.cloudfront.net
- Admin: https://d19zhowqazzs1k.cloudfront.net/admin/

## Contents
1. [Architecture](#architecture)
2. [Repository layout](#repository-layout)
3. [Local development](#local-development)
4. [First-time setup (new AWS account)](#first-time-setup-new-aws-account)
5. [Creating an admin user](#creating-an-admin-user)
6. [Using the admin panel](#using-the-admin-panel)
7. [Deploying changes](#deploying-changes)
8. [Rolling back content](#rolling-back-content)
9. [Monitoring and alerts](#monitoring-and-alerts)
10. [End-to-end test checklist](#end-to-end-test-checklist)
11. [Security](#security)
12. [Cost estimate](#cost-estimate)
13. [Troubleshooting](#troubleshooting)

## Architecture

```
                         ┌──────────────────────────── CloudFront (HTTPS, HTTP/2+3, security headers) ───┐
 Visitors ──────────────▶│  /            HTML (5 min)        /content/*  content.json (60 s)             │
 Admin (browser) ───────▶│  /admin/      admin UI (5 min)    /css /js /img /media  (1 day)               │
                         └──────────────────────────────┬────────────────────────────────────────────────┘
                                                        │ Origin Access Control (bucket is private)
                                                        ▼
                                  S3 bucket (versioned): site files, content/content.json,
                                                         content/draft.json, media/*
                                                        ▲            ▲
                         presigned POST (images, ≤2 MB) │            │ get/put content/*, media/*
 Admin (browser) ───────────────────────────────────────┘            │
     │  1. sign in: Cognito managed login (code + PKCE, MFA)         │
     │  2. Bearer access token                                       │
     ▼                                                               │
 API Gateway HTTP API ── JWT authorizer (Cognito, scope admin-api/content) ──▶ Lambda (Node.js 22.x)
                                                                                 └─▶ CloudFront invalidation
```

- **All site content** lives in one file, `content/content.json`. The public pages fetch it and render every section from it. The HTML has no content of its own beyond static headings.
- **Lambda never serves HTML.** It only reads and writes JSON and hands out upload URLs.
- **Drafts** live in `content/draft.json`. The admin API can read it, but CloudFront is denied access to it in the bucket policy, so visitors can never see an unpublished draft.
- **S3 versioning** keeps every published version for 90 days, which is what makes [rollback](#rolling-back-content) possible.

## Repository layout

```
site/                     public site + admin UI (plain HTML/CSS/JS modules, no build step)
  index.html videos.html privacy.html 404.html
  css/styles.css          design system; all colours/spacing in the :root block
  js/                     main.js (landing page), videos.js, ui.js, content.js, config.js (generated at deploy)
  admin/                  admin panel (noindex): auth.js (PKCE), api.js, forms.js, sections.js, image.js, app.js
seed/content.json         demo content, uploaded once on the first deploy
lambda/admin-api/         admin API Lambda: src/ (no npm dependencies) + test/ (node --test)
infra/
  bootstrap/              one-time, local state: Terraform state bucket, GitHub OIDC provider, plan + deploy roles
  modules/static-site/    S3 + CloudFront (OAC, cache policies, security headers/CSP, 404, optional custom domain)
  modules/auth/           Cognito user pool, managed login, app client, admin scope and group
  modules/admin-api/      HTTP API, JWT authorizer, Lambda, IAM role, log groups
  modules/monitoring/     SNS alert topic, CloudWatch alarms, monthly budget
  envs/prod/              the live stack (S3 backend with use_lockfile = true)
scripts/                  build-site, seed-content, create-admin, rollback-content, smoke-test, dev-admin
tests/e2e/                Playwright end-to-end checks (public site + admin UI)
.github/workflows/        site.yml (deploy site), infra.yml (plan/apply Terraform)
```

## Local development

Requirements: Node.js 22, Terraform ≥ 1.10, AWS CLI.

```bash
npm run dev          # public site on http://localhost:3000 (copies seed/content.json into site/content/)
npm run dev:admin    # admin panel on http://localhost:3000/admin/ against the real AWS backend (needs AWS credentials)
npm test             # Lambda unit tests
npm install && npx playwright install chromium
npm run test:e2e     # end-to-end checks against BASE_URL (default http://localhost:3000)
```

Content notes:
- Wrap 1–2 words of `hero.headline` in `*asterisks*` to show them as gradient text.
- A video ID that is empty, invalid or `REPLACE_ME` shows a "Video coming soon" placeholder.
- A countdown only appears while `batch.startDate` is in the future. The seat cap only appears if `batch.seatsTotal` is set. Every stat can be hidden on its own.

## First-time setup (new AWS account)

1. **Bootstrap** (once, from your laptop, region ap-south-1):
   ```bash
   cd infra/bootstrap
   terraform init && terraform apply \
     -var github_owner=<owner> -var github_repo=<repo> \
     -var github_owner_id=<owner numeric id> -var github_repo_id=<repo numeric id>
   terraform output -raw backend_hcl > ../envs/prod/backend.hcl
   ```
   This creates the state bucket, the GitHub OIDC provider and two roles: `plan` (read-only, for pull requests) and `deploy` (scoped write, for `main` and the `production` environment). The numeric IDs are needed for repos that use immutable OIDC subjects (`gh api repos/<owner>/<repo> -q .id`). If the account already has a GitHub OIDC provider, add `-var create_oidc_provider=false`. Keep `infra/bootstrap/terraform.tfstate` safe; it is git-ignored.

2. **First apply of the live stack:**
   ```bash
   cd infra/envs/prod
   export TF_VAR_alert_email=you@example.com   # budget + error alerts
   terraform init -backend-config=backend.hcl
   terraform apply
   ```
   Without a custom domain, copy the `site_url` output into `admin_site_origins` in `terraform.tfvars`, then apply again. The admin API needs it for CORS; [why](#troubleshooting).

3. **GitHub** → Settings → Secrets and variables → Actions:
   | Kind | Name | Value |
   |---|---|---|
   | Variable | `AWS_PLAN_ROLE_ARN` | `terraform -chdir=infra/bootstrap output -raw plan_role_arn` |
   | Variable | `AWS_DEPLOY_ROLE_ARN` | `terraform -chdir=infra/bootstrap output -raw deploy_role_arn` |
   | Variable | `TF_STATE_BUCKET` | `terraform -chdir=infra/bootstrap output -raw state_bucket` |
   | Secret | `ALERT_EMAIL` | the alert email (a secret so it never appears in this public repo's logs) |

   Create an environment named **production** (Settings → Environments). Add yourself as a required reviewer so every infra apply needs a click.

4. **Deploy the site:** push to `main` or run the `site` workflow. The first run uploads `seed/content.json` as the live content.
5. **Create your admin user** ([below](#creating-an-admin-user)).
6. **Confirm the alert email:** AWS sends a "Subscription Confirmation" email; click the link.

## Creating an admin user

There is no public sign-up. Admins are created from the command line:

```bash
AWS_PROFILE=<profile> scripts/create-admin.sh someone@example.com
```

Cognito emails a temporary password, valid for 3 days. On first sign-in at `/admin/` the user sets a new password (12+ characters, upper and lower case, a number) and scans a QR code with an authenticator app. MFA is required; set `admin_mfa_required = false` in `terraform.tfvars` to make it optional.

Other tasks:
```bash
POOL=$(terraform -chdir=infra/envs/prod output -raw cognito_user_pool_id)
# resend an expired invitation
aws cognito-idp admin-create-user --user-pool-id $POOL --username someone@example.com --message-action RESEND
# reset a forgotten password or a lost authenticator: delete and recreate the user
aws cognito-idp admin-delete-user --user-pool-id $POOL --username someone@example.com
# remove admin rights but keep the account
aws cognito-idp admin-remove-user-from-group --user-pool-id $POOL --username someone@example.com --group-name admins
```

## Using the admin panel

1. Edit any section. The status pill shows **Unsaved changes**.
2. **Save draft** (or Ctrl/Cmd+S) stores `content/draft.json`. The live site is unchanged; the status shows **Draft saved, not published**.
3. **Preview** saves and opens `/?preview=1` in a new tab, which shows the draft with a "Preview" label. Preview only works with your signed-in session; anyone else sees the published site.
4. **Publish** copies the draft live, stamps `updatedAt` and clears the CloudFront cache. Visitors see it within a minute.

Details:
- **Lists:** add, edit, hide/show, delete (with confirmation) and reorder, by dragging the handle or focusing it and pressing ↑/↓.
- **Images:** resized to 1600 px and converted to WebP in the browser, then uploaded straight to S3 (JPEG/PNG/WebP, max 2 MB, enforced by S3).
- **YouTube fields:** accept any link format (watch, youtu.be, shorts, embed) and keep only the video ID.
- **Concurrent edits:** if the draft was saved from another tab or by another admin since you loaded it, saving is refused with an explanation instead of overwriting their work.
- **Expired session:** you are asked to sign in again, and your unsaved edits are restored afterwards.

## Deploying changes

| What changed | How it ships |
|---|---|
| `site/**` (pages, CSS, JS, admin UI) | Push to `main`. The `site` workflow builds, syncs to S3, invalidates CloudFront and runs the smoke test. |
| Site content | The admin panel. Deploys never upload, overwrite or delete `content/*` or `media/*`. |
| `infra/**` or `lambda/**` | Open a PR: the `infra` workflow runs fmt, module tests, Lambda tests and a plan. After merging, run **Actions → infra → Run workflow → apply** (gated by the `production` environment). Terraform zips the Lambda itself, so there is no separate Lambda pipeline. |

`js/config.js` (API URL, Cognito domain and client ID) is generated from Terraform outputs by `scripts/build-site.sh` on every site deploy.

Caching:
| Path | CloudFront | Browser |
|---|---|---|
| HTML, `/admin/*` | 5 min | 5 min |
| `/content/*` | 60 s, invalidated on publish | 60 s |
| `/css/*`, `/js/*`, `/img/*` | 1 day, invalidated on deploy | 1 hour |
| `/media/*` (uploads, unique names) | 1 day | 1 year, immutable |

## Rolling back content

Every publish creates a new S3 version of `content/content.json`, and old versions are kept for 90 days.

```bash
AWS_PROFILE=<profile> scripts/rollback-content.sh               # list versions, newest first
AWS_PROFILE=<profile> scripts/rollback-content.sh <version-id>  # restore one (asks to confirm)
```

Restoring copies the chosen version over **both** `content.json` and `draft.json`. Otherwise the next Publish would bring the bad draft back. It then clears the CloudFront cache, so the site shows the old version within a minute. Nothing is deleted: the version you replaced stays in the history and can be restored the same way.

Without the script (AWS console): S3 → bucket → `content/content.json` → **Versions** → open the version you want → *Download*. Then upload it as `content/content.json` and as `content/draft.json`, and create a CloudFront invalidation for `/content/content.json`.

A broken *deploy* (HTML, CSS, JS) is rolled back by reverting the commit and pushing; the site workflow redeploys.

## Monitoring and alerts

All alerts go to the `ALERT_EMAIL` address through the `nextgen-alerts` SNS topic. The subscription must be confirmed from the email AWS sends.

| Alert | Fires when |
|---|---|
| `nextgen-admin-api-lambda-errors` | the admin Lambda throws (5-minute window) |
| `nextgen-admin-api-lambda-throttles` | the admin Lambda is throttled |
| `nextgen-admin-api-5xx` | the admin API returns a 5xx |
| Budget `nextgen-monthly` (USD 5) | actual spend passes 80%, or the forecast passes 100% |

Logs, all kept 30 days:
- `/aws/lambda/nextgen-admin-api`: one JSON line per request (`route`, `status`, `user`, `ms`) plus errors.
- `/aws/apigateway/nextgen-admin-api`: access log, including the authorizer error for a rejected token.

```bash
aws logs tail /aws/lambda/nextgen-admin-api --follow
```

## End-to-end test checklist

**Automated** (run before calling a change done):
```bash
npm test                                              # Lambda: validation, auth, draft/publish, 412, presign (26 tests)
for m in static-site auth admin-api monitoring; do (cd infra/modules/$m && terraform init -backend=false >/dev/null && terraform test); done
scripts/smoke-test.sh <site-url> <api-url> <bucket>   # live: headers, redirects, 404, private bucket/draft, API auth, CORS
BASE_URL=<site-url> npm run test:e2e                  # public site (26 checks) + admin UI with a mocked API (75 checks)
```
The site workflow runs the smoke test after every deploy; the infra workflow runs the Lambda and module tests on every PR.

**Manual** (after an infra change, or once per release):
- [ ] Public site loads on a phone and a laptop: no horizontal scroll, announcement bar dismisses and stays dismissed.
- [ ] Countdown shows only while the batch start date is in the future; seat cap only when set; fee hidden when empty.
- [ ] Screenshot lightbox: click opens, ←/→ move, Esc closes. Curriculum and FAQ open with the keyboard.
- [ ] YouTube facade: thumbnail first, plays (youtube-nocookie) on click.
- [ ] `/admin/` in a private window shows the sign-in screen. Sign-in goes through password + authenticator code.
- [ ] Edit a field → **Unsaved changes** → Save → **Draft saved, not published**; the public site is unchanged.
- [ ] Preview shows the draft with the "Preview" label; the same `/?preview=1` URL in a private window shows the published site.
- [ ] Upload a large JPEG: it is converted to WebP and the preview shows; a GIF is refused.
- [ ] Reorder a list by dragging and with ↑/↓; hide an item; delete one (confirm dialog).
- [ ] Open the admin in two tabs, save in one, then save in the other → "changed somewhere else" message.
- [ ] Publish → live site updated within about a minute.
- [ ] Roll back with `scripts/rollback-content.sh` → old content live; admin shows it after reload.
- [ ] `https://<site>/content/draft.json` returns 404.
- [ ] Sign out → back to the sign-in screen.
- [ ] Alert email subscription is confirmed (SNS console shows a subscription ARN, not "PendingConfirmation").

## Security

- **Bucket:** private (all public access blocked). Only CloudFront can read, via OAC, and CloudFront is denied `content/draft.json`. TLS-only bucket policy, SSE-S3 encryption, versioning.
- **Headers:** HSTS (2 years), a strict CSP (`script-src 'self'`, no inline script or style, `frame-ancestors 'none'`; `connect-src` limited to the site, the bucket, the admin API and Cognito), `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy and COOP.
- **Sign-in:** Cognito with self sign-up disabled, a 12+ character password policy, required TOTP MFA, Authorization Code + PKCE (S256), and no password flows enabled on the client. Tokens are kept in `sessionStorage` only: 1-hour access tokens and a 12-hour refresh token that is revoked on sign-out.
- **API:** every route needs a valid Cognito access token with the `admin-api/content` scope (checked by API Gateway) and the `admins` group (checked by the Lambda). CORS allows only the site and `http://localhost:3000`. Throttled to 10 req/s (burst 20).
- **Input:** strict schema with unknown fields rejected, length and list limits, https-or-site-path URLs only, and YouTube ID format checks. The request body is capped at 512 KB. The public pages escape all content and drop `javascript:` URLs.
- **Least privilege:**
  - The Lambda can only `GetObject`/`PutObject` on `content/*` and `media/*`, and `CreateInvalidation` on this distribution.
  - CI has no long-lived keys (GitHub OIDC). The PR role is read-only. The deploy role is scoped to `nextgen-*` resources and to `main` or the `production` environment.
- **Supply chain:** the Lambda has no npm dependencies. GitHub Actions are pinned to commit SHAs, and Dependabot proposes updates weekly.
- **Not in the repo:** Terraform state (S3), the bootstrap state (your laptop), the alert email (a GitHub secret, marked `sensitive` in Terraform).

## Cost estimate

ap-south-1, around 10,000 visits a month and one or two admins:

| Service | Usage | Monthly cost |
|---|---|---|
| CloudFront | ~3–5 GB, ~200k requests (always free up to 1 TB and 10M requests) | $0 |
| CloudFront invalidations, Functions | under 1,000 paths and 2M invocations (free) | $0 |
| S3 | under 1 GB stored, a few thousand requests | ~$0.01–0.05 |
| Cognito Essentials | 1–2 monthly active users (free up to 10,000) | $0 |
| API Gateway HTTP API | a few thousand calls (~$1.10 per million) | ~$0.01 |
| Lambda | a few thousand invocations (always free up to 1M) | $0 |
| CloudWatch logs + 3 alarms | a few MB of logs; first 10 alarms free | $0 |
| SNS email, AWS Budgets | a handful of emails; first 2 budgets free | $0 |
| **Total** | | **≈ $0–1 / month** |

What would increase it:
- **CloudFront traffic** beyond 1 TB a month (roughly 3 million page views), at about $0.11/GB in India.
- **A custom domain:** Route 53 hosted zone at $0.50/month, plus the domain itself.
- **GST** (18% in India) on anything billed.

The `nextgen-monthly` budget emails you long before any of this becomes significant.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Admin shows "not configured" | `js/config.js` was not generated: deploy through the site workflow (or `npm run dev:admin` locally). |
| Sign-in redirects back with an error about `redirect_uri` | The page URL is not in the Cognito app client's callback URLs (`<site>/admin/` and `http://localhost:3000/admin/`). |
| Admin loads but every request fails with a CORS error | The site origin is missing from the API's CORS list: add it to `admin_site_origins` in `terraform.tfvars` and apply. With a custom domain it is added automatically. (The API's CORS cannot read the CloudFront domain in the same run because the site's CSP already depends on the API URL.) |
| "This account is not an admin" | The user is not in the `admins` group: `aws cognito-idp admin-add-user-to-group … --group-name admins`. |
| Publish worked but the site still shows old content | Wait about a minute (60 s cache), then hard-refresh. Check the invalidation in CloudFront → Invalidations. |
| "The draft changed somewhere else" | Another tab or admin saved after you loaded. Reload (your unsaved edits are lost) or copy them first. |
| Image upload refused | Only JPEG/PNG/WebP. After compression it must be ≤ 2 MB; try a smaller image. |
| `infra` apply fails at "Require the ALERT_EMAIL secret" | Add the `ALERT_EMAIL` repository secret; without it the apply would remove the alert emails. |
| `terraform plan` in CI wants to change the SNS subscription or budget | `ALERT_EMAIL` is missing or differs from the email used locally. |

### Custom domain (optional)
Set `domain_name` (and optionally `alternate_domain_names` and `hosted_zone_name`) in `infra/envs/prod/terraform.tfvars`. The domain needs a public Route 53 hosted zone in the same account. Terraform then:
- creates the ACM certificate in us-east-1 and validates it by DNS;
- adds the A/AAAA alias records;
- adds the domain to the Cognito callback URLs and to the API's CORS list.
