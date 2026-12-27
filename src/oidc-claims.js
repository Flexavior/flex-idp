"use strict";
/**
 * OpenID Connect claim handling (OIDC Core §5.1 — email_verified).
 * Pure functions for provider responses; no I/O.
 */

/**
 * True only when the OP asserts email_verified as JSON boolean true.
 * Missing, false, or non-boolean → not verified.
 */
function googleEmailVerifiedFromUserinfo(me) {
  if (!me || typeof me !== "object") return false;
  return me.email_verified === true;
}

/**
 * Optional: read email_verified from a decoded Google ID token payload (same rule).
 */
function googleEmailVerifiedFromIdTokenPayload(payload) {
  if (!payload || typeof payload !== "object") return false;
  return payload.email_verified === true;
}

function normalizeGoogleProfile(me) {
  const emailVerified = googleEmailVerifiedFromUserinfo(me);
  return {
    externalId: String(me.sub || ""),
    provider: "google",
    email: typeof me.email === "string" ? me.email : "",
    name: me.name || me.given_name || "",
    picture: typeof me.picture === "string" ? me.picture : "",
    emailVerified,
  };
}

/**
 * Facebook Graph does not provide OIDC email_verified. Never infer true from email presence.
 */
function normalizeFacebookProfile(me) {
  return {
    externalId: String(me.id || ""),
    provider: "facebook",
    email: typeof me.email === "string" ? me.email : "",
    name: typeof me.name === "string" ? me.name : "",
    picture: (me.picture && me.picture.data && me.picture.data.url) || "",
    emailVerified: false,
  };
}

module.exports = {
  googleEmailVerifiedFromUserinfo,
  googleEmailVerifiedFromIdTokenPayload,
  normalizeGoogleProfile,
  normalizeFacebookProfile,
};