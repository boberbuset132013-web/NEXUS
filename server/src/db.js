'use strict';
/*
 * NEXUS — SQLite-хранилище (better-sqlite3, синхронный API).
 * Хранит: пользователей, серверные сессии авторизации, OAuth-state,
 * подписки и покупки, привязку браузерных сессий к владельцам.
 * Покупки живут ТОЛЬКО здесь (не в cookies/localStorage).
 */
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('./config');

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  provider      TEXT NOT NULL,              -- google | github
  provider_id   TEXT NOT NULL,
  email         TEXT,
  name          TEXT,
  avatar        TEXT,
  created_at    INTEGER NOT NULL,
  UNIQUE(provider, provider_id)
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash  TEXT PRIMARY KEY,             -- sha256 от cookie-токена
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_user ON auth_sessions(user_id);

CREATE TABLE IF NOT EXISTS oauth_states (
  state      TEXT PRIMARY KEY,
  provider   TEXT NOT NULL,
  redirect   TEXT NOT NULL DEFAULT '/account.html',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan       TEXT NOT NULL,                 -- free | pro | proplus
  status     TEXT NOT NULL,                 -- active | canceled | expired
  started_at INTEGER NOT NULL,
  expires_at INTEGER
);

CREATE TABLE IF NOT EXISTS purchases (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan        TEXT NOT NULL,
  amount_rub  INTEGER NOT NULL,
  provider    TEXT NOT NULL,                -- demo | (будущее: yookassa, stripe...)
  status      TEXT NOT NULL,                -- completed | pending | failed | refunded
  created_at  INTEGER NOT NULL,
  raw         TEXT                          -- ответ платёжного провайдера (JSON)
);
CREATE INDEX IF NOT EXISTS idx_purchases_user ON purchases(user_id);

CREATE TABLE IF NOT EXISTS browser_sessions (
  id           TEXT PRIMARY KEY,              -- id сессии (128 бит, hex)
  token_hash   TEXT NOT NULL,                 -- sha256 от токена доступа
  user_id      TEXT REFERENCES users(id) ON DELETE CASCADE, -- NULL = гость
  guest_id     TEXT,                          -- для гостей
  container_id TEXT NOT NULL,
  network_name TEXT,
  ip           TEXT,
  resolution   TEXT NOT NULL,
  plan         TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  last_seen    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bs_user ON browser_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_bs_guest ON browser_sessions(guest_id);
`);

// Миграция старых БД: существующие сессии без отдельной сети будут закрыты
// при reconcile, чтобы не оставлять их в общей сети.
try { db.exec('ALTER TABLE browser_sessions ADD COLUMN network_name TEXT'); } catch (e) {
  if (!String(e.message).includes('duplicate column')) throw e;
}

const now = () => Date.now();

const stmts = {
  insertUser: db.prepare(`INSERT INTO users (id, provider, provider_id, email, name, avatar, created_at)
                          VALUES (@id, @provider, @provider_id, @email, @name, @avatar, @created_at)`),
  findUserByProvider: db.prepare(`SELECT * FROM users WHERE provider = ? AND provider_id = ?`),
  findUserById: db.prepare(`SELECT * FROM users WHERE id = ?`),
  updateUserProfile: db.prepare(`UPDATE users SET email=@email, name=@name, avatar=@avatar WHERE id=@id`),

  insertAuthSession: db.prepare(`INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at)
                                 VALUES (?, ?, ?, ?)`),
  findAuthSession: db.prepare(`SELECT * FROM auth_sessions WHERE token_hash = ? AND expires_at > ?`),
  deleteAuthSession: db.prepare(`DELETE FROM auth_sessions WHERE token_hash = ?`),
  deleteExpiredAuthSessions: db.prepare(`DELETE FROM auth_sessions WHERE expires_at < ?`),

  insertOauthState: db.prepare(`INSERT INTO oauth_states (state, provider, redirect, created_at, expires_at)
                                VALUES (@state, @provider, @redirect, @created_at, @expires_at)`),
  findOauthState: db.prepare(`SELECT * FROM oauth_states WHERE state = ? AND expires_at > ?`),
  deleteOauthState: db.prepare(`DELETE FROM oauth_states WHERE state = ?`),
  deleteExpiredOauthStates: db.prepare(`DELETE FROM oauth_states WHERE expires_at < ?`),

  getSubscription: db.prepare(`SELECT * FROM subscriptions WHERE user_id = ?`),
  upsertSubscription: db.prepare(`INSERT INTO subscriptions (user_id, plan, status, started_at, expires_at)
                                  VALUES (@user_id, @plan, @status, @started_at, @expires_at)
                                  ON CONFLICT(user_id) DO UPDATE SET
                                    plan=@plan, status=@status, started_at=@started_at, expires_at=@expires_at`),

  insertPurchase: db.prepare(`INSERT INTO purchases (id, user_id, plan, amount_rub, provider, status, created_at, raw)
                              VALUES (@id, @user_id, @plan, @amount_rub, @provider, @status, @created_at, @raw)`),
  listPurchases: db.prepare(`SELECT * FROM purchases WHERE user_id = ? ORDER BY created_at DESC`),

  insertBrowserSession: db.prepare(`INSERT INTO browser_sessions
                              (id, token_hash, user_id, guest_id, container_id, network_name, ip, resolution, plan, created_at, last_seen)
                              VALUES (@id, @token_hash, @user_id, @guest_id, @container_id, @network_name, @ip, @resolution, @plan, @created_at, @last_seen)`),
  findBrowserSession: db.prepare(`SELECT * FROM browser_sessions WHERE id = ?`),
  listBrowserSessionsByUser: db.prepare(`SELECT * FROM browser_sessions WHERE user_id = ?`),
  listBrowserSessionsByGuest: db.prepare(`SELECT * FROM browser_sessions WHERE guest_id = ?`),
  touchBrowserSession: db.prepare(`UPDATE browser_sessions SET last_seen = ? WHERE id = ?`),
  deleteBrowserSession: db.prepare(`DELETE FROM browser_sessions WHERE id = ?`),
  listAllBrowserSessions: db.prepare(`SELECT * FROM browser_sessions`),
};

// Не переносим бесплатные демо-активации в публичный production как платные тарифы.
if (!config.demoPurchases) {
  db.prepare(`UPDATE subscriptions
              SET plan='free', status='expired', expires_at=?
              WHERE status='active'
                AND user_id IN (SELECT DISTINCT user_id FROM purchases WHERE provider='demo')
                AND NOT EXISTS (
                  SELECT 1 FROM purchases real_purchase
                  WHERE real_purchase.user_id = subscriptions.user_id
                    AND real_purchase.provider <> 'demo'
                    AND real_purchase.status = 'completed'
                )`).run(now());
  db.prepare(`UPDATE purchases SET status='demo' WHERE provider='demo' AND status='completed'`).run();
}

// Периодическая чистка протухших сессий авторизации и OAuth-state
setInterval(() => {
  const t = now();
  stmts.deleteExpiredAuthSessions.run(t);
  stmts.deleteExpiredOauthStates.run(t);
}, 10 * 60 * 1000).unref();

module.exports = { db, stmts, now };
