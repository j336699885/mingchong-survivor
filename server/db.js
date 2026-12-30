import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const HIDDEN_LEADERBOARD_ACCOUNTS = new Set(['70199', '90909', 'chiu', 'yihang']);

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

    CREATE TABLE IF NOT EXISTS leaderboard_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account TEXT NOT NULL,
      display_name TEXT NOT NULL,
      insect_id TEXT NOT NULL,
      boss_damage INTEGER NOT NULL DEFAULT 0,
      play_time INTEGER NOT NULL DEFAULT 0,
      gear_json TEXT,
      day_key TEXT NOT NULL,
      week_key TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_lb_week ON leaderboard_runs(week_key);
    CREATE INDEX IF NOT EXISTS idx_lb_day ON leaderboard_runs(day_key);
  `);

  const lbCols = db.prepare('PRAGMA table_info(leaderboard_runs)').all();
  if (!lbCols.some((c) => c.name === 'gear_json')) {
    db.exec('ALTER TABLE leaderboard_runs ADD COLUMN gear_json TEXT');
  }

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
  const stmtInsertLb = db.prepare(`
    INSERT INTO leaderboard_runs (account, display_name, insect_id, boss_damage, play_time, gear_json, day_key, week_key, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtPurgeOldLb = db.prepare('DELETE FROM leaderboard_runs WHERE week_key != ? AND substr(day_key, 1, 7) != ?');
  const stmtGetLbByDay = db.prepare(
    'SELECT account, display_name, insect_id, boss_damage, play_time, gear_json, day_key, week_key, created_at FROM leaderboard_runs WHERE day_key = ?'
  );
  const stmtGetLbByWeek = db.prepare(
    'SELECT account, display_name, insect_id, boss_damage, play_time, gear_json, day_key, week_key, created_at FROM leaderboard_runs WHERE week_key = ?'
  );
  const stmtGetLbByMonth = db.prepare(
    'SELECT account, display_name, insect_id, boss_damage, play_time, gear_json, day_key, week_key, created_at FROM leaderboard_runs WHERE substr(day_key, 1, 7) = ?'
  );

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

    insertLeaderboardRun(entry) {
      const accNorm = String(entry.account || 'guest').trim().toLowerCase();
      if (HIDDEN_LEADERBOARD_ACCOUNTS.has(accNorm)) return;
      const mKey = entry.monthKey || String(entry.dayKey || '').slice(0, 7);
      const gearJson = Array.isArray(entry.gear) ? JSON.stringify(entry.gear) : null;
      stmtPurgeOldLb.run(entry.weekKey, mKey);
      stmtInsertLb.run(
        String(entry.account || 'guest'),
        String(entry.displayName || '訪客'),
        String(entry.insectId || 'cicada'),
        Math.max(0, Math.floor(Number(entry.bossDamage) || 0)),
        Math.max(0, Math.floor(Number(entry.playTime) || 0)),
        gearJson,
        entry.dayKey,
        entry.weekKey,
        entry.createdAt || Date.now()
      );
    },

    purgeLeaderboardAccounts(accounts) {
      const list = Array.isArray(accounts)
        ? accounts.map((a) => String(a || '').trim().toLowerCase()).filter(Boolean)
        : [];
      if (list.length === 0) return 0;
      const placeholders = list.map(() => '?').join(', ');
      const stmt = db.prepare(`DELETE FROM leaderboard_runs WHERE lower(account) IN (${placeholders})`);
      const info = stmt.run(...list);
      return Number(info && info.changes) || 0;
    },

    copyAccountSave(fromAccount, toAccount, toDisplayName) {
      const fromAcc = String(fromAccount || '').trim();
      const toAcc = String(toAccount || '').trim();
      if (!fromAcc || !toAcc) return { ok: false, reason: 'invalid_account' };
      const src = stmtGetSave.get(fromAcc);
      if (!src) return { ok: false, reason: 'source_not_found' };
      const now = Date.now();
      stmtUpsertUser.run(toAcc, String(toDisplayName || toAcc), now, now);
      stmtUpsertSave.run(toAcc, src.save_json, now);
      return { ok: true, fromAccount: fromAcc, toAccount: toAcc, updatedAt: now };
    },

    resetAccountSave(account, displayName) {
      const acc = String(account || '').trim();
      if (!acc) return { ok: false, reason: 'invalid_account' };
      const now = Date.now();
      const initialSave = {
        version: 1,
        coins: 120,
        selectedInsect: 'cicada',
        selectedMode: 'normal',
        updatedAt: now,
        forceResetAt: now,
      };
      stmtUpsertUser.run(acc, String(displayName || acc), now, now);
      stmtUpsertSave.run(acc, JSON.stringify(initialSave), now);
      return { ok: true, account: acc, updatedAt: now };
    },

    getLeaderboard(period, dayKey, weekKey, monthKey, grade) {
      const p = period === 'today' ? 'today' : period === 'month' ? 'month' : 'week';
      const g = /^[1-9]$/.test(String(grade || '').trim()) ? String(grade).trim() : 'all';
      const mKey = monthKey || String(dayKey || '').slice(0, 7);
      stmtPurgeOldLb.run(weekKey, mKey);
      const rows = p === 'today'
        ? stmtGetLbByDay.all(dayKey)
        : p === 'month'
          ? stmtGetLbByMonth.all(mKey)
          : stmtGetLbByWeek.all(weekKey);

      const bestDmg = new Map();
      const bestTime = new Map();
      for (const row of rows) {
        const accStr = String(row.account || 'guest');
        if (HIDDEN_LEADERBOARD_ACCOUNTS.has(accStr.trim().toLowerCase())) continue;
        if (g !== 'all' && (!/^[1-9]\d{4}$/.test(accStr) || accStr[0] !== g)) continue;
        let gear = null;
        if (row.gear_json) {
          try {
            const parsedGear = JSON.parse(row.gear_json);
            if (Array.isArray(parsedGear)) gear = parsedGear;
          } catch (_) {}
        }
        const item = {
          account: row.account,
          displayName: row.display_name,
          insectId: row.insect_id,
          bossDamage: row.boss_damage,
          playTime: row.play_time,
          gear,
          dayKey: row.day_key,
          weekKey: row.week_key,
          createdAt: row.created_at,
        };
        const curD = bestDmg.get(item.account);
        if (!curD || item.bossDamage > curD.bossDamage || (item.bossDamage === curD.bossDamage && item.playTime > curD.playTime)) {
          bestDmg.set(item.account, item);
        }
        const curT = bestTime.get(item.account);
        if (!curT || item.playTime > curT.playTime || (item.playTime === curT.playTime && item.bossDamage > curT.bossDamage)) {
          bestTime.set(item.account, item);
        }
      }

      const topDamage = Array.from(bestDmg.values())
        .filter((r) => r.bossDamage > 0)
        .sort((a, b) => b.bossDamage - a.bossDamage || b.playTime - a.playTime)
        .slice(0, 20);
      const topTime = Array.from(bestTime.values())
        .filter((r) => r.playTime > 0)
        .sort((a, b) => b.playTime - a.playTime || b.bossDamage - a.bossDamage)
        .slice(0, 20);

      return { period: p, grade: g, dayKey, weekKey, monthKey: mKey, topDamage, topTime };
    },

    close() {
      db.close();
    },
  };
}
