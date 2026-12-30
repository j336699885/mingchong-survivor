import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_ROOT, getConfig } from './env.js';
import { createDb } from './db.js';

const SESSION_COOKIE = 'mcs_sid';
const MAX_SAVE_BYTES = 512 * 1024;
const MAX_AUTH_BYTES = 4 * 1024;
const DEFAULT_PASSWORD = '0000';
const ACCOUNT_RE = /^[1-9](?:0[1-9]|[1-9]\d)(?:0[1-9]|[1-9]\d)$/;
const ADMIN_ACCOUNTS = {
  chiu: '管理員 chiu',
  yihang: '管理員 yihang',
};
const GRADE_LABELS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

const VALID_EQUIP_SLOTS = new Set(['weapon', 'hands', 'legs', 'head', 'chest', 'abdomen', 'accessory']);
const VALID_EQUIP_RARITIES = new Set(['N', 'R', 'SR', 'SSR', 'UR']);

function sanitizeLeaderboardGear(rawGear) {
  if (!Array.isArray(rawGear)) return null;
  const out = [];
  const seen = new Set();
  for (const g of rawGear) {
    if (!g || typeof g !== 'object') continue;
    const slot = String(g.slot || '').trim();
    const rarity = String(g.rarity || '').trim();
    if (!VALID_EQUIP_SLOTS.has(slot) || !VALID_EQUIP_RARITIES.has(rarity) || seen.has(slot)) continue;
    seen.add(slot);
    const level = Math.max(0, Math.min(10, Math.floor(Number(g.level) || 0)));
    out.push({ slot, rarity, level });
  }
  return out;
}

export function isAdminAccount(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  return Boolean(clean && Object.prototype.hasOwnProperty.call(ADMIN_ACCOUNTS, clean));
}

export function validateAccount(raw) {
  const account = String(raw || '').trim();
  const lower = account.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(ADMIN_ACCOUNTS, lower)) {
    return lower;
  }
  return ACCOUNT_RE.test(account) ? account : null;
}

export function formatDisplayName(account) {
  const acc = validateAccount(account);
  if (!acc) return '';
  if (Object.prototype.hasOwnProperty.call(ADMIN_ACCOUNTS, acc)) {
    return ADMIN_ACCOUNTS[acc];
  }
  const grade = Number(acc[0]);
  const cls = Number(acc.slice(1, 3));
  const seat = Number(acc.slice(3, 5));
  return `${GRADE_LABELS[grade] || grade}年 ${cls} 班 ${seat} 號`;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function getDayKey(dateObj = new Date()) {
  const d = new Date(dateObj);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getWeekKey(dateObj = new Date()) {
  const d = new Date(dateObj);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff);
  return getDayKey(mon);
}

export function getMonthKey(dateObj = new Date()) {
  const d = new Date(dateObj);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

export function getNextDayResetMs(dateObj = new Date()) {
  const d = new Date(dateObj);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime();
}

export function getNextWeekResetMs(dateObj = new Date()) {
  const d = new Date(dateObj);
  const day = d.getDay();
  const daysToNextMon = day === 0 ? 1 : 8 - day;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + daysToNextMon, 0, 0, 0, 0).getTime();
}

export function getNextMonthResetMs(dateObj = new Date()) {
  const d = new Date(dateObj);
  return new Date(d.getFullYear(), d.getMonth() + 1, 1, 0, 0, 0, 0).getTime();
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch (_) {
      out[key] = val;
    }
  }
  return out;
}

function isSecureRequest(req) {
  if (req.socket && req.socket.encrypted) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return proto === 'https';
}

function buildCookie(name, value, opts = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (opts.maxAge !== undefined) parts.push(`Max-Age=${opts.maxAge}`);
  if (opts.secure) parts.push('Secure');
  return parts.join('; ');
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function resolveStaticPath(pathname) {
  let clean;
  try {
    clean = decodeURIComponent(pathname);
  } catch (_) {
    return null;
  }
  if (clean === '/' || clean === '') clean = '/index.html';
  if (clean.includes('\0') || clean.includes('..') || clean.includes('\\')) return null;

  // 嚴格白名單：只允許根目錄 index.html、robots.txt、sitemap.xml、Google 驗證檔與 css/、js/、assets/ 靜態資源
  const isAllowed =
    clean === '/index.html' ||
    clean === '/robots.txt' ||
    clean === '/sitemap.xml' ||
    /^\/google[a-f0-9]+\.html$/.test(clean) ||
    clean.startsWith('/css/') ||
    clean.startsWith('/js/') ||
    clean.startsWith('/assets/');
  if (!isAllowed) return null;

  const fullPath = path.resolve(APP_ROOT, '.' + clean);
  if (!fullPath.startsWith(APP_ROOT + path.sep)) return null;
  return fullPath;
}

export function createAppServer(customConfig) {
  const config = customConfig || getConfig();
  const db = createDb(config.dbPath);

  const server = http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || `localhost:${config.port}`;
      const url = new URL(req.url || '/', `http://${host}`);
      const pathname = url.pathname;
      const cookies = parseCookies(req.headers.cookie);
      const sid = cookies[SESSION_COOKIE] || '';
      const secure = isSecureRequest(req);

      // 認證狀態
      if (pathname === '/api/auth/status' && req.method === 'GET') {
        const user = db.getSessionUser(sid);
        return sendJson(res, 200, {
          authenticated: Boolean(user),
          user,
        });
      }

      // 班級座號登入（免申請，密碼統一為 0000）
      if (pathname === '/api/auth/login' && req.method === 'POST') {
        const raw = await readBody(req, MAX_AUTH_BYTES);
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch (_) {
          return sendJson(res, 400, { ok: false, error: '請求格式錯誤' });
        }
        const account = validateAccount(parsed && parsed.account);
        if (!account) {
          return sendJson(res, 400, {
            ok: false,
            error: '帳號格式錯誤：請輸入 5 位數班級＋座號（例如五年一班 1 號為 50101）',
          });
        }
        const password = String((parsed && parsed.password) || '');
        if (password !== DEFAULT_PASSWORD) {
          return sendJson(res, 401, {
            ok: false,
            error: '密碼錯誤（統一密碼為 0000）',
          });
        }

        db.purgeExpired();
        const displayName = formatDisplayName(account);
        const user = db.upsertUser(account, displayName);
        if (sid) db.deleteSession(sid);
        const session = db.createSession(user.account);
        const cookie = buildCookie(SESSION_COOKIE, session.sid, {
          maxAge: 14 * 24 * 60 * 60,
          secure,
        });
        return sendJson(res, 200, { ok: true, user }, { 'Set-Cookie': cookie });
      }

      // 登出
      if (pathname === '/api/auth/logout' && req.method === 'POST') {
        if (sid) db.deleteSession(sid);
        const clearCookie = buildCookie(SESSION_COOKIE, '', { maxAge: 0, secure });
        return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookie });
      }

      // 讀取個別帳號雲端存檔
      if (pathname === '/api/save' && req.method === 'GET') {
        const user = db.getSessionUser(sid);
        if (!user) return sendJson(res, 401, { ok: false, error: 'unauthorized' });
        const data = db.getSave(user.account);
        return sendJson(res, 200, { ok: true, save: data.save, updatedAt: data.updatedAt });
      }

      // 寫入個別帳號雲端存檔
      if (pathname === '/api/save' && req.method === 'PUT') {
        const user = db.getSessionUser(sid);
        if (!user) return sendJson(res, 401, { ok: false, error: 'unauthorized' });
        const raw = await readBody(req, MAX_SAVE_BYTES);
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch (_) {
          return sendJson(res, 400, { ok: false, error: 'invalid_json' });
        }
        const saveObj = parsed && typeof parsed === 'object' && parsed.save && typeof parsed.save === 'object'
          ? parsed.save
          : parsed;
        if (!saveObj || typeof saveObj !== 'object' || Array.isArray(saveObj)) {
          return sendJson(res, 400, { ok: false, error: 'invalid_save_format' });
        }
        const saved = db.upsertSave(user.account, saveObj);
        return sendJson(res, 200, { ok: true, updatedAt: saved.updatedAt });
      }

      // 排行榜查詢（本日 / 本週 / 本月 × 各年級）
      if (pathname === '/api/leaderboard' && req.method === 'GET') {
        const rawPeriod = url.searchParams.get('period');
        const period = rawPeriod === 'today' ? 'today' : rawPeriod === 'month' ? 'month' : 'week';
        const rawGrade = url.searchParams.get('grade');
        const now = new Date();
        const data = db.getLeaderboard(period, getDayKey(now), getWeekKey(now), getMonthKey(now), rawGrade);
        return sendJson(res, 200, {
          ok: true,
          ...data,
          nextDayResetMs: getNextDayResetMs(now),
          nextResetMs: getNextWeekResetMs(now),
          nextMonthResetMs: getNextMonthResetMs(now),
        });
      }

      // 排行榜提交（單輪遊戲結束時自動記錄）
      if (pathname === '/api/leaderboard' && req.method === 'POST') {
        const raw = await readBody(req, MAX_AUTH_BYTES);
        let parsed;
        try {
          parsed = JSON.parse(raw);
        } catch (_) {
          return sendJson(res, 400, { ok: false, error: 'invalid_json' });
        }
        const sessionUser = db.getSessionUser(sid);
        const now = new Date();
        if (!sessionUser || !isAdminAccount(sessionUser.account)) {
          db.insertLeaderboardRun({
            account: sessionUser ? sessionUser.account : 'guest',
            displayName: sessionUser ? sessionUser.displayName : '訪客',
            insectId: String((parsed && parsed.insectId) || 'cicada').slice(0, 32),
            bossDamage: Math.max(0, Math.floor(Number(parsed && parsed.bossDamage) || 0)),
            playTime: Math.max(0, Math.floor(Number(parsed && parsed.playTime) || 0)),
            gear: sanitizeLeaderboardGear(parsed && parsed.gear),
            dayKey: getDayKey(now),
            weekKey: getWeekKey(now),
            monthKey: getMonthKey(now),
            createdAt: now.getTime(),
          });
        }
        const data = db.getLeaderboard('week', getDayKey(now), getWeekKey(now), getMonthKey(now));
        return sendJson(res, 200, {
          ok: true,
          ...data,
          nextDayResetMs: getNextDayResetMs(now),
          nextResetMs: getNextWeekResetMs(now),
          nextMonthResetMs: getNextMonthResetMs(now),
        });
      }

      // 靜態檔案
      if (req.method === 'GET' || req.method === 'HEAD') {
        const filePath = resolveStaticPath(pathname);
        if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
          return sendJson(res, 404, { error: 'not_found' });
        }
        const ext = path.extname(filePath).toLowerCase();
        const content = fs.readFileSync(filePath);
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache',
        });
        res.end(req.method === 'HEAD' ? undefined : content);
        return;
      }

      return sendJson(res, 404, { error: 'not_found' });
    } catch (err) {
      if (err && err.status === 413) {
        return sendJson(res, 413, { ok: false, error: 'payload_too_large' });
      }
      console.error('[SERVER]', err);
      return sendJson(res, 500, { ok: false, error: 'internal_error' });
    }
  });

  return {
    server,
    db,
    config,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          db.close();
          resolve();
        });
      }),
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const config = getConfig();
  const app = createAppServer(config);
  app.server.listen(config.port, () => {
    console.log(`《鳴蟲倖存者：夏夜大合奏》伺服器已啟動：http://localhost:${config.port}`);
    console.log('已啟用班級座號登入（例如五年一班 1 號：50101，統一密碼：0000）');
  });
}
