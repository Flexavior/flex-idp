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

Request body (JSON, as implemented in flex-idp):

- `grant_type`: authorization code grant
- `code`: one-time code from redirect to `APP_URL/callback`
- `client_id`: registered SP id (`SERVICE_CLIENT_ID` per deployment; multi-SP is a product extension)
- `client_secret`: matching secret

Response: JWT access token (RS256) and metadata (see server implementation).

## JWT verification (SP)

1. Fetch `GET {IDP_ISSUER}/jwks` (cache keys by `kid`, refresh on unknown `kid`).
2. Verify signature **RS256** with JWK from `jwks.keys[]`.
3. Validate claims:

| Claim | Rule |
|-------|------|
| `iss` | Must equal `IDP_ISSUER` (e.g. `https://flexidp.flexavior.com`) |
| `aud` | Must include this SP’s `client_id` |
| `exp` / `nbf` | Within clock skew tolerance |
| `sub` | Stable account id from gatekeeper-linked user store |

Typical payload fields: `sub`, `email`, `name`, `picture`, `provider`, `role`.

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