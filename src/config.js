"use strict";
const path = require("path");
require("dotenv").config();

const resolve = (p) => (p && path.isAbsolute(p)) ? p : path.resolve(__dirname, "..", p || "");

const defaultIssuer = process.env.IDP_ISSUER || "http://localhost:4100";

module.exports = {
  port: Number(process.env.IDP_PORT || 4100),
  issuer: defaultIssuer,
  brand: {
    // Google OAuth consent screen & public pages (recommended: Flexavior IDP)
    appName: process.env.IDP_APP_NAME || "FlexaviorIDP",
    supportEmail: process.env.IDP_SUPPORT_EMAIL || "enquiry@flexavior.com",
    enquiryUrl:
      process.env.IDP_ENQUIRY_URL || "https://www.flexavior.com/generalEnquiryGCP",
    policyUpdated: process.env.IDP_POLICY_UPDATED || "2026-12-15",
    logoUrl:
      process.env.IDP_LOGO_URL ||
      (defaultIssuer.replace(/\/$/, "") + "/brand/logo.svg"),
  },
  appUrl: process.env.APP_URL || "http://localhost:3000",
  clientId: process.env.SERVICE_CLIENT_ID || "user-dashboard",
  clientSecret: process.env.SERVICE_CLIENT_SECRET || "local-dev-secret",
  jwk: {
    // local = file paths (prototype / mounted volume); env = JSON in env; s3 = enterprise object store
    mode: (process.env.IDP_JWK_MODE || "local").toLowerCase(),
    // local only: auto-generate missing keys (1 for dev/ephemeral). Enterprise: set 0.
    allowGenerate: process.env.IDP_JWK_ALLOW_GENERATE !== "0",
    privatePath: resolvePath(process.env.IDP_PRIVATE_JWK, "./keys/private.jwk"),
    publicPath: resolvePath(process.env.IDP_PUBLIC_JWK, "./keys/public.jwk"),
    privateJson: process.env.IDP_PRIVATE_JWK_JSON || "",
    publicJson: process.env.IDP_PUBLIC_JWK_JSON || "",
    s3: {
      bucket: process.env.IDP_JWK_S3_BUCKET || "",
      privateKey: process.env.IDP_JWK_S3_PRIVATE_KEY || "idp/private.jwk",
      publicKey: process.env.IDP_JWK_S3_PUBLIC_KEY || "idp/public.jwk",
      region: process.env.AWS_REGION || process.env.IDP_JWK_S3_REGION || "us-east-1",
      endpoint: process.env.IDP_JWK_S3_ENDPOINT || "",
      forcePathStyle: process.env.IDP_JWK_S3_FORCE_PATH_STYLE === "1",
    },
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  },
  facebook: {
    appId: process.env.FACEBOOK_APP_ID || "",
    appSecret: process.env.FACEBOOK_APP_SECRET || "",
    // Optional later phase. Default off: Graph has no OIDC email_verified.
    enabled: process.env.IDP_ENABLE_FACEBOOK === "1",
  },
  // Google/Facebook SSO is an "extra" service for authorized domains only.
  // Empty list = no domain restriction (the business link API still gates access).
  allowedDomains: (process.env.IDP_ALLOWED_DOMAINS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
  userStore: {
    mode: process.env.USER_STORE_MODE || "api", // api | memory
    apiUrl: process.env.USER_STORE_API_URL || "",
    apiKey: process.env.USER_STORE_API_KEY || "",
    // Password-login verification endpoint on the business system (gatekeeper).
    passwordUrl: process.env.USER_STORE_PASSWORD_URL || "",
    // Notification endpoint (Laravel Mail) used to email the current session
    // holder when a login from a different geo/location is denied.
    notifyUrl: process.env.USER_STORE_NOTIFY_URL || "",
  },
  // Session policy.
  //   sessionTtlS  : JWT + session lifetime (default 1 hour).
  //   policy       : "single-geo" restricts each user to ONE active session and
  //                  DENIES a new login from a different public IP.
  sessionTtlS: Number(process.env.IDP_SESSION_TTL || 3600),
  sessionPolicy: process.env.IDP_SESSION_POLICY || "single-geo",
  // OIDC §5.1: block user-store link when email_verified is not true (set 0 to allow dev only).
  requireEmailVerified: process.env.IDP_REQUIRE_EMAIL_VERIFIED !== "0",
  // Behind TLS reverse proxy (PaaS): set IDP_TRUST_PROXY=1 so req.ip uses X-Forwarded-For.
  trustProxy: parseTrustProxy(process.env.IDP_TRUST_PROXY),
  // The IdP's OWN database (idp_db). Separate from the business database.
  idpDb: {
    host: process.env.IDP_DB_HOST || "localhost",
    port: Number(process.env.IDP_DB_PORT || 3306),
    user: process.env.IDP_DB_USER || "idp",
    password: process.env.IDP_DB_PASSWORD || "",
    database: process.env.IDP_DB_NAME || "idp_db",
    // Empty host => in-memory fallback (dev) so the service still boots.
    enabled: !!(process.env.IDP_DB_HOST && process.env.IDP_DB_NAME),
    applySchema: process.env.IDP_DB_AUTO_SCHEMA === "1",
  },
};

function resolvePath(p, fallback) {
  if (!p) return path.resolve(__dirname, "..", fallback);
  return path.isAbsolute(p) ? p : path.resolve(__dirname, "..", p);
}

function parseTrustProxy(raw) {
  if (raw == null || raw === "") return false;
  const s = String(raw).trim().toLowerCase();
  if (s === "0" || s === "false" || s === "no") return false;
  if (s === "1" || s === "true" || s === "yes") return 1;
  const n = Number(s);
  if (Number.isFinite(n) && n >= 0) return n;
  return false;
}