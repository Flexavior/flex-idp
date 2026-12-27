# flexavior-idp — Identity & Access Microservice

An independent, reusable Identity Provider (IdP) that issues **RS256-signed JWTs**,
provides SSO via **Google/Facebook**, owns its own `idp_db`, and links logins to a
business user **only through a third-party API** (e.g. a Laravel backend).

This folder is a **self-contained microservice / own repo**. It has no dependency on the
User dashboard; any application may consume its `/oauth/*` + `/jwks` contract.

**Production host:** `https://flexidp.flexavior.com` — OAuth verified app, public
`/privacy-policy` + `/terms-of-service`, JWT issuer for service providers. The static
Flexavior v4 site on S3 is **not** an OAuth redirect endpoint; see
[docs/google-oauth-verification.md](docs/google-oauth-verification.md),
[docs/oauth-sp-jwt-contract.md](docs/oauth-sp-jwt-contract.md),
[docs/sp-integration-procedure.md](docs/sp-integration-procedure.md) (**standard SP integration steps**),
and [docs/sp-integration-design.md](docs/sp-integration-design.md).

## Features
- Authorization-Code SSO: **Google** and **Facebook**.
- Own private database **`idp_db`** (accounts, one-time codes, audit) — separate from the
  business DB. Schema in `schema/idp_db.sql`; auto-applies with `IDP_DB_AUTO_SCHEMA=1`.
- Business-user linkage via the **third-party API** (`USER_STORE_API_URL` +
  `USER_STORE_API_KEY`), never by reading the business DB directly.
- Issues and verifies **RS256 JWTs**; exposes `/jwks` for any consumer to verify.
- Falls back to **in-memory storage** when no DB/API is configured (dev only).

## Stack
- Node.js **>= 20.11** (production: **22 LTS**) + Express **4.22+**
- Supply chain: `npm audit --omit=dev` gate; see [docs/security-supply-chain.md](docs/security-supply-chain.md)
- `mysql2` for the IdP's own `idp_db`
- Node native `crypto` (RSA-JWK) — no external JWT library

## Quick start

```bash
# 1) dependencies + env
npm install
cp .env.example .env        # set Google/Facebook creds, IDP_DB_*, USER_STORE_*

# 2) signing keys (once) + run
npm run keys                # creates keys/private.jwk and keys/public.jwk
npm start                   # http://localhost:4100
```

### Optional: enable idp_db persistence
- Apply `schema/idp_db.sql` manually **or** set `IDP_DB_AUTO_SCHEMA=1` in `.env`.
- Without a DB it runs in-memory (use only for local experiments).

## Configuration (.env)
See `.env.example` for the full list. Key groups:
| Group | Variables |
| ----- | --------- |
| Server | `IDP_PORT`, `IDP_ISSUER`, `APP_URL`, `SERVICE_CLIENT_ID`, `SERVICE_CLIENT_SECRET` |
| Keys | `IDP_JWK_MODE` (`local` \| `env` \| `s3`), `IDP_JWK_ALLOW_GENERATE`, paths or JSON/S3 vars — see [docs/deploy-platform-env.md](docs/deploy-platform-env.md) |
| SSO | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (**required**). Facebook optional later: `IDP_ENABLE_FACEBOOK=1` plus `FACEBOOK_APP_*` |
| IdP DB | `IDP_DB_HOST`, `IDP_DB_PORT`, `IDP_DB_USER`, `IDP_DB_PASSWORD`, `IDP_DB_NAME`, `IDP_DB_AUTO_SCHEMA` |
| User link | `USER_STORE_MODE`, `USER_STORE_API_URL`, `USER_STORE_API_KEY` |

## Endpoints
| Method | Path | Purpose |
| ------ | -----| ------- |
| GET | `/health` | liveness |
| GET | `/jwks` | public signing keys (for JWT verification) |
| GET | `/oauth/login/:provider` | start SSO (google / facebook) |
| GET | `/oauth/callback/:provider` | provider callback (code exchange) |
| POST | `/oauth/token` | one-time code → RS256 JWT |

## SSO flow
```
browser → GET /oauth/login/google
        → redirected to Google authorize (consent)
        → GET /oauth/callback/google   (provider returns a code)
        → IdP fetches the provider profile → calls USER_STORE_API_URL to link the business user
        → IdP redirects to APP_URL/api/auth/callback?otp=<one-time code>
        → dashboard exchanges code at POST /oauth/token  → JWT
```

## Third-party user-database link contract
`POST <USER_STORE_API_URL>` with header `Authorization: Bearer <USER_STORE_API_KEY>` and body:
```json
{
  "providerId": "<external id>",
  "provider": "google",
  "email": "...",
  "name": "...",
  "picture": "...",
  "email_verified": true,
  "verified": true
}
```
Expected `2xx` response `{ data: { id, email?, name?, role? } }` — `id` becomes the JWT `sub`.

## Integrate a service provider

Follow **[docs/sp-integration-procedure.md](docs/sp-integration-procedure.md)**.
It lists prerequisites and the **numbered steps on the SP side** (env, routes, token exchange, JWT checks, smoke tests), plus IdP and gatekeeper steps.

## Governance (release / deploy)

| Doc | Purpose |
| ----- | ------- |
| [docs/change-requests/CR-2026-12-13-flex-idp-release-deploy.md](docs/change-requests/CR-2026-12-13-flex-idp-release-deploy.md) | GitHub + server deploy DoD |
| [docs/tickets/INDEX.md](docs/tickets/INDEX.md) | Executable TIKs (release, deploy, security backlog) |

## Deploy (Render / DigitalOcean)
- Bind `IDP_PORT` (Render sets `PORT`; map it to `IDP_PORT`).
- Provide SSO creds + `IDP_DB_*` + `USER_STORE_*` from the platform secrets store.
- Serve over HTTPS; share `/jwks` (or `IDP_PUBLIC_JWK`) with verifying services.

---

## Repository layout
```
flex-idp/               ← this is the microservice root (its own Git repo)
├── package.json        # name: flexavior-idp
├── .env.example        # env template
├── .gitignore
├── README.md           # this file
├── schema/idp_db.sql   # canonical IdP DB schema
├── scripts/generate-keys.js
└── src/
    ├── config.js       # env → config
    ├── keys.js         # RS256 signing/verification (JWK)
    ├── oauth.js        # Google/Facebook OAuth clients
    ├── db.js           # idp_db store (accounts, codes, audit)
    ├── store.js        # business-user API link
    └── server.js       # Express app + endpoints
```
## Fixes and behavior notes (v1.1)

- **JWT signing fixed** — `crypto.createSign(alg, key)` was silently dropping the key
  (the 2nd argument is *options*, not a key), so logins failed with
  `No key provided to sign`. The key is now passed to `signer.sign(privateKeyObject)`.
- **JWT verification fixed** — `crypto.createVerify(alg, key)` had the same problem:
  the key must be the FIRST argument of `verifier.verify(key, signature)`. Previously
  the signature buffer was treated as the key, throwing raw `ERR_INVALID_ARG_TYPE`.
- **Password-login UA attribution** — `/auth/password-login` now prefers the browser
  User-Agent forwarded by the dashboard in `x-user-agent` (the raw `user-agent` on that
  hop is the dashboard's own server-to-server fetch, `node`). Session + audit rows now
  record the real browser/IP for password logins, matching SSO logins.
- **`USER_STORE_PASSWORD_URL`** — enables the dashboard's email/password box. It must
  point at the gatekeeper's `verify-password` endpoint; `USER_STORE_API_URL` stays the
  **`/link`** endpoint (SSO). The two are separate endpoints with separate purposes.
- Env reads happen once at startup — **restart the IdP** after editing `.env`.
