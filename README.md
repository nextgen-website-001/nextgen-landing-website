# NextGen Institute website

Public landing page + serverless admin panel. Static site on S3 + CloudFront; content in `content/content.json`.

> Work in progress. Phases 1–3 (public site, hosting, admin panel) are done. Hardening and the full README come in Phase 4.

## Local development

```bash
npm run dev        # public site: copies seed/content.json -> site/content/ and serves site/ on http://localhost:3000
npm run dev:admin  # admin panel against the real AWS backend (needs AWS credentials): http://localhost:3000/admin/
npm test           # Lambda unit tests (no dependencies, node --test)
```

- `site/` – public site (plain HTML/CSS/JS, no build step). Design tokens live in the `:root` block of `site/css/styles.css`.
- `seed/content.json` – demo content (all placeholder data). `site/content/` is git-ignored.
- `site/_palette.html` – palette review page (not linked, excluded from deploys).
- `__SITE_URL__` in HTML/robots/sitemap is replaced with the real site URL at deploy time.

### Content notes
- Wrap 1–2 words of `hero.headline` in `*asterisks*` to render them as gradient text.
- Video IDs that are empty, invalid or `REPLACE_ME` show a "Video coming soon" placeholder.
- `comparison.problems` / `comparison.solutions` power the "usual way vs NextGen way" section (added to the schema).

## Infrastructure (Phase 2)

```
infra/
  bootstrap/              one-time, local state: TF state bucket, GitHub OIDC provider, plan + deploy roles
  modules/static-site/    S3 (private, versioned, 90-day noncurrent expiry) + CloudFront (OAC, HTTP/2+3,
                          security headers/CSP, 404 page, optional custom domain with ACM + Route 53)
  envs/prod/              the real stack, S3 backend with native locking (use_lockfile = true)
scripts/
  build-site.sh           copies site/ -> dist/, drops dev files, fills in __SITE_URL__
  seed-content.sh         uploads seed/content.json only if content/content.json does not exist yet
.github/workflows/
  infra.yml               PR: fmt, module tests, validate, plan. Manual dispatch: apply (production env)
  site.yml                push to main: build, sync to S3 (never touches content/ or media/), seed, invalidate
```

### First-time setup

1. **Bootstrap** (needs working AWS credentials on your machine, region ap-south-1):
   ```bash
   cd infra/bootstrap
   terraform init && terraform apply
   terraform output -raw backend_hcl > ../envs/prod/backend.hcl
   ```
   If the account already has a GitHub OIDC provider, add `-var create_oidc_provider=false`.
   Keep `infra/bootstrap/terraform.tfstate` safe (it is git-ignored).

2. **First apply of prod** (locally, or later via the `infra` workflow):
   ```bash
   cd infra/envs/prod
   terraform init -backend-config=backend.hcl
   terraform apply
   ```
   CloudFront takes ~5–10 minutes to deploy.

3. **GitHub repo settings** → Settings → Secrets and variables → Actions → *Variables*:
   | Variable | Value |
   |---|---|
   | `AWS_PLAN_ROLE_ARN` | `terraform -chdir=infra/bootstrap output -raw plan_role_arn` |
   | `AWS_DEPLOY_ROLE_ARN` | `terraform -chdir=infra/bootstrap output -raw deploy_role_arn` |
   | `TF_STATE_BUCKET` | `terraform -chdir=infra/bootstrap output -raw state_bucket` |

   Create an environment named **production** (Settings → Environments), optionally with required reviewers. Infra apply runs only there.

4. **Deploy the site**: push to `main` (or run the `site` workflow manually). The first run seeds `content/content.json`.

### Caching
| Path | CloudFront TTL | Browser |
|---|---|---|
| `*.html`, `/` | 5 min | 5 min |
| `content/*` | 60 s, invalidated on publish | 60 s |
| `css/*`, `js/*`, `img/*`, `media/*` | 1 day, invalidated on deploy | 1 hour |

### Custom domain (optional)
Set `domain_name` (and optionally `alternate_domain_names`, `hosted_zone_name`) in `infra/envs/prod/terraform.tfvars`. The domain must have a public Route 53 hosted zone in the same account. Terraform creates the ACM certificate in us-east-1, validates it via DNS and adds A/AAAA alias records.

### Tests
```bash
cd infra/modules/static-site && terraform init -backend=false && terraform test   # offline, mocked AWS
```

## Admin panel (Phase 3)

```
lambda/admin-api/src/     one router Lambda (Node.js 22.x, AWS SDK v3 from the runtime, no npm dependencies)
  app.mjs                 routes, group check, draft/publish logic
  schema.mjs              strict content.json validator (unknown fields rejected, size limits)
  presign.mjs             S3 presigned POST (SigV4)
infra/modules/auth/       Cognito user pool (no self sign-up, TOTP MFA), managed login v2, app client (code + PKCE), admin API scope
infra/modules/admin-api/  HTTP API + JWT authorizer, Lambda, least-privilege role, 30-day logs
site/admin/               admin UI (plain HTML/CSS/JS modules, noindex)
```

**How it works**

| Route | What it does |
|---|---|
| `GET /content` | Returns `content/draft.json`, or `content/content.json` if there is no draft. `ETag` header = draft version. |
| `PUT /content` | Validates and saves the draft. Sends `If-Match` (or `If-None-Match: *`), so two tabs cannot silently overwrite each other (412). |
| `POST /publish` | Copies the draft to `content/content.json`, sets `updatedAt`, invalidates `/content/content.json`. |
| `POST /upload-url` | Presigned POST for `media/{uuid}.{ext}`: JPEG/PNG/WebP only, max 2 MB, enforced by S3. |

Every route needs a Cognito access token with the `admin-api/content` scope (checked by API Gateway) and membership of the `admins` group (checked by the Lambda). The Lambda can only get/put `content/*` and `media/*` and invalidate this distribution.

The UI resizes images to 1600 px and converts them to WebP in the browser before upload. **Preview** saves the draft and opens `/?preview=1` in a new tab, which reads the draft through the API (only with a valid admin session; otherwise it shows the published content).

**Create an admin user** (there is no public sign-up):
```bash
AWS_PROFILE=nextgen scripts/create-admin.sh you@example.com
```
Cognito emails a temporary password. At `/admin/`, sign in, set a new password and scan the QR code with an authenticator app (MFA is required; set `admin_mfa_required = false` in `terraform.tfvars` to make it optional).

**Deploying changes**
- Admin UI (`site/admin/**`): the `site` workflow on push to `main`. `js/config.js` is generated from Terraform outputs.
- Lambda code or infrastructure: Terraform zips `lambda/admin-api/src` during plan, so run the `infra` workflow (plan on a PR, then *apply* by manual dispatch) or `terraform apply` locally.

**CORS without a custom domain.** The API's allowed origins cannot be read from the CloudFront distribution inside the same Terraform run (the site's CSP already depends on the API URL, which would be a cycle). With `domain_name` set this is automatic; without it, the CloudFront URL is listed in `admin_site_origins` in `infra/envs/prod/terraform.tfvars`, and a Terraform `check` warns if it is missing.
