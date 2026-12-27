# Platform environment variables — flexavior-idp

Use your host’s **secret / env** UI (Render, DigitalOcean App Platform, Fly.io, etc.).  
Do **not** commit `.env` or `keys/private.jwk` to GitHub.

## JWK storage tiers (`IDP_JWK_MODE`)

| Tier | Mode | When to use |
| ---- | ---- | ----------- |
| **Prototype / test** | `local` (default) + `IDP_JWK_ALLOW_GENERATE=1` | Ephemeral disk OK; missing files → new RSA pair (service providers must refresh JWKS) |
| **Enterprise mount** | `local` + `IDP_JWK_ALLOW_GENERATE=0` + mounted paths | PaaS secret files at `IDP_PRIVATE_JWK` / `IDP_PUBLIC_JWK` |
| **Enterprise env** | `env` | `IDP_PRIVATE_JWK_JSON` + `IDP_PUBLIC_JWK_JSON` (minified JWK, platform secret store) |
| **Enterprise S3** | `s3` | Private bucket, SSE-KMS; load **once at startup** (`npm install` includes optional `@aws-sdk/client-s3`) |

```bash
# Generate files locally, then upload to S3 or copy to mount:
npm run keys
aws s3 cp keys/private.jwk s3://YOUR-BUCKET/idp/private.jwk --sse aws:kms
aws s3 cp keys/public.jwk  s3://YOUR-BUCKET/idp/public.jwk  --sse aws:kms
```

### `IDP_JWK_MODE=local` (default)

| Variable | Purpose |
| -------- | ------- |
| `IDP_PRIVATE_JWK` | Path to private JWK file |
| `IDP_PUBLIC_JWK` | Path to public JWK file |
| `IDP_JWK_ALLOW_GENERATE` | `1` = create keys if missing (dev); `0` = fail closed (prod mount) |

### `IDP_JWK_MODE=env`

| Variable | Purpose |
| -------- | ------- |
| `IDP_PRIVATE_JWK_JSON` | Full RSA private JWK as one-line JSON string |
| `IDP_PUBLIC_JWK_JSON` | Full RSA public JWK as one-line JSON string |

### `IDP_JWK_MODE=s3`

| Variable | Purpose |
| -------- | ------- |
| `IDP_JWK_S3_BUCKET` | Bucket name (required) |
| `IDP_JWK_S3_PRIVATE_KEY` | Object key (default `idp/private.jwk`) |
| `IDP_JWK_S3_PUBLIC_KEY` | Object key (default `idp/public.jwk`) |
| `AWS_REGION` or `IDP_JWK_S3_REGION` | Region |
| `IDP_JWK_S3_ENDPOINT` | Optional (MinIO / S3-compatible) |
| `IDP_JWK_S3_FORCE_PATH_STYLE` | Set `1` for some S3-compatible endpoints |
| Credentials | **Prefer IAM role** on the workload; else `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` in secrets only |

Do **not** rely on wiped `./keys/` with `ALLOW_GENERATE=1` in production — that mints a **new** pair and disconnects all service providers until JWKS align.

Operator detail: IAD workspace `MANUAL.md` §2.3.

## Required for production (SSO + gatekeeper link)

| Variable | Purpose |
| -------- | ------- |
| `IDP_ISSUER` | Public HTTPS base URL of the IdP (e.g. `https://flexidp.flexavior.com`) — used in JWT `iss` and OAuth redirect URIs |
| `IDP_APP_NAME` | OAuth consent screen name and public `<h1>` (default `FlexaviorIDP`) |
| `IDP_SUPPORT_EMAIL` | Support & privacy contact on `/privacy-policy` |
| `IDP_LOGO_URL` | HTTPS logo URL for HTML pages (default `{IDP_ISSUER}/brand/logo.svg`; use `…/logo.png` for Google after uploading `public/brand/logo.png`) |
| `IDP_POLICY_UPDATED` | Display date on legal pages |
| `IDP_PORT` | Listen port — on many platforms set **`IDP_PORT=$PORT`** (Render/DO inject `PORT`) |
| `IDP_TRUST_PROXY` | Set **`1`** behind TLS load balancer so `req.ip` / single-geo policy use the real client IP (never trust `X-Forwarded-For` without this) |
| `APP_URL` | Dashboard / SPA origin (HTTPS) — browser redirect after login |
| `SERVICE_CLIENT_ID` | Must match consumer’s `IDP_CLIENT_ID` |
| `SERVICE_CLIENT_SECRET` | Must match consumer’s `IDP_CLIENT_SECRET` — platform **secret** |
| `IDP_JWK_MODE` | `s3` or `env` or `local` with `IDP_JWK_ALLOW_GENERATE=0` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | **Required** for Google SSO (must-have IdP capability) |
| `IDP_ENABLE_FACEBOOK` | Optional later phase; default off. Set `1` only with Facebook app credentials |
| `FACEBOOK_APP_ID` / `FACEBOOK_APP_SECRET` | Only when `IDP_ENABLE_FACEBOOK=1` |
| `USER_STORE_MODE` | `api` for production |
| `USER_STORE_API_URL` | Gatekeeper **link** endpoint (SSO) |
| `USER_STORE_API_KEY` | Bearer key for gatekeeper — **secret** |
| `USER_STORE_PASSWORD_URL` | Gatekeeper **verify-password** (if password login used) |
| `USER_STORE_NOTIFY_URL` | Gatekeeper notify (if single-geo deny emails used) |
| `IDP_DB_HOST` | Managed MySQL hostname |
| `IDP_DB_PORT` | Usually `3306` |
| `IDP_DB_USER` | DB user (least privilege on `idp_db` only) |
| `IDP_DB_PASSWORD` | **Secret** |
| `IDP_DB_NAME` | `idp_db` |

## Recommended production tuning

| Variable | Typical value |
| -------- | ------------- |
| `IDP_SESSION_TTL` | `3600` (or policy-driven) |
| `IDP_SESSION_POLICY` | `single-geo` |
| `IDP_DB_AUTO_SCHEMA` | `0` after first deploy (apply `schema/idp_db.sql` once; includes `oauth_states` for OAuth CSRF) |
| `IDP_ALLOWED_DOMAINS` | Comma-separated email domains, or empty if link API gates access |
| `IDP_REQUIRE_EMAIL_VERIFIED` | Default **on** (`1`) — reject SSO link when OIDC `email_verified` is not `true`; set `0` for local experiments only |

## OAuth redirect URIs (provider consoles)

Register exactly:

- `{IDP_ISSUER}/oauth/callback/google`
- `{IDP_ISSUER}/oauth/callback/facebook`

**Not** `www.flexavior.com` — the static S3 kit cannot handle provider callbacks.  
Google verification URLs: [google-oauth-verification.md](./google-oauth-verification.md).  
SP JWT contract: [oauth-sp-jwt-contract.md](./oauth-sp-jwt-contract.md).

## Local / CI only

| Variable | Note |
| -------- | ---- |
| `USER_STORE_MODE=memory` | No gatekeeper — dev only |
| Omit `IDP_DB_HOST` | In-memory IdP store — dev only |
| `IDP_JWK_MODE=local` + `IDP_JWK_ALLOW_GENERATE=1` | Ephemeral prototype OK |

## Node.js runtime

| Setting | Recommendation |
| ------- | ---------------- |
| `engines` (repo) | `>=20.11.0` — do not deploy on **Node 18** (EOL) |
| PaaS | **Node 22 LTS** (`NODE_VERSION=22` or platform equivalent) |
| Install | `npm ci --omit=dev` |

See [security-supply-chain.md](security-supply-chain.md) for `npm audit` / CVE override policy.

## Start command example (Render / DO)

```bash
export IDP_PORT=${PORT:-4100}
# Enterprise example:
# export IDP_JWK_MODE=s3
# export IDP_JWK_S3_BUCKET=flexavior-idp-secrets-prod
# export AWS_REGION=ap-southeast-1
npm start
```

Generate keys **once** locally (`npm run keys`), upload to S3 or mount on the platform, never commit to git.