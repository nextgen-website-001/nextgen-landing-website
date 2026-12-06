# NextGen Institute website

Public landing page + serverless admin panel. Static site on S3 + CloudFront; content in `content/content.json`.

> Work in progress. Phases 1–2 (public site, static hosting infra, site deploy) are done. Admin panel and the full README come in Phases 3–4.

## Local development

```bash
npm run dev        # copies seed/content.json -> site/content/ and serves site/ on http://localhost:3000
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
