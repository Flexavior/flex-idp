"use strict";
/**
 * IdP own-database store (idp_db).
 *
 * Persists the IdP's essential data — accounts, identities, one-time auth
 * codes, audit — into the IdP's PRIVATE database (schema/idp_db.sql). It never
 * touches the business database; the business user is linked only via the
 * third-party API (see store.js).
 *
 * When the DB is not configured (IDP_DB_HOST empty) or unreachable, it falls
 * back to in-memory storage (dev only) so the service still boots.
 */
const mysql = require("mysql2/promise");

async function createIdpStore(cfg) {
  if (!cfg.idpDb.enabled) {
    console.warn("[idp] IDP_DB not configured — using in-memory storage (dev only)");
    return memoryStore();
  }

  let pool;
  try {
    pool = mysql.createPool({
      host: cfg.idpDb.host,
      port: cfg.idpDb.port,
      user: cfg.idpDb.user,
      password: cfg.idpDb.password,
      database: cfg.idpDb.database,
      connectionLimit: 5,
      connectTimeout: 4000,
    });
    await pool.query("SELECT 1");
  } catch (err) {
    console.warn(`[idp] Cannot reach idp_db (${cfg.idpDb.host}) — in-memory (dev). ${err.message}`);
    return memoryStore();
  }

  if (cfg.idpDb.applySchema) await applySchema(pool, cfg.idpDb.database);

  const saveCode = async (otp, accountId, token, expiresAt) => {
    await pool.query(
      "INSERT INTO auth_codes (code, account_id, token, expires_at) VALUES (?, ?, ?, ?)",
      [otp, accountId, token, expiresAt]
    );
  };

  const consumeCode = async (otp) => {
    const [upd] = await pool.query(
      "UPDATE auth_codes SET used_at = NOW() WHERE code = ? AND used_at IS NULL AND expires_at > NOW()",
      [otp]
    );
    if (!upd || !upd.affectedRows) return null;
    const [rows] = await pool.query(
      "SELECT code, account_id, token, expires_at FROM auth_codes WHERE code = ? LIMIT 1",
      [otp]
    );
    return rows.length ? rows[0] : null;
  };

  const saveOAuthState = async (state, provider, expiresAt) => {
    await pool.query(
      "INSERT INTO oauth_states (state, provider, expires_at) VALUES (?, ?, ?)",
      [state, provider, expiresAt]
    );
  };

  const consumeOAuthState = async (state, provider) => {
    const [del] = await pool.query(
      "DELETE FROM oauth_states WHERE state = ? AND provider = ? AND expires_at > NOW()",
      [state, provider]
    );
    return !!(del && del.affectedRows);
  };

  const audit = async (ev) => {
    try {
      await pool.query(
        "INSERT INTO audit_events (account_id, action, provider, outcome, ip, user_agent, detail) VALUES (?,?,?,?,?,?,?)",
        [
          ev.accountId || null,
          ev.action,
          ev.provider || null,
          ev.outcome || "allow",
          ev.ip || null,
          ev.userAgent || null,
          ev.detail ? JSON.stringify(ev.detail) : null,
        ]
      );
    } catch (e) {
      console.warn("[idp] audit insert failed", e.message);
    }
  };

  // Session enforcement: one active session per user; DENY a login from a
  // different public IP (treat as a different geo/location).
  const activeSessionFrom = async (accountId, ip) => {
    const [rows] = await pool.query(
      "SELECT id, ip FROM sessions WHERE account_id = ? AND revoked_at IS NULL AND expires_at > NOW() ORDER BY issued_at DESC LIMIT 1",
      [accountId]
    );
    if (!rows.length) return null;
    const s = rows[0];
    // Different public IP = probable different location → deny, return the existing session for the alert.
    if (s.ip && ip && s.ip !== ip) return { denied: true, existing: s };
    return { denied: false, existing: s };
  };

  const createSession = async ({ id, accountId, userId, linkedUserId, tokenHash, ip, userAgent, provider, expiresAt }) => {
    await pool.query(
      "INSERT INTO sessions (id, account_id, user_id, linked_user_id, token_hash, ip, user_agent, provider, expires_at) VALUES (?,?,?,?,?,?,?,?,?)",
      [id, accountId || null, userId || null, linkedUserId || null, tokenHash, ip || "", userAgent || null, provider || null, expiresAt]
    );
  };

  return {
    pool,
    saveCode,
    consumeCode,
    saveOAuthState,
    consumeOAuthState,
    audit,
    activeSessionFrom,
    createSession,
    findAccountByLinked: async (tokenHash) => {
      const [rows] = await pool.query(
        "SELECT user_id, linked_user_id, account_id, ip, user_agent FROM sessions WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > NOW() LIMIT 1",
        [tokenHash]
      );
      return rows.length ? rows[0] : null;
    },
  };
}

function memoryStore() {
  const codes = new Map();
  const oauthStates = new Map(); // state -> { provider, expiresAt }
  const sessions = new Map(); // accountId -> { ip, userAgent }
  return {
    async saveCode(otp, accountId, token, expiresAt) {
      codes.set(otp, { token, expires_at: new Date(expiresAt) });
    },
    async consumeCode(otp) {
      const entry = codes.get(otp);
      if (!entry) return null;
      codes.delete(otp);
      if (new Date(entry.expires_at).getTime() <= Date.now()) return null;
      return entry;
    },
    async saveOAuthState(state, provider, expiresAt) {
      oauthStates.set(state, { provider, expiresAt: new Date(expiresAt) });
    },
    async consumeOAuthState(state, provider) {
      const row = oauthStates.get(state);
      if (!row || row.provider !== provider) return false;
      oauthStates.delete(state);
      if (row.expiresAt.getTime() <= Date.now()) return false;
      return true;
    },
    async audit() {},
    async activeSessionFrom(accountId, ip) {
      const s = sessions.get(String(accountId));
      if (!s) return null;
      if (s.ip && ip && s.ip !== ip) return { denied: true, existing: s };
      return { denied: false, existing: s };
    },
    async createSession({ accountId, ip, userAgent, ...rest }) {
      sessions.set(String(accountId), { ip: ip || "", userAgent: userAgent || "", ...rest });
    },
    async findAccountByLinked() {
      return null;
    },
  };
}

async function applySchema(pool, dbName) {
  const ddls = [
    `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS accounts (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id CHAR(36) NULL,
        linked_user_id VARCHAR(191) NULL,
        email VARCHAR(320) NULL,
        name VARCHAR(255) NULL,
        avatar_url VARCHAR(2048) NULL,
        role VARCHAR(32) NOT NULL DEFAULT 'viewer',
        status ENUM('active','disabled') NOT NULL DEFAULT 'active',
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        KEY idx_linked (linked_user_id), KEY idx_email (email)
      ) ENGINE=InnoDB`,
    `CREATE TABLE IF NOT EXISTS identities (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        account_id BIGINT UNSIGNED NOT NULL,
        provider ENUM('google','facebook') NOT NULL,
        provider_id VARCHAR(255) NOT NULL,
        last_login_at TIMESTAMP NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uk_provider (provider, provider_id)
      ) ENGINE=InnoDB`,
    `CREATE TABLE IF NOT EXISTS auth_codes (
        code CHAR(48) NOT NULL PRIMARY KEY,
        account_id BIGINT UNSIGNED NOT NULL,
        token TEXT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        expires_at TIMESTAMP NOT NULL,
        used_at TIMESTAMP NULL
      ) ENGINE=InnoDB`,
    `CREATE TABLE IF NOT EXISTS oauth_states (
        state CHAR(64) NOT NULL PRIMARY KEY,
        provider VARCHAR(32) NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        expires_at TIMESTAMP NOT NULL,
        KEY idx_oauth_state_exp (expires_at)
      ) ENGINE=InnoDB`,
    `CREATE TABLE IF NOT EXISTS audit_events (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        account_id BIGINT UNSIGNED NULL,
        action VARCHAR(64) NOT NULL,
        provider VARCHAR(32) NULL,
        outcome ENUM('allow','deny','error') NOT NULL DEFAULT 'allow',
        ip VARCHAR(64) NULL,
        user_agent VARCHAR(512) NULL,
        detail JSON NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_account (account_id, created_at)
      ) ENGINE=InnoDB`,
    `CREATE TABLE IF NOT EXISTS sessions (
        id CHAR(36) NOT NULL PRIMARY KEY,
        user_id CHAR(36) NULL,
        linked_user_id VARCHAR(191) NULL,
        account_id BIGINT UNSIGNED NULL,
        token_hash CHAR(64) NOT NULL,
        ip VARCHAR(64) NOT NULL,
        user_agent VARCHAR(512) NULL,
        provider VARCHAR(32) NULL,
        issued_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        expires_at TIMESTAMP NOT NULL,
        revoked_at TIMESTAMP NULL,
        UNIQUE KEY u_token_hash (token_hash),
        KEY idx_active (account_id, expires_at),
        KEY idx_user (user_id, expires_at)
      ) ENGINE=InnoDB`,
  ];
  for (const ddl of ddls) await pool.query(ddl);
  console.log(`[idp] idp_db schema ensured on ${dbName}`);
}

module.exports = { createIdpStore };