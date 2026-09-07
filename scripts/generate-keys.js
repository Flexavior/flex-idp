"use strict";
/**
 * Generate the IdP RSA signing keys (JWK files). Run: npm run keys
 */
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
const config = require("../src/config");
const { createJwkFiles, readJwkPair } = require("../src/keys");

(async () => {
  const created = !require("fs").existsSync(config.jwk.privatePath);
  const { privateJwk, publicJwk } = await createJwkFiles(config);
  console.log(`[idp:keys] ${created ? "generated fresh" : "loaded existing"} RSA key pair:`);
  console.log(`  private : ${config.jwk.privatePath}`);
  console.log(`  public  : ${config.jwk.publicPath}`);
  console.log(`  kid     : ${publicJwk.kid || "(none)"}`);
})().catch((e) => {
  console.error("[idp:keys] error", e);
  process.exit(1);
});