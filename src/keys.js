"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

/**
 * Key storage uses standard JSON Web Key (JWK) files for portability.
 * We use Node's native KeyObject export/import (format:'jwk') so the JWKs work
 * directly with crypto.createSign / createVerify.
 */

async function ensureJwkFiles(cfg) {
  fs.mkdirSync(path.dirname(cfg.jwk.privatePath), { recursive: true });

  if (fs.existsSync(cfg.jwk.privatePath) && fs.existsSync(cfg.jwk.publicPath)) {
    return readJwkPair(cfg);
  }

  // Generate a fresh RSA key pair and export both keys as JWK (sync, native).
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const privateJwk = privateKey.export({ format: "jwk" });
  const publicJwk = publicKey.export({ format: "jwk" });

  writeJsonAtomic(cfg.jwk.privatePath, privateJwk);
  writeJsonAtomic(cfg.jwk.publicPath, publicJwk);
  return { privateJwk, publicJwk };
}

function readJwkPair(cfg) {
  const privateJwk = JSON.parse(fs.readFileSync(cfg.jwk.privatePath, "utf8"));
  const publicJwk = JSON.parse(fs.readFileSync(cfg.jwk.publicPath, "utf8"));
  return { privateJwk, publicJwk };
}

async function toPrivateKeyObject(privateJwk) {
  return crypto.createPrivateKey({ key: privateJwk, format: "jwk" });
}
async function toPublicKeyObject(publicJwk) {
  return crypto.createPublicKey({ key: publicJwk, format: "jwk" });
}

function writeJsonAtomic(filePath, obj) {
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
  fs.renameSync(tmp, filePath);
}

// ---------------- RS256 JWT primitives ----------------

const b64url = (buf, pad = true) =>
  Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const b64urlDecode = (s, pad = true) => {
  let t = s.replace(/-/g, "+").replace(/_/g, "/");
  if (pad) while (t.length % 4) t += "=";
  return Buffer.from(t, "base64");
};

/**
 * Sign a JWT with RS256 using a crypto KeyObject. The signing input is the
 * ASCII string: base64url(header) + "." + base64url(payload).
 */
async function signJwt(payload, privateKeyObject, kid, issuer, ttlS, nowS = Math.floor(Date.now() / 1000)) {
  const header = { alg: "RS256", typ: "JWT", kid };
  const body = {
    ...payload,
    iss: issuer,
    iat: nowS,
    exp: nowS + ttlS,
  };
  const encHeader = Buffer.from(JSON.stringify(header)).toString("base64url");
  const encPayload = Buffer.from(JSON.stringify(body)).toString("base64url");
  const signingInput = `${encHeader}.${encPayload}`;

  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  // NOTE: createSign's 2nd arg is OPTIONS, not a key — the key must be passed
  // to sign(). Passing it to createSign silently ignores it and sign() throws
  // "No key provided to sign".
  const signature = signer.sign(privateKeyObject);

  return `${signingInput}.${Buffer.from(signature).toString("base64url")}`;
}

/** Verify RS256 signature and return the decoded payload, or throw. */
async function verifyJwt(token, publicKeyObject) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed token");

  const [encHeader, encPayload, encSig] = parts;
  const signingInput = `${encHeader}.${encPayload}`;

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(signingInput);
  // NOTE: createVerify's 2nd arg is OPTIONS, not a key — the key must be the
  // FIRST argument of verify(). Otherwise the signature buffer is treated as
  // the key and Node throws ERR_INVALID_ARG_TYPE ("signature" undefined).
  const ok = verifier.verify(publicKeyObject, Buffer.from(encSig, "base64url"));
  if (!ok) throw new Error("Invalid signature");

  const header = JSON.parse(b64urlDecode(encHeader).toString("utf8"));
  const payload = JSON.parse(b64urlDecode(encPayload).toString("utf8"));

  if (header.alg !== "RS256") throw new Error("Unexpected alg");
  const now = Math.floor(Date.now() / 1000);
  if (payload.exp && now > payload.exp) throw new Error("Token expired");
  if (payload.iat && payload.iat > now + 60) throw new Error("Token issued in the future");

  return payload;
}

module.exports = {
  createJwkFiles: ensureJwkFiles,
  readJwkPair,
  toPrivateKey: toPrivateKeyObject,
  toPublicKey: toPublicKeyObject,
  signJwt,
  verifyJwt,
};