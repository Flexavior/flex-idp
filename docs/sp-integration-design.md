# Standalone service-provider integration — architecture notes

**Procedures and SP-side steps:** [sp-integration-procedure.md](./sp-integration-procedure.md).  
That procedure is the standard. This page is background only.

flex-idp is a generic IdP worker. It issues identity assertions. It does not know exams, dashboards, SCORM packages, schedules, or application databases.

## Trust split

| Layer | Owner |
| ----- | ----- |
| Google/Facebook OAuth and `email_verified` | flex-idp |
| Business user `id` / `role` | gatekeeper link API |
| RS256 JWT | flex-idp |
| App authorization and app DB | the SP |

## Multi-SP target (not shipped)

Today: one `SERVICE_CLIENT_ID`, one `APP_URL`, JWT `aud` fixed.

Target: register each SP as `client_id` + secret + redirect origin; login with `client_id`; JWT `aud` = that client. No app-specific IdP routes.

## Must-have vs later phase

- **Must:** Google OAuth client on flex-idp; SP confidential client; SP own-database connection.
- **Later / optional:** Facebook SSO, Microsoft 365 OIDC.

## Legacy HS256 launch

Prefer SP verification of the IdP RS256 JWT (same as the dashboard). A thin adapter may wrap that JWT for an older HS256 launch consumer. The adapter stays outside flex-idp. Live exam-engine that still expects HS256 needs that contract choice before IAD → exam go-live.

## Related

- [sp-integration-procedure.md](./sp-integration-procedure.md)
- [oauth-sp-jwt-contract.md](./oauth-sp-jwt-contract.md)
