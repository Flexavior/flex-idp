# Platform environment variables — flexavior-idp

Use your host’s **secret / env** UI (Render, DigitalOcean App Platform, Fly.io, etc.).  
Do **not** commit `.env` or `keys/private.jwk` to GitHub.

> **Serverless / ephemeral disks:** This service is a **long-running Express** app with **MySQL** and **file-based JWK** paths. Pure function-only hosts (no writable disk, no always-on TCP) are a poor fit unless you add code to load JWK from env JSON. On PaaS, mount signing keys as **secret files** and point `IDP_PRIVATE_JWK` / `IDP_PUBLIC_JWK` at those paths (same key pair on every instance).

## Required for production (SSO + gatekeeper link)

| Variable | Purpose |
| -------- | ------- |
| `IDP_ISSUER` | Public HTTPS base URL of the IdP (e.g. `https://idp.example.com`) — used in JWT `iss` and OAuth redirect URIs |
| `IDP_PORT` | Listen port — on many platforms set **`IDP_PORT=$PORT`** (Render/DO inject `PORT`) |
| `APP_URL` | Dashboard / SPA origin (HTTPS) — browser redirect after login |
| `SERVICE_CLIENT_ID` | Must match consumer’s `IDP_CLIENT_ID` |
| `SERVICE_CLIENT_SECRET` | Must match consumer’s `IDP_CLIENT_SECRET` — platform **secret** |
| `IDP_PRIVATE_JWK` | Path to RSA private JWK file (mount from secrets) |
| `IDP_PUBLIC_JWK` | Path to RSA public JWK file |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | If Google SSO enabled |
| `FACEBOOK_APP_ID` / `FACEBOOK_APP_SECRET` | If Facebook SSO enabled |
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
| `IDP_DB_AUTO_SCHEMA` | `0` after first deploy (apply `schema/idp_db.sql` once) |
| `IDP_ALLOWED_DOMAINS` | Comma-separated email domains, or empty if link API gates access |

## OAuth redirect URIs (provider consoles)

Register exactly:

- `{IDP_ISSUER}/oauth/callback/google`
- `{IDP_ISSUER}/oauth/callback/facebook`

## Local / CI only

| Variable | Note |
| -------- | ---- |
| `USER_STORE_MODE=memory` | No gatekeeper — dev only |
| Omit `IDP_DB_HOST` | In-memory IdP store — dev only |

## Start command example (Render / DO)

```bash
# Map platform PORT if the host does not set IDP_PORT for you
export IDP_PORT=${PORT:-4100}
npm start
```

Generate keys **once** locally (`npm run keys`), store **private** key in the platform secret file mount, never in git.