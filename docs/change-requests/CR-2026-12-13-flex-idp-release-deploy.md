# CR-2026-12-13 — flexavior-idp GitHub release + server deploy (IDP only)

| Field | Value |
| ----- | ----- |
| ID | CR-2026-12-13-flex-idp-release-deploy |
| Product | `flexavior-idp` (`flex-idp/`) |
| Remote | `https://github.com/Flexavior/flex-idp` |
| Risk | 🟠 **AMBER** — public repo push + server deploy; secrets and signing keys must stay off Git |
| Scope boundary | **IdP service only** — no dashboard, gatekeeper, or SQL-audit changes in this CR |

## Summary

Ship the **latest IdP codebase** to the public GitHub repository, then deploy **flex-idp** to the target server/PaaS with production env vars, mounted JWKs, and `idp_db`.  
Security architecture hardening discussed in-session (auth_codes JWT at rest, KMS signing) is **tracked as deferred TIK** — not a gate for this release unless audit blocks ship.

## Why

- Close the gap between IAD workspace source and published `Flexavior/flex-idp`.
- Enable HTTPS SSO + gatekeeper link in a hosted environment per `docs/deploy-platform-env.md`.
- Governance: CR → TIK → §7 evidence before calling deploy Done.

## Out of scope (separate CR)

| Item | Owner |
| ---- | ----- |
| Argon2id password hashes | Business DB / **flex-gatekeeper** (not IdP) |
| Dashboard or analytics deploy | Other CR |
| M365 / Entra SSO | Feature CR |

## Risk controls (must hold)

| Control | Requirement |
| ------- | ------------- |
| Secrets | No `.env`, `keys/private.jwk`, PATs, or API keys in git |
| TLS | `IDP_ISSUER` and `APP_URL` are **https** in non-local env |
| DB | Dedicated `idp_db`; least-privilege user |
| Deploy | **Human approval** before production/UAT server changes (server-environment-guard) |
| Rollback | Previous git tag/commit on platform; DB migrations additive only (`IDP_DB_AUTO_SCHEMA` policy) |

## Rollback

1. Platform: redeploy previous release / git revision.  
2. Keys: keep prior JWK pair until all issued JWTs expire (`IDP_SESSION_TTL`).  
3. GitHub: `git revert` on `main` if bad public commit (no force-push without explicit approval).

## Tables / DB impact

- Ensures / uses existing `idp_db` tables (`schema/idp_db.sql`); **no destructive migration** in this CR.

## CR Definition of Done

| ID | Criterion | Owner |
| -- | --------- | ----- |
| **CR-DOD-1** | `main` on `Flexavior/flex-idp` contains latest ship set (see TIK-001 file list); **no** staged secrets | Operator |
| **CR-DOD-2** | Release tag published (e.g. `v1.1.0` or semver bump in `package.json` aligned with README **v1.1** notes) | Operator |
| **CR-DOD-3** | `/fxv-harness` or milestone quality report recorded; **T4** green for `.gitignore`/secrets; **T2** audit triaged (fix or documented accept) | Agent / Operator |
| **CR-DOD-4** | Server/PaaS deploy completed: env per `docs/deploy-platform-env.md`; JWK mounted; `IDP_DB_*` set | Operator (HITL) |
| **CR-DOD-5** | Post-deploy smokes pass: `GET /health`, `GET /jwks`; Google/Facebook redirect URIs registered | Operator |
| **CR-DOD-6** | TIK-001 and TIK-002 **Closed** with §7 evidence; TIK-003 remains **Open** (backlog) | Operator |
| **CR-DOD-7** | IAD `governance/tickets/INDEX.md` updated with this cycle | Agent |

## Related tickets

| TIK | Title |
| --- | ----- |
| [TIK-2026-12-13-001](../tickets/TIK-2026-12-13-001-github-release.md) | GitHub release |
| [TIK-2026-12-13-002](../tickets/TIK-2026-12-13-002-server-deploy.md) | Server deploy |
| [TIK-2026-12-13-003](../tickets/TIK-2026-12-13-003-auth-at-rest-backlog.md) | Auth at-rest hardening (deferred) |

## Audit trail

1. Drafted from IAD security review (OTP flow, no password in IdP, optional GCM/KMS backlog).
2. Scoped to IdP ship + deploy only for this cycle.