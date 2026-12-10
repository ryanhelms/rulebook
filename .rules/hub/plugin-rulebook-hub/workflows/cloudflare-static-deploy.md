---
description: "Self-contained local Cloudflare Workers Static Assets deployment and pre-deploy config validation"
mode: glob
paths:
  - "**/wrangler.jsonc"
  - "**/deploy.config.json"
  - ".github/workflows/**"
---

# Local Cloudflare Workers Static Assets Deployment

- Keep all GitHub Actions deployment workflows (`.github/workflows/deploy-site.yml`, `.github/workflows/sync-ryanhelms-deps.yml`) and scripts (`scripts/validate-deploy-config.mjs`, `scripts/configure-deploy.mjs`, `scripts/sync-ryanhelms-deps.mjs`) local and self-contained inside the plugin website repo/template.
- Store repo-specific deployment settings in `deploy.config.json` (aligned with `wrangler.jsonc`, `plugin.site.json`, and `package.json`).
- Before first deployment, run `configure-deploy` (via `plugin-forge` skills/tools) to replace every templated value with repo-specific settings and mark `configured: true`.
- Validate `deploy.config.json`, `wrangler.jsonc`, manifest parity, and rulebook sync automatically via `validate-deploy-config.mjs` on every deployment and CI run — proceeding silently when valid and stopping only when something is missing, templated, or out of sync.
- Never hardcode Cloudflare `account_id` or tokens in `wrangler.jsonc` or `deploy.config.json`; pass `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` through GitHub Actions secrets, tagging every deploy with `--tag "v<version>-<short-sha>"`.
