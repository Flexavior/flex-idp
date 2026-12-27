"use strict";
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  googleEmailVerifiedFromUserinfo,
  normalizeGoogleProfile,
  normalizeFacebookProfile,
} = require("../src/oidc-claims");
const oauth = require("../src/oauth");

describe("Google email_verified (OIDC Core §5.1)", () => {
  it("true when Google asserts boolean true", () => {
    assert.equal(googleEmailVerifiedFromUserinfo({ sub: "1", email_verified: true }), true);
    const p = normalizeGoogleProfile({ sub: "g1", email: "a@gmail.com", email_verified: true });
    assert.equal(p.emailVerified, true);
  });

  it("false when Google asserts boolean false", () => {
    assert.equal(googleEmailVerifiedFromUserinfo({ sub: "1", email_verified: false }), false);
    const p = normalizeGoogleProfile({ sub: "g2", email: "a@gmail.com", email_verified: false });
    assert.equal(p.emailVerified, false);
  });

  it("false when claim is missing", () => {
    assert.equal(googleEmailVerifiedFromUserinfo({ sub: "1", email: "a@gmail.com" }), false);
    const p = normalizeGoogleProfile({ sub: "g3", email: "a@gmail.com" });
    assert.equal(p.emailVerified, false);
  });

  it("false for non-boolean email_verified", () => {
    assert.equal(googleEmailVerifiedFromUserinfo({ sub: "1", email_verified: "true" }), false);
    assert.equal(googleEmailVerifiedFromUserinfo({ sub: "1", email_verified: 1 }), false);
  });
});

describe("Facebook profile", () => {
  it("email_verified false when email is present", () => {
    const p = normalizeFacebookProfile({
      id: "fb1",
      name: "Test",
      email: "user@example.com",
      picture: { data: { url: "https://x" } },
    });
    assert.equal(p.email, "user@example.com");
    assert.equal(p.emailVerified, false);
  });

  it("email_verified false without email", () => {
    const p = normalizeFacebookProfile({ id: "fb2", name: "No Email" });
    assert.equal(p.email, "");
    assert.equal(p.emailVerified, false);
  });
});

describe("oauth.js clients load", () => {
  it("exports google and facebook factories", () => {
    assert.equal(typeof oauth.google, "function");
    assert.equal(typeof oauth.facebook, "function");
  });

  it("facebook.profile uses normalizeFacebookProfile (no ReferenceError)", async () => {
    const orig = global.fetch;
    global.fetch = async (url) => {
      const u = String(url);
      if (u.includes("oauth/access_token")) {
        return { ok: true, json: async () => ({ access_token: "tok" }) };
      }
      return {
        ok: true,
        json: async () => ({ id: "fb-live", name: "Fb", email: "fb@example.com" }),
      };
    };
    try {
      const fb = oauth.facebook({ appId: "app", appSecret: "secret" });
      const profile = await fb.profile("code", "https://idp.example/oauth/callback/facebook");
      assert.equal(profile.provider, "facebook");
      assert.equal(profile.externalId, "fb-live");
      assert.equal(profile.emailVerified, false);
    } finally {
      global.fetch = orig;
    }
  });

  it("google.profile trusts userinfo email_verified boolean only", async () => {
    const orig = global.fetch;
    global.fetch = async (url) => {
      const u = String(url);
      if (u.includes("oauth2.googleapis.com/token")) {
        return {
          ok: true,
          json: async () => ({
            access_token: "tok",
            // Unsigned payload must not raise emailVerified when userinfo omits the claim.
            id_token: "x." + Buffer.from(JSON.stringify({ email_verified: true })).toString("base64url") + ".y",
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({ sub: "g-live", email: "g@example.com", name: "G" }),
      };
    };
    try {
      const g = oauth.google({ clientId: "cid", clientSecret: "sec" });
      const profile = await g.profile("code", "https://idp.example/oauth/callback/google");
      assert.equal(profile.provider, "google");
      assert.equal(profile.emailVerified, false);
    } finally {
      global.fetch = orig;
    }
  });
});