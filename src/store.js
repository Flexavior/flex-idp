"use strict";
/**
 * UserStoreLink — how the IdP links a verified OAuth profile to a BUSINESS user.
 *
 * IMPORTANT (architecture):
 *   The IdP owns its own database (idp_db) for accounts/codes/sessions.
 *   It does NOT read the business database directly. Instead it talks to the
 *   third-party backend API (e.g. the Laravel "TRAINING WORKFORCE 2" service) to look
 *   up / create the business user from the verified OAuth profile.
 *
 * Modes:
 *   api    (default/recommended) — POST the verified profile to USER_STORE_API_URL
 *                                  with `Authorization: Bearer <USER_STORE_API_KEY>`.
 *   memory — in-process fallback for local development only (no persistence).
 */

function createStoreLink(cfg) {
  const mode = cfg.userStore.mode || "api";

  if (mode === "api") {
    return { mode, async findOrCreate(profile) { return byApi(cfg, profile); } };
  }

  // memory (dev only)
  const map = new Map();
  return {
    mode,
    async findOrCreate(profile) {
      const ext = profile.externalId || profile.providerId || "x";
      const key = `${profile.provider || "?"}:${ext}`;
      if (map.has(key)) return map.get(key);
      const rec = {
        id: `u-${String(ext).slice(0, 12)}`,
        email: profile.email || "",
        name: profile.name || "",
        role: "viewer",
        emailVerified: profile.emailVerified === true,
      };
      map.set(key, rec);
      return rec;
    },
  };
}

/**
 * Third-party user-database API contract:
 *
 * REQUEST  POST <USER_STORE_API_URL>
 *   headers: { "content-type": "application/json",
 *              authorization: "Bearer <USER_STORE_API_KEY>" }
 *   body: {
 *     provider:  "google" | "facebook",
 *     providerId: "<id from the external provider>",
 *     email:      "<verified email>",
 *     name:       "<display name>",
 *     picture:    "<url>",
 *     verified:        <bool>  (legacy — same as email_verified)
 *     email_verified:  <bool>  (OIDC §5.1)
 *   }
 *
 * RESPONSE (2xx): { data: { id: <business user id>, email?, name?, role? } }
 *   - `id` is the business user's id (stored as accounts.linked_user_id and used
 *     as the JWT `sub`).
 *   - `role` drives authorization in the dashboard.
 * An error response (non-2xx) causes login to fail with authentication_failed.
 */
async function byApi(cfg, profile) {
  if (!cfg.userStore.apiUrl) throw new Error("USER_STORE_API_URL not configured for api mode");
  const resp = await fetch(cfg.userStore.apiUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-idp-key": cfg.userStore.apiKey,
      authorization: cfg.userStore.apiKey ? `Bearer ${cfg.userStore.apiKey}` : "",
    },
    body: JSON.stringify({
      providerId: profile.externalId || profile.providerId || "",
      provider: profile.provider,
      externalId: profile.externalId || profile.providerId || "",
      email: profile.email || "",
      name: profile.name || "",
      picture: profile.picture || "",
      verified: profile.emailVerified === true,
      email_verified: profile.emailVerified === true,
    }),
  });

  let json;
  try {
    json = await resp.json();
  } catch {
    json = {};
  }
  // Discard the API key header so it's never logged/forwarded.
  if (!resp.ok) {
    throw new Error(
      json && json.message
        ? `User backend rejected profile: ${json.message}`
        : `User backend returned HTTP ${resp.status}`
    );
  }

  // Accept either { id } or { data: { id } } for flexibility across backends.
  const data = json && json.data ? json.data : json;
  if (!data || data.id === null || data.id === undefined) {
    throw new Error("Third-party user backend did not return a user id");
  }

  return {
    id: String(data.id),
    email: data.email || profile.email || "",
    name: data.name || profile.name || "",
    role: typeof data.role === "string" && data.role ? data.role : "viewer",
  };
}

module.exports = { createStoreLink };