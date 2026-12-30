/**
 * 鳴蟲倖存者：夏夜大合奏 — Google Sheets + Google Apps Script 跨裝置後端
 *
 * 使用步驟：
 * 1. 建立一份新的 Google 試算表。
 * 2. 點選上方選單「擴充功能」→「Apps Script」，將本檔案完整貼上並儲存。
 * 3. 點選右上角「部署」→「新增部署作業」→ 類型選擇「網頁應用程式」。
 *    - 執行身分：我（您的 Google 帳號）
 *    - 誰可以存取：所有人（Anyone）
 * 4. 複製產生的「網頁應用程式網址」（結尾為 /exec），
 *    貼進專案的 js/cloud-config.js 內 MCS.CLOUD_API_URL 即可！
 *
 * 說明：
 * - 程式會自動建立「排行榜紀錄」與「帳號存檔」兩個工作表，無須手動新增欄位。
 * - 每週一 00:00（台灣時間 Asia/Taipei）自動依週次切換本週榜；歷史紀錄仍會保留在試算表中供老師查閱。
 */

var TZ = 'Asia/Taipei';
var SHEET_LB = '排行榜紀錄';
var SHEET_SAVES = '帳號存檔';
var DEFAULT_PASSWORD = '0000';
var ACCOUNT_RE = /^[1-9](?:0[1-9]|[1-9]\d)(?:0[1-9]|[1-9]\d)$/;
var ADMIN_ACCOUNTS = {
  chiu: '管理員 chiu',
  yihang: '管理員 yihang',
};
var HIDDEN_LB_ACCOUNTS = {
  '70199': true,
  '90909': true,
  chiu: true,
  yihang: true,
};
var GRADE_LABELS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
var SAVE_CHUNK_SIZE = 45000;
var MAX_SAVE_JSON_LEN = 450000;

var LB_HEADERS = [
  '時間',
  '帳號',
  '顯示名稱',
  '角色',
  '對最終BOSS傷害',
  '遊玩秒數',
  '日期',
  '週次',
  '裝備快照',
];

var VALID_EQUIP_SLOTS = {
  weapon: true,
  hands: true,
  legs: true,
  head: true,
  chest: true,
  abdomen: true,
  accessory: true,
};
var VALID_EQUIP_RARITIES = { N: true, R: true, SR: true, SSR: true, UR: true };

var SAVE_HEADERS = [
  '帳號',
  '顯示名稱',
  '存檔JSON',
  '更新時間',
];

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function validateAccount(raw) {
  var acc = String(raw || '').trim();
  var lower = acc.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(ADMIN_ACCOUNTS, lower)) {
    return lower;
  }
  return ACCOUNT_RE.test(acc) ? acc : null;
}

function formatDisplayName(account) {
  var acc = validateAccount(account);
  if (!acc) return '';
  if (Object.prototype.hasOwnProperty.call(ADMIN_ACCOUNTS, acc)) {
    return ADMIN_ACCOUNTS[acc];
  }
  var grade = Number(acc.charAt(0));
  var cls = Number(acc.slice(1, 3));
  var seat = Number(acc.slice(3, 5));
  return (GRADE_LABELS[grade] || grade) + '年 ' + cls + ' 班 ' + seat + ' 號';
}

function isHiddenLbAccount(raw) {
  var clean = String(raw || '').trim().toLowerCase();
  return Boolean(clean && Object.prototype.hasOwnProperty.call(HIDDEN_LB_ACCOUNTS, clean));
}

function getDayKey(dateObj) {
  return Utilities.formatDate(dateObj || new Date(), TZ, 'yyyy-MM-dd');
}

function getWeekKey(dateObj) {
  var d = dateObj || new Date();
  var isoDay = Number(Utilities.formatDate(d, TZ, 'u')); // 1=週一 ... 7=週日
  var diffDays = isoDay - 1;
  var parts = Utilities.formatDate(d, TZ, 'yyyy-MM-dd').split('-');
  var y = Number(parts[0]);
  var m = Number(parts[1]);
  var day = Number(parts[2]);
  var monUtc = new Date(Date.UTC(y, m - 1, day - diffDays, 12, 0, 0));
  return Utilities.formatDate(monUtc, TZ, 'yyyy-MM-dd');
}

function getMonthKey(dateObj) {
  return Utilities.formatDate(dateObj || new Date(), TZ, 'yyyy-MM');
}

function getNextDayResetMs(dateObj) {
  var d = dateObj || new Date();
  var parts = Utilities.formatDate(d, TZ, 'yyyy-MM-dd').split('-');
  var y = Number(parts[0]);
  var m = Number(parts[1]);
  var day = Number(parts[2]);
  return Date.UTC(y, m - 1, day + 1, -8, 0, 0);
}

function getNextWeekResetMs(dateObj) {
  var d = dateObj || new Date();
  var isoDay = Number(Utilities.formatDate(d, TZ, 'u'));
  var daysToNextMon = 8 - isoDay;
  var parts = Utilities.formatDate(d, TZ, 'yyyy-MM-dd').split('-');
  var y = Number(parts[0]);
  var m = Number(parts[1]);
  var day = Number(parts[2]);
  // 台灣時間固定 UTC+8，無日光節約時間
  return Date.UTC(y, m - 1, day + daysToNextMon, -8, 0, 0);
}

function getNextMonthResetMs(dateObj) {
  var d = dateObj || new Date();
  var parts = Utilities.formatDate(d, TZ, 'yyyy-MM-dd').split('-');
  var y = Number(parts[0]);
  var m = Number(parts[1]); // 1-based current month -> next month 0-based index
  return Date.UTC(y, m, 1, -8, 0, 0);
}

function normalizeSheetDateCell(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]') {
    return Utilities.formatDate(val, TZ, 'yyyy-MM-dd');
  }
  return String(val).trim();
}

function ensureSheet(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  } else if (sheet.getLastColumn() < headers.length) {
    var curCols = sheet.getLastColumn();
    var missing = headers.slice(curCols);
    if (missing.length > 0) {
      var hdrRange = sheet.getRange(1, curCols + 1, 1, missing.length);
      hdrRange.setValues([missing]);
      hdrRange.setFontWeight('bold');
    }
  }
  return sheet;
}

function sanitizeLeaderboardGear(raw) {
  if (Object.prototype.toString.call(raw) !== '[object Array]') return null;
  var out = [];
  var seen = {};
  for (var i = 0; i < raw.length; i++) {
    var g = raw[i];
    if (!g || typeof g !== 'object') continue;
    var slot = String(g.slot || '').trim();
    var rarity = String(g.rarity || '').trim();
    if (!VALID_EQUIP_SLOTS[slot] || !VALID_EQUIP_RARITIES[rarity] || seen[slot]) continue;
    seen[slot] = true;
    var level = Math.max(0, Math.min(10, Math.floor(Number(g.level) || 0)));
    out.push({ slot: slot, rarity: rarity, level: level });
  }
  return out;
}

function parseLeaderboardGearCell(val) {
  if (val === null || val === undefined) return null;
  var txt = String(val).trim();
  if (!txt) return null;
  try {
    return sanitizeLeaderboardGear(JSON.parse(txt));
  } catch (_) {
    return null;
  }
}

function readLeaderboardRows() {
  var sheet = ensureSheet(SHEET_LB, LB_HEADERS);
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, LB_HEADERS.length).getValues();
  var rows = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var account = String(row[1] || '').trim() || 'guest';
    var displayName = String(row[2] || '').trim() || (account === 'guest' ? '訪客' : formatDisplayName(account) || account);
    var insectId = String(row[3] || 'cicada').trim() || 'cicada';
    var bossDamage = Math.max(0, Math.floor(Number(row[4]) || 0));
    var playTime = Math.max(0, Math.floor(Number(row[5]) || 0));
    var dayKey = normalizeSheetDateCell(row[6]);
    var weekKey = normalizeSheetDateCell(row[7]);
    var gear = parseLeaderboardGearCell(row[8]);
    rows.push({
      account: account,
      displayName: displayName,
      insectId: insectId,
      bossDamage: bossDamage,
      playTime: playTime,
      gear: gear,
      dayKey: dayKey,
      weekKey: weekKey,
    });
  }
  return rows;
}

function normalizeGrade(raw) {
  var g = String(raw || '').trim();
  return /^[1-9]$/.test(g) ? g : 'all';
}

function buildLeaderboardResponse(period, nowDate, grade) {
  var d = nowDate || new Date();
  var p = period === 'today' ? 'today' : period === 'month' ? 'month' : 'week';
  var g = normalizeGrade(grade);
  var dayKey = getDayKey(d);
  var weekKey = getWeekKey(d);
  var monthKey = getMonthKey(d);
  var rows = readLeaderboardRows();

  var bestDmgByAcc = {};
  var bestTimeByAcc = {};
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var match = p === 'today'
      ? r.dayKey === dayKey
      : p === 'month'
        ? String(r.dayKey || '').slice(0, 7) === monthKey
        : r.weekKey === weekKey;
    if (!match) continue;
    var key = r.account || 'guest';
    if (isHiddenLbAccount(key)) continue;
    if (g !== 'all' && (!/^[1-9]\d{4}$/.test(key) || key.charAt(0) !== g)) continue;

    var curD = bestDmgByAcc[key];
    if (!curD || r.bossDamage > curD.bossDamage || (r.bossDamage === curD.bossDamage && r.playTime > curD.playTime)) {
      bestDmgByAcc[key] = r;
    }

    var curT = bestTimeByAcc[key];
    if (!curT || r.playTime > curT.playTime || (r.playTime === curT.playTime && r.bossDamage > curT.bossDamage)) {
      bestTimeByAcc[key] = r;
    }
  }

  var topDamage = Object.keys(bestDmgByAcc)
    .map(function (k) { return bestDmgByAcc[k]; })
    .filter(function (r) { return r.bossDamage > 0; })
    .sort(function (a, b) { return (b.bossDamage - a.bossDamage) || (b.playTime - a.playTime); })
    .slice(0, 20);

  var topTime = Object.keys(bestTimeByAcc)
    .map(function (k) { return bestTimeByAcc[k]; })
    .filter(function (r) { return r.playTime > 0; })
    .sort(function (a, b) { return (b.playTime - a.playTime) || (b.bossDamage - a.bossDamage); })
    .slice(0, 20);

  return {
    ok: true,
    source: 'cloud',
    period: p,
    grade: g,
    dayKey: dayKey,
    weekKey: weekKey,
    monthKey: monthKey,
    nextDayResetMs: getNextDayResetMs(d),
    nextResetMs: getNextWeekResetMs(d),
    nextMonthResetMs: getNextMonthResetMs(d),
    topDamage: topDamage,
    topTime: topTime,
  };
}

function findSaveRowIndex(sheet, account) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;
  var accounts = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < accounts.length; i++) {
    if (String(accounts[i][0] || '').trim() === account) {
      return i + 2; // 1-based sheet row
    }
  }
  return -1;
}

function handleLoadSave(params) {
  var account = validateAccount(params.account);
  if (!account) {
    return jsonOut({ ok: false, error: 'invalid_account' });
  }
  if (String(params.password || '').trim() !== DEFAULT_PASSWORD) {
    return jsonOut({ ok: false, error: 'invalid_password' });
  }
  var sheet = ensureSheet(SHEET_SAVES, SAVE_HEADERS);
  var rowIdx = findSaveRowIndex(sheet, account);
  if (rowIdx === -1) {
    return jsonOut({ ok: true, account: account, save: null, updatedAt: null });
  }
  var lastCol = Math.max(SAVE_HEADERS.length, sheet.getLastColumn());
  var row = sheet.getRange(rowIdx, 1, 1, lastCol).getValues()[0];
  var rawJson = String(row[2] || '');
  for (var c = SAVE_HEADERS.length; c < row.length; c++) {
    if (row[c] !== null && row[c] !== undefined && row[c] !== '') {
      rawJson += String(row[c]);
    }
  }
  rawJson = rawJson.trim();
  var parsed = null;
  if (rawJson) {
    try {
      parsed = JSON.parse(rawJson);
    } catch (_) {
      parsed = null;
    }
  }
  return jsonOut({
    ok: true,
    account: account,
    save: parsed,
    updatedAt: row[3] ? String(row[3]) : null,
  });
}

function handleSubmitScore(body) {
  var rawAcc = String(body.account || 'guest').trim();
  var account = rawAcc === 'guest' ? 'guest' : (validateAccount(rawAcc) || 'guest');
  var now = new Date();
  if (isHiddenLbAccount(account)) {
    return jsonOut(buildLeaderboardResponse('week', now));
  }
  var displayName = account === 'guest'
    ? '訪客'
    : (String(body.displayName || '').trim().slice(0, 32) || formatDisplayName(account));
  var insectId = String(body.insectId || 'cicada').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'cicada';
  var bossDamage = Math.max(0, Math.floor(Number(body.bossDamage) || 0));
  var playTime = Math.max(0, Math.floor(Number(body.playTime) || 0));

  var timeStr = Utilities.formatDate(now, TZ, 'yyyy-MM-dd HH:mm:ss');
  var dayKey = getDayKey(now);
  var weekKey = getWeekKey(now);
  var gear = sanitizeLeaderboardGear(body.gear);
  var gearStr = gear ? JSON.stringify(gear) : '';

  var sheet = ensureSheet(SHEET_LB, LB_HEADERS);
  var nextRow = sheet.getLastRow() + 1;
  // 先設定帳號、日期、週次、裝備快照欄為純文字格式，避免試算表吃掉前導零或轉成日期物件
  sheet.getRange(nextRow, 2).setNumberFormat('@');
  sheet.getRange(nextRow, 7).setNumberFormat('@');
  sheet.getRange(nextRow, 8).setNumberFormat('@');
  sheet.getRange(nextRow, 9).setNumberFormat('@');
  sheet.getRange(nextRow, 1, 1, LB_HEADERS.length).setValues([[
    timeStr,
    account,
    displayName,
    insectId,
    bossDamage,
    playTime,
    dayKey,
    weekKey,
    gearStr,
  ]]);

  return jsonOut(buildLeaderboardResponse('week', now));
}

function handleSaveAccount(body) {
  var account = validateAccount(body.account);
  if (!account) {
    return jsonOut({ ok: false, error: 'invalid_account' });
  }
  if (String(body.password || '').trim() !== DEFAULT_PASSWORD) {
    return jsonOut({ ok: false, error: 'invalid_password' });
  }
  if (!body.save || typeof body.save !== 'object') {
    return jsonOut({ ok: false, error: 'invalid_save' });
  }
  var jsonStr = JSON.stringify(body.save);
  if (jsonStr.length > MAX_SAVE_JSON_LEN) {
    return jsonOut({ ok: false, error: 'save_too_large' });
  }

  var displayName = String(body.displayName || '').trim().slice(0, 32) || formatDisplayName(account);
  var updatedAt = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
  var sheet = ensureSheet(SHEET_SAVES, SAVE_HEADERS);
  var rowIdx = findSaveRowIndex(sheet, account);
  if (rowIdx === -1) {
    rowIdx = sheet.getLastRow() + 1;
  }

  // 超過單儲存格 50,000 字元上限時，自動切分至第 5 欄起的分片儲存格
  var chunks = [];
  for (var pos = 0; pos < jsonStr.length; pos += SAVE_CHUNK_SIZE) {
    chunks.push(jsonStr.slice(pos, pos + SAVE_CHUNK_SIZE));
  }
  if (chunks.length === 0) chunks.push('{}');

  var lastCol = sheet.getLastColumn();
  if (lastCol > SAVE_HEADERS.length) {
    sheet.getRange(rowIdx, SAVE_HEADERS.length + 1, 1, lastCol - SAVE_HEADERS.length).clearContent();
  }
  sheet.getRange(rowIdx, 1).setNumberFormat('@');
  sheet.getRange(rowIdx, 3).setNumberFormat('@');
  sheet.getRange(rowIdx, 1, 1, SAVE_HEADERS.length).setValues([[
    account,
    displayName,
    chunks[0],
    updatedAt,
  ]]);

  if (chunks.length > 1) {
    var extraRange = sheet.getRange(rowIdx, SAVE_HEADERS.length + 1, 1, chunks.length - 1);
    extraRange.setNumberFormat('@');
    extraRange.setValues([chunks.slice(1)]);
  }

  return jsonOut({ ok: true, account: account, updatedAt: updatedAt, chunks: chunks.length });
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var action = String(params.action || 'ping').trim();
    if (action === 'ping') {
      return jsonOut({
        ok: true,
        service: 'mingchong-survivor-gas',
        time: new Date().toISOString(),
      });
    }
    if (action === 'leaderboard') {
      return jsonOut(buildLeaderboardResponse(params.period, new Date(), params.grade));
    }
    if (action === 'load_save') {
      return handleLoadSave(params);
    }
    return jsonOut({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message || err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    lock.waitLock(10000);
    locked = true;
    var raw = (e && e.postData && e.postData.contents) || '{}';
    var body = JSON.parse(raw);
    var action = String(body.action || '').trim();
    if (action === 'submit_score') {
      return handleSubmitScore(body);
    }
    if (action === 'save_account') {
      return handleSaveAccount(body);
    }
    return jsonOut({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message || err) });
  } finally {
    if (locked) {
      try { lock.releaseLock(); } catch (_) {}
    }
  }
}

/**
 * 一次性管理員遷移＆排行榜清理工具：
 * 請在 Apps Script 編輯器上方選取「setupAdminsAndCleanLeaderboard」並點「執行」：
 * 1. 從「排行榜紀錄」刪除 70199、90909、chiu、yihang 的紀錄。
 * 2. 將「帳號存檔」中 70199 的資料複製到 chiu（管理員 chiu），90909 的資料複製到 yihang（管理員 yihang）。
 */
function setupAdminsAndCleanLeaderboard() {
  var lbSheet = ensureSheet(SHEET_LB, LB_HEADERS);
  var deletedLeaderboardRows = 0;
  var lbLastRow = lbSheet.getLastRow();
  if (lbLastRow > 1) {
    var lbAccounts = lbSheet.getRange(2, 2, lbLastRow - 1, 1).getValues();
    for (var r = lbAccounts.length - 1; r >= 0; r--) {
      if (isHiddenLbAccount(lbAccounts[r][0])) {
        lbSheet.deleteRow(r + 2);
        deletedLeaderboardRows++;
      }
    }
  }

  var saveSheet = ensureSheet(SHEET_SAVES, SAVE_HEADERS);
  var migrations = [
    { from: '70199', to: 'chiu', displayName: '管理員 chiu' },
    { from: '90909', to: 'yihang', displayName: '管理員 yihang' },
  ];
  var copiedSaves = [];
  var updatedAt = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');

  for (var i = 0; i < migrations.length; i++) {
    var m = migrations[i];
    var srcRowIdx = findSaveRowIndex(saveSheet, m.from);
    if (srcRowIdx === -1) {
      copiedSaves.push({ from: m.from, to: m.to, status: 'source_not_found' });
      continue;
    }
    var lastCol = Math.max(SAVE_HEADERS.length, saveSheet.getLastColumn());
    var srcRow = saveSheet.getRange(srcRowIdx, 1, 1, lastCol).getValues()[0];
    var rawJson = String(srcRow[2] || '');
    for (var c = SAVE_HEADERS.length; c < srcRow.length; c++) {
      if (srcRow[c] !== null && srcRow[c] !== undefined && srcRow[c] !== '') {
        rawJson += String(srcRow[c]);
      }
    }
    var chunks = [];
    for (var pos = 0; pos < rawJson.length; pos += SAVE_CHUNK_SIZE) {
      chunks.push(rawJson.slice(pos, pos + SAVE_CHUNK_SIZE));
    }
    if (chunks.length === 0) chunks.push('{}');

    var dstRowIdx = findSaveRowIndex(saveSheet, m.to);
    if (dstRowIdx === -1) {
      dstRowIdx = saveSheet.getLastRow() + 1;
    }
    var curLastCol = saveSheet.getLastColumn();
    if (curLastCol > SAVE_HEADERS.length) {
      saveSheet.getRange(dstRowIdx, SAVE_HEADERS.length + 1, 1, curLastCol - SAVE_HEADERS.length).clearContent();
    }
    saveSheet.getRange(dstRowIdx, 1).setNumberFormat('@');
    saveSheet.getRange(dstRowIdx, 3).setNumberFormat('@');
    saveSheet.getRange(dstRowIdx, 1, 1, SAVE_HEADERS.length).setValues([[
      m.to,
      m.displayName,
      chunks[0],
      updatedAt,
    ]]);
    if (chunks.length > 1) {
      var extraRange = saveSheet.getRange(dstRowIdx, SAVE_HEADERS.length + 1, 1, chunks.length - 1);
      extraRange.setNumberFormat('@');
      extraRange.setValues([chunks.slice(1)]);
    }
    copiedSaves.push({ from: m.from, to: m.to, status: 'copied', chunks: chunks.length, bytes: rawJson.length });
  }

  var summary = {
    ok: true,
    deletedLeaderboardRows: deletedLeaderboardRows,
    copiedSaves: copiedSaves,
  };
  Logger.log(JSON.stringify(summary));
  return summary;
}

/**
 * 將 70199 與 90909 重置回全新初始狀態（120 金音幣、預設 5 隻鳴蟲、0 紀錄），
 * 並加註 forceResetAt 讓先前登入過該帳號的瀏覽器也自動重設為初始狀態。
 * 安全檢查：會先確認 chiu 與 yihang 皆已有存檔後才執行重置。
 */
function resetOldAccountsToInitialState() {
  var saveSheet = ensureSheet(SHEET_SAVES, SAVE_HEADERS);
  if (findSaveRowIndex(saveSheet, 'chiu') === -1 || findSaveRowIndex(saveSheet, 'yihang') === -1) {
    var abortRes = { ok: false, error: '請先執行 setupAdminsAndCleanLeaderboard，確認 chiu 與 yihang 已有存檔後再重置 70199 / 90909' };
    Logger.log(JSON.stringify(abortRes));
    return abortRes;
  }

  var nowMs = Date.now();
  var updatedAt = Utilities.formatDate(new Date(nowMs), TZ, 'yyyy-MM-dd HH:mm:ss');
  var initialJson = JSON.stringify({
    version: 1,
    coins: 120,
    selectedInsect: 'cicada',
    selectedMode: 'normal',
    updatedAt: nowMs,
    forceResetAt: nowMs,
  });

  var targets = ['70199', '90909'];
  var resetResults = [];
  for (var i = 0; i < targets.length; i++) {
    var acc = targets[i];
    var rowIdx = findSaveRowIndex(saveSheet, acc);
    if (rowIdx === -1) {
      rowIdx = saveSheet.getLastRow() + 1;
    }
    var curLastCol = saveSheet.getLastColumn();
    if (curLastCol > SAVE_HEADERS.length) {
      saveSheet.getRange(rowIdx, SAVE_HEADERS.length + 1, 1, curLastCol - SAVE_HEADERS.length).clearContent();
    }
    saveSheet.getRange(rowIdx, 1).setNumberFormat('@');
    saveSheet.getRange(rowIdx, 3).setNumberFormat('@');
    saveSheet.getRange(rowIdx, 1, 1, SAVE_HEADERS.length).setValues([[
      acc,
      formatDisplayName(acc),
      initialJson,
      updatedAt,
    ]]);
    resetResults.push({ account: acc, status: 'reset_to_initial', updatedAt: updatedAt });
  }

  var lbSheet = ensureSheet(SHEET_LB, LB_HEADERS);
  var deletedLeaderboardRows = 0;
  var lbLastRow = lbSheet.getLastRow();
  if (lbLastRow > 1) {
    var lbAccounts = lbSheet.getRange(2, 2, lbLastRow - 1, 1).getValues();
    for (var r = lbAccounts.length - 1; r >= 0; r--) {
      if (isHiddenLbAccount(lbAccounts[r][0])) {
        lbSheet.deleteRow(r + 2);
        deletedLeaderboardRows++;
      }
    }
  }

  var res = {
    ok: true,
    resetAccounts: resetResults,
    deletedLeaderboardRows: deletedLeaderboardRows,
  };
  Logger.log(JSON.stringify(res));
  return res;
}
