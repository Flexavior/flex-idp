"use strict";
/**
 * Generate the IdP RSA signing keys (JWK files). Run: npm run keys
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
const config = require("../src/config");
const { loadLocalJwk } = require("../src/jwk-load");

(async () => {
  const fs = require("fs");
  const created = !fs.existsSync(config.jwk.privatePath);
  // Always write local files (ignores IDP_JWK_MODE=s3|env) for upload to S3 or platform mount.
  const localCfg = {
    ...config,
    jwk: { ...config.jwk, mode: "local", allowGenerate: true },
  };
  const { publicJwk } = loadLocalJwk(localCfg);
  console.log(`[idp:keys] ${created ? "generated fresh" : "loaded existing"} RSA key pair:`);
  console.log(`  private : ${config.jwk.privatePath}`);
  console.log(`  public  : ${config.jwk.publicPath}`);
  console.log(`  kid     : ${publicJwk.kid || "(none)"}`);
})().catch((e) => {
  console.error("[idp:keys] error", e);
  process.exit(1);
});