"use strict";
/**
 * Load IdP signing JWKs by tier:
 *   local — file paths (prototype: may auto-generate on ephemeral disk)
 *   env   — inline JSON in environment (enterprise, no disk)
 *   s3    — fetch once at startup from private bucket (enterprise)
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function parseJwkJson(raw, label) {
  if (!raw || !String(raw).trim()) {
    throw new Error(`${label} is empty`);
  }
  let obj;
  try {
    obj = JSON.parse(String(raw).trim());
  } catch (e) {
    throw new Error(`${label} is not valid JSON: ${e.message}`);
  }
  if (!obj || obj.kty !== "RSA") {
    throw new Error(`${label} must be an RSA JWK (kty=RSA)`);
  }
  return obj;
}

function writeJsonAtomic(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
  fs.renameSync(tmp, filePath);
}

function readJwkFiles(cfg) {
  const privateJwk = JSON.parse(fs.readFileSync(cfg.jwk.privatePath, "utf8"));
  const publicJwk = JSON.parse(fs.readFileSync(cfg.jwk.publicPath, "utf8"));
  return { privateJwk, publicJwk };
}

function loadLocalJwk(cfg) {
  const privPath = cfg.jwk.privatePath;
  const pubPath = cfg.jwk.publicPath;
  if (fs.existsSync(privPath) && fs.existsSync(pubPath)) {
    return readJwkFiles(cfg);
  }
  if (!cfg.jwk.allowGenerate) {
    throw new Error(
      "[idp] RSA JWK files missing and IDP_JWK_ALLOW_GENERATE=0 — mount keys, use IDP_JWK_MODE=env|s3, or run npm run keys once"
    );
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const privateJwk = privateKey.export({ format: "jwk" });
  const publicJwk = publicKey.export({ format: "jwk" });
  writeJsonAtomic(privPath, privateJwk);
  writeJsonAtomic(pubPath, publicJwk);
  console.warn(
    `[idp] Generated new RSA JWK pair on disk (prototype). Enterprise: use IDP_JWK_MODE=s3 or mounted keys with IDP_JWK_ALLOW_GENERATE=0`
  );
  return { privateJwk, publicJwk };
}

function loadEnvJwk(cfg) {
  const privateJwk = parseJwkJson(cfg.jwk.privateJson, "IDP_PRIVATE_JWK_JSON");
  const publicJwk = parseJwkJson(cfg.jwk.publicJson, "IDP_PUBLIC_JWK_JSON");
  return { privateJwk, publicJwk };
}

async function streamToString(body) {
  if (typeof body.transformToString === "function") {
    return body.transformToString("utf-8");
  }
  const chunks = [];
  for await (const chunk of body) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function loadS3Jwk(cfg) {
  const s3 = cfg.jwk.s3;
  if (!s3.bucket) {
    throw new Error("IDP_JWK_MODE=s3 requires IDP_JWK_S3_BUCKET");
  }
  let S3Client;
  let GetObjectCommand;
  try {
    ({ S3Client, GetObjectCommand } = require("@aws-sdk/client-s3"));
  } catch {
    throw new Error(
      "IDP_JWK_MODE=s3 requires dependency @aws-sdk/client-s3 — run: npm install @aws-sdk/client-s3"
    );
  }
  const clientOpts = { region: s3.region };
  if (s3.endpoint) {
    clientOpts.endpoint = s3.endpoint;
    clientOpts.forcePathStyle = s3.forcePathStyle;
  }
  const client = new S3Client(clientOpts);

  async function getObject(key) {
    const resp = await client.send(
      new GetObjectCommand({ Bucket: s3.bucket, Key: key })
    );
    return streamToString(resp.Body);
  }

  const [privRaw, pubRaw] = await Promise.all([
    getObject(s3.privateKey),
    getObject(s3.publicKey),
  ]);
  const privateJwk = parseJwkJson(privRaw, `s3://${s3.bucket}/${s3.privateKey}`);
  const publicJwk = parseJwkJson(pubRaw, `s3://${s3.bucket}/${s3.publicKey}`);
  console.log(`[idp] Loaded RSA JWK pair from S3 s3://${s3.bucket}/ (${s3.privateKey}, ${s3.publicKey})`);
  return { privateJwk, publicJwk };
}

/**
 * Resolve signing keys for this process lifetime (no per-request S3 calls).
 */
async function resolveJwkPair(cfg) {
  const mode = (cfg.jwk.mode || "local").toLowerCase();
  if (mode === "env") return loadEnvJwk(cfg);
  if (mode === "s3") return loadS3Jwk(cfg);
  if (mode === "local") return loadLocalJwk(cfg);
  throw new Error(`Unknown IDP_JWK_MODE=${mode} (use local, env, or s3)`);
}

module.exports = {
  resolveJwkPair,
  readJwkFiles,
  loadLocalJwk,
  writeJsonAtomic,
};