# Google OAuth 2.0 — verified app (Flexavior IDP)

## Do not use the static S3 site as the OAuth client

The live **Flexavior v4 kit on S3** (`www.flexavior.com`) is static HTML and client-side JS. There is **no server** on that origin to:

- receive Google’s authorization redirect,
- read the `code`,
- exchange it for tokens (client secret),
- or start an IdP session and mint JWTs.

Registering `https://www.flexavior.com/auth/google/callback` in Google Cloud **only whitelists a URL**. The bucket will not handle that path unless you add a **backend or proxy** there.

**Use flex-idp** on Node (PaaS): **`https://flexidp.flexavior.com`**.

| Role | Host |
|------|------|
| Marketing / static kit | `www.flexavior.com` (S3) |
| OAuth client + JWT issuer | **`flexidp.flexavior.com`** (flex-idp) |

## Google Cloud Console — OAuth consent screen

| Field | Value |
|-------|--------|
| **App name** | **FlexaviorIDP** (must match home page `<h1>` via `IDP_APP_NAME`) |
| **User support email** | `enquiry@flexavior.com` |
| **App logo** | `https://flexidp.flexavior.com/brand/logo.png` (120×120; replace file in `public/brand/`) |
| **Application home page** | `https://flexidp.flexavior.com/` |
| **Application privacy policy** | `https://flexidp.flexavior.com/privacy-policy` or `…/privacy_policy` (both served) |
| **Terms of service** | `https://flexidp.flexavior.com/terms-of-service` or `…/terms_of_service` |
| **Authorized domains** | `flexavior.com` |

Scopes (typical): `openid`, `email`, `profile` (as required by your Google client configuration in `src/oauth.js`).

## OAuth 2.0 Client ID (Web application)

| Field | Value |
|-------|--------|
| **Name** | Flexavior IDP — production |
| **Authorized JavaScript origins** | Usually **empty** (server-side code flow on IdP only). Add origins only if a browser app calls Google directly from that origin. |
| **Authorized redirect URIs** | `https://flexidp.flexavior.com/oauth/callback/google` |

Map credentials to PaaS env (see [deploy-platform-env.md](./deploy-platform-env.md)):

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `IDP_ISSUER=https://flexidp.flexavior.com`
- `IDP_APP_NAME=Flexavior IDP`
- `IDP_SUPPORT_EMAIL=…`
- `IDP_LOGO_URL=https://flexidp.flexavior.com/brand/logo.png` (optional override)

## Verification checklist (after deploy)

1. `GET https://flexidp.flexavior.com/health` → `{ "ok": true, "issuer": "https://flexidp.flexavior.com", ... }`
2. Open `/`, `/privacy-policy`, `/terms-of-service` in a browser (no 404).
3. `GET https://flexidp.flexavior.com/oauth/login/google` → redirect to Google.
4. Complete login → callback hits **`/oauth/callback/google`** on the **same** host as `IDP_ISSUER`.
5. Submit Google verification with the **IdP** URLs above (not `www`).

## Service providers (dashboard, gatekeeper, etc.)

flex-idp issues **RS256 JWTs** to registered clients. See [oauth-sp-jwt-contract.md](./oauth-sp-jwt-contract.md).

Flow summary:

1. SP sends user to IdP login (or embedded link to `/oauth/login/google`).
2. After SSO, IdP redirects to `APP_URL/callback?code=…` (one-time code).
3. SP backend `POST /oauth/token` with `client_id` / `client_secret` → JWT.
4. SP verifies JWT with `GET {IDP_ISSUER}/jwks`.