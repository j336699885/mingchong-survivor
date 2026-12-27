/* global window */
(function (root) {
  'use strict';

  const MCS = (root.MCS = root.MCS || {});
  const BASE_STORAGE_KEY = 'mingchong_survivor_v1';
  let currentAccountKey = 'guest';
  const memoryFallbackMap = Object.create(null);

  function getStorageKey() {
    return `${BASE_STORAGE_KEY}_${currentAccountKey}`;
  }

  function normalizeAccountKey(key) {
    const clean = String(key || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_');
    return clean || 'guest';
  }

  function createDefaultState() {
    const D = MCS.Data;
    return {
      version: 1,
      coins: 120, // 新手啟動音幣，方便體驗扭蛋或強化
      selectedInsect: 'cicada',
      selectedMode: 'normal',
      unlockedInsects: D.INSECTS.filter((i) => i.unlockedByDefault).map((i) => i.id),
      metaUpgrades: Object.fromEntries(D.META_UPGRADES.map((u) => [u.id, 0])),
      listenedInsects: [],
      discoveredEvolutions: [],
      answeredQuizzes: [],
      claimedAchievements: [],
      gachaPulls: 0,
      gachaPity: 0,
      runsPlayed: 0,
      clears: 0,
      totalKills: 0,
      bossesDefeated: 0,
      evolutionsTriggered: 0,
      bestTime: 0,
      bestKills: 0,
      bestBossDamage: 0,
      updatedAt: 0,
      settings: {
        bgm: true,
        sfx: true,
      },
    };
  }

  let state = null;

  function safeRead() {
    const key = getStorageKey();
    try {
      if (typeof root.localStorage !== 'undefined') {
        const val = root.localStorage.getItem(key);
        if (val !== null) return val;
        // 相容遷移舊版單一存檔至訪客命名空間
        if (currentAccountKey === 'guest') {
          const legacy = root.localStorage.getItem(BASE_STORAGE_KEY);
          if (legacy !== null) return legacy;
        }
        return null;
      }
    } catch (_) {
      // ignore privacy mode / sandbox errors
    }
    return memoryFallbackMap[key] || null;
  }

  function safeWrite(json) {
    const key = getStorageKey();
    try {
      if (typeof root.localStorage !== 'undefined') {
        root.localStorage.setItem(key, json);
      }
    } catch (_) {
      // ignore
    }
    memoryFallbackMap[key] = json;
  }

  function sanitize(raw) {
    const def = createDefaultState();
    if (!raw || typeof raw !== 'object') return def;

    const D = MCS.Data;
    const merged = Object.assign({}, def, raw);

    merged.coins = Math.max(0, Math.floor(Number(merged.coins) || 0));
    merged.gachaPulls = Math.max(0, Math.floor(Number(merged.gachaPulls) || 0));
    merged.gachaPity = Math.max(0, Math.floor(Number(merged.gachaPity) || 0));
    merged.runsPlayed = Math.max(0, Math.floor(Number(merged.runsPlayed) || 0));
    merged.clears = Math.max(0, Math.floor(Number(merged.clears) || 0));
    merged.totalKills = Math.max(0, Math.floor(Number(merged.totalKills) || 0));
    merged.bossesDefeated = Math.max(0, Math.floor(Number(merged.bossesDefeated) || 0));
    merged.evolutionsTriggered = Math.max(0, Math.floor(Number(merged.evolutionsTriggered) || 0));
    merged.bestTime = Math.max(0, Number(merged.bestTime) || 0);
    merged.bestKills = Math.max(0, Math.floor(Number(merged.bestKills) || 0));
    merged.bestBossDamage = Math.max(0, Math.floor(Number(merged.bestBossDamage) || 0));
    merged.updatedAt = Math.max(0, Math.floor(Number(raw.updatedAt) || 0));

    // 確保初始鳴蟲一定解鎖
    const unlockedSet = new Set(def.unlockedInsects);
    if (Array.isArray(raw.unlockedInsects)) {
      for (const id of raw.unlockedInsects) {
        if (D.INSECT_MAP[id]) unlockedSet.add(id);
      }
    }
    merged.unlockedInsects = Array.from(unlockedSet);

    if (!D.INSECT_MAP[merged.selectedInsect] || !unlockedSet.has(merged.selectedInsect)) {
      merged.selectedInsect = 'cicada';
    }
    if (!D.MODE_MAP[merged.selectedMode]) {
      merged.selectedMode = 'normal';
    }

    const upg = Object.assign({}, def.metaUpgrades);
    if (raw.metaUpgrades && typeof raw.metaUpgrades === 'object') {
      for (const u of D.META_UPGRADES) {
        const val = Math.floor(Number(raw.metaUpgrades[u.id]) || 0);
        upg[u.id] = Math.max(0, Math.min(u.maxLevel, val));
      }
    }
    merged.metaUpgrades = upg;

    const listened = new Set();
    if (Array.isArray(raw.listenedInsects)) {
      for (const id of raw.listenedInsects) {
        if (D.INSECT_MAP[id]) listened.add(id);
      }
    }
    merged.listenedInsects = Array.from(listened);

    const discoveredEvos = new Set();
    if (Array.isArray(raw.discoveredEvolutions)) {
      for (const id of raw.discoveredEvolutions) {
        if (D.WEAPON_MAP[id]) discoveredEvos.add(id);
      }
    }
    merged.discoveredEvolutions = Array.from(discoveredEvos);

    const quizIds = new Set((D.QUIZZES || []).map((q) => q.id));
    const answered = new Set();
    if (Array.isArray(raw.answeredQuizzes)) {
      for (const id of raw.answeredQuizzes) {
        if (quizIds.has(id)) answered.add(id);
      }
    }
    merged.answeredQuizzes = Array.from(answered);

    const achIds = new Set(D.ACHIEVEMENTS.map((a) => a.id));
    merged.claimedAchievements = Array.isArray(raw.claimedAchievements)
      ? Array.from(new Set(raw.claimedAchievements.filter((id) => achIds.has(id))))
      : [];

    merged.settings = {
      bgm: raw.settings && typeof raw.settings.bgm === 'boolean' ? raw.settings.bgm : true,
      sfx: raw.settings && typeof raw.settings.sfx === 'boolean' ? raw.settings.sfx : true,
    };

    return merged;
  }

  function load() {
    const text = safeRead();
    if (!text) {
      state = createDefaultState();
    } else {
      try {
        state = sanitize(JSON.parse(text));
      } catch (_) {
        state = createDefaultState();
      }
    }
    return state;
  }

  function hasUserProgress(s) {
    if (!s || typeof s !== 'object') return false;
    const D = MCS.Data;
    const defaultUnlockedCount = D.INSECTS.filter((i) => i.unlockedByDefault).length;
    if ((Number(s.runsPlayed) || 0) > 0) return true;
    if ((Number(s.clears) || 0) > 0) return true;
    if ((Number(s.totalKills) || 0) > 0) return true;
    if ((Number(s.gachaPulls) || 0) > 0) return true;
    if ((Number(s.bestTime) || 0) > 0) return true;
    if ((Number(s.bestKills) || 0) > 0) return true;
    if ((Number(s.bestBossDamage) || 0) > 0) return true;
    if ((Number(s.coins) || 0) !== 120) return true;
    if (Array.isArray(s.unlockedInsects) && s.unlockedInsects.length > defaultUnlockedCount) return true;
    if (Array.isArray(s.listenedInsects) && s.listenedInsects.length > 0) return true;
    if (Array.isArray(s.discoveredEvolutions) && s.discoveredEvolutions.length > 0) return true;
    if (Array.isArray(s.answeredQuizzes) && s.answeredQuizzes.length > 0) return true;
    if (Array.isArray(s.claimedAchievements) && s.claimedAchievements.length > 0) return true;
    if (s.metaUpgrades && typeof s.metaUpgrades === 'object') {
      for (const k of Object.keys(s.metaUpgrades)) {
        if ((Number(s.metaUpgrades[k]) || 0) > 0) return true;
      }
    }
    return false;
  }

  function save(opts) {
    const options = opts || {};
    if (!state) state = createDefaultState();
    if (!options.skipCloud) {
      state.updatedAt = Date.now();
    }
    safeWrite(JSON.stringify(state));
    if (!options.skipCloud && MCS.Auth && typeof MCS.Auth.isCloudSyncActive === 'function' && MCS.Auth.isCloudSyncActive()) {
      MCS.Auth.scheduleCloudSave(state);
      if (options.immediate && typeof MCS.Auth.flushCloudSave === 'function') {
        MCS.Auth.flushCloudSave();
      }
    }
  }

  function setAccountKey(key) {
    currentAccountKey = normalizeAccountKey(key);
    return load();
  }

  function hydrateFromRemote(remoteData) {
    state = sanitize(remoteData);
    save({ skipCloud: true });
    return state;
  }

  function get() {
    if (!state) load();
    return state;
  }

  function reset(opts) {
    state = createDefaultState();
    save(opts);
    return state;
  }

  function getMetaBonuses() {
    const s = get();
    const D = MCS.Data;
    const bonuses = {
      might: 0,
      hp: 0,
      speed: 0,
      magnet: 0,
      xpMult: 0,
      rerolls: 1, // 基礎每局免費 1 次重骰
    };
    for (const u of D.META_UPGRADES) {
      const lv = s.metaUpgrades[u.id] || 0;
      bonuses[u.stat] += lv * u.perLevel;
    }
    return bonuses;
  }

  function selectInsect(id) {
    const s = get();
    if (s.unlockedInsects.includes(id)) {
      s.selectedInsect = id;
      save();
      return true;
    }
    return false;
  }

  function selectMode(modeId) {
    const s = get();
    if (MCS.Data.MODE_MAP[modeId]) {
      s.selectedMode = modeId;
      save();
      return true;
    }
    return false;
  }

  function unlockInsect(id) {
    const s = get();
    const insect = MCS.Data.INSECT_MAP[id];
    if (!insect) return { ok: false, reason: 'not_found' };
    if (s.unlockedInsects.includes(id)) return { ok: false, reason: 'already_unlocked' };
    // 除了基本 5 隻以外，其餘夥伴一律由夏夜扭蛋屋抽取獲得
    return { ok: false, reason: 'gacha_only' };
  }

  function buyMetaUpgrade(id) {
    const s = get();
    const u = MCS.Data.UPGRADE_MAP[id];
    if (!u) return { ok: false, reason: 'not_found' };
    const lv = s.metaUpgrades[id] || 0;
    if (lv >= u.maxLevel) return { ok: false, reason: 'max_level' };
    const cost = MCS.Data.getMetaUpgradeCost(u, lv);
    if (s.coins < cost) return { ok: false, reason: 'not_enough_coins' };
    s.coins -= cost;
    s.metaUpgrades[id] = lv + 1;
    save();
    return { ok: true, level: lv + 1, cost };
  }

  function markListened(insectId) {
    const s = get();
    if (!MCS.Data.INSECT_MAP[insectId]) return false;
    if (!s.listenedInsects.includes(insectId)) {
      s.listenedInsects.push(insectId);
      save();
      return true;
    }
    return false;
  }

  function markEvolutionDiscovered(weaponId) {
    const s = get();
    if (!MCS.Data.WEAPON_MAP[weaponId]) return false;
    if (!Array.isArray(s.discoveredEvolutions)) s.discoveredEvolutions = [];
    if (!s.discoveredEvolutions.includes(weaponId)) {
      s.discoveredEvolutions.push(weaponId);
      save();
      return true;
    }
    return false;
  }

  function answerQuiz(quizId, choiceIndex) {
    const s = get();
    const quiz = (MCS.Data.QUIZZES || []).find((q) => q.id === quizId);
    if (!quiz) return { ok: false, reason: 'not_found' };
    if (choiceIndex !== quiz.answer) {
      return { ok: true, correct: false, explanation: quiz.explanation };
    }
    if (!Array.isArray(s.answeredQuizzes)) s.answeredQuizzes = [];
    if (!s.answeredQuizzes.includes(quiz.id)) {
      s.answeredQuizzes.push(quiz.id);
      s.coins += quiz.reward;
      save();
      return { ok: true, correct: true, newlyRewarded: true, reward: quiz.reward, explanation: quiz.explanation };
    }
    return { ok: true, correct: true, newlyRewarded: false, reward: 0, explanation: quiz.explanation };
  }

  function recordRunResult(summary) {
    const s = get();
    const coinsEarned = Math.max(0, Math.floor(summary.coins || 0));
    s.coins += coinsEarned;
    s.runsPlayed += 1;
    s.totalKills += Math.max(0, Math.floor(summary.kills || 0));
    s.bossesDefeated += Math.max(0, Math.floor(summary.bossesDefeated || 0));
    s.evolutionsTriggered += Math.max(0, Math.floor(summary.evolutions || 0));
    if (summary.victory) s.clears += 1;
    if ((summary.time || 0) > s.bestTime) s.bestTime = summary.time;
    if ((summary.kills || 0) > s.bestKills) s.bestKills = summary.kills;
    if ((summary.finalBossDamage || 0) > (s.bestBossDamage || 0)) {
      s.bestBossDamage = Math.floor(summary.finalBossDamage || 0);
    }
    save({ immediate: true });
    return getClaimableAchievements();
  }

  // ===== 排行榜工具（每週一 00:00 自動重新結算）=====
  const LB_STORAGE_KEY = 'mingchong_survivor_leaderboard_v1';
  let memoryLeaderboard = [];

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function getDayKey(dateObj) {
    const d = dateObj ? new Date(dateObj) : new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function getWeekKey(dateObj) {
    const d = dateObj ? new Date(dateObj) : new Date();
    // 以週一為一週開始（0=週日 -> 退回 6 天）
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff);
    return getDayKey(monday);
  }

  function getNextWeekResetMs(dateObj) {
    const d = dateObj ? new Date(dateObj) : new Date();
    const day = d.getDay();
    const daysToNextMon = day === 0 ? 1 : 8 - day;
    const nextMon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + daysToNextMon, 0, 0, 0, 0);
    return nextMon.getTime();
  }

  function readLocalLeaderboardRaw() {
    try {
      if (typeof root.localStorage !== 'undefined') {
        const txt = root.localStorage.getItem(LB_STORAGE_KEY);
        if (txt) {
          const parsed = JSON.parse(txt);
          if (Array.isArray(parsed)) return parsed;
        }
        return [];
      }
    } catch (_) {}
    return memoryLeaderboard.slice();
  }

  function writeLocalLeaderboardRaw(list) {
    memoryLeaderboard = list.slice();
    try {
      if (typeof root.localStorage !== 'undefined') {
        root.localStorage.setItem(LB_STORAGE_KEY, JSON.stringify(list));
      }
    } catch (_) {}
  }

  function aggregateLeaderboard(rows, period, nowDate) {
    const dayKey = getDayKey(nowDate);
    const weekKey = getWeekKey(nowDate);
    const filtered = rows.filter((r) => (period === 'today' ? r.dayKey === dayKey : r.weekKey === weekKey));

    const bestDmgByAcc = new Map();
    const bestTimeByAcc = new Map();
    for (const r of filtered) {
      const key = r.account || 'guest';
      const curD = bestDmgByAcc.get(key);
      if (!curD || r.bossDamage > curD.bossDamage || (r.bossDamage === curD.bossDamage && r.playTime > curD.playTime)) {
        bestDmgByAcc.set(key, r);
      }
      const curT = bestTimeByAcc.get(key);
      if (!curT || r.playTime > curT.playTime || (r.playTime === curT.playTime && r.bossDamage > curT.bossDamage)) {
        bestTimeByAcc.set(key, r);
      }
    }

    const topDamage = Array.from(bestDmgByAcc.values())
      .filter((r) => r.bossDamage > 0)
      .sort((a, b) => b.bossDamage - a.bossDamage || b.playTime - a.playTime)
      .slice(0, 20);
    const topTime = Array.from(bestTimeByAcc.values())
      .filter((r) => r.playTime > 0)
      .sort((a, b) => b.playTime - a.playTime || b.bossDamage - a.bossDamage)
      .slice(0, 20);

    return {
      period: period === 'today' ? 'today' : 'week',
      dayKey,
      weekKey,
      nextResetMs: getNextWeekResetMs(nowDate),
      topDamage,
      topTime,
    };
  }

  function recordLeaderboardRun(entry, nowDate) {
    const d = nowDate ? new Date(nowDate) : new Date();
    const dayKey = getDayKey(d);
    const weekKey = getWeekKey(d);
    // 每週重新結算：自動清除非本週紀錄
    const list = readLocalLeaderboardRaw().filter((r) => r && r.weekKey === weekKey);
    list.push({
      account: String(entry.account || 'guest'),
      displayName: String(entry.displayName || '訪客'),
      insectId: String(entry.insectId || 'cicada'),
      bossDamage: Math.max(0, Math.floor(Number(entry.bossDamage) || 0)),
      playTime: Math.max(0, Math.floor(Number(entry.playTime) || 0)),
      dayKey,
      weekKey,
      createdAt: d.getTime(),
    });
    // 保留最近 400 筆避免無限膨脹
    writeLocalLeaderboardRaw(list.slice(-400));
    return getLeaderboard('week', d);
  }

  function getLeaderboard(period, nowDate) {
    const d = nowDate ? new Date(nowDate) : new Date();
    const weekKey = getWeekKey(d);
    const currentRows = readLocalLeaderboardRaw().filter((r) => r && r.weekKey === weekKey);
    writeLocalLeaderboardRaw(currentRows);
    return aggregateLeaderboard(currentRows, period, d);
  }

  function clearLeaderboard() {
    writeLocalLeaderboardRaw([]);
  }

  function getClaimableAchievements() {
    const s = get();
    return MCS.Data.ACHIEVEMENTS.filter(
      (a) => !s.claimedAchievements.includes(a.id) && a.check(s)
    );
  }

  function claimAchievement(id) {
    const s = get();
    const ach = MCS.Data.ACHIEVEMENTS.find((a) => a.id === id);
    if (!ach) return { ok: false };
    if (s.claimedAchievements.includes(id)) return { ok: false };
    if (!ach.check(s)) return { ok: false };
    s.claimedAchievements.push(id);
    s.coins += ach.reward;
    save();
    return { ok: true, reward: ach.reward, ach };
  }

  function claimAllAchievements() {
    const claimable = getClaimableAchievements();
    let total = 0;
    const claimed = [];
    for (const a of claimable) {
      const res = claimAchievement(a.id);
      if (res.ok) {
        total += res.reward;
        claimed.push(a);
      }
    }
    return { total, claimed };
  }

  // 夏夜扭蛋屋（支援保底必出未解鎖鳴蟲）
  function rollGacha(count, rngFn) {
    const rand = rngFn || Math.random;
    const D = MCS.Data;
    const s = get();
    const n = count === 5 ? 5 : 1;
    const cost = n === 5 ? D.GACHA_MULTI_COST : D.GACHA_SINGLE_COST;
    if (s.coins < cost) return { ok: false, reason: 'not_enough_coins' };

    s.coins -= cost;
    const results = [];

    for (let i = 0; i < n; i++) {
      s.gachaPulls += 1;
      s.gachaPity += 1;

      const locked = D.INSECTS.filter((ins) => !s.unlockedInsects.includes(ins.id));
      const pityHit = s.gachaPity >= D.GACHA_PITY_THRESHOLD && locked.length > 0;
      const luckyInsect = locked.length > 0 && rand() < 0.35;

      if (pityHit || luckyInsect) {
        const picked = locked[Math.floor(rand() * locked.length)];
        s.unlockedInsects.push(picked.id);
        s.gachaPity = 0;
        results.push({
          type: 'insect',
          rarity: picked.rarity,
          insect: picked,
          label: '新夥伴！' + picked.name + '・' + picked.species,
          isPity: pityHit,
        });
      } else {
        const r = rand();
        if (r < 0.14) {
          // 免費升級 1 級未滿的永久強化
          const upgradable = D.META_UPGRADES.filter((u) => (s.metaUpgrades[u.id] || 0) < u.maxLevel);
          if (upgradable.length > 0) {
            const u = upgradable[Math.floor(rand() * upgradable.length)];
            s.metaUpgrades[u.id] = (s.metaUpgrades[u.id] || 0) + 1;
            results.push({
              type: 'upgrade',
              rarity: 'SSR',
              upgrade: u,
              label: '樂團秘笈！' + u.name + ' +1 級',
            });
          } else {
            s.coins += 120;
            results.push({
              type: 'coins',
              rarity: 'SSR',
              amount: 120,
              label: '金音幣大福袋 +120',
            });
          }
        } else if (r < 0.48) {
          const amt = 55;
          s.coins += amt;
          results.push({
            type: 'coins',
            rarity: 'SR',
            amount: amt,
            label: '閃亮金音幣 +' + amt,
          });
        } else {
          const amt = 30;
          s.coins += amt;
          results.push({
            type: 'coins',
            rarity: 'R',
            amount: amt,
            label: '夏夜小音幣 +' + amt,
          });
        }
      }
    }

    save();
    return { ok: true, cost, results, coins: s.coins };
  }

  function setSetting(key, value) {
    const s = get();
    if (key === 'bgm' || key === 'sfx') {
      s.settings[key] = Boolean(value);
      save();
    }
  }

  MCS.Storage = {
    load,
    save,
    get,
    reset,
    setAccountKey,
    getAccountKey: () => currentAccountKey,
    hydrateFromRemote,
    hasUserProgress,
    getMetaBonuses,
    selectInsect,
    selectMode,
    unlockInsect,
    buyMetaUpgrade,
    markListened,
    markEvolutionDiscovered,
    answerQuiz,
    recordRunResult,
    getDayKey,
    getWeekKey,
    getNextWeekResetMs,
    recordLeaderboardRun,
    getLeaderboard,
    clearLeaderboard,
    getClaimableAchievements,
    claimAchievement,
    claimAllAchievements,
    rollGacha,
    setSetting,
  };
})(typeof window !== 'undefined' ? window : globalThis);
