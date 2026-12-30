/* global window, location, fetch, localStorage */
(function (root) {
  'use strict';

  const MCS = (root.MCS = root.MCS || {});
  const LAST_ACCOUNT_KEY = 'mingchong_survivor_last_account';
  const DIRTY_KEY_PREFIX = 'mingchong_survivor_dirty_';
  const DEFAULT_PASSWORD = '0000';
  const ACCOUNT_RE = /^[1-9](?:0[1-9]|[1-9]\d)(?:0[1-9]|[1-9]\d)$/;
  const ADMIN_ACCOUNTS = {
    chiu: '管理員 chiu',
    yihang: '管理員 yihang',
  };
  const HIDDEN_LEADERBOARD_ACCOUNTS = new Set(['70199', '90909', 'chiu', 'yihang']);
  const GRADE_LABELS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const memoryDirtyMap = Object.create(null);

  let mode = 'offline'; // 'offline' | 'server' | 'gas'
  let authenticated = false;
  let user = null; // { account, displayName }
  let syncState = 'local'; // 'local' | 'saving' | 'saved' | 'error'
  let saveTimer = null;
  let pendingSnapshot = null;
  let queuedSnapshot = null;
  let inFlight = null;
  let lastPullAt = 0;
  let lastBeaconAt = 0;
  const listeners = new Set();

  function markDirty(account) {
    if (!account) return;
    memoryDirtyMap[account] = '1';
    try {
      if (typeof root.localStorage !== 'undefined') {
        root.localStorage.setItem(DIRTY_KEY_PREFIX + account, '1');
      }
    } catch (_) {}
  }

  function clearDirty(account) {
    if (!account) return;
    delete memoryDirtyMap[account];
    try {
      if (typeof root.localStorage !== 'undefined') {
        root.localStorage.removeItem(DIRTY_KEY_PREFIX + account);
      }
    } catch (_) {}
  }

  function isDirty(account) {
    if (!account) return false;
    try {
      if (typeof root.localStorage !== 'undefined') {
        return root.localStorage.getItem(DIRTY_KEY_PREFIX + account) === '1';
      }
    } catch (_) {}
    return memoryDirtyMap[account] === '1';
  }

  function getGasUrl() {
    const raw = String(MCS.CLOUD_API_URL || '').trim();
    return /^https?:\/\//i.test(raw) ? raw : '';
  }

  function fetchWithTimeout(url, options, timeoutMs) {
    const ms = timeoutMs || 12000;
    if (typeof root.AbortController !== 'function') {
      return root.fetch(url, options);
    }
    const ctrl = new root.AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    const mergedOpts = Object.assign({}, options || {}, { signal: ctrl.signal });
    return root.fetch(url, mergedOpts).finally(() => clearTimeout(timer));
  }

  function isAdminAccount(raw) {
    const clean = String(raw || '').trim().toLowerCase();
    return Boolean(clean && Object.prototype.hasOwnProperty.call(ADMIN_ACCOUNTS, clean));
  }

  function isLeaderboardHiddenAccount(raw) {
    const clean = String(raw || '').trim().toLowerCase();
    return HIDDEN_LEADERBOARD_ACCOUNTS.has(clean);
  }

  function validateAccount(raw) {
    const account = String(raw || '').trim();
    const lower = account.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(ADMIN_ACCOUNTS, lower)) {
      return lower;
    }
    return ACCOUNT_RE.test(account) ? account : null;
  }

  function formatDisplayName(account) {
    const acc = validateAccount(account);
    if (!acc) return '';
    if (Object.prototype.hasOwnProperty.call(ADMIN_ACCOUNTS, acc)) {
      return ADMIN_ACCOUNTS[acc];
    }
    const grade = Number(acc[0]);
    const cls = Number(acc.slice(1, 3));
    const seat = Number(acc.slice(3, 5));
    return (GRADE_LABELS[grade] || grade) + '年 ' + cls + ' 班 ' + seat + ' 號';
  }

  function readLastAccount() {
    try {
      if (typeof root.localStorage !== 'undefined') {
        return validateAccount(root.localStorage.getItem(LAST_ACCOUNT_KEY));
      }
    } catch (_) {}
    return null;
  }

  function writeLastAccount(account) {
    try {
      if (typeof root.localStorage !== 'undefined') {
        if (account) root.localStorage.setItem(LAST_ACCOUNT_KEY, account);
        else root.localStorage.removeItem(LAST_ACCOUNT_KEY);
      }
    } catch (_) {}
  }

  function notify() {
    const snap = getStatus();
    for (const fn of listeners) {
      try { fn(snap); } catch (_) {}
    }
  }

  function getStatus() {
    return { mode, authenticated, user, syncState };
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function isAuthenticated() {
    return authenticated && Boolean(user && user.account);
  }

  function isCloudSyncActive() {
    return (mode === 'server' || mode === 'gas') && isAuthenticated();
  }

  function setSyncState(next) {
    syncState = next;
    notify();
  }

  async function init() {
    const gasUrl = getGasUrl();
    if (gasUrl && typeof root.fetch === 'function') {
      mode = 'gas';
      const lastAcc = readLastAccount();
      if (lastAcc) {
        authenticated = true;
        user = { account: lastAcc, displayName: formatDisplayName(lastAcc) };
        MCS.Storage.setAccountKey('stu_' + lastAcc);
        await pullCloudSave();
      } else {
        authenticated = false;
        user = null;
        MCS.Storage.setAccountKey('guest');
        syncState = 'local';
      }
      notify();
      return getStatus();
    }

    const host = (typeof root.location !== 'undefined' && root.location.hostname) || '';
    const isStaticHost = host.endsWith('.github.io');
    const canProbeServer =
      typeof root.location !== 'undefined' &&
      root.location.protocol !== 'file:' &&
      !isStaticHost &&
      typeof root.fetch === 'function';

    if (!canProbeServer) {
      mode = 'offline';
      const lastAcc = readLastAccount();
      if (lastAcc) {
        authenticated = true;
        user = { account: lastAcc, displayName: formatDisplayName(lastAcc) };
        MCS.Storage.setAccountKey('stu_' + lastAcc);
        syncState = 'local';
      } else {
        authenticated = false;
        user = null;
        MCS.Storage.setAccountKey('guest');
        syncState = 'local';
      }
      notify();
      return getStatus();
    }

    try {
      const res = await root.fetch('/api/auth/status', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('status_error');
      const data = await res.json();
      mode = 'server';
      authenticated = Boolean(data.authenticated && data.user && data.user.account);
      user = authenticated ? data.user : null;

      if (authenticated) {
        MCS.Storage.setAccountKey('stu_' + user.account);
        await pullCloudSave();
        if (syncState !== 'error') syncState = 'saved';
      } else {
        MCS.Storage.setAccountKey('guest');
        syncState = 'local';
      }
    } catch (_) {
      mode = 'offline';
      const lastAcc = readLastAccount();
      if (lastAcc) {
        authenticated = true;
        user = { account: lastAcc, displayName: formatDisplayName(lastAcc) };
        MCS.Storage.setAccountKey('stu_' + lastAcc);
      } else {
        authenticated = false;
        user = null;
        MCS.Storage.setAccountKey('guest');
      }
      syncState = 'local';
    }

    notify();
    return getStatus();
  }

  async function pullCloudSave() {
    if (!isCloudSyncActive()) return;
    const targetAccount = user.account;
    const hasProgressFn = MCS.Storage && typeof MCS.Storage.hasUserProgress === 'function'
      ? MCS.Storage.hasUserProgress
      : () => false;

    async function reconcileSave(remoteSave) {
      const local = MCS.Storage.get();
      const localHas = hasProgressFn(local);
      if (remoteSave && typeof remoteSave === 'object') {
        const remoteHas = hasProgressFn(remoteSave);
        const remoteTs = Number(remoteSave.updatedAt) || 0;
        const remoteForceResetAt = Number(remoteSave.forceResetAt) || 0;
        const localTs = Number(local.updatedAt) || 0;
        if (remoteForceResetAt > 0 && localTs < remoteForceResetAt) {
          MCS.Storage.hydrateFromRemote(remoteSave);
          clearDirty(targetAccount);
          setSyncState('saved');
        } else if ((!remoteHas && localHas) || (isDirty(targetAccount) && localTs > remoteTs)) {
          local.updatedAt = Math.max(localTs, Date.now());
          MCS.Storage.save({ skipCloud: true });
          await pushSaveNow(local);
        } else {
          MCS.Storage.hydrateFromRemote(remoteSave);
          clearDirty(targetAccount);
          setSyncState('saved');
        }
      } else {
        if (localHas && !local.updatedAt) {
          local.updatedAt = Date.now();
          MCS.Storage.save({ skipCloud: true });
        }
        await pushSaveNow(MCS.Storage.get());
      }
    }

    if (mode === 'gas') {
      const gasUrl = getGasUrl();
      if (!gasUrl) {
        setSyncState('error');
        return;
      }
      try {
        const sep = gasUrl.includes('?') ? '&' : '?';
        const url = gasUrl + sep +
          'action=load_save&account=' + encodeURIComponent(targetAccount) +
          '&password=' + encodeURIComponent(DEFAULT_PASSWORD) +
          '&_t=' + Date.now();
        const res = await fetchWithTimeout(url, { cache: 'no-store', redirect: 'follow' }, 12000);
        if (!res.ok) throw new Error('load_failed');
        const data = await res.json();
        if (!data || data.ok === false) throw new Error('load_failed');
        if (!user || user.account !== targetAccount) return;
        await reconcileSave(data.save);
      } catch (_) {
        setSyncState('error');
      }
      return;
    }

    try {
      const res = await root.fetch('/api/save', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (res.status === 401) {
        authenticated = false;
        user = null;
        syncState = 'local';
        notify();
        return;
      }
      if (!res.ok) throw new Error('load_failed');
      const data = await res.json();
      if (!user || user.account !== targetAccount) return;
      await reconcileSave(data && data.save);
    } catch (_) {
      setSyncState('error');
    }
  }

  async function pushSaveNow(snapshot) {
    if (!isCloudSyncActive() || !snapshot) return;
    const targetAccount = user.account;
    const targetDisplayName = user.displayName;
    markDirty(targetAccount);

    if (inFlight) {
      queuedSnapshot = JSON.parse(JSON.stringify(snapshot));
      setSyncState('saving');
      return inFlight;
    }

    setSyncState('saving');

    if (mode === 'gas') {
      const gasUrl = getGasUrl();
      if (!gasUrl) {
        setSyncState('error');
        return;
      }
      const gasPayload = JSON.stringify({
        action: 'save_account',
        account: targetAccount,
        displayName: targetDisplayName,
        password: DEFAULT_PASSWORD,
        save: snapshot,
      });
      // 注意：不可加 keepalive: true，否則 Google Apps Script 的 302 跨網域轉址會被瀏覽器擋下
      const gasReq = root.fetch(gasUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: gasPayload,
      })
        .then(async (res) => {
          if (!res.ok) throw new Error('save_failed');
          const data = await res.json().catch(() => ({ ok: true }));
          if (data && data.ok === false) throw new Error('save_failed');
          if (user && user.account === targetAccount) {
            clearDirty(targetAccount);
          }
          return true;
        })
        .catch(() => {
          setSyncState('error');
          return false;
        })
        .finally(() => {
          if (inFlight === gasReq) inFlight = null;
          if (queuedSnapshot && isCloudSyncActive() && user && user.account === targetAccount) {
            const nextSnap = queuedSnapshot;
            queuedSnapshot = null;
            pushSaveNow(nextSnap);
          } else if (syncState === 'saving') {
            setSyncState('saved');
          }
        });

      inFlight = gasReq;
      return gasReq;
    }

    const payload = JSON.stringify({ save: snapshot });
    const req = root.fetch('/api/save', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    })
      .then((res) => {
        if (res.status === 401) {
          authenticated = false;
          user = null;
          setSyncState('local');
          return false;
        }
        if (!res.ok) throw new Error('save_failed');
        if (user && user.account === targetAccount) {
          clearDirty(targetAccount);
        }
        return true;
      })
      .catch(() => {
        setSyncState('error');
        return false;
      })
      .finally(() => {
        if (inFlight === req) inFlight = null;
        if (queuedSnapshot && isCloudSyncActive() && user && user.account === targetAccount) {
          const nextSnap = queuedSnapshot;
          queuedSnapshot = null;
          pushSaveNow(nextSnap);
        } else if (syncState === 'saving') {
          setSyncState('saved');
        }
      });

    inFlight = req;
    return req;
  }

  function scheduleCloudSave(snapshot) {
    if (!isCloudSyncActive()) return;
    if (user && user.account) markDirty(user.account);
    pendingSnapshot = JSON.parse(JSON.stringify(snapshot));
    setSyncState('saving');
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      const snap = pendingSnapshot;
      pendingSnapshot = null;
      pushSaveNow(snap);
    }, 400);
  }

  async function flushCloudSave(opts) {
    if (!isCloudSyncActive()) return;
    const options = opts || {};
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const snap = pendingSnapshot || queuedSnapshot;
    if (options.beacon && mode === 'gas' && snap && typeof root.navigator !== 'undefined' && typeof root.navigator.sendBeacon === 'function') {
      const gasUrl = getGasUrl();
      if (gasUrl && typeof Blob !== 'undefined') {
        const gasPayload = JSON.stringify({
          action: 'save_account',
          account: user.account,
          displayName: user.displayName,
          password: DEFAULT_PASSWORD,
          save: snap,
        });
        if (gasPayload.length <= 60000) {
          try {
            const sent = root.navigator.sendBeacon(
              gasUrl,
              new Blob([gasPayload], { type: 'text/plain;charset=utf-8' })
            );
            if (sent) {
              pendingSnapshot = null;
              queuedSnapshot = null;
              lastBeaconAt = Date.now();
              return;
            }
          } catch (_) {}
        }
      }
    }
    if (pendingSnapshot) {
      const s = pendingSnapshot;
      pendingSnapshot = null;
      await pushSaveNow(s);
    }
    while (inFlight || queuedSnapshot) {
      if (inFlight) {
        await inFlight;
      } else if (queuedSnapshot) {
        const s = queuedSnapshot;
        queuedSnapshot = null;
        await pushSaveNow(s);
      }
    }
  }

  async function syncFromCloud(force) {
    if (!isCloudSyncActive()) return false;
    if (!force && lastBeaconAt && Date.now() - lastBeaconAt < 5000) {
      return syncState === 'saved';
    }
    if (pendingSnapshot || queuedSnapshot || inFlight) {
      await flushCloudSave();
    }
    const now = Date.now();
    if (!force && now - lastPullAt < 4000) {
      return syncState === 'saved';
    }
    lastPullAt = now;
    await pullCloudSave();
    notify();
    return syncState === 'saved';
  }

  async function loginWithCredentials(rawAccount, rawPassword) {
    const account = validateAccount(rawAccount);
    if (!account) {
      return {
        ok: false,
        error: '帳號格式錯誤：請輸入 5 位數班級＋座號（例如五年一班 1 號為 50101）',
      };
    }
    const password = String(rawPassword || '').trim();
    if (password !== DEFAULT_PASSWORD) {
      return {
        ok: false,
        error: '密碼錯誤（統一密碼為 0000）',
      };
    }

    // 切換帳號前先把舊帳號待送存檔送完並清掉佇列，避免舊資料寫進新帳號
    if (isAuthenticated() && user.account !== account) {
      await flushCloudSave();
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      pendingSnapshot = null;
      queuedSnapshot = null;
    }

    if (mode === 'server') {
      try {
        const res = await root.fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ account, password }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok || !data.user) {
          return { ok: false, error: (data && data.error) || '登入失敗，請稍後再試' };
        }
        authenticated = true;
        user = data.user;
        MCS.Storage.setAccountKey('stu_' + user.account);
        await pullCloudSave();
        if (syncState !== 'error') syncState = 'saved';
        notify();
        return { ok: true, user };
      } catch (_) {
        return { ok: false, error: '無法連線至伺服器，請確認 start.bat 是否仍在執行' };
      }
    }

    if (mode === 'gas') {
      authenticated = true;
      user = { account, displayName: formatDisplayName(account) };
      writeLastAccount(account);
      MCS.Storage.setAccountKey('stu_' + account);
      await pullCloudSave();
      notify();
      return { ok: true, user };
    }

    // 離線／純靜態模式：依班級座號獨立保存於瀏覽器 localStorage
    authenticated = true;
    user = { account, displayName: formatDisplayName(account) };
    writeLastAccount(account);
    MCS.Storage.setAccountKey('stu_' + account);
    syncState = 'local';
    notify();
    return { ok: true, user };
  }

  async function logout() {
    await flushCloudSave();
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    pendingSnapshot = null;
    queuedSnapshot = null;
    if (mode === 'server') {
      try {
        await root.fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
      } catch (_) {}
    } else {
      writeLastAccount(null);
    }
    authenticated = false;
    user = null;
    syncState = 'local';
    MCS.Storage.setAccountKey('guest');
    notify();
  }

  function filterLeaderboardPayload(data) {
    if (!data || typeof data !== 'object') return data;
    const filterRows = (rows) => (Array.isArray(rows) ? rows.filter((r) => r && !isLeaderboardHiddenAccount(r.account)) : []);
    return Object.assign({}, data, {
      topDamage: filterRows(data.topDamage),
      topTime: filterRows(data.topTime),
    });
  }

  function buildLeaderboardGearSnapshot(insectId) {
    const D = MCS.Data;
    const S = MCS.Storage;
    if (!D || !Array.isArray(D.EQUIP_SLOTS) || !S || typeof S.getEquippedItem !== 'function') {
      return [];
    }
    const gear = [];
    for (const sl of D.EQUIP_SLOTS) {
      const eq = S.getEquippedItem(insectId, sl.id);
      if (eq) {
        gear.push({
          slot: sl.id,
          rarity: eq.rarity,
          level: Math.max(0, Math.floor(Number(eq.level) || 0)),
        });
      }
    }
    return gear;
  }

  async function submitLeaderboard(summary) {
    if (!summary) return null;
    if (isAuthenticated() && isAdminAccount(user.account)) {
      return { ok: true, skippedAdmin: true };
    }
    const insectId = summary.insectId || 'cicada';
    const entry = {
      account: isAuthenticated() ? user.account : 'guest',
      displayName: isAuthenticated() ? user.displayName : '訪客',
      insectId,
      bossDamage: Math.max(0, Math.floor(Number(summary.finalBossDamage) || 0)),
      playTime: Math.max(0, Math.floor(Number(summary.time) || 0)),
      gear: Array.isArray(summary.gear) ? summary.gear : buildLeaderboardGearSnapshot(insectId),
    };

    if (mode === 'gas') {
      const localRes = MCS.Storage.recordLeaderboardRun(entry);
      const gasUrl = getGasUrl();
      if (gasUrl && typeof root.fetch === 'function') {
        try {
          // 不可加 keepalive: true，避免 GAS 302 跨網域轉址被瀏覽器擋下
          const res = await root.fetch(gasUrl, {
            method: 'POST',
            redirect: 'follow',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(Object.assign({ action: 'submit_score' }, entry)),
          });
          if (res.ok) {
            const data = await res.json();
            if (data && data.ok !== false) return Object.assign({}, filterLeaderboardPayload(data), { source: 'cloud' });
          }
        } catch (_) {}
      }
      return Object.assign({}, filterLeaderboardPayload(localRes), { source: 'local' });
    }

    if (mode === 'server') {
      try {
        const res = await root.fetch('/api/leaderboard', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry),
          keepalive: true,
        });
        if (res.ok) return Object.assign({}, filterLeaderboardPayload(await res.json()), { source: 'cloud' });
      } catch (_) {}
    }

    return Object.assign({}, filterLeaderboardPayload(MCS.Storage.recordLeaderboardRun(entry)), { source: 'local' });
  }

  async function fetchLeaderboard(period, grade) {
    const p = period === 'today' ? 'today' : period === 'month' ? 'month' : 'week';
    const g = /^[1-9]$/.test(String(grade || '').trim()) ? String(grade).trim() : 'all';
    if (mode === 'gas') {
      const gasUrl = getGasUrl();
      if (gasUrl && typeof root.fetch === 'function') {
        try {
          const sep = gasUrl.includes('?') ? '&' : '?';
          const url = gasUrl + sep + 'action=leaderboard&period=' + encodeURIComponent(p) + '&grade=' + encodeURIComponent(g) + '&_t=' + Date.now();
          const res = await fetchWithTimeout(url, { cache: 'no-store', redirect: 'follow' }, 12000);
          if (res.ok) {
            const data = await res.json();
            if (data && data.ok !== false) return Object.assign({}, filterLeaderboardPayload(data), { source: 'cloud' });
          }
        } catch (_) {}
      }
      return Object.assign({}, filterLeaderboardPayload(MCS.Storage.getLeaderboard(p, undefined, g)), { source: 'local' });
    }

    if (mode === 'server') {
      try {
        const res = await root.fetch('/api/leaderboard?period=' + encodeURIComponent(p) + '&grade=' + encodeURIComponent(g), {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (res.ok) return Object.assign({}, filterLeaderboardPayload(await res.json()), { source: 'cloud' });
      } catch (_) {}
    }
    return Object.assign({}, filterLeaderboardPayload(MCS.Storage.getLeaderboard(p, undefined, g)), { source: 'local' });
  }

  MCS.Auth = {
    validateAccount,
    formatDisplayName,
    isAdminAccount,
    isLeaderboardHiddenAccount,
    init,
    getStatus,
    onChange,
    isAuthenticated,
    isCloudSyncActive,
    scheduleCloudSave,
    flushCloudSave,
    syncFromCloud,
    submitLeaderboard,
    fetchLeaderboard,
    loginWithCredentials,
    logout,
  };
})(typeof window !== 'undefined' ? window : globalThis);
