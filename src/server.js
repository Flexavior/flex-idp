"use strict";
/**
 * IAD Identity — reusable IdP-style SSO.
 *
 * Authorization Code flow:
 *   1. Browser -> /oauth/login/:provider
 *   2. IdP redirects to Google/Facebook; provider calls back /oauth/callback/:provider
 *   3. IdP exchanges code server-side, verifies profile, links/creates the user through
 *      UserStore, then redirects the browser back to APP_URL/callback with a one-time code.
 *   4. Dashboard swaps that code for a signed RS256 JWT via POST /oauth/token.
 *
 * JWKS endpoint lets any other project verify tokens directly.
 */
const express = require("express");
const path = require("path");
const crypto = require("crypto");
const { registerLegalRoutes } = require("./legal-pages");
const { createJwkFiles, toPrivateKey, signJwt } = require("./keys");
const oauth = require("./oauth");
const { createStoreLink } = require("./store");
const { createIdpStore } = require("./db");

const allowedChars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghjkmnpqrstuvwxyz";

async function start(cfg) {
  const { privateJwk } = await createJwkFiles(cfg);
  const privateKeyObject = await toPrivateKey(privateJwk);
  const kid = privateJwk.kid || crypto.randomUUID().slice(0, 8);
  const store = createStoreLink(cfg);
  const db = await createIdpStore(cfg);

  // Surface the #1 SSO misconfiguration early instead of failing mid-login.
  if (store.mode === "api" && !cfg.userStore.apiUrl) {
    console.warn(
      "[iad-idp] USER_STORE_MODE=api but USER_STORE_API_URL is empty — SSO logins will fail.\n" +
      "          Set it to the business system's link endpoint (e.g. flex-gatekeeper /link),\n" +
      "          or set USER_STORE_MODE=memory for a local-only test."
    );
  }
  if (cfg.allowedDomains.length) {
    console.log(`[iad-idp] SSO domain allowlist: ${cfg.allowedDomains.join(", ")}`);
  }

  /**
   * Enforce single-geo session policy and mint the JWT.
   * Rules:
   *   - one active session per account; a login from a DIFFERENT public IP is
   *     DENIED (treat as a different geo/location).
   *   - on deny: audit "login.concurrent-denied" + notify the existing session
   *     holder (email via the gatekeeper notify endpoint).
   *   - on allow: write a sessions row (ip + user-agent) + audit "login.success".
   * Passwords NEVER reach this IdP — identity is attested by the business system.
   */
  async function issueAuthenticatedLogin({ account, provider, email, emailVerified, ip, userAgent }) {
    let sessionCheck = null;
    if (cfg.sessionPolicy === "single-geo" && account && account.id != null) {
      sessionCheck = await db.activeSessionFrom(account.id, ip).catch(() => null);
      if (sessionCheck && sessionCheck.denied && sessionCheck.existing) {
        await db.audit({
          accountId: account.id,
          action: "login.concurrent-denied",
          provider,
          outcome: "deny",
          ip,
          userAgent,
          detail: {
            reason: "different_public_ip",
            existing_ip: sessionCheck.existing.ip,
          },
        });
        // Ask the business system to email the current session holder.
        if (cfg.userStore.notifyUrl) {
          fetch(cfg.userStore.notifyUrl, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: cfg.userStore.apiKey ? `Bearer ${cfg.userStore.apiKey}` : "",
            },
            body: JSON.stringify({
              email,
              subject: "New sign-in attempt blocked",
              message: "A sign-in from a different location was denied. If this was not you, change your password.",
              currentIp: sessionCheck.existing.ip,
              currentUserAgent: userAgent || "",
            }),
          }).catch(() => {});
        }
        const err = new Error("concurrent_session_denied_different_location");
        err.code = 409;
        throw err;
      }
    }

    const token = await signJwt(
      {
        sub: account.id,
        email: account.email || email || "",
        email_verified: emailVerified === true,
        name: account.name || "",
        picture: (account && account.picture) || "",
        provider,
        aud: cfg.clientId,
        role: account.role || "viewer",
      },
      privateKeyObject,
      kid,
      cfg.issuer,
      cfg.sessionTtlS
    );

    const sessionId = crypto.randomUUID();
    const expires = new Date(Date.now() + cfg.sessionTtlS * 1000);
    await db.createSession({
      id: sessionId,
      accountId: account.id,
      userId: null,
      linkedUserId: account.id,
      tokenHash: sha256(token),
      ip: ip || "",
      userAgent: userAgent || null,
      provider,
      expiresAt: expires,
    }).catch((e) => console.warn("[idp] createSession failed", e.message));

    await db.audit({
      accountId: account.id,
      action: "login.success",
      provider,
      outcome: "allow",
      ip,
      userAgent,
      detail: { session_id: sessionId },
    });

    return { token, sessionId, expires };
  }

  const app = express();
  app.disable("x-powered-by");
  if (cfg.trustProxy !== false) {
    app.set("trust proxy", cfg.trustProxy);
  }
  const resolveClientIp = createClientIpResolver(cfg);
  app.use(express.json());
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  app.get("/health", (req, res) => res.json({ ok: true, issuer: cfg.issuer, app: cfg.brand.appName }));

  const publicDir = path.join(__dirname, "..", "public");
  app.use("/brand", express.static(path.join(publicDir, "brand"), { maxAge: "1h", fallthrough: true }));
  registerLegalRoutes(app, cfg);

  // Public signing keys for downstream verifiers.
  app.get("/jwks", async (req, res) => {
    const { publicJwk } = await createJwkFiles(cfg);
    res.json({ keys: [publicJwk] });
  });

  // Start SSO for a provider.
  app.get("/oauth/login/:provider", async (req, res) => {
    const providerName = req.params.provider;
    let provider;
    try {
      provider = providerByName(providerName);
    } catch (e) {
      const code = e.code === 501 ? 501 : 400;
      return res.status(code).send({ error: e.message || "unsupported_provider" });
    }
    const redirectUri = `${cfg.issuer}/oauth/callback/${providerName}`;
    const state = randomToken(32);
    try {
      await db.saveOAuthState(state, providerName, new Date(Date.now() + 10 * 60 * 1000));
    } catch (e) {
      console.warn("[idp] saveOAuthState failed", e.message);
      return res.status(503).send({ error: "oauth_state_unavailable" });
    }
    res.redirect(provider.authUri(redirectUri, state));
  });

  // OAuth provider calls back here.
  app.get("/oauth/callback/:provider", async (req, res) => {
    const providerName = req.params.provider;
    const code = req.query.code;
    const state = req.query.state;
    if (!code || !state) return res.status(400).send({ error: "missing_parameters" });
    try {
      const stateOk = await db.consumeOAuthState(state, providerName).catch(() => false);
      if (!stateOk) return res.status(400).send({ error: "invalid_state" });

      let provider;
      try {
        provider = providerByName(providerName);
      } catch (e) {
        const code = e.code === 501 ? 501 : 400;
        return res.status(code).send({ error: e.message || "unsupported_provider" });
      }
      const redirectUri = `${cfg.issuer}/oauth/callback/${providerName}`;
      const profile = await provider.profile(code, redirectUri);

      // Google/Facebook SSO is an extra service restricted to authorized domains.
      if (cfg.allowedDomains.length && !emailDomainAllowed(profile.email, cfg.allowedDomains)) {
        return res.status(403).send({ error: "domain_not_allowed", detail: "This email domain is not authorized for SSO" });
      }

      if (cfg.requireEmailVerified && profile.emailVerified !== true) {
        await db.audit({
          accountId: null,
          action: "login.email_unverified",
          provider: profile.provider,
          outcome: "deny",
          ip: resolveClientIp(req),
          userAgent: req.headers["user-agent"] || "",
          detail: { external_id: profile.externalId },
        }).catch(() => {});
        return res.status(403).send({
          error: "email_not_verified",
          detail: "OIDC email_verified must be true for account linking",
        });
      }

      const account = await store.findOrCreate(profile);

      // Enforce single-geo session + mint JWT (writes session + audit). The
      // redirect flow can't surface a JSON 409 body cleanly, so we redirect to a
      // plain error page on concurrent-session denial.
      let issued;
      try {
        issued = await issueAuthenticatedLogin({
          account,
          provider: profile.provider,
          email: account.email || profile.email,
          emailVerified: profile.emailVerified === true,
          ip: resolveClientIp(req),
          userAgent: req.headers["user-agent"] || "",
        });
      } catch (e) {
        if (e.code === 409) {
          return res.status(409).send({ error: "concurrent_session_denied_different_location", detail: e.message });
        }
        throw e;
      }

      const token = issued.token;
      const otCode = randomToken(48);
      // Persist the one-time code in the IdP's own DB (idp_db) for the dashboard
      // to exchange. Single-use, expires in 60s.
      await db.saveCode(otCode, account.id, token, new Date(Date.now() + 60_000));

      const frontend = new URL(cfg.appUrl);
      frontend.pathname = "/api/auth/callback";
      frontend.searchParams.set("otp", otCode);
      return res.redirect(frontend.toString());
    } catch (err) {
      return res.status(401).send({ error: "authentication_failed", detail: err.message });
    }
  });

  // Exchange the one-time code for a signed JWT (single-use; consumed in idp_db).
  app.post("/oauth/token", async (req, res) => {
    const { otp, client_id, client_secret } = req.body || {};
    const validClient = client_id === cfg.clientId && client_secret === cfg.clientSecret;
    if (!validClient) return res.status(401).send({ error: "invalid_client" });

    const entry = await db.consumeCode(otp).catch(() => null);
    if (!entry || !entry.token || new Date(entry.expires_at).getTime() <= Date.now()) {
      return res.status(400).send({ error: "invalid_grant" });
    }
    return res.json({ access_token: entry.token, token_type: "Bearer", expires_in: cfg.sessionTtlS });
  });

  // Password login: the dashboard sends email+password; the IdP forwards them to
  // the BUSINESS system (gatekeeper verify-password) where verification happens.
  // NO password is ever stored or retained in idp_db — the IdP only receives an
  // attestation back and mints the JWT.
  app.post("/auth/password-login", async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).send({ error: "email_and_password_required" });
    if (!cfg.userStore.passwordUrl) {
      return res.status(501).send({ error: "password_login_not_configured", detail: "USER_STORE_PASSWORD_URL not set" });
    }

    const ip = resolveClientIp(req);
    // Prefer the browser UA forwarded by the dashboard (x-user-agent); the raw
    // user-agent here is the dashboard's own server-to-server fetch ("node").
    const userAgent = req.headers["x-user-agent"] || req.headers["user-agent"] || "";

    // 1) Ask the business system to verify credentials + dashboard role (password never
    //    leaves the vhost; the gatekeeper runs Hash::check against its own users).
    let identity;
    try {
      const resp = await fetch(cfg.userStore.passwordUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: cfg.userStore.apiKey ? `Bearer ${cfg.userStore.apiKey}` : "",
          "x-forwarded-for": ip,
          "x-user-agent": userAgent,
        },
        body: JSON.stringify({ email, password }),
      });
      const body = await resp.json();
      if (!resp.ok) {
        return res.status(resp.status).send({ error: body.error || "password_login_failed", detail: body.detail });
      }
      identity = body.data || body;
    } catch (e) {
      return res.status(502).send({ error: "business_verification_unreachable", detail: e.message });
    }

    if (!identity || identity.id == null) {
      return res.status(401).send({ error: "authentication_failed" });
    }

    // 2) Enforce single-geo session + mint JWT + audit (password path).
    try {
      const pwEmailVerified = identity.email_verified === true || identity.emailVerified === true;
      const issued = await issueAuthenticatedLogin({
        account: {
          id: identity.id,
          email: identity.email || email,
          name: identity.name || "",
          role: identity.role || "viewer",
        },
        provider: "local", // business-system credential login
        email: identity.email || email,
        emailVerified: pwEmailVerified,
        ip,
        userAgent,
      });
      return res.json({
        access_token: issued.token,
        token_type: "Bearer",
        expires_in: cfg.sessionTtlS,
        user: { id: identity.id, email: identity.email || email, name: identity.name || "", role: identity.role || "viewer" },
      });
    } catch (e) {
      if (e.code === 409) return res.status(409).send({ error: "concurrent_session_denied_different_location", detail: e.message });
      throw e;
    }
  });

  return app;
}
function providerByName(name) {
  const cfg = require("./config");
  if (name === "google") {
    if (!cfg.google.clientId || !cfg.google.clientSecret) throw new Error("GOOGLE_CLIENT_ID / SECRET missing");
    return oauth.google(cfg.google);
  }
  if (name === "facebook") {
    if (!cfg.facebook.enabled) {
      const err = new Error("facebook_sso_disabled");
      err.code = 501;
      throw err;
    }
    if (!cfg.facebook.appId || !cfg.facebook.appSecret) throw new Error("FACEBOOK_APP_ID / SECRET missing");
    return oauth.facebook(cfg.facebook);
  }
  throw new Error(`Unsupported provider: ${name}`);
}

function randomToken(len) {
  const buf = crypto.randomBytes(len);
  let out = "";
  for (const b of buf) out += allowedChars[b % allowedChars.length];
  return out.slice(0, len);
}

function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

/** Client IP: use Express `req.ip` only when trust proxy is enabled in config. */
function createClientIpResolver(cfg) {
  return function resolveClientIp(req) {
    if (cfg.trustProxy !== false) {
      if (req.ip) return req.ip;
    }
    return req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : "";
  };
}

/** True when the profile email ends with one of the configured @domains. */
function emailDomainAllowed(email, allowedDomains) {
  const at = String(email || "").lastIndexOf("@");
  if (at < 0) return false;
  const domain = String(email).slice(at + 1).toLowerCase();
  return allowedDomains.includes(domain);
}

const config = require("./config");

if (require.main === module) {
  Promise.resolve(start(config))
    .then((app) => {
      app.listen(config.port, () => {
        console.log(`[iad-idp] listening on ${config.issuer} (port ${config.port}, userStore=${config.userStore.mode})`);
      });
    })
    .catch((e) => {
      console.error("[iad-idp] startup error", e);
      process.exit(1);
    });
}

module.exports = { start };