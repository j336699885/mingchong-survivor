import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function createDb(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      account TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      last_login_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saves (
      account TEXT PRIMARY KEY REFERENCES users(account) ON DELETE CASCADE,
      save_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      sid_hash TEXT PRIMARY KEY,
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);

  const stmtUpsertUser = db.prepare(`
    INSERT INTO users (account, display_name, created_at, last_login_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(account) DO UPDATE SET
      display_name = excluded.display_name,
      last_login_at = excluded.last_login_at
  `);
  const stmtGetUser = db.prepare(
    'SELECT account, display_name, created_at, last_login_at FROM users WHERE account = ?'
  );

  const stmtInsertSession = db.prepare(
    'INSERT INTO sessions (sid_hash, account, expires_at, created_at) VALUES (?, ?, ?, ?)'
  );
  const stmtGetSessionUser = db.prepare(`
    SELECT u.account, u.display_name, s.expires_at
    FROM sessions s
    JOIN users u ON u.account = s.account
    WHERE s.sid_hash = ?
  `);
  const stmtDeleteSession = db.prepare('DELETE FROM sessions WHERE sid_hash = ?');

  const stmtGetSave = db.prepare(
    'SELECT save_json, updated_at FROM saves WHERE account = ?'
  );
  const stmtUpsertSave = db.prepare(`
    INSERT INTO saves (account, save_json, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(account) DO UPDATE SET
      save_json = excluded.save_json,
      updated_at = excluded.updated_at
  `);

  const stmtPurgeSessions = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');

  function formatUser(row) {
    if (!row) return null;
    return {
      account: row.account,
      displayName: row.display_name,
    };
  }

  return {
    upsertUser(account, displayName) {
      const now = Date.now();
      const acc = String(account || '').trim();
      if (!acc) throw new Error('Account is required');
      stmtUpsertUser.run(acc, String(displayName || acc), now, now);
      return formatUser(stmtGetUser.get(acc));
    },

    getUser(account) {
      return formatUser(stmtGetUser.get(account));
    },

    createSession(account) {
      const now = Date.now();
      const sid = crypto.randomBytes(32).toString('base64url');
      const expiresAt = now + SESSION_TTL_MS;
      stmtInsertSession.run(hashToken(sid), account, expiresAt, now);
      return { sid, expiresAt };
    },

    getSessionUser(sid) {
      if (!sid) return null;
      const row = stmtGetSessionUser.get(hashToken(sid));
      if (!row) return null;
      if (row.expires_at <= Date.now()) {
        stmtDeleteSession.run(hashToken(sid));
        return null;
      }
      return formatUser(row);
    },

    deleteSession(sid) {
      if (!sid) return;
      stmtDeleteSession.run(hashToken(sid));
    },

    getSave(account) {
      const row = stmtGetSave.get(account);
      if (!row) return { save: null, updatedAt: null };
      try {
        return { save: JSON.parse(row.save_json), updatedAt: row.updated_at };
      } catch (_) {
        return { save: null, updatedAt: null };
      }
    },

    upsertSave(account, saveObj) {
      const now = Date.now();
      stmtUpsertSave.run(account, JSON.stringify(saveObj), now);
      return { updatedAt: now };
    },

    purgeExpired() {
      stmtPurgeSessions.run(Date.now());
    },

    close() {
      db.close();
    },
  };
}
