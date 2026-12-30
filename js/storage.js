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

  function createEmptyDailyState(dayKey) {
    return {
      dayKey: dayKey || getDayKey(),
      progress: {
        runs: 0,
        kills: 0,
        bosses: 0,
        evolutions: 0,
        maxSurviveSec: 0,
        coinsEarned: 0,
        gacha: 0,
        listenIds: [],
        quizAnsweredIds: [],
        quizScore: 0,
      },
      claimedIds: [],
      bonusClaimed: false,
      quizDailyClears: [],
      quizPerfectToday: false,
    };
  }

  function sanitizeDailyState(rawDaily, D) {
    const today = getDayKey();
    if (!rawDaily || typeof rawDaily !== 'object') {
      return createEmptyDailyState(today);
    }
    const dayKey = /^\d{4}-\d{2}-\d{2}$/.test(String(rawDaily.dayKey || '')) ? String(rawDaily.dayKey) : today;
    const base = createEmptyDailyState(dayKey);
    const rp = rawDaily.progress && typeof rawDaily.progress === 'object' ? rawDaily.progress : {};
    base.progress.runs = Math.max(0, Math.floor(Number(rp.runs) || 0));
    base.progress.kills = Math.max(0, Math.floor(Number(rp.kills) || 0));
    base.progress.bosses = Math.max(0, Math.floor(Number(rp.bosses) || 0));
    base.progress.evolutions = Math.max(0, Math.floor(Number(rp.evolutions) || 0));
    base.progress.maxSurviveSec = Math.max(0, Math.floor(Number(rp.maxSurviveSec) || 0));
    base.progress.coinsEarned = Math.max(0, Math.floor(Number(rp.coinsEarned) || 0));
    base.progress.gacha = Math.max(0, Math.floor(Number(rp.gacha) || 0));
    base.progress.quizScore = Math.max(0, Math.floor(Number(rp.quizScore) || 0));

    if (Array.isArray(rp.listenIds)) {
      base.progress.listenIds = Array.from(new Set(rp.listenIds.filter((id) => Boolean(D.INSECT_MAP[id]))));
    }
    const quizIds = new Set((D.QUIZZES || []).map((q) => q.id));
    if (Array.isArray(rp.quizAnsweredIds)) {
      base.progress.quizAnsweredIds = Array.from(new Set(rp.quizAnsweredIds.filter((id) => quizIds.has(id))));
    }

    const dailyIds = new Set((D.DAILY_MISSIONS || []).map((m) => m.id));
    if (Array.isArray(rawDaily.claimedIds)) {
      base.claimedIds = Array.from(new Set(rawDaily.claimedIds.filter((id) => dailyIds.has(id))));
    }
    base.bonusClaimed = Boolean(rawDaily.bonusClaimed);

    const tierIds = new Set((D.QUIZ_CHALLENGE_TIERS || []).map((t) => t.id));
    if (Array.isArray(rawDaily.quizDailyClears)) {
      base.quizDailyClears = Array.from(new Set(rawDaily.quizDailyClears.filter((id) => tierIds.has(id))));
    }
    base.quizPerfectToday = Boolean(rawDaily.quizPerfectToday);
    return base;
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
      quizMilestonesClaimed: [],
      quizChallengeClears: [],
      quizChallengeBest: {},
      claimedAchievements: [],
      daily: createEmptyDailyState(getDayKey()),
      gachaPulls: 0,
      gachaPity: 0,
      equipmentInventory: [],
      equippedGear: {},
      equipGachaPity: 0,
      nextEquipSeq: 1,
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
    if (raw.forceResetAt) {
      merged.forceResetAt = Math.max(0, Math.floor(Number(raw.forceResetAt) || 0));
    }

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

    const milestoneIds = new Set((D.QUIZ_MILESTONES || []).map((m) => m.id));
    merged.quizMilestonesClaimed = Array.isArray(raw.quizMilestonesClaimed)
      ? Array.from(new Set(raw.quizMilestonesClaimed.filter((id) => milestoneIds.has(id))))
      : [];

    const tierIds = new Set((D.QUIZ_CHALLENGE_TIERS || []).map((t) => t.id));
    merged.quizChallengeClears = Array.isArray(raw.quizChallengeClears)
      ? Array.from(new Set(raw.quizChallengeClears.filter((id) => tierIds.has(id))))
      : [];

    const cleanQuizBest = {};
    if (raw.quizChallengeBest && typeof raw.quizChallengeBest === 'object') {
      for (const tier of D.QUIZ_CHALLENGE_TIERS || []) {
        const val = Math.floor(Number(raw.quizChallengeBest[tier.id]) || 0);
        if (val > 0) cleanQuizBest[tier.id] = Math.min(tier.questionCount, val);
      }
    }
    merged.quizChallengeBest = cleanQuizBest;
    merged.daily = sanitizeDailyState(raw.daily, D);

    merged.settings = {
      bgm: raw.settings && typeof raw.settings.bgm === 'boolean' ? raw.settings.bgm : true,
      sfx: raw.settings && typeof raw.settings.sfx === 'boolean' ? raw.settings.sfx : true,
    };

    // 專屬裝備收藏庫與角色穿戴欄位驗證（相容舊物件格式與精簡編碼格式，超過上限優先保留已穿戴與高稀有度）
    const MAX_PARSE_INV = 2500;
    const rawValidInv = [];
    const seenUids = new Set();
    let maxSeq = 0;
    if (Array.isArray(raw.equipmentInventory)) {
      for (const entry of raw.equipmentInventory) {
        const parsedItem = decodeEquipEntry(entry, D);
        if (!parsedItem) continue;
        if (seenUids.has(parsedItem.uid)) continue;
        seenUids.add(parsedItem.uid);
        const m = /^eq_(\d+)$/.exec(parsedItem.uid);
        if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
        rawValidInv.push(parsedItem);
        if (rawValidInv.length >= MAX_PARSE_INV) break;
      }
    }

    const rawInvByUid = new Map(rawValidInv.map((x) => [x.uid, x]));
    const prelimEquippedUids = new Set();
    const cleanEquipped = {};
    if (raw.equippedGear && typeof raw.equippedGear === 'object') {
      for (const [insId, slotsObj] of Object.entries(raw.equippedGear)) {
        if (!D.INSECT_MAP[insId] || !slotsObj || typeof slotsObj !== 'object') continue;
        for (const [slotId, uid] of Object.entries(slotsObj)) {
          if (!D.EQUIP_SLOT_MAP[slotId]) continue;
          const found = rawInvByUid.get(String(uid || ''));
          if (found && found.insectId === insId && found.slot === slotId) {
            prelimEquippedUids.add(found.uid);
          }
        }
      }
    }

    let cleanInv = rawValidInv;
    if (rawValidInv.length > D.EQUIP_MAX_INVENTORY) {
      cleanInv = rawValidInv
        .slice()
        .sort((a, b) => {
          const eqDiff = (prelimEquippedUids.has(b.uid) ? 1 : 0) - (prelimEquippedUids.has(a.uid) ? 1 : 0);
          if (eqDiff !== 0) return eqDiff;
          const rankA = D.EQUIP_RARITY_MAP[a.rarity] ? D.EQUIP_RARITY_MAP[a.rarity].rank : 0;
          const rankB = D.EQUIP_RARITY_MAP[b.rarity] ? D.EQUIP_RARITY_MAP[b.rarity].rank : 0;
          if (rankB !== rankA) return rankB - rankA;
          if (b.level !== a.level) return b.level - a.level;
          return b.obtainedAt - a.obtainedAt;
        })
        .slice(0, D.EQUIP_MAX_INVENTORY);
    }

    merged.equipmentInventory = cleanInv;
    const invByUid = new Map(cleanInv.map((x) => [x.uid, x]));

    if (raw.equippedGear && typeof raw.equippedGear === 'object') {
      for (const [insId, slotsObj] of Object.entries(raw.equippedGear)) {
        if (!D.INSECT_MAP[insId] || !slotsObj || typeof slotsObj !== 'object') continue;
        const outSlots = {};
        for (const [slotId, uid] of Object.entries(slotsObj)) {
          if (!D.EQUIP_SLOT_MAP[slotId]) continue;
          const found = invByUid.get(String(uid || ''));
          if (found && found.insectId === insId && found.slot === slotId) {
            outSlots[slotId] = found.uid;
          }
        }
        if (Object.keys(outSlots).length > 0) cleanEquipped[insId] = outSlots;
      }
    }
    merged.equippedGear = cleanEquipped;
    merged.equipGachaPity = Math.max(0, Math.floor(Number(raw.equipGachaPity) || 0));
    merged.nextEquipSeq = Math.max(maxSeq + 1, Math.floor(Number(raw.nextEquipSeq) || 1));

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
    if (Array.isArray(s.quizMilestonesClaimed) && s.quizMilestonesClaimed.length > 0) return true;
    if (Array.isArray(s.quizChallengeClears) && s.quizChallengeClears.length > 0) return true;
    if (Array.isArray(s.claimedAchievements) && s.claimedAchievements.length > 0) return true;
    if (s.daily && s.daily.progress) {
      const dp = s.daily.progress;
      if ((Number(dp.runs) || 0) > 0 || (Number(dp.gacha) || 0) > 0 || (Number(dp.quizScore) || 0) > 0) return true;
      if (Array.isArray(dp.listenIds) && dp.listenIds.length > 0) return true;
      if (Array.isArray(s.daily.claimedIds) && s.daily.claimedIds.length > 0) return true;
      if (s.daily.bonusClaimed) return true;
    }
    if (Array.isArray(s.equipmentInventory) && s.equipmentInventory.length > 0) return true;
    if (s.metaUpgrades && typeof s.metaUpgrades === 'object') {
      for (const k of Object.keys(s.metaUpgrades)) {
        if ((Number(s.metaUpgrades[k]) || 0) > 0) return true;
      }
    }
    return false;
  }

  function encodeEquipItem(item) {
    const D = MCS.Data;
    const insIdx = D.INSECT_ORDER_MAP[item.insectId];
    const slotIdx = D.EQUIP_SLOT_ORDER_MAP[item.slot];
    const rarIdx = D.EQUIP_RARITY_ORDER_MAP ? D.EQUIP_RARITY_ORDER_MAP[item.rarity] : D.EQUIP_RARITIES.findIndex((r) => r.id === item.rarity);
    if (insIdx === undefined || slotIdx === undefined || rarIdx === undefined || rarIdx < 0) {
      return item;
    }
    const m = /^eq_(\d+)$/.exec(String(item.uid || ''));
    const uidPart = m ? Number(m[1]).toString(36) : '!' + String(item.uid || '');
    const lv = Math.max(0, Math.min(D.EQUIP_MAX_LEVEL, Math.floor(Number(item.level) || 0)));
    const ts = Math.max(1, Math.floor(Number(item.obtainedAt) || Date.now()));
    return uidPart + '|' + insIdx.toString(36) + '|' + slotIdx.toString(36) + '|' + rarIdx.toString(36) + '|' + lv.toString(36) + '|' + ts.toString(36);
  }

  function decodeEquipEntry(entry, D) {
    if (typeof entry === 'string') {
      const parts = entry.split('|');
      if (parts.length !== 6) return null;
      const uid = parts[0].startsWith('!') ? parts[0].slice(1).trim() : ('eq_' + parseInt(parts[0], 36));
      const ins = D.INSECTS[parseInt(parts[1], 36)];
      const sl = D.EQUIP_SLOTS[parseInt(parts[2], 36)];
      const rar = D.EQUIP_RARITIES[parseInt(parts[3], 36)];
      const lvRaw = parseInt(parts[4], 36);
      const tsRaw = parseInt(parts[5], 36);
      if (!uid || uid === 'eq_NaN' || !ins || !sl || !rar || Number.isNaN(lvRaw) || Number.isNaN(tsRaw)) return null;
      return {
        uid,
        insectId: ins.id,
        slot: sl.id,
        rarity: rar.id,
        level: Math.max(0, Math.min(D.EQUIP_MAX_LEVEL, lvRaw)),
        obtainedAt: Math.max(1, tsRaw),
      };
    }
    if (!entry || typeof entry !== 'object') return null;
    const uid = String(entry.uid || '').trim();
    if (!uid) return null;
    if (!D.INSECT_MAP[entry.insectId] || !D.EQUIP_SLOT_MAP[entry.slot] || !D.EQUIP_RARITY_MAP[entry.rarity]) return null;
    return {
      uid,
      insectId: entry.insectId,
      slot: entry.slot,
      rarity: entry.rarity,
      level: Math.max(0, Math.min(D.EQUIP_MAX_LEVEL, Math.floor(Number(entry.level) || 0))),
      obtainedAt: Math.max(1, Math.floor(Number(entry.obtainedAt) || Date.now())),
    };
  }

  function serializeState(rawState) {
    const src = rawState || state;
    if (!src || typeof src !== 'object') return src;
    const out = Object.assign({}, src);
    if (Array.isArray(src.equipmentInventory)) {
      out.equipmentInventory = src.equipmentInventory.map(encodeEquipItem);
    }
    return out;
  }

  function save(opts) {
    const options = opts || {};
    if (!state) state = createDefaultState();
    if (!options.skipCloud) {
      state.updatedAt = Date.now();
    }
    const packed = serializeState(state);
    safeWrite(JSON.stringify(packed));
    if (!options.skipCloud && MCS.Auth && typeof MCS.Auth.isCloudSyncActive === 'function' && MCS.Auth.isCloudSyncActive()) {
      MCS.Auth.scheduleCloudSave(packed);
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

  function ensureDailyState(nowDate) {
    const s = get();
    const todayKey = getDayKey(nowDate);
    if (!s.daily || s.daily.dayKey !== todayKey) {
      s.daily = createEmptyDailyState(todayKey);
    }
    return s.daily;
  }

  function markListened(insectId, nowDate) {
    const s = get();
    if (!MCS.Data.INSECT_MAP[insectId]) return false;
    let isNewLifetime = false;
    let isNewDaily = false;
    if (!s.listenedInsects.includes(insectId)) {
      s.listenedInsects.push(insectId);
      isNewLifetime = true;
    }
    const daily = ensureDailyState(nowDate);
    if (!daily.progress.listenIds.includes(insectId)) {
      daily.progress.listenIds.push(insectId);
      isNewDaily = true;
    }
    if (isNewLifetime || isNewDaily) {
      save();
    }
    return isNewLifetime;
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

  function answerQuiz(quizId, choiceIndex, opts) {
    const s = get();
    const options = opts || {};
    const quiz = (MCS.Data.QUIZZES || []).find((q) => q.id === quizId);
    if (!quiz) return { ok: false, reason: 'not_found' };
    if (choiceIndex !== quiz.answer) {
      return { ok: true, correct: false, explanation: quiz.explanation };
    }
    if (!Array.isArray(s.answeredQuizzes)) s.answeredQuizzes = [];
    const newlyRewarded = !s.answeredQuizzes.includes(quiz.id);
    if (newlyRewarded) {
      s.answeredQuizzes.push(quiz.id);
      s.coins += quiz.reward;
    }

    let dailyUpdated = false;
    if (!options.skipDailyCount) {
      const daily = ensureDailyState(options.nowDate);
      if (!daily.progress.quizAnsweredIds.includes(quiz.id)) {
        daily.progress.quizAnsweredIds.push(quiz.id);
        daily.progress.quizScore += 1;
        dailyUpdated = true;
      }
    }

    if (newlyRewarded || dailyUpdated) {
      save();
    }
    return {
      ok: true,
      correct: true,
      newlyRewarded,
      reward: newlyRewarded ? quiz.reward : 0,
      explanation: quiz.explanation,
    };
  }

  function recordRunResult(summary, nowDate) {
    const s = get();
    const coinsEarned = Math.max(0, Math.floor(summary.coins || 0));
    const kills = Math.max(0, Math.floor(summary.kills || 0));
    const bosses = Math.max(0, Math.floor(summary.bossesDefeated || 0));
    const evolutions = Math.max(0, Math.floor(summary.evolutions || 0));
    const timeSec = Math.max(0, Math.floor(summary.time || 0));

    s.coins += coinsEarned;
    s.runsPlayed += 1;
    s.totalKills += kills;
    s.bossesDefeated += bosses;
    s.evolutionsTriggered += evolutions;
    if (summary.victory) s.clears += 1;
    if ((summary.time || 0) > s.bestTime) s.bestTime = summary.time;
    if ((summary.kills || 0) > s.bestKills) s.bestKills = summary.kills;
    if ((summary.finalBossDamage || 0) > (s.bestBossDamage || 0)) {
      s.bestBossDamage = Math.floor(summary.finalBossDamage || 0);
    }

    const daily = ensureDailyState(nowDate);
    daily.progress.runs += 1;
    daily.progress.kills += kills;
    daily.progress.bosses += bosses;
    daily.progress.evolutions += evolutions;
    daily.progress.coinsEarned += coinsEarned;
    if (timeSec > daily.progress.maxSurviveSec) {
      daily.progress.maxSurviveSec = timeSec;
    }

    save({ immediate: true });
    return getClaimableAchievements();
  }

  // ===== 排行榜工具（每週一 00:00 自動重新結算）=====
  const LB_STORAGE_KEY = 'mingchong_survivor_leaderboard_v1';
  const HIDDEN_LB_ACCOUNTS = new Set(['70199', '90909', 'chiu', 'yihang']);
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

  function getMonthKey(dateObj) {
    const d = dateObj ? new Date(dateObj) : new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
  }

  function getNextDayResetMs(dateObj) {
    const d = dateObj ? new Date(dateObj) : new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime();
  }

  function getNextWeekResetMs(dateObj) {
    const d = dateObj ? new Date(dateObj) : new Date();
    const day = d.getDay();
    const daysToNextMon = day === 0 ? 1 : 8 - day;
    const nextMon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + daysToNextMon, 0, 0, 0, 0);
    return nextMon.getTime();
  }

  function getNextMonthResetMs(dateObj) {
    const d = dateObj ? new Date(dateObj) : new Date();
    return new Date(d.getFullYear(), d.getMonth() + 1, 1, 0, 0, 0, 0).getTime();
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

  function normalizeLbGrade(grade) {
    const g = String(grade || '').trim();
    return /^[1-9]$/.test(g) ? g : 'all';
  }

  function normalizeLeaderboardGear(rawGear) {
    if (rawGear === null || rawGear === undefined || rawGear === '') return null;
    let list = rawGear;
    if (typeof rawGear === 'string') {
      const txt = rawGear.trim();
      if (!txt) return null;
      try {
        list = JSON.parse(txt);
      } catch (_) {
        return null;
      }
    }
    if (!Array.isArray(list)) return null;
    const D = MCS.Data;
    const out = [];
    const seenSlots = new Set();
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const slot = String(item.slot || '').trim();
      const rarity = String(item.rarity || '').trim();
      if (!D.EQUIP_SLOT_MAP[slot] || !D.EQUIP_RARITY_MAP[rarity] || seenSlots.has(slot)) continue;
      seenSlots.add(slot);
      const level = Math.max(0, Math.min(D.EQUIP_MAX_LEVEL, Math.floor(Number(item.level) || 0)));
      out.push({ slot, rarity, level });
    }
    return out;
  }

  function aggregateLeaderboard(rows, period, nowDate, grade) {
    const p = period === 'today' ? 'today' : period === 'month' ? 'month' : 'week';
    const g = normalizeLbGrade(grade);
    const dayKey = getDayKey(nowDate);
    const weekKey = getWeekKey(nowDate);
    const monthKey = getMonthKey(nowDate);
    const filtered = rows.filter((r) => {
      const acc = String(r.account || '').trim().toLowerCase();
      if (HIDDEN_LB_ACCOUNTS.has(acc)) return false;
      const periodMatch = p === 'today'
        ? r.dayKey === dayKey
        : p === 'month'
          ? (r.monthKey || String(r.dayKey || '').slice(0, 7)) === monthKey
          : r.weekKey === weekKey;
      if (!periodMatch) return false;
      if (g !== 'all') {
        const acc = String(r.account || '');
        if (!/^[1-9]\d{4}$/.test(acc) || acc[0] !== g) return false;
      }
      return true;
    });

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
      period: p,
      grade: g,
      dayKey,
      weekKey,
      monthKey,
      nextDayResetMs: getNextDayResetMs(nowDate),
      nextResetMs: getNextWeekResetMs(nowDate),
      nextMonthResetMs: getNextMonthResetMs(nowDate),
      topDamage,
      topTime,
    };
  }

  function recordLeaderboardRun(entry, nowDate) {
    const d = nowDate ? new Date(nowDate) : new Date();
    const accNorm = String(entry.account || 'guest').trim().toLowerCase();
    if (HIDDEN_LB_ACCOUNTS.has(accNorm)) {
      return getLeaderboard('week', d);
    }
    const dayKey = getDayKey(d);
    const weekKey = getWeekKey(d);
    const monthKey = getMonthKey(d);
    // 保留本週與本月紀錄（跨月週兩者皆保留）
    const list = readLocalLeaderboardRaw().filter(
      (r) => r && (r.weekKey === weekKey || (r.monthKey || String(r.dayKey || '').slice(0, 7)) === monthKey)
    );
    list.push({
      account: String(entry.account || 'guest'),
      displayName: String(entry.displayName || '訪客'),
      insectId: String(entry.insectId || 'cicada'),
      bossDamage: Math.max(0, Math.floor(Number(entry.bossDamage) || 0)),
      playTime: Math.max(0, Math.floor(Number(entry.playTime) || 0)),
      gear: normalizeLeaderboardGear(entry.gear),
      dayKey,
      weekKey,
      monthKey,
      createdAt: d.getTime(),
    });
    // 保留最近 1000 筆避免無限膨脹
    writeLocalLeaderboardRaw(list.slice(-1000));
    return getLeaderboard('week', d);
  }

  function getLeaderboard(period, nowDate, grade) {
    const d = nowDate ? new Date(nowDate) : new Date();
    const weekKey = getWeekKey(d);
    const monthKey = getMonthKey(d);
    const currentRows = readLocalLeaderboardRaw().filter(
      (r) => r && (r.weekKey === weekKey || (r.monthKey || String(r.dayKey || '').slice(0, 7)) === monthKey)
    );
    writeLocalLeaderboardRaw(currentRows);
    return aggregateLeaderboard(currentRows, period, d, grade);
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

  // ===== 每日任務與圖鑑問答闖關獎勵 =====
  function getDailyStatValue(daily, stat) {
    if (!daily || !daily.progress) return 0;
    if (stat === 'listenCount') {
      return Array.isArray(daily.progress.listenIds) ? daily.progress.listenIds.length : 0;
    }
    return Math.max(0, Math.floor(Number(daily.progress[stat]) || 0));
  }

  function getDailyMissionStatus(nowDate) {
    const D = MCS.Data;
    const daily = ensureDailyState(nowDate);
    const defs = D.getDailyMissions ? D.getDailyMissions(daily.dayKey) : [];
    const missions = defs.map((m) => {
      const rawVal = getDailyStatValue(daily, m.stat);
      const current = Math.min(m.target, rawVal);
      const done = rawVal >= m.target;
      const claimed = daily.claimedIds.includes(m.id);
      return Object.assign({}, m, { current, done, claimed });
    });

    const completedCount = missions.filter((m) => m.done).length;
    const claimedCount = missions.filter((m) => m.claimed).length;
    const allDone = missions.length > 0 && completedCount === missions.length;
    const allClaimed = missions.length > 0 && claimedCount === missions.length;
    const bonusReady = allDone && !daily.bonusClaimed;
    const readyMissionCount = missions.filter((m) => m.done && !m.claimed).length;

    return {
      dayKey: daily.dayKey,
      nextResetMs: getNextDayResetMs(nowDate),
      missions,
      completedCount,
      claimedCount,
      totalCount: missions.length,
      allDone,
      allClaimed,
      bonusReady,
      bonusClaimed: Boolean(daily.bonusClaimed),
      claimableCount: readyMissionCount + (bonusReady ? 1 : 0),
    };
  }

  function grantBonusEquipment(minRarityId, rngFn) {
    const rand = rngFn || Math.random;
    const D = MCS.Data;
    const s = get();
    if (!minRarityId) return null;
    if (s.equipmentInventory.length >= D.EQUIP_MAX_INVENTORY) return null;

    const minRar = D.EQUIP_RARITY_MAP[minRarityId];
    const minRank = minRar ? minRar.rank : 1;
    const poolRarities = D.EQUIP_RARITIES.filter((r) => r.rank >= minRank);
    const rarityObj = pickWeightedRarity(poolRarities.length > 0 ? poolRarities : D.EQUIP_RARITIES, rand);

    const useUnlockedPool = s.unlockedInsects.length > 0 && rand() < 0.7;
    const charPool = useUnlockedPool ? s.unlockedInsects : D.INSECTS.map((x) => x.id);
    const pickedInsId = charPool[Math.floor(rand() * charPool.length)];
    const pickedSlot = D.EQUIP_SLOTS[Math.floor(rand() * D.EQUIP_SLOTS.length)].id;

    const item = createEquipmentItem(pickedInsId, pickedSlot, rarityObj.id, Date.now());
    s.equipmentInventory.push(item);
    tryAutoEquipNewItem(item);
    return item;
  }

  function claimDailyMission(missionId, nowDate) {
    const s = get();
    const status = getDailyMissionStatus(nowDate);
    const mission = status.missions.find((m) => m.id === missionId);
    if (!mission || !mission.done || mission.claimed) return { ok: false };
    s.daily.claimedIds.push(mission.id);
    s.coins += mission.reward;
    save();
    return { ok: true, reward: mission.reward, mission };
  }

  function claimDailyAllClearBonus(nowDate, rngFn) {
    const D = MCS.Data;
    const s = get();
    const status = getDailyMissionStatus(nowDate);
    if (!status.allDone || status.bonusClaimed) return { ok: false };
    const bonus = D.DAILY_ALL_CLEAR_BONUS;
    const equipItem = grantBonusEquipment(bonus.minEquipRarity, rngFn);
    const coinsAdded = equipItem ? bonus.coins : (bonus.fallbackCoins || bonus.coins);
    s.coins += coinsAdded;
    s.daily.bonusClaimed = true;
    save();
    return { ok: true, coinsAdded, equipItem, inventoryFullFallback: !equipItem };
  }

  function claimAllDailyMissions(nowDate, rngFn) {
    const status = getDailyMissionStatus(nowDate);
    let totalCoins = 0;
    const claimedMissions = [];
    for (const m of status.missions) {
      if (m.done && !m.claimed) {
        const res = claimDailyMission(m.id, nowDate);
        if (res.ok) {
          totalCoins += res.reward;
          claimedMissions.push(m);
        }
      }
    }
    let bonusResult = null;
    const afterStatus = getDailyMissionStatus(nowDate);
    if (afterStatus.bonusReady) {
      const bRes = claimDailyAllClearBonus(nowDate, rngFn);
      if (bRes.ok) {
        totalCoins += bRes.coinsAdded;
        bonusResult = bRes;
      }
    }
    return { totalCoins, claimedMissions, bonusResult };
  }

  function getQuizMilestoneStatus() {
    const D = MCS.Data;
    const s = get();
    const answeredCount = Array.isArray(s.answeredQuizzes) ? s.answeredQuizzes.length : 0;
    const claimedSet = new Set(Array.isArray(s.quizMilestonesClaimed) ? s.quizMilestonesClaimed : []);
    const milestones = (D.QUIZ_MILESTONES || []).map((m) => {
      const reached = answeredCount >= m.count;
      const claimed = claimedSet.has(m.id);
      return Object.assign({}, m, { answeredCount, reached, claimed });
    });
    const claimableCount = milestones.filter((m) => m.reached && !m.claimed).length;
    return { answeredCount, totalQuizzes: (D.QUIZZES || []).length, milestones, claimableCount };
  }

  function claimQuizMilestone(milestoneId, rngFn) {
    const D = MCS.Data;
    const s = get();
    const status = getQuizMilestoneStatus();
    const m = status.milestones.find((x) => x.id === milestoneId);
    if (!m || !m.reached || m.claimed) return { ok: false };
    if (!Array.isArray(s.quizMilestonesClaimed)) s.quizMilestonesClaimed = [];
    s.quizMilestonesClaimed.push(m.id);

    let equipItem = null;
    let coinsAdded = m.coins;
    if (m.equipRarity) {
      equipItem = grantBonusEquipment(m.equipRarity, rngFn);
      if (!equipItem && m.fallbackCoins) {
        coinsAdded = m.fallbackCoins;
      }
    }
    s.coins += coinsAdded;
    save();
    return { ok: true, coinsAdded, equipItem, milestone: m };
  }

  function completeQuizChallenge(tierId, correctCount, totalCount, opts) {
    const D = MCS.Data;
    const s = get();
    const options = opts || {};
    const tier = (D.QUIZ_CHALLENGE_TIERS || []).find((t) => t.id === tierId);
    if (!tier) return { ok: false, reason: 'not_found' };

    const total = Math.max(1, Math.floor(Number(totalCount) || tier.questionCount));
    const correct = Math.max(0, Math.min(total, Math.floor(Number(correctCount) || 0)));
    const passed = correct >= tier.passScore;

    if (!s.quizChallengeBest || typeof s.quizChallengeBest !== 'object') s.quizChallengeBest = {};
    const prevBest = Number(s.quizChallengeBest[tier.id]) || 0;
    if (correct > prevBest) {
      s.quizChallengeBest[tier.id] = correct;
    }

    const daily = ensureDailyState(options.nowDate);
    if (correct > 0) {
      daily.progress.quizScore += correct;
    }

    let coinsAdded = 0;
    let firstClear = false;
    let dailyClear = false;
    let perfectBonus = false;
    let equipItem = null;

    if (passed) {
      if (!Array.isArray(s.quizChallengeClears)) s.quizChallengeClears = [];
      if (!s.quizChallengeClears.includes(tier.id)) {
        s.quizChallengeClears.push(tier.id);
        firstClear = true;
        if (tier.firstClearRarity) {
          equipItem = grantBonusEquipment(tier.firstClearRarity, options.rngFn);
          coinsAdded += equipItem ? tier.firstClearCoins : (tier.firstClearFallbackCoins || tier.firstClearCoins);
        } else {
          coinsAdded += tier.firstClearCoins;
        }
      }

      if (!daily.quizDailyClears.includes(tier.id)) {
        daily.quizDailyClears.push(tier.id);
        dailyClear = true;
        coinsAdded += tier.dailyCoins;
      }

      if (tier.perfectBonusCoins > 0 && correct >= total && !daily.quizPerfectToday) {
        daily.quizPerfectToday = true;
        perfectBonus = true;
        coinsAdded += tier.perfectBonusCoins;
      }
    }

    s.coins += coinsAdded;
    save();

    const rank = !passed ? 'C' : correct >= total ? 'S' : correct >= total - 1 ? 'A' : 'B';
    return {
      ok: true,
      tier,
      passed,
      rank,
      correct,
      total,
      coinsAdded,
      firstClear,
      dailyClear,
      perfectBonus,
      equipItem,
    };
  }

  // 夏夜扭蛋屋（支援保底必出未解鎖鳴蟲）
  function rollGacha(count, rngFn, nowDate) {
    const rand = rngFn || Math.random;
    const D = MCS.Data;
    const s = get();
    const n = count === 100 ? 100 : count === 5 ? 5 : 1;
    const cost = n === 100 ? D.GACHA_MEGA_COST : n === 5 ? D.GACHA_MULTI_COST : D.GACHA_SINGLE_COST;
    if (s.coins < cost) return { ok: false, reason: 'not_enough_coins' };

    s.coins -= cost;
    const results = [];
    ensureDailyState(nowDate).progress.gacha += n;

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

  // ===== 專屬冠名裝備（武具／護甲／飾品）系統 =====
  function pickWeightedRarity(rarities, rand) {
    let total = 0;
    for (const r of rarities) total += r.weight;
    let roll = rand() * total;
    for (const r of rarities) {
      roll -= r.weight;
      if (roll <= 0) return r;
    }
    return rarities[rarities.length - 1];
  }

  function createEquipmentItem(insectId, slot, rarity, obtainedAt) {
    const s = get();
    const uid = 'eq_' + s.nextEquipSeq;
    s.nextEquipSeq += 1;
    return {
      uid,
      insectId,
      slot,
      rarity,
      level: 0,
      obtainedAt: obtainedAt || Date.now(),
    };
  }

  function rollEquipGacha(count, rngFn, nowDate) {
    const rand = rngFn || Math.random;
    const D = MCS.Data;
    const s = get();
    const n = count === 100 ? 100 : count === 5 ? 5 : 1;
    const cost = n === 100 ? D.EQUIP_GACHA_MEGA_COST : n === 5 ? D.EQUIP_GACHA_MULTI_COST : D.EQUIP_GACHA_SINGLE_COST;
    if (s.coins < cost) return { ok: false, reason: 'not_enough_coins', cost };
    if (s.equipmentInventory.length + n > D.EQUIP_MAX_INVENTORY) {
      return { ok: false, reason: 'inventory_full' };
    }

    const highRarities = D.EQUIP_RARITIES.filter((r) => r.rank >= 3); // SR, SSR, UR
    s.coins -= cost;
    ensureDailyState(nowDate).progress.gacha += n;
    const nowBase = Date.now();
    const results = [];

    for (let i = 0; i < n; i++) {
      s.gachaPulls += 1;
      s.equipGachaPity += 1;

      const pityHit = s.equipGachaPity >= D.EQUIP_GACHA_PITY_THRESHOLD;
      const rarityObj = pityHit
        ? pickWeightedRarity(highRarities, rand)
        : pickWeightedRarity(D.EQUIP_RARITIES, rand);

      if (rarityObj.rank >= 3) {
        s.equipGachaPity = 0;
      }

      // 70% 機率抽到已解鎖角色專屬裝備，30% 機率抽到全圖鑑任意角色專屬裝備
      const useUnlockedPool = s.unlockedInsects.length > 0 && rand() < 0.7;
      const pool = useUnlockedPool ? s.unlockedInsects : D.INSECTS.map((x) => x.id);
      const pickedInsId = pool[Math.floor(rand() * pool.length)];
      const pickedSlot = D.EQUIP_SLOTS[Math.floor(rand() * D.EQUIP_SLOTS.length)].id;

      const item = createEquipmentItem(pickedInsId, pickedSlot, rarityObj.id, nowBase + i);
      s.equipmentInventory.push(item);
      const autoEquipped = tryAutoEquipNewItem(item);

      results.push({
        type: 'equip',
        rarity: rarityObj.id,
        item,
        label: D.getEquipDisplayName(item),
        isPity: pityHit,
        autoEquipped,
      });
    }

    save();
    return { ok: true, cost, results, coins: s.coins };
  }

  function canReplaceEquippedItem(newItem, curItem) {
    if (!newItem) return false;
    if (!curItem) return true;
    const D = MCS.Data;
    const newRank = D.EQUIP_RARITY_MAP[newItem.rarity] ? D.EQUIP_RARITY_MAP[newItem.rarity].rank : 0;
    const curRank = D.EQUIP_RARITY_MAP[curItem.rarity] ? D.EQUIP_RARITY_MAP[curItem.rarity].rank : 0;
    if (newRank > curRank) return true;
    if (newRank < curRank) return false;
    return D.getEquipPowerScore(newItem) > D.getEquipPowerScore(curItem);
  }

  function tryAutoEquipNewItem(item) {
    const s = get();
    const D = MCS.Data;
    if (!item || !s.unlockedInsects.includes(item.insectId)) return false;
    const cur = getEquippedItem(item.insectId, item.slot);
    if (!cur) {
      if (!s.equippedGear[item.insectId]) s.equippedGear[item.insectId] = {};
      s.equippedGear[item.insectId][item.slot] = item.uid;
      return true;
    }
    const newScore = D.getEquipPowerScore(item);
    const curScore = D.getEquipPowerScore(cur);
    if (newScore > curScore) {
      s.equippedGear[item.insectId][item.slot] = item.uid;
      return true;
    }
    return false;
  }

  function findEquipItem(uid) {
    const s = get();
    return s.equipmentInventory.find((x) => x.uid === uid) || null;
  }

  function isItemEquipped(uid) {
    const s = get();
    const item = findEquipItem(uid);
    if (!item) return false;
    const slotsObj = s.equippedGear[item.insectId];
    return Boolean(slotsObj && slotsObj[item.slot] === uid);
  }

  function getEquippedItem(insectId, slot) {
    const s = get();
    const slotsObj = s.equippedGear[insectId];
    if (!slotsObj || !slotsObj[slot]) return null;
    return findEquipItem(slotsObj[slot]);
  }

  function equipItem(uid) {
    const s = get();
    const item = findEquipItem(uid);
    if (!item) return { ok: false, reason: 'not_found' };
    if (!s.unlockedInsects.includes(item.insectId)) {
      return { ok: false, reason: 'insect_locked' };
    }
    const cur = getEquippedItem(item.insectId, item.slot);
    if (cur && cur.uid === item.uid) {
      return { ok: true, item, alreadyEquipped: true };
    }
    if (cur && !canReplaceEquippedItem(item, cur)) {
      return { ok: false, reason: 'cannot_downgrade' };
    }
    if (!s.equippedGear[item.insectId]) s.equippedGear[item.insectId] = {};
    s.equippedGear[item.insectId][item.slot] = item.uid;
    save();
    return { ok: true, item };
  }

  function unequipSlot() {
    return { ok: false, reason: 'cannot_unequip' };
  }

  function unequipAllCharacter() {
    return { ok: false, reason: 'cannot_unequip', count: 0 };
  }

  function autoEquipCharacter(insectId) {
    const s = get();
    const D = MCS.Data;
    if (!s.unlockedInsects.includes(insectId)) {
      return { ok: false, reason: 'insect_locked' };
    }
    let equippedCount = 0;
    const prevSlots = s.equippedGear[insectId] || {};
    const nextSlots = {};
    for (const slotDef of D.EQUIP_SLOTS) {
      const cur = prevSlots[slotDef.id] ? findEquipItem(prevSlots[slotDef.id]) : null;
      const candidates = s.equipmentInventory.filter(
        (x) => x.insectId === insectId && x.slot === slotDef.id
      );
      if (candidates.length === 0) {
        if (cur) {
          nextSlots[slotDef.id] = cur.uid;
          equippedCount += 1;
        }
        continue;
      }
      candidates.sort((a, b) => {
        const scoreDiff = D.getEquipPowerScore(b) - D.getEquipPowerScore(a);
        if (scoreDiff !== 0) return scoreDiff;
        return b.obtainedAt - a.obtainedAt;
      });
      const best = candidates[0];
      if (!cur || D.getEquipPowerScore(best) > D.getEquipPowerScore(cur)) {
        nextSlots[slotDef.id] = best.uid;
      } else {
        nextSlots[slotDef.id] = cur.uid;
      }
      equippedCount += 1;
    }
    if (equippedCount > 0) {
      s.equippedGear[insectId] = nextSlots;
    } else {
      delete s.equippedGear[insectId];
    }
    save();
    return { ok: true, equippedCount };
  }

  function enhanceEquip(uid) {
    const s = get();
    const D = MCS.Data;
    const item = findEquipItem(uid);
    if (!item) return { ok: false, reason: 'not_found' };
    if (item.level >= D.EQUIP_MAX_LEVEL) return { ok: false, reason: 'max_level' };
    const cost = D.getEquipEnhanceCost(item.level);
    if (s.coins < cost) return { ok: false, reason: 'not_enough_coins', cost };
    s.coins -= cost;
    item.level += 1;
    save();
    return { ok: true, level: item.level, cost, coins: s.coins, item };
  }

  function dismantleEquip(uid) {
    const s = get();
    const D = MCS.Data;
    const idx = s.equipmentInventory.findIndex((x) => x.uid === uid);
    if (idx === -1) return { ok: false, reason: 'not_found' };
    const item = s.equipmentInventory[idx];
    if (s.equippedGear[item.insectId] && s.equippedGear[item.insectId][item.slot] === uid) {
      return { ok: false, reason: 'equipped' };
    }
    const refund = D.getEquipDismantleValue(item);
    s.equipmentInventory.splice(idx, 1);
    s.coins += refund;
    save();
    return { ok: true, refund, coins: s.coins };
  }

  function dismantleEquipBulk(uids) {
    const s = get();
    const D = MCS.Data;
    const targetSet = new Set(Array.isArray(uids) ? uids.map(String) : []);
    if (targetSet.size === 0) return { ok: true, count: 0, refund: 0, coins: s.coins };

    const kept = [];
    let count = 0;
    let refund = 0;
    for (const item of s.equipmentInventory) {
      const isEquipped = s.equippedGear[item.insectId] && s.equippedGear[item.insectId][item.slot] === item.uid;
      if (targetSet.has(item.uid) && !isEquipped) {
        count += 1;
        refund += D.getEquipDismantleValue(item);
      } else {
        kept.push(item);
      }
    }
    if (count > 0) {
      s.equipmentInventory = kept;
      s.coins += refund;
      save();
    }
    return { ok: true, count, refund, coins: s.coins };
  }

  function getCharacterGearBonuses(insectId) {
    const D = MCS.Data;
    const s = get();
    const total = {
      maxHp: 0,
      might: 0,
      crit: 0,
      cooldown: 0,
      area: 0,
      speed: 0,
      magnet: 0,
      xpMult: 0,
      armor: 0,
      regen: 0,
      luck: 0,
      equippedCount: 0,
    };
    const slotsObj = s.equippedGear[insectId];
    if (!slotsObj) return total;
    for (const slotId of Object.keys(slotsObj)) {
      const item = findEquipItem(slotsObj[slotId]);
      if (!item || item.insectId !== insectId || item.slot !== slotId) continue;
      total.equippedCount += 1;
      const st = D.getEquipStats(item);
      for (const [k, v] of Object.entries(st)) {
        if (typeof total[k] === 'number') {
          total[k] += v;
        }
      }
    }
    // 清除浮點誤差
    for (const k of ['might', 'crit', 'cooldown', 'area', 'speed', 'magnet', 'xpMult', 'luck']) {
      total[k] = Math.round(total[k] * 1000) / 1000;
    }
    total.armor = Math.round(total.armor * 10) / 10;
    total.regen = Math.round(total.regen * 10) / 10;
    total.maxHp = Math.round(total.maxHp);
    return total;
  }

  function getSortedEquipment(opts) {
    const o = opts || {};
    const D = MCS.Data;
    const s = get();
    let list = s.equipmentInventory.slice();

    if (o.insectId && o.insectId !== 'all') {
      list = list.filter((x) => x.insectId === o.insectId);
    }
    if (o.slot && o.slot !== 'all') {
      list = list.filter((x) => x.slot === o.slot);
    }
    if (o.rarity && o.rarity !== 'all') {
      list = list.filter((x) => x.rarity === o.rarity);
    }

    const rankOf = (x) => (D.EQUIP_RARITY_MAP[x.rarity] ? D.EQUIP_RARITY_MAP[x.rarity].rank : 0);
    const charOf = (x) => (D.INSECT_ORDER_MAP[x.insectId] !== undefined ? D.INSECT_ORDER_MAP[x.insectId] : 999);
    const slotOf = (x) => (D.EQUIP_SLOT_ORDER_MAP[x.slot] !== undefined ? D.EQUIP_SLOT_ORDER_MAP[x.slot] : 999);

    const sortBy = o.sortBy || 'obtained_desc';
    list.sort((a, b) => {
      if (sortBy === 'obtained_asc') {
        return (a.obtainedAt - b.obtainedAt) || (a.uid.localeCompare(b.uid));
      }
      if (sortBy === 'rarity_desc') {
        return (rankOf(b) - rankOf(a)) || (b.level - a.level) || (b.obtainedAt - a.obtainedAt);
      }
      if (sortBy === 'rarity_asc') {
        return (rankOf(a) - rankOf(b)) || (a.level - b.level) || (a.obtainedAt - b.obtainedAt);
      }
      if (sortBy === 'character') {
        return (charOf(a) - charOf(b)) || (slotOf(a) - slotOf(b)) || (rankOf(b) - rankOf(a)) || (b.level - a.level);
      }
      if (sortBy === 'level_desc') {
        return (b.level - a.level) || (rankOf(b) - rankOf(a)) || (b.obtainedAt - a.obtainedAt);
      }
      if (sortBy === 'slot') {
        return (slotOf(a) - slotOf(b)) || (rankOf(b) - rankOf(a)) || (b.level - a.level);
      }
      // default: obtained_desc
      return (b.obtainedAt - a.obtainedAt) || (b.uid.localeCompare(a.uid));
    });

    return list;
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
    getMonthKey,
    getNextDayResetMs,
    getNextWeekResetMs,
    getNextMonthResetMs,
    recordLeaderboardRun,
    getLeaderboard,
    clearLeaderboard,
    getClaimableAchievements,
    claimAchievement,
    claimAllAchievements,
    getDailyMissionStatus,
    claimDailyMission,
    claimDailyAllClearBonus,
    claimAllDailyMissions,
    getQuizMilestoneStatus,
    claimQuizMilestone,
    completeQuizChallenge,
    rollGacha,
    rollEquipGacha,
    equipItem,
    unequipSlot,
    unequipAllCharacter,
    autoEquipCharacter,
    canReplaceEquippedItem,
    enhanceEquip,
    dismantleEquip,
    dismantleEquipBulk,
    serializeState,
    getEquippedItem,
    isItemEquipped,
    getCharacterGearBonuses,
    getSortedEquipment,
    setSetting,
  };
})(typeof window !== 'undefined' ? window : globalThis);
