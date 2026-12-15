-- =====================================================================
-- idp_db — the Identity Provider's OWN database.
--
-- This is the IdP's private store for its essential data. It is NOT the
-- business database (training_data / mysql_database2). The IdP links to the
-- business user DB only through the third-party API (USER_STORE_API_URL),
-- e.g. the Laravel "TRAINING WORKFORCE 2" backend.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS idp_db
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE idp_db;

-- ---------------------------------------------------------------------
-- 1) accounts  — the internal identity the IdP issues JWTs for (JWT "sub").
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS accounts (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- Local id in your business backend, returned by USER_STORE_API_URL.
  linked_user_id  VARCHAR(191)     NULL,
  email           VARCHAR(320)     NULL,
  name            VARCHAR(255)     NULL,
  avatar_url      VARCHAR(2048)    NULL,
  role            VARCHAR(32)     NOT NULL DEFAULT 'viewer',
  status          ENUM('active','disabled') NOT NULL DEFAULT 'active',
  created_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP
                    ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_linked (linked_user_id),
  KEY idx_email (email)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2) identities  — which external provider (Google/Facebook) maps to an
--    account. One person may have many providers; all map to one account.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS identities (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id    BIGINT UNSIGNED  NOT NULL,
  provider      ENUM('google','facebook') NOT NULL,
  provider_id   VARCHAR(255)     NOT NULL,       -- the provider's own id
  last_login_at TIMESTAMP        NULL,
  created_at    TIMESTAMP        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_provider (provider, provider_id),
  CONSTRAINT fk_ident_account FOREIGN KEY (account_id)
    REFERENCES accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3) auth_codes  — short-lived, single-use Authorization-Code flow tokens.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_codes (
  code        CHAR(48)       NOT NULL PRIMARY KEY,  -- opaque one-time code
  account_id  BIGINT UNSIGNED NOT NULL,
  token       TEXT           NOT NULL,              -- the signed RS256 JWT it redeems
  created_at  TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at  TIMESTAMP      NOT NULL,
  used_at     TIMESTAMP      NULL,
  KEY idx_used (used_at, account_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3b) oauth_states — CSRF / login CSRF protection for OAuth provider redirects.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS oauth_states (
  state       CHAR(64)      NOT NULL PRIMARY KEY,
  provider    VARCHAR(32)   NOT NULL,
  created_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at  TIMESTAMP     NOT NULL,
  KEY idx_oauth_state_exp (expires_at)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4) sessions  — opaque refresh/session tokens (hashed), if enabled.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
  id          CHAR(36)      NOT NULL PRIMARY KEY,   -- opaque token id
  account_id  BIGINT UNSIGNED NOT NULL,
  token_hash  CHAR(64)      NOT NULL,               -- SHA-256 of the token
  linked_user_id VARCHAR(191) NULL,
  issued_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at  TIMESTAMP     NOT NULL,
  revoked_at  TIMESTAMP     NULL,
  UNIQUE KEY u_token_hash (token_hash),
  KEY idx_account (account_id, expires_at)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5) audit_events  — security/audit log (redacted; never secrets).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_events (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  account_id  BIGINT UNSIGNED NULL,
  action      VARCHAR(64)    NOT NULL,  -- login.success, sso.linked, token.issue ...
  provider    VARCHAR(32)    NULL,
  outcome     ENUM('allow','deny','error') NOT NULL DEFAULT 'allow',
  ip          VARCHAR(64)    NULL,
  detail      JSON           NULL,      -- metadata only (no passwords/tokens)
  created_at  TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_account (account_id, created_at),
  KEY idx_action (action, created_at)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 6) key_ring  — METADATA for the signing keys the IdP has used (kid).
--    Actual key material stays in idp/keys/*.jwk (or a KMS in a later phase).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS key_ring (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  kid         VARCHAR(64)     NOT NULL UNIQUE,
  alg         VARCHAR(16)     NOT NULL DEFAULT 'RS256',
  active      TINYINT(1)      NOT NULL DEFAULT 1,
  created_at  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;