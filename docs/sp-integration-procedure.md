# Standard procedure — integrate a service provider with flex-idp

Use this guide when a **service provider (SP)** — dashboard, analytics app, exam/SCORM engine, or any other standalone service — must sign users in through **flex-idp** (`https://flexidp.flexavior.com`).

flex-idp proves **who** the user is. The SP decides **what** that user may do, using the SP’s own database.

This procedure is generic. It does not add SP-specific routes or tables to flex-idp.

---

## 0. Roles (do not mix)

| Role | System | Must do | Must not do |
| ---- | ------ | ------- | ----------- |
| Identity Provider | flex-idp | **Google OAuth** (required); mint RS256 JWT; publish `/jwks` | Store app data; decide exam schedules or analytics ACLs |
| User directory | Laravel **gatekeeper** (or any API that implements the link contract) | Answer IdP `/link` with business `id` and `role` | Talk to Google; mint IdP JWTs |
| Service provider | The app | Redirect to IdP; exchange OTP; verify JWT; authorize; use **own** DB | Hold Google/Facebook client secrets; call IdP token API from the browser |

**Identity ≠ authorization.** A valid JWT means the person authenticated. The SP still checks role, schedule, allowlist, or other app rules.

---

## 1. Prerequisites (before coding the SP)

**Must-have capabilities**

| Capability | Who configures | Required now |
| ---------- | -------------- | ------------ |
| Google OAuth client (consent + `{IDP_ISSUER}/oauth/callback/google`) | IdP operator | **Yes** |
| IdP confidential client (`SERVICE_CLIENT_ID` / secret) | IdP + SP | **Yes** |
| SP database connection (`DB_*` on the SP) | SP operator | **Yes** |
| Gatekeeper link (`USER_STORE_API_URL`) | IdP + Laravel | **Yes** for production user mapping |
| Facebook SSO | IdP | Optional, later phase |
| Microsoft 365 OIDC | IdP | Optional, later phase |

Confirm all of the following:

1. flex-idp is reachable at `IDP_ISSUER` (production: `https://flexidp.flexavior.com`).
2. `GET {IDP_ISSUER}/health` returns `ok: true`.
3. `GET {IDP_ISSUER}/jwks` returns at least one RSA key.
4. Google redirect in the Google Cloud console is **only** `{IDP_ISSUER}/oauth/callback/google` — never the SP host and never `www.flexavior.com`.
5. IdP env has `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` and `SERVICE_CLIENT_ID` / `SERVICE_CLIENT_SECRET`. Until multi-client ships, **only this one client** can call `POST /oauth/token`.
6. IdP `APP_URL` is the **public origin of the SP that will receive the browser** after login (today a single origin). Path must be `{APP_URL}/api/auth/callback`.
7. IdP `USER_STORE_MODE=api` and `USER_STORE_API_URL` point at gatekeeper `…/link`. `USER_STORE_API_KEY` equals gatekeeper `GATEKEEPER_LINK_KEY`.
8. Intended users exist in the business/student `users` table and pass the gatekeeper gate (allowlist or role).
9. Production IdP: `IDP_REQUIRE_EMAIL_VERIFIED=1`.
10. SP has a working connection to **its own** database (question bank, analytics, etc.).

If step 5–6 cannot be satisfied for a **second** SP on a different host, stop: that SP cannot share this IdP until multi-client is implemented, or it needs its own IdP deployment.

**Token contract for SPs:** flex-idp session tokens are **RS256**. Verify via `/jwks`. Require `email_verified === true` (boolean). Do not accept the string `"true"`. An exam/SCORM SP that still expects a short **HS256** launch assertion must either switch to this RS256 contract or use an adapter **outside** flex-idp. flex-idp does not mint exam launch tokens.

---

## 2. Procedure on the IdP operator (once per IdP)

1. Set production env from [deploy-platform-env.md](./deploy-platform-env.md).
2. Register Google OAuth client and redirect URI `{IDP_ISSUER}/oauth/callback/google`. Facebook / Microsoft 365 are optional later phases.
3. Set `APP_URL` to the registered SP origin.
4. Issue `SERVICE_CLIENT_ID` / `SERVICE_CLIENT_SECRET`; store the secret only in platform secrets.
5. Point user-store URLs at gatekeeper (`/link`, and `/verify-password` if password login is required).
6. Keep signing keys in `IDP_JWK_MODE=s3` or `env` (not auto-generated on ephemeral disk).
7. Smoke: `/health`, `/jwks`, `/privacy-policy`, `/oauth/login/google`.

---

## 3. Procedure on the gatekeeper / Laravel side (once per user store)

The SP does **not** implement `/link`. The IdP calls gatekeeper during SSO.

1. Install/configure the gatekeeper package on the Laravel app that owns the users.
2. Set `GATEKEEPER_LINK_KEY` to the same value as IdP `USER_STORE_API_KEY`.
3. Map `users` table columns (`GATEKEEPER_USERS_*`).
4. Set the gate so only intended users pass (`GATEKEEPER_GATE_MODE`, allowlist or roles such as `student`, `director`, `admin`).
5. Confirm `POST /api/gatekeeper/link` with a valid Bearer key and a known email returns  
   `{ "data": { "id", "email", "name", "role" } }`.
6. If the SP uses email/password: expose `POST …/verify-password` and set IdP `USER_STORE_PASSWORD_URL`.
7. Do **not** put the SP’s application database (question bank, analytics, etc.) behind Laravel unless that SP already works that way. The SP talks to its own DB.

---

## 4. Procedure on the service provider side (required steps)

Perform these steps **in the SP repository**. Reference implementation: `flex-interactive-analytical-dashboard` (`src/routes/auth.js`, `src/auth.js`, `.env.example`).

### 4.1 Configuration (SP backend only)

Put these in the SP platform env / `.env`. Never commit secrets.

| Variable | Example | Rule |
| -------- | ------- | ---- |
| `AUTH_MODE` | `idp` | Production must not use local-only signing |
| `IDP_ISSUER` | `https://flexidp.flexavior.com` | Must equal JWT `iss` |
| `IDP_CLIENT_ID` | same as IdP `SERVICE_CLIENT_ID` | Must equal JWT `aud` |
| `IDP_CLIENT_SECRET` | same as IdP `SERVICE_CLIENT_SECRET` | Backend only; never ship to the browser or static JS |
| `IDP_PUBLIC_JWK` | path or JSON, **or** leave empty and fetch `/jwks` | Public key only |
| SP public origin | e.g. `APP_ORIGIN` | Cookie `Secure` when HTTPS |
| SP database | `DB_*` | SP’s own MySQL (read-only if the app is read-only) |

Do **not** set `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` on the SP.

### 4.2 Public routes the SP must expose

| Method | Path (standard) | Purpose |
| ------ | --------------- | ------- |
| GET | `/api/auth/login?provider=google` | Redirect the browser to `{IDP_ISSUER}/oauth/login/google` |
| GET | `/api/auth/callback?otp=` | Receive the one-time code from the IdP |
| POST | `/api/auth/logout` | Clear the SP session cookie |
| GET | `/api/auth/me` | Return the verified identity or 401 |

IdP today always redirects to `{APP_URL}/api/auth/callback?otp=…`. The SP **must** implement that path (or IdP `APP_URL` must be changed in lockstep).

Optional:

| Method | Path | Purpose |
| ------ | ---- | ------- |
| POST | `/api/auth/password-login` | Proxy email/password to `{IDP_ISSUER}/auth/password-login` |

### 4.3 Login flow the SP must implement

Execute in this order. Do not skip the backend token exchange.

1. User clicks Sign in on the SP.
2. SP redirects the **browser** to `{IDP_ISSUER}/oauth/login/google` (or `facebook`).
3. User authenticates at the provider. Provider returns to **flex-idp**, not to the SP.
4. flex-idp links the user via gatekeeper and redirects the browser to  
   `{APP_URL}/api/auth/callback?otp=<one-time-code>`.
5. **SP backend** (not the browser) calls:

   ```http
   POST {IDP_ISSUER}/oauth/token
   Content-Type: application/json

   {
     "otp": "<one-time-code>",
     "client_id": "<IDP_CLIENT_ID>",
     "client_secret": "<IDP_CLIENT_SECRET>"
   }
   ```

   Current IdP body uses `otp` (not the OAuth `code` field name). Match the live IdP.

6. On success, IdP returns `{ "access_token", "token_type": "Bearer", "expires_in" }`.
7. SP stores `access_token` in an **HttpOnly** cookie (and/or accepts `Authorization: Bearer` on APIs). Set `Secure` and `SameSite=Lax` in production.
8. Redirect the user to the SP home/dashboard route.

The OTP is single-use and short-lived. If exchange fails, send the user back to login. Do not retry a consumed OTP.

### 4.4 JWT verification the SP must perform on every protected request

Fail closed. If any check fails → **401** (or 403 if `aud` is wrong).

1. Read the token from the HttpOnly cookie or `Authorization: Bearer`.
2. Load the IdP public key: from configured public JWK, or `GET {IDP_ISSUER}/jwks` (cache by `kid`; refresh if `kid` is unknown).
3. Verify **RS256** signature. Reject `alg` other than RS256.
4. Require `iss === IDP_ISSUER`.
5. Require `aud === IDP_CLIENT_ID` for this SP.
6. Require `exp` in the future (allow small clock skew).
7. Treat `sub` as the stable user id. Do **not** use `email` as the primary key.
8. If the SP uses `email` as proof of mailbox (link, notify, enroll): require **`email_verified === true`** (JSON boolean). Missing or `false` is not verified.
9. Use `role` only as a hint from gatekeeper; the SP may apply stricter local ACLs.

Typical claims: `sub`, `email`, `email_verified`, `name`, `picture`, `provider`, `role`, `aud`, `iss`, `iat`, `exp`.

### 4.5 Authorization and data (SP only)

After the JWT is valid:

1. Map `sub` (preferred) to the SP’s local user/candidate/account row.
2. If linking a pre-imported shell by email: only when `email_verified === true`, exactly one match, and no conflicting identity. Otherwise fail closed.
3. Apply SP rules (dashboard role, **exam schedule**, feature flag). Deny with **403** when identity is valid but not authorized.
4. Read/write **only the SP database** for app data.
5. If the SP issues its own session/exam JWT, sign it with the **SP’s** secret. Never ask flex-idp to mint app tokens.

### 4.6 What the SP must never do

- Store or log `IDP_CLIENT_SECRET` in frontend code.
- Send Google authorization codes to the SP (the IdP owns that exchange).
- Trust a JWT from any issuer other than `IDP_ISSUER`.
- Treat Facebook email as verified (`email_verified` is false).
- Auto-merge two local accounts because the emails match.
- Put IdP private keys or `SERVICE_CLIENT_SECRET` in git.

### 4.7 SP smoke tests (local / staging)

| Step | Expected |
| ---- | -------- |
| Open SP login, choose Google | Browser lands on Google via flex-idp |
| Complete Google login | Browser returns to `{SP}/api/auth/callback?otp=…` |
| Callback | Cookie set; user sees authenticated UI |
| `GET /api/auth/me` | 200 with `sub` / `email` / `email_verified` |
| Call a protected API without cookie | 401 |
| Tampered or expired token | 401 |
| Token with wrong `aud` | 403 |
| User not allowed by SP rules | 403, no privileged action |
| Logout | Cookie cleared; `/me` is 401 |

---

## 5. Password login (optional)

Only if IdP has `USER_STORE_PASSWORD_URL` and the SP shows a password form:

1. Browser `POST` email/password to **SP** `/api/auth/password-login` (not to gatekeeper from the browser).
2. SP backend `POST`s `{IDP_ISSUER}/auth/password-login`.
3. IdP asks gatekeeper to verify the password.
4. SP stores the returned `access_token` the same way as SSO.
5. SP still verifies the JWT on later requests.

Passwords must not be stored on the SP or in `idp_db`.

---

## 6. Current limits (read before onboarding a second SP)

| Limit | Impact |
| ----- | ------ |
| One `SERVICE_CLIENT_ID` | Second SP cannot have its own `aud` / secret yet |
| One `APP_URL` | Callback host is fixed to that origin |
| Facebook | Optional later phase; disabled unless `IDP_ENABLE_FACEBOOK=1`. Mailbox not verified |
| Microsoft 365 | Optional later phase; not offered by flex-idp today |

---

## 7. Related documents

| Document | Use |
| -------- | --- |
| [oauth-sp-jwt-contract.md](./oauth-sp-jwt-contract.md) | Claim rules |
| [deploy-platform-env.md](./deploy-platform-env.md) | IdP env names |
| [sp-integration-design.md](./sp-integration-design.md) | Architecture notes and multi-SP target |
| [google-oauth-verification.md](./google-oauth-verification.md) | Google console (IdP host only) |
| Dashboard `.env.example` | Working SP env names |
