-- ============================================================
--  GSMEDUCATE — MySQL Database Schema
--  Run: mysql -u root -p < db/schema.sql
-- ============================================================

CREATE DATABASE IF NOT EXISTS gsmeducate_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE gsmeducate_db;

-- ── USERS ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(120) NOT NULL,
  email         VARCHAR(180) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  phone         VARCHAR(30),
  country       VARCHAR(80) DEFAULT 'Burundi',
  role          ENUM('client','reseller','big_reseller','admin') DEFAULT 'client',
  balance       DECIMAL(10,2) DEFAULT 0.00,
  is_verified   TINYINT(1) DEFAULT 0,
  last_login    DATETIME,
  last_ip       VARCHAR(45),
  created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- ── OTP CODES ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS otp_codes (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email      VARCHAR(180) NOT NULL,
  code       CHAR(6) NOT NULL,
  purpose    ENUM('login','register') NOT NULL,
  expires_at DATETIME NOT NULL,
  used       TINYINT(1) DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_email_purpose (email, purpose)
);

-- ── PRODUCTS (shop items) ────────────────────────────────────
CREATE TABLE IF NOT EXISTS products (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(200) NOT NULL,
  category    VARCHAR(100) NOT NULL,
  price       DECIMAL(10,2) NOT NULL,
  tag         VARCHAR(30),
  image_url   VARCHAR(500),
  description TEXT,
  stock       INT DEFAULT -1,   -- -1 = unlimited
  is_active   TINYINT(1) DEFAULT 1,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ── MDM SOLUTIONS ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS solutions (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name         VARCHAR(200) NOT NULL,
  brands       VARCHAR(200),
  price        DECIMAL(10,2) NOT NULL,
  description  TEXT,
  file_path    VARCHAR(500),       -- stored on server, NOT public
  file_password VARCHAR(255),      -- encrypted with bcrypt
  is_active    TINYINT(1) DEFAULT 1,
  created_at   DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ── CREDIT TOOLS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS credit_tools (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(200) NOT NULL,
  image_url   VARCHAR(500),
  amounts     JSON NOT NULL,       -- e.g. ["5 credits","10 credits"]
  prices      JSON NOT NULL,       -- e.g. [2.50, 4.50]
  is_active   TINYINT(1) DEFAULT 1,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ── RENTAL TOOLS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rental_tools (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(200) NOT NULL,
  image_url   VARCHAR(500),
  price_6h    DECIMAL(10,2),
  price_daily DECIMAL(10,2),
  price_weekly DECIMAL(10,2),
  price_monthly DECIMAL(10,2),
  is_active   TINYINT(1) DEFAULT 1,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ── REMOTE SERVICES ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS remote_services (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(200) NOT NULL,
  image_url   VARCHAR(500),
  description TEXT,
  price       DECIMAL(10,2) NOT NULL,
  is_active   TINYINT(1) DEFAULT 1,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ── ORDERS ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS orders (
  id              VARCHAR(30) PRIMARY KEY,   -- e.g. GSM-1713001234567
  user_id         INT UNSIGNED NOT NULL,
  service_type    ENUM('shop','solution','credits','activation','remote','rental','superedit') NOT NULL,
  service_ref_id  INT UNSIGNED,              -- product/solution/tool id
  details         JSON,                       -- service-specific details
  quantity        INT DEFAULT 1,
  unit_price      DECIMAL(10,2) NOT NULL,    -- what CLIENT paid per unit
  total_amount    DECIMAL(10,2) NOT NULL,    -- total client paid
  adny_cost       DECIMAL(10,2),             -- ADNYLOCKER cost (hidden from client)
  payment_method  ENUM('binance','lumicash'),
  payment_status  ENUM('pending','confirming','paid','failed') DEFAULT 'pending',
  fulfillment_status ENUM('pending','processing','completed','failed') DEFAULT 'pending',
  tx_hash         VARCHAR(255),              -- Binance tx hash
  lumicash_screenshot VARCHAR(500),          -- uploaded screenshot path
  adny_response   JSON,                      -- raw ADNYLOCKER response (hidden from client)
  admin_note      TEXT,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- ── WALLET TOP-UPS (Add Funds) ───────────────────────────────
CREATE TABLE IF NOT EXISTS fund_topups (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id         INT UNSIGNED NOT NULL,
  amount          DECIMAL(10,2) NOT NULL,
  payment_method  ENUM('binance','lumicash'),
  payment_status  ENUM('pending','paid','failed') DEFAULT 'pending',
  tx_hash         VARCHAR(255),
  lumicash_screenshot VARCHAR(500),
  admin_confirmed TINYINT(1) DEFAULT 0,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- ── TUTORIALS ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tutorials (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title       VARCHAR(300) NOT NULL,
  level       ENUM('beginner','intermediate','advanced','expert') NOT NULL,
  video_url   VARCHAR(500),
  duration    VARCHAR(20),
  views       INT DEFAULT 0,
  is_active   TINYINT(1) DEFAULT 1,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ── FORUM TOPICS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS forum_topics (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     INT UNSIGNED NOT NULL,
  title       VARCHAR(300) NOT NULL,
  category    VARCHAR(100),
  icon        VARCHAR(10) DEFAULT '💬',
  status      ENUM('pending','approved','rejected') DEFAULT 'pending',
  views       INT DEFAULT 0,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS forum_replies (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  topic_id    INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  body        TEXT NOT NULL,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (topic_id) REFERENCES forum_topics(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- ── ADMIN SETTINGS ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS settings (
  setting_key   VARCHAR(100) PRIMARY KEY,
  setting_value TEXT,
  updated_at    DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Default settings
INSERT IGNORE INTO settings (setting_key, setting_value) VALUES
  ('binance_wallet', ''),
  ('lumicash_number', '68189000'),
  ('whatsapp_number', '+25768189000'),
  ('adny_endpoint', ''),
  ('adny_key_hint', '••••••••'),   -- never store plaintext key here; use .env
  ('site_name', 'GSMEDUCATE'),
  ('maintenance_mode', '0');

-- ── DEFAULT ADMIN ACCOUNT ────────────────────────────────────
-- Password: Admin@GSM2025  (change immediately after first login)
-- Hash generated with bcrypt rounds=12
INSERT IGNORE INTO users (name, email, password_hash, role, is_verified)
VALUES ('Admin', 'admin@gsmeducate.com',
        '$2a$12$Gf9EXAMPLE_REPLACE_WITH_REAL_HASH_USING_setup.js', 'admin', 1);
