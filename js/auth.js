/* global window, location, fetch, localStorage */
(function (root) {
  'use strict';

  const MCS = (root.MCS = root.MCS || {});
  const LAST_ACCOUNT_KEY = 'mingchong_survivor_last_account';
  const DEFAULT_PASSWORD = '0000';
  const ACCOUNT_RE = /^[1-9](?:0[1-9]|[1-9]\d)(?:0[1-9]|[1-9]\d)$/;
  const GRADE_LABELS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

  let mode = 'offline'; // 'offline' | 'server' | 'gas'
  let authenticated = false;
  let user = null; // { account, displayName }
  let syncState = 'local'; // 'local' | 'saving' | 'saved' | 'error'
  let saveTimer = null;
  let pendingSnapshot = null;
  let inFlight = null;
  const listeners = new Set();

  function getGasUrl() {
    const raw = String(MCS.CLOUD_API_URL || '').trim();
    return /^https?:\/\//i.test(raw) ? raw : '';
  }

  function validateAccount(raw) {
    const account = String(raw || '').trim();
    return ACCOUNT_RE.test(account) ? account : null;
  }

  function formatDisplayName(account) {
    const acc = validateAccount(account);
    if (!acc) return '';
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
        syncState = 'saved';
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
    if (mode === 'gas') {
      const gasUrl = getGasUrl();
      if (!gasUrl) {
        setSyncState('error');
        return;
      }
      try {
        const sep = gasUrl.includes('?') ? '&' : '?';
        const url = gasUrl + sep +
          'action=load_save&account=' + encodeURIComponent(user.account) +
          '&password=' + encodeURIComponent(DEFAULT_PASSWORD);
        const res = await root.fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error('load_failed');
        const data = await res.json();
        if (!data || data.ok === false) throw new Error('load_failed');
        if (data.save && typeof data.save === 'object') {
          MCS.Storage.hydrateFromRemote(data.save);
          setSyncState('saved');
        } else {
          // 新帳號尚無雲端存檔，保留本機既有進度（或預設檔）並上傳同步
          await pushSaveNow(MCS.Storage.get());
        }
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
      if (data && data.save && typeof data.save === 'object') {
        MCS.Storage.hydrateFromRemote(data.save);
      } else {
        // 新帳號尚無雲端存檔，初始化該帳號專屬存檔並立刻上傳
        MCS.Storage.reset({ skipCloud: true });
        await pushSaveNow(MCS.Storage.get());
      }
    } catch (_) {
      setSyncState('error');
    }
  }

  async function pushSaveNow(snapshot) {
    if (!isCloudSyncActive() || !snapshot) return;
    setSyncState('saving');

    if (mode === 'gas') {
      const gasUrl = getGasUrl();
      if (!gasUrl) {
        setSyncState('error');
        return;
      }
      const gasPayload = JSON.stringify({
        action: 'save_account',
        account: user.account,
        displayName: user.displayName,
        password: DEFAULT_PASSWORD,
        save: snapshot,
      });
      const gasReq = root.fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: gasPayload,
        keepalive: true,
      })
        .then(async (res) => {
          if (!res.ok) throw new Error('save_failed');
          const data = await res.json().catch(() => ({ ok: true }));
          if (data && data.ok === false) throw new Error('save_failed');
          setSyncState('saved');
        })
        .catch(() => {
          setSyncState('error');
        })
        .finally(() => {
          if (inFlight === gasReq) inFlight = null;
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
          return;
        }
        if (!res.ok) throw new Error('save_failed');
        setSyncState('saved');
      })
      .catch(() => {
        setSyncState('error');
      })
      .finally(() => {
        if (inFlight === req) inFlight = null;
      });

    inFlight = req;
    return req;
  }

  function scheduleCloudSave(snapshot) {
    if (!isCloudSyncActive()) return;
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

  async function flushCloudSave() {
    if (!isCloudSyncActive()) return;
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (pendingSnapshot) {
      const snap = pendingSnapshot;
      pendingSnapshot = null;
      await pushSaveNow(snap);
    } else if (inFlight) {
      await inFlight;
    }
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
        syncState = 'saved';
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

  async function submitLeaderboard(summary) {
    if (!summary) return null;
    const entry = {
      account: isAuthenticated() ? user.account : 'guest',
      displayName: isAuthenticated() ? user.displayName : '訪客',
      insectId: summary.insectId || 'cicada',
      bossDamage: Math.max(0, Math.floor(Number(summary.finalBossDamage) || 0)),
      playTime: Math.max(0, Math.floor(Number(summary.time) || 0)),
    };

    if (mode === 'gas') {
      const localRes = MCS.Storage.recordLeaderboardRun(entry);
      const gasUrl = getGasUrl();
      if (gasUrl && typeof root.fetch === 'function') {
        try {
          const res = await root.fetch(gasUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(Object.assign({ action: 'submit_score' }, entry)),
            keepalive: true,
          });
          if (res.ok) {
            const data = await res.json();
            if (data && data.ok !== false) return Object.assign({}, data, { source: 'cloud' });
          }
        } catch (_) {}
      }
      return Object.assign({}, localRes, { source: 'local' });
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
        if (res.ok) return Object.assign({}, await res.json(), { source: 'cloud' });
      } catch (_) {}
    }

    return Object.assign({}, MCS.Storage.recordLeaderboardRun(entry), { source: 'local' });
  }

  async function fetchLeaderboard(period) {
    const p = period === 'today' ? 'today' : 'week';
    if (mode === 'gas') {
      const gasUrl = getGasUrl();
      if (gasUrl && typeof root.fetch === 'function') {
        try {
          const sep = gasUrl.includes('?') ? '&' : '?';
          const url = gasUrl + sep + 'action=leaderboard&period=' + encodeURIComponent(p);
          const res = await root.fetch(url, { cache: 'no-store' });
          if (res.ok) {
            const data = await res.json();
            if (data && data.ok !== false) return Object.assign({}, data, { source: 'cloud' });
          }
        } catch (_) {}
      }
      return Object.assign({}, MCS.Storage.getLeaderboard(p), { source: 'local' });
    }

    if (mode === 'server') {
      try {
        const res = await root.fetch('/api/leaderboard?period=' + encodeURIComponent(p), {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (res.ok) return Object.assign({}, await res.json(), { source: 'cloud' });
      } catch (_) {}
    }
    return Object.assign({}, MCS.Storage.getLeaderboard(p), { source: 'local' });
  }

  MCS.Auth = {
    validateAccount,
    formatDisplayName,
    init,
    getStatus,
    onChange,
    isAuthenticated,
    isCloudSyncActive,
    scheduleCloudSave,
    flushCloudSave,
    submitLeaderboard,
    fetchLeaderboard,
    loginWithCredentials,
    logout,
  };
})(typeof window !== 'undefined' ? window : globalThis);
