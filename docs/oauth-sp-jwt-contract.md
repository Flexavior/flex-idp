# Service provider API contract — JWT from Flexavior IDP

flex-idp is the **authorization server** and **token issuer**. Service providers (SPs) are **confidential OAuth clients** that exchange a one-time browser code for a session JWT.

## Discovery

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `{IDP_ISSUER}/health` | GET | Liveness + issuer string |
| `{IDP_ISSUER}/jwks` | GET | Public keys for JWT signature verification |
| `{IDP_ISSUER}/` | GET | Public app home (Google verification) |
| `{IDP_ISSUER}/privacy-policy` | GET | Privacy policy |
| `{IDP_ISSUER}/terms-of-service` | GET | Terms of service |

Production issuer: **`https://flexidp.flexavior.com`**.

## OAuth endpoints (IdP)

| Endpoint | Method | Caller |
|----------|--------|--------|
| `/oauth/login/:provider` | GET | Browser (`google`, `facebook`) |
| `/oauth/callback/:provider` | GET | OAuth provider redirect |
| `/oauth/token` | POST | SP backend (confidential client) |

### Token exchange (SP backend)

`POST {IDP_ISSUER}/oauth/token`

The **SP backend** (never the browser) sends JSON:

- `otp`: one-time code from the redirect to `{APP_URL}/api/auth/callback?otp=…`
- `client_id`: registered SP id (`SERVICE_CLIENT_ID` / SP `IDP_CLIENT_ID`)
- `client_secret`: matching secret

Response: `{ "access_token", "token_type": "Bearer", "expires_in" }`.

Full SP-side procedure (config, routes, verify, smoke): [sp-integration-procedure.md](./sp-integration-procedure.md).

## JWT verification (SP)

1. Fetch `GET {IDP_ISSUER}/jwks` (cache keys by `kid`, refresh on unknown `kid`).
2. Verify signature **RS256** with JWK from `jwks.keys[]`.
3. Validate claims:

| Claim | Rule |
|-------|------|
| `iss` | Must equal `IDP_ISSUER` (e.g. `https://flexidp.flexavior.com`) |
| `aud` | Must include this SP’s `client_id` |
| `exp` / `nbf` | Within clock skew tolerance |
| `sub` | Stable account id from gatekeeper-linked user store (provider subject → gatekeeper `id`; **not** email) |
| `email_verified` | OIDC §5.1 **JSON boolean** only. flex-idp emits `true` or `false`, never the string `"true"`. **`true` only** when Google userinfo has `email_verified === true`. Facebook (optional, later) stays `false`. **Missing or false means not verified.** SPs MUST require boolean `true` (do not accept the string `"true"`). |

Typical payload fields: `sub`, `email`, `email_verified`, `name`, `picture`, `provider`, `role`, `aud`, `iss`, `iat`, `exp`.

### User-store link body (gatekeeper)

`POST USER_STORE_API_URL` includes `email_verified` (and legacy `verified` with the same boolean) so linking can fail closed when the OP did not verify the mailbox.

### Relying party norm

- Do not treat `email` as a stable primary key (Google: use OIDC `sub` / linked business `id` in JWT `sub`).
- Do not merge accounts on email alone when `email_verified` is not `true`.

## Trust boundaries

- **IdP** does not verify passwords; it trusts SSO providers + **user store / gatekeeper** link API.
- **SP** must not trust tokens from any origin other than this issuer.
- **Static sites** must not store `client_secret`; only SP backends call `/oauth/token`.

## Environment alignment

SP and IdP must agree on:

- `IDP_ISSUER` (JWT `iss`)
- `SERVICE_CLIENT_ID` / secret (JWT `aud` and token exchange)
- `APP_URL` on IdP (post-login redirect target for the registered dashboard or app)

See [deploy-platform-env.md](./deploy-platform-env.md) for full variable list.

Standalone apps integrate with this **same** contract. Follow **[sp-integration-procedure.md](./sp-integration-procedure.md)** for numbered steps on the **service provider** side (and IdP / gatekeeper). Architecture notes: [sp-integration-design.md](./sp-integration-design.md).