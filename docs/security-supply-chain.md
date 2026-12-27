# Supply chain & runtime security — flexavior-idp

Aligned with **T2** harness checks and current **npm** / **Node** advisories (2026-01).

## Node.js runtime

| Policy | Value |
| ------ | ----- |
| `package.json` `engines.node` | **`>=20.11.0`** (Active LTS line; Node 18 is EOL) |
| Production | Use **Node 22 LTS** (or current Active LTS) on PaaS/VM |
| Local dev | Node 20+; verify with `node -v` before ship |

Platform: set `NODE_VERSION=22` (Render/DO) or equivalent.

## npm audit (production deps)

| Action | Detail |
| ------ | ------ |
| Command | `npm ci --omit=dev` then `npm audit --omit=dev` |
| Target | **0 vulnerabilities** at ship gates |
| Express 4.x + `qs` | `package.json` **`overrides.qs: ^6.16.0`** — clears GHSA-4mjr-xmp4-gh2g, GHSA-6pq8-jhm2-2vcw (Express 4.22.2 still declares `~6.15.1`; override pins patched tree) |
| Prior fixes | `npm audit fix` — body-parser, proxy-addr (high/critical) via Express 4.22.2 tree |
| mysql2 GHSA-f763-mv98-7rv9 / CVE-2026-139877 | Pin **`mysql2@^3.25.0`** (lockfile ≥ 3.25.0). Text-protocol `query()` escaping is unsafe on servers with `NO_BACKSLASH_ESCAPES`. `execute()` was unaffected; IdP uses `pool.query()` with placeholders — still upgrade. |

Re-run after any dependency bump:

```bash
npm install
npm audit --omit=dev
node -e "require('./src/config')"
```

## CVE-2026-140097 (Vite dev server — not in flex-idp runtime)

**CVE-2026-140097** affects **Vite** (and vite-plus) when the **development server** is exposed to the network (`--host` / `server.host`). flex-idp is **Express-only** in production (`npm start`); it does **not** depend on Vite. **No action on flex-idp ship** for this CVE.

If other repos in the Flexavior workspace use Vite locally, upgrade to patched releases (e.g. 6.4.6+, 7.3.8+, 8.1.7+) and keep dev servers on `127.0.0.1`.

## CVE notes (express / qs)

- **GHSA-jqcg-44mw-7w3h** (`proxy-addr`) — relevant to trusted proxy IP; patch via updated Express transitive deps.
- **GHSA-4mjr-xmp4-gh2g** (`qs` `stringify` / `isBuffer`) — IdP uses `express.json()` and standard query parse; override to **`qs@6.16+`** for scanner cleanliness and defense in depth.

Do not use `npm audit fix --force` unless planning an **Express 5** migration.

## Optional S3 SDK

`@aws-sdk/client-s3` is **optional** (`IDP_JWK_MODE=s3`). Keep audited with the same `npm audit --omit=dev` when enabled.

## ghUpload mirror (`P:\` / cloud drive) vs production secrets

| Layer | Role |
| ----- | ---- |
| **Laragon source** | `c:\laragon\www\IAD\flex-idp` — development |
| **ghUpload** (`P:\ghUpload\flex-idp`) | **Code staging** for GitHub Desktop / `git push` — storage extension only |
| **Production** | **S3** private bucket (SSE-**KMS**, tight **ACL**/IAM); runtime env on PaaS; **`IDP_JWK_MODE=s3` or `env`** |

`/sync-incremental-mirror` **never copies** `.env`, `keys/`, or `*.jwk` to ghUpload. If those exist on `P:\` from old tests, **delete locally** before push — cloud sync must not be treated as a secret vault.

Affirmation at mirror time: type **`YES`** when the global sync script prompts (see `%USERPROFILE%\.cursor\scripts\README.md`).