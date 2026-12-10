---
description: "Never commit credentials, account IDs, or private hosts into public repositories"
mode: always
priority: 15
---

# Secrets and Public Repository Hygiene

- Never commit API tokens, GitHub App private keys, `.env` files, or Cloudflare `account_id` values into public repositories.
- Supply deployment credentials solely through GitHub Actions secrets (`APP_PRIVATE_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`).
- Never reference private lab domains, internal IP ranges, or private-only infrastructure in public plugins or templates.
- Verify downloaded CI tools and release binaries against pinned SHA-256 checksums or detached signatures.
