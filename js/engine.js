/* global window */
(function (root) {
  'use strict';

  const MCS = (root.MCS = root.MCS || {});

  const MAX_ENEMIES = 180;
  const MAX_GEMS = 180;
  const MAX_COINS = 80;
  const MAX_PARTICLES = 90;
  const MAX_FLOATING_TEXT = 18;
  const MAX_NORMAL_CHESTS = 4;
  const NORMAL_CHEST_DROP_CHANCE = 0.0018;

  function distSq(ax, ay, bx, by) {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function wrapAngleDiff(diff) {
    if (!Number.isFinite(diff)) return 0;
    let d = (diff + Math.PI) % (Math.PI * 2);
    if (d < 0) d += Math.PI * 2;
    return d - Math.PI;
  }

  function createEngine(options) {
    const opts = options || {};
    const onLevelUp = opts.onLevelUp || (() => {});
    const onChest = opts.onChest || (() => {});
    const onFiveEvo = typeof opts.onFiveEvo === 'function' ? opts.onFiveEvo : null;
    const onGameOver = opts.onGameOver || (() => {});
    const onVictory = opts.onVictory || (() => {});
    const onBossWarn = opts.onBossWarn || (() => {});
    const onHud = opts.onHud || (() => {});
    const canvas = opts.canvas || null;
    const ctx = canvas ? (canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d')) : null;

    let state = null;
    let rafId = null;
    let lastTs = 0;
    let lastIdleRenderTs = 0;
    let pauseRendered = false;
    let hudTimer = 0;
    let viewW = 960;
    let viewH = 600;
    const frameLanterns = [];
    let frameLanternsReady = false;

    // 輸入狀態
    const keys = {};
    const joy = {
      active: false,
      pointerId: null,
      originX: 0,
      originY: 0,
      dx: 0,
      dy: 0,
      maxR: 54,
    };

    function getAudio() {
      return MCS.Audio || {
        playGem() {}, playHit() {}, playPlayerHurt() {}, playLevelUp() {},
        playEvolve() {}, playChest() {}, playBossWarn() {}, playVictory() {},
        playGameOver() {}, startBgm() {}, stopBgm() {},
      };
    }

    function computeStats(s) {
      const D = MCS.Data;
      const base = D.INSECT_MAP[s.insectId].baseStats;
      const meta = s.metaBonuses;
      const gear = s.gearBonuses || {};

      let maxHp = base.maxHp + meta.hp + (gear.maxHp || 0);
      let speedMult = 1 + meta.speed + (gear.speed || 0);
      let mightMult = 1 + meta.might + (gear.might || 0);
      let areaMult = 1 + (gear.area || 0);
      let cdMult = 1 + (gear.cooldown || 0);
      let crit = base.crit + (gear.crit || 0);
      let armor = base.armor + (gear.armor || 0);
      let magnetMult = 1 + meta.magnet + (gear.magnet || 0);
      let xpMult = base.xpMult + meta.xpMult + (gear.xpMult || 0);
      let regen = base.regen + (gear.regen || 0);
      let luck = base.luck + (gear.luck || 0);

      for (const p of s.passives) {
        const def = D.PASSIVE_MAP[p.id];
        if (!def) continue;
        if (def.stat === 'area') areaMult += def.perLevel * p.level;
        else if (def.stat === 'cooldown') cdMult += def.perLevel * p.level;
        else if (def.stat === 'speed') speedMult += def.perLevel * p.level;
        else if (def.stat === 'might') mightMult += def.perLevel * p.level;
        else if (def.stat === 'armor') {
          armor += def.perLevel * p.level;
          maxHp += (def.bonusHp || 0) * p.level;
        } else if (def.stat === 'magnet') magnetMult += def.perLevel * p.level;
        else if (def.stat === 'luck') {
          luck += def.perLevel * p.level;
          crit += (def.bonusCrit || 0) * p.level;
        } else if (def.stat === 'regen') {
          regen += def.perLevel * p.level;
          maxHp += (def.bonusHp || 0) * p.level;
        }
      }

      const prevMax = s.player.maxHp || maxHp;
      const bonusCap = Math.max(0, s.player.maxHp - Math.round(maxHp));
      s.player.maxHp = Math.round(maxHp);
      if (s.player.maxHp > prevMax) {
        s.player.hp += s.player.maxHp - prevMax;
      }
      if (bonusCap > 0) {
        // 若先前有測試/特殊效果提高 maxHp，不強制砍血量
        s.player.maxHp = prevMax;
      }
      s.player.hp = Math.min(s.player.maxHp, s.player.hp);

      s.stats = {
        speed: base.speed * speedMult,
        might: base.might * mightMult,
        area: base.area * areaMult,
        cooldown: Math.max(0.38, base.cooldown * cdMult),
        crit: Math.min(0.85, crit),
        armor,
        magnet: base.magnet * magnetMult,
        xpMult,
        regen,
        luck,
        levelHealPct: base.levelHealPct || 0,
      };

      if (Array.isArray(s.enemies)) {
        for (let i = 0; i < s.enemies.length; i++) {
          const e = s.enemies[i];
          if (e && e.unbeatable && !e.dead) {
            const ramp = Math.min(1, (e.enrageTime || 0) / 120);
            e.speed = s.stats.speed * (0.72 + ramp * 0.36);
          }
        }
      }
    }

    function clearInput() {
      for (const k of Object.keys(keys)) keys[k] = false;
      joy.active = false;
      joy.pointerId = null;
      joy.dx = 0;
      joy.dy = 0;
    }

    function startRun(insectId, modeId) {
      const D = MCS.Data;
      const insId = D.INSECT_MAP[insectId] ? insectId : 'cicada';
      const mode = D.MODE_MAP[modeId] || D.GAME_MODES[0];
      const ins = D.INSECT_MAP[insId];
      const metaBonuses = MCS.Storage ? MCS.Storage.getMetaBonuses() : { might: 0, hp: 0, speed: 0, magnet: 0, xpMult: 0, rerolls: 1 };
      const gearBonuses = MCS.Storage && MCS.Storage.getCharacterGearBonuses
        ? MCS.Storage.getCharacterGearBonuses(insId)
        : { maxHp: 0, might: 0, crit: 0, cooldown: 0, area: 0, speed: 0, magnet: 0, xpMult: 0, armor: 0, regen: 0, luck: 0, equippedCount: 0 };
      const initMaxHp = Math.round(ins.baseStats.maxHp + metaBonuses.hp + (gearBonuses.maxHp || 0));

      clearInput();
      lastTs = 0;
      hudTimer = 0;

      state = {
        running: true,
        paused: false,
        ended: false,
        victoryPrompted: false,
        modeId: mode.id,
        mode,
        insectId: insId,
        metaBonuses,
        gearBonuses,
        elapsed: 0,
        kills: 0,
        coins: 0,
        bossesDefeated: 0,
        evolutions: 0,
        fiveEvoCelebrated: false,
        pendingFiveEvoIds: null,
        finalBossDamage: 0,
        finalBossSpawned: false,
        reachedFiveMinClear: false,
        level: 1,
        xp: 0,
        xpNext: D.getXpRequired(1),
        rerollsLeft: metaBonuses.rerolls,
        spawnTimer: 0.4,
        lanternTimer: 8,
        firedEvents: {},
        gemCombo: 0,
        gemComboTimer: 0,
        screenShake: 0,
        hitStop: 0,
        player: {
          x: 0,
          y: 0,
          facing: 1,
          dirX: 1,
          dirY: 0,
          hp: initMaxHp,
          maxHp: initMaxHp,
          invuln: 0,
          hitFlash: 0,
          orbitAngle: 0,
        },
        weapons: [
          { id: ins.startWeapon, level: 1, evolved: false, timer: 0.2 },
        ],
        passives: [],
        weaponDamage: { [ins.startWeapon]: 0 },
        enemies: [],
        projectiles: [],
        enemyBullets: [],
        rings: [],
        meteors: [],
        tornadoes: [],
        slashes: [],
        zones: [],
        lightnings: [],
        kicks: [],
        telegraphs: [],
        props: [],
        particles: [],
        floatingTexts: [],
        nextEnemyId: 1,
        activeBoss: null,
        pendingChoices: null,
      };

      computeStats(state);

      // 開場放幾盞暖光燈籠與小音符讓第一秒就生動有趣
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI * 2 * i) / 6;
        state.props.push({
          kind: 'lantern',
          x: Math.cos(ang) * 260,
          y: Math.sin(ang) * 200,
          hp: 20,
          phase: i,
        });
      }

      getAudio().startBgm();
      emitHud();
      if (canvas) {
        render();
        startLoop();
      }
      return state;
    }

    function continueEndless() {
      if (!state) return;
      clearInput();
      lastTs = 0;
      state.mode = Object.assign({}, state.mode, { endless: true });
      state.paused = false;
      state.ended = false;
      emitHud();
      if (canvas) {
        startLoop();
      }
    }

    function pause() {
      if (!state) return;
      clearInput();
      state.paused = true;
    }

    function resume() {
      if (!state || state.ended) return;
      if (state.pendingFiveEvoIds && state.pendingFiveEvoIds.length > 0 && onFiveEvo) {
        const ids = state.pendingFiveEvoIds.slice();
        state.pendingFiveEvoIds = null;
        clearInput();
        state.paused = true;
        getAudio().playEvolve();
        onFiveEvo(ids);
        return;
      }
      state.paused = false;
      lastTs = 0;
      triggerLevelUpIfNeeded();
    }

    function stop() {
      clearInput();
      if (state) state.running = false;
      state = null;
      lastTs = 0;
      hudTimer = 0;
      if (rafId !== null && typeof root.cancelAnimationFrame === 'function') {
        root.cancelAnimationFrame(rafId);
        rafId = null;
      }
      getAudio().stopBgm();
      if (canvas) {
        render();
      }
    }

    function addFloatingText(x, y, text, color, scale) {
      if (!state) return;
      if (state.floatingTexts.length >= MAX_FLOATING_TEXT) {
        state.floatingTexts.shift();
      }
      state.floatingTexts.push({
        x, y, text, color: color || '#fffef8', scale: scale || 1,
        vy: -42, life: 0.65, maxLife: 0.65,
      });
    }

    function addBurstParticles(x, y, color, count) {
      if (!state || state.particles.length >= MAX_PARTICLES) return;
      const n = Math.min(count || 5, 14, MAX_PARTICLES - state.particles.length);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 45 + Math.random() * 120;
        state.particles.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          r: 2.5 + Math.random() * 3.5,
          color: color || '#ffe066',
          life: 0.3 + Math.random() * 0.25,
          maxLife: 0.55,
        });
      }
    }

    function getNearestEnemies(x, y, count) {
      const enemies = state.enemies;
      if (count <= 1) {
        let best = null;
        let bestD2 = Infinity;
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (e.dead) continue;
          const d2 = distSq(x, y, e.x, e.y);
          if (d2 < bestD2) {
            bestD2 = d2;
            best = e;
          }
        }
        return best ? [best] : [];
      }
      if (count <= 8) {
        const best = [];
        const bestD2 = [];
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          if (e.dead) continue;
          const d2 = distSq(x, y, e.x, e.y);
          if (best.length < count || d2 < bestD2[best.length - 1]) {
            let pos = best.length;
            while (pos > 0 && d2 < bestD2[pos - 1]) pos -= 1;
            best.splice(pos, 0, e);
            bestD2.splice(pos, 0, d2);
            if (best.length > count) {
              best.pop();
              bestD2.pop();
            }
          }
        }
        return best;
      }
      const list = enemies.filter((e) => !e.dead);
      list.sort((a, b) => distSq(x, y, a.x, a.y) - distSq(x, y, b.x, b.y));
      return list.slice(0, count);
    }

    function damageEnemy(enemy, rawDmg, weaponId, opts) {
      if (!enemy || enemy.dead) return false;
      const o = opts || {};
      const isCrit = Math.random() < state.stats.crit;
      const finalDmg = Math.max(1, Math.round(rawDmg * state.stats.might * (isCrit ? 1.8 : 1)));
      if (enemy.unbeatable) {
        // 10:00 無法擊敗最終 BOSS：不扣至死亡，專注累計總傷害
        enemy.hp = enemy.maxHp;
        state.finalBossDamage += finalDmg;
      } else {
        enemy.hp -= finalDmg;
      }
      enemy.hitFlash = 0.1;

      if (weaponId) {
        state.weaponDamage[weaponId] = (state.weaponDamage[weaponId] || 0) + finalDmg;
      }

      if (o.knock && !enemy.unbeatable && enemy.knockResist < 0.99) {
        const dx = enemy.x - (o.srcX !== undefined ? o.srcX : state.player.x);
        const dy = enemy.y - (o.srcY !== undefined ? o.srcY : state.player.y);
        const len = Math.hypot(dx, dy) || 1;
        const push = o.knock * (1 - enemy.knockResist) * 0.18;
        enemy.x += (dx / len) * push;
        enemy.y += (dy / len) * push;
      }

      if (o.slow && !enemy.immuneToSlow) {
        enemy.slowTimer = Math.max(enemy.slowTimer, o.slow);
      }

      if (o.healOnHit && state.player.hp < state.player.maxHp) {
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + o.healOnHit);
      }

      addFloatingText(
        enemy.x + (Math.random() - 0.5) * 14,
        enemy.y - enemy.radius * 0.8,
        String(finalDmg) + (isCrit ? '!' : ''),
        enemy.unbeatable ? '#e0aaff' : isCrit ? '#ffd166' : '#fffef8',
        isCrit ? 1.25 : 0.95
      );
      getAudio().playHit();

      if (!enemy.unbeatable && enemy.hp <= 0) {
        killEnemy(enemy);
        return true;
      }
      return false;
    }

    function pickNextActiveBoss() {
      if (!state) return null;
      let fallback = null;
      for (const e of state.enemies) {
        if (!e.isBoss || e.dead) continue;
        if (e.unbeatable) return e;
        if (!fallback) fallback = e;
      }
      return fallback;
    }

    function killEnemy(enemy) {
      if (enemy.dead) return;
      enemy.dead = true;
      state.kills += 1;
      addBurstParticles(enemy.x, enemy.y, enemy.color || '#ffe066', enemy.isBoss ? 18 : 5);

      // 掉落經驗音符寶石
      const tier = enemy.xp >= 6 ? 3 : enemy.xp >= 3 ? 2 : 1;
      spawnGem(enemy.x, enemy.y, enemy.xp, tier);

      // 音幣掉落（超過上限優先回收遠離螢幕的舊金幣至當前擊殺位置，保留總額且玩家一定看得到掉落）
      if (enemy.isBoss || enemy.isElite || Math.random() < 0.28 * state.stats.luck) {
        const coinVal = Math.max(1, Math.round(enemy.coin * state.mode.coinMult));
        upsertPooledProp(
          'coin',
          MAX_COINS,
          enemy.x + (Math.random() - 0.5) * 18,
          enemy.y + (Math.random() - 0.5) * 18,
          coinVal
        );
      }

      // 菁英／Boss 必掉樂譜寶箱；普通敵人也有機率掉落幸運寶箱
      if (enemy.isElite || enemy.isBoss) {
        state.props.push({
          kind: 'chest',
          x: enemy.x,
          y: enemy.y,
          phase: Math.random() * 6,
        });
      } else {
        const chestChance = NORMAL_CHEST_DROP_CHANCE * Math.min(2, state.stats.luck || 1);
        if (Math.random() < chestChance) {
          let chestCount = 0;
          for (let i = 0; i < state.props.length; i++) {
            if (state.props[i].kind === 'chest') chestCount += 1;
          }
          if (chestCount < MAX_NORMAL_CHESTS) {
            state.props.push({
              kind: 'chest',
              x: enemy.x,
              y: enemy.y,
              phase: Math.random() * 6,
            });
            addFloatingText(enemy.x, enemy.y - 18, '📦 寶箱掉落！', '#ffd166', 1.15);
          }
        }
      }

      if (enemy.isBoss) {
        state.bossesDefeated += 1;
        state.screenShake = 0.45;
        if (state.activeBoss && state.activeBoss.uid === enemy.uid) {
          state.activeBoss = pickNextActiveBoss();
        }
        // 擊敗 5:00 巨蟾王記錄成就進度，但不中斷遊戲，持續推進至 10:00 最終 BOSS 挑戰！
        if (enemy.id === 'toad_king_boss') {
          state.reachedFiveMinClear = true;
          addFloatingText(state.player.x, state.player.y - 44, '🎊 擊敗巨蟾王！繼續撐到 10:00 最終 BOSS！', '#ffd166', 1.3);
        }
      }
    }

    function upsertPooledProp(kind, maxCount, x, y, value, tier) {
      const px = state.player.x;
      const py = state.player.y;
      let count = 0;
      let farthest = null;
      let farthestD2 = -1;
      let nearest = null;
      let nearestD2 = Infinity;

      for (let i = 0; i < state.props.length; i++) {
        const pr = state.props[i];
        if (pr.kind !== kind) continue;
        count += 1;
        if (!pr.pulled) {
          const pd2 = distSq(pr.x, pr.y, px, py);
          if (pd2 > farthestD2) {
            farthestD2 = pd2;
            farthest = pr;
          }
        }
        const nd2 = distSq(pr.x, pr.y, x, y);
        if (nd2 < nearestD2) {
          nearestD2 = nd2;
          nearest = pr;
        }
      }

      if (count >= maxCount) {
        const offscreenThresh = Math.max(viewW, viewH) * 0.58;
        if (farthest && farthestD2 > offscreenThresh * offscreenThresh) {
          farthest.x = x;
          farthest.y = y;
          farthest.value += value;
          farthest.pulled = false;
          if (kind === 'xp') farthest.tier = 3;
          return;
        }
        if (nearest) {
          nearest.value += value;
          if (kind === 'xp') nearest.tier = 3;
          return;
        }
      }

      const item = {
        kind,
        x,
        y,
        value,
        phase: Math.random() * 6,
      };
      if (kind === 'xp') item.tier = tier || 1;
      state.props.push(item);
    }

    function spawnGem(x, y, value, tier) {
      upsertPooledProp('xp', MAX_GEMS, x, y, value, tier || 1);
    }

    function spawnEnemy(typeId, isElite, posOverride) {
      const D = MCS.Data;
      const def = D.ENEMIES[typeId];
      if (!def) return null;
      const wave = D.getWaveAt(state.elapsed);

      let ex, ey;
      if (posOverride) {
        ex = posOverride.x;
        ey = posOverride.y;
      } else {
        const ang = Math.random() * Math.PI * 2;
        const rx = viewW * 0.53 + 42 + Math.random() * 55;
        const ry = viewH * 0.53 + 42 + Math.random() * 55;
        ex = state.player.x + Math.cos(ang) * rx;
        ey = state.player.y + Math.sin(ang) * ry;
      }

      // 動態時間倍率（無盡模式 5 分鐘後持續平滑成長）
      const endlessFactor = state.elapsed > 300 ? 1 + (state.elapsed - 300) / 140 : 1;
      const hpScale = wave.hpMult * state.mode.hpMult * endlessFactor * (isElite ? 3.8 : 1);
      const dmgScale = state.mode.dmgMult * (isElite ? 1.35 : 1) * (state.elapsed > 300 ? 1 + (state.elapsed - 300) / 260 : 1);

      const e = {
        uid: state.nextEnemyId++,
        id: def.id,
        name: (isElite ? '菁英 ' : '') + def.name,
        x: ex,
        y: ey,
        hp: Math.round(def.hp * hpScale),
        maxHp: Math.round(def.hp * hpScale),
        speed: def.speed * (isElite ? 1.1 : 1) * (def.unbeatable ? 1 : (state.mode.speedMult || 1)),
        dmg: Math.round(def.dmg * dmgScale),
        baseDmg: Math.round(def.dmg * dmgScale),
        radius: def.radius * (isElite ? 1.25 : 1),
        xp: def.xp * (isElite ? 4 : 1),
        coin: def.coin * (isElite ? 4 : 1),
        color: def.color,
        knockResist: def.knockResist,
        isBoss: Boolean(def.isBoss),
        isElite: Boolean(isElite),
        unbeatable: Boolean(def.unbeatable),
        immuneToSlow: Boolean(def.immuneToSlow),
        enrageTime: 0,
        behavior: def.behavior || 'chase',
        actionTimer: 2 + Math.random() * 2,
        hitFlash: 0,
        slowTimer: 0,
        facing: 1,
        phase: Math.random() * 6,
        dead: false,
      };
      if (e.unbeatable) {
        e.hp = def.hp;
        e.maxHp = def.hp;
        e.speed = Math.round(state.stats.speed * 0.72);
        e.armorPierce = 0;
        e.invulnOnHit = 0.72;
        state.finalBossSpawned = true;
      }
      state.enemies.push(e);
      if (e.isBoss && (!state.activeBoss || !state.activeBoss.unbeatable || e.unbeatable)) {
        state.activeBoss = e;
      }
      return e;
    }

    // 觸發 8 種主動武器與 8 種金色大合奏進化
    function fireWeapon(w) {
      const def = MCS.Data.WEAPON_MAP[w.id];
      if (!def) return;
      const st = w.evolved ? def.evolution.stats : def.stats[w.level - 1];
      const p = state.player;
      const area = state.stats.area;

      if (w.id === 'sonic_ring' || w.id === 'earth_drum') {
        const isDrum = w.id === 'earth_drum';
        for (let i = 0; i < st.count; i++) {
          state.rings.push({
            weaponId: w.id,
            evolved: Boolean(w.evolved),
            x: p.x,
            y: p.y,
            r: 12,
            maxR: st.radius * area * (1 + i * 0.24),
            dmg: st.dmg,
            knock: st.knock,
            slow: st.slow || 0,
            color: w.evolved ? def.evolution.color : def.color,
            thick: isDrum ? 14 : 9,
            delay: i * 0.14,
            hitIds: new Set(),
          });
        }
      } else if (w.id === 'note_shot') {
        const targets = getNearestEnemies(p.x, p.y, 1);
        const baseAng = targets.length > 0
          ? Math.atan2(targets[0].y - p.y, targets[0].x - p.x)
          : Math.atan2(p.dirY, p.dirX);
        const spread = st.spread || 0.16;
        for (let i = 0; i < st.count; i++) {
          const offset = (i - (st.count - 1) / 2) * spread;
          const ang = baseAng + offset;
          state.projectiles.push({
            kind: 'note',
            weaponId: w.id,
            evolved: Boolean(w.evolved),
            x: p.x,
            y: p.y,
            vx: Math.cos(ang) * st.speed,
            vy: Math.sin(ang) * st.speed,
            ang,
            r: (w.evolved ? 13 : 10) * area,
            dmg: st.dmg,
            pierce: st.pierce,
            life: 1.4,
            color: w.evolved ? '#ffd166' : def.color,
            hitIds: new Set(),
          });
        }
      } else if (w.id === 'leaf_boomerang') {
        const targets = getNearestEnemies(p.x, p.y, st.count);
        for (let i = 0; i < st.count; i++) {
          const t = targets[i];
          const ang = t
            ? Math.atan2(t.y - p.y, t.x - p.x)
            : Math.atan2(p.dirY, p.dirX) + ((Math.PI * 2) / st.count) * i;
          state.projectiles.push({
            kind: 'boomerang',
            weaponId: w.id,
            evolved: Boolean(w.evolved),
            x: p.x,
            y: p.y,
            startX: p.x,
            startY: p.y,
            dirX: Math.cos(ang),
            dirY: Math.sin(ang),
            dist: st.dist * area,
            speed: st.speed,
            traveled: 0,
            returning: false,
            r: st.radius * area,
            dmg: st.dmg,
            rot: 0,
            color: w.evolved ? def.evolution.color : def.color,
            hitIds: new Set(),
          });
        }
      } else if (w.id === 'bell_meteor') {
        for (let i = 0; i < st.count; i++) {
          let tx, ty;
          if (state.enemies.length > 0) {
            const pick = state.enemies[Math.floor(Math.random() * state.enemies.length)];
            tx = pick.x + (Math.random() - 0.5) * 40;
            ty = pick.y + (Math.random() - 0.5) * 40;
          } else {
            const a = Math.random() * Math.PI * 2;
            const d = 80 + Math.random() * 140;
            tx = p.x + Math.cos(a) * d;
            ty = p.y + Math.sin(a) * d;
          }
          state.meteors.push({
            weaponId: w.id,
            evolved: Boolean(w.evolved),
            x: tx,
            y: ty,
            r: st.radius * area,
            dmg: st.dmg,
            timer: 0.42 + i * 0.08,
            maxTimer: 0.42 + i * 0.08,
            color: w.evolved ? def.evolution.color : def.color,
            echo: Boolean(st.echo),
          });
        }
      } else if (w.id === 'bamboo_cicada') {
        for (let i = 0; i < st.count; i++) {
          const a = Math.random() * Math.PI * 2;
          const d = 70 + Math.random() * 140;
          state.tornadoes.push({
            weaponId: w.id,
            evolved: Boolean(w.evolved),
            x: p.x + Math.cos(a) * d,
            y: p.y + Math.sin(a) * d,
            vx: Math.cos(a) * 55,
            vy: Math.sin(a) * 55,
            r: st.radius * area,
            dmg: st.dmg,
            pull: st.pull,
            life: st.life,
            tickTimer: 0,
            color: w.evolved ? def.evolution.color : def.color,
          });
        }
      } else if (w.id === 'jaw_slash') {
        const baseAng = Math.atan2(p.dirY, p.dirX);
        for (let i = 0; i < st.count; i++) {
          const ang = baseAng + ((Math.PI * 2) / st.count) * i;
          const range = st.range * area;
          state.slashes.push({
            weaponId: w.id,
            evolved: Boolean(w.evolved),
            x: p.x,
            y: p.y,
            ang,
            arc: st.arc,
            range,
            life: 0.22,
            maxLife: 0.22,
            color: w.evolved ? def.evolution.color : def.color,
          });
          // 立即判定扇形傷害
          for (const e of state.enemies) {
            if (e.dead) continue;
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            if (d <= range + e.radius) {
              const ea = Math.atan2(e.y - p.y, e.x - p.x);
              const diff = wrapAngleDiff(ea - ang);
              if (Math.abs(diff) <= st.arc * 0.55) {
                damageEnemy(e, st.dmg, w.id, {
                  knock: st.knock,
                  healOnHit: st.healOnHit || 0,
                });
              }
            }
          }
          checkLanternHit(p.x, p.y, range, st.dmg, { ang, arc: st.arc });
        }
      } else if (w.id === 'iron_fist') {
        const targets = getNearestEnemies(p.x, p.y, 1);
        const baseAng = targets.length > 0
          ? Math.atan2(targets[0].y - p.y, targets[0].x - p.x)
          : Math.atan2(p.dirY, p.dirX);
        const spread = 0.24;
        for (let i = 0; i < st.count; i++) {
          const offset = (i - (st.count - 1) / 2) * spread;
          const ang = baseAng + offset;
          state.projectiles.push({
            kind: 'fist',
            weaponId: w.id,
            evolved: Boolean(w.evolved),
            x: p.x,
            y: p.y,
            vx: Math.cos(ang) * st.speed,
            vy: Math.sin(ang) * st.speed,
            ang,
            r: st.r * area,
            dmg: st.dmg,
            pierce: st.pierce,
            knock: st.knock,
            boom: Boolean(st.boom),
            life: 1.05,
            color: w.evolved ? def.evolution.color : def.color,
            hitIds: new Set(),
          });
        }
      } else if (w.id === 'chili_flame' || w.id === 'ice_shave') {
        const zoneKind = w.id === 'chili_flame' ? 'fire' : 'frost';
        for (let i = 0; i < st.count; i++) {
          let tx, ty;
          if (state.enemies.length > 0) {
            const pick = state.enemies[Math.floor(Math.random() * state.enemies.length)];
            tx = pick.x + (Math.random() - 0.5) * 60;
            ty = pick.y + (Math.random() - 0.5) * 60;
          } else {
            const a = Math.random() * Math.PI * 2;
            const d = 80 + Math.random() * 140;
            tx = p.x + Math.cos(a) * d;
            ty = p.y + Math.sin(a) * d;
          }
          state.zones.push({
            kind: zoneKind,
            weaponId: w.id,
            evolved: Boolean(w.evolved),
            x: tx,
            y: ty,
            r: st.radius * area,
            dmg: st.dmg,
            life: st.life,
            maxLife: st.life,
            tick: st.tick,
            tickTimer: 0,
            slow: st.slow || 0,
            healOnHit: st.healOnHit || 0,
            color: w.evolved ? def.evolution.color : def.color,
          });
          addBurstParticles(tx, ty, zoneKind === 'fire' ? '#ff9f1c' : '#a8f9ff', 8);
        }
      } else if (w.id === 'purple_lightning') {
        const chainRange = st.range * area;
        const pool = getNearestEnemies(p.x, p.y, st.strikes);
        for (let s = 0; s < st.strikes; s++) {
          let cur = pool.length > 0 ? pool[Math.min(s, pool.length - 1)] : null;
          if (!cur) {
            // 若附近沒有敵人，也能直接對範圍內最近的紅燈籠落雷擊破
            const maxLanternR2 = (chainRange * 1.25) * (chainRange * 1.25);
            let ltPr = null;
            let bestLtD2 = maxLanternR2;
            for (let i = 0; i < state.props.length; i++) {
              const pr = state.props[i];
              if (pr.kind !== 'lantern' || pr.deadLantern) continue;
              const d2 = distSq(p.x, p.y, pr.x, pr.y);
              if (d2 <= bestLtD2) {
                bestLtD2 = d2;
                ltPr = pr;
              }
            }
            if (!ltPr) break;
            const points = [{ x: p.x, y: p.y - 16 }, { x: ltPr.x, y: ltPr.y }];
            checkLanternHit(ltPr.x, ltPr.y, 44, st.dmg);
            state.lightnings.push({
              points,
              evolved: Boolean(w.evolved),
              life: 0.28,
              maxLife: 0.28,
              color: w.evolved ? '#fde047' : def.color,
            });
            continue;
          }
          const hitSet = new Set();
          const points = [{ x: p.x, y: p.y - 16 }];
          const chainR2 = chainRange * chainRange;

          for (let c = 0; c < st.chains && cur; c++) {
            hitSet.add(cur.uid);
            points.push({ x: cur.x, y: cur.y });
            damageEnemy(cur, st.dmg, w.id, { slow: st.slow || 0, knock: 55 });
            checkLanternHit(cur.x, cur.y, 46, st.dmg);
            let next = null;
            let bestD2 = chainR2;
            for (const cand of state.enemies) {
              if (cand.dead || hitSet.has(cand.uid)) continue;
              const d2 = distSq(cur.x, cur.y, cand.x, cand.y);
              if (d2 <= bestD2) {
                bestD2 = d2;
                next = cand;
              }
            }
            cur = next;
          }
          state.lightnings.push({
            points,
            evolved: Boolean(w.evolved),
            life: 0.28,
            maxLife: 0.28,
            color: w.evolved ? '#fde047' : def.color,
          });
        }
      } else if (w.id === 'kunai_fan') {
        const targets = getNearestEnemies(p.x, p.y, 1);
        const baseAng = targets.length > 0
          ? Math.atan2(targets[0].y - p.y, targets[0].x - p.x)
          : Math.atan2(p.dirY, p.dirX);
        const spread = st.spread || 0.2;
        for (let i = 0; i < st.count; i++) {
          const ang = st.ring
            ? baseAng + (Math.PI * 2 * i) / st.count
            : baseAng + (i - (st.count - 1) / 2) * spread;
          state.projectiles.push({
            kind: 'kunai',
            weaponId: w.id,
            evolved: Boolean(w.evolved),
            x: p.x,
            y: p.y,
            vx: Math.cos(ang) * st.speed,
            vy: Math.sin(ang) * st.speed,
            ang,
            r: (w.evolved ? 13 : 10) * area,
            dmg: st.dmg,
            pierce: st.pierce,
            life: 1.15,
            color: w.evolved ? def.evolution.color : def.color,
            hitIds: new Set(),
          });
        }
      } else if (w.id === 'whirlwind_kick') {
        for (let i = 0; i < st.count; i++) {
          state.kicks.push({
            weaponId: w.id,
            evolved: Boolean(w.evolved),
            r: st.radius * area * (1 + i * 0.16),
            dmg: st.dmg,
            knock: st.knock,
            life: st.life,
            maxLife: st.life,
            tick: st.tick,
            tickTimer: 0,
            rot: i * 2.1,
            color: w.evolved ? def.evolution.color : def.color,
          });
        }
      }
      // firefly_orbit 為持續繞身判定，由 updateOrbitals 處理
    }

    function updateOrbitals(dt) {
      const orbW = state.weapons.find((w) => w.id === 'firefly_orbit');
      if (!orbW) return;
      const def = MCS.Data.WEAPON_MAP.firefly_orbit;
      const st = orbW.evolved ? def.evolution.stats : def.stats[orbW.level - 1];
      state.player.orbitAngle += st.rotSpeed * dt;
      orbW.timer -= dt;
      if (orbW.timer > 0) return;
      orbW.timer = st.cd;

      const rad = st.radius * state.stats.area;
      const hitR = st.orbSize * state.stats.area;
      for (let i = 0; i < st.count; i++) {
        const a = state.player.orbitAngle + (Math.PI * 2 * i) / st.count;
        const ox = state.player.x + Math.cos(a) * rad;
        const oy = state.player.y + Math.sin(a) * rad;
        for (const e of state.enemies) {
          if (e.dead) continue;
          if (distSq(ox, oy, e.x, e.y) <= (hitR + e.radius) * (hitR + e.radius)) {
            damageEnemy(e, st.dmg, 'firefly_orbit', { knock: 45, srcX: ox, srcY: oy });
          }
        }
        checkLanternHit(ox, oy, hitR + 6, st.dmg);
      }
    }

    // 判斷目前可觸發的金色大合奏進化清單
    function getEvolvableWeapons() {
      const D = MCS.Data;
      const pIds = new Set(state.passives.map((p) => p.id));
      return state.weapons.filter((w) => {
        if (w.evolved || w.level < 5) return false;
        const def = D.WEAPON_MAP[w.id];
        return def && pIds.has(def.pairPassive);
      });
    }

    function generateLevelUpChoices() {
      const D = MCS.Data;
      const choices = [];

      // 1. 優先推金色大合奏進化！
      const evolvable = getEvolvableWeapons();
      if (evolvable.length > 0) {
        const w = evolvable[0];
        const def = D.WEAPON_MAP[w.id];
        const pas = D.PASSIVE_MAP[def.pairPassive];
        choices.push({
          type: 'evolve',
          id: w.id,
          title: '★ ' + def.evolution.name,
          subtitle: '金色大合奏進化（' + def.name + ' + ' + pas.name + '）',
          desc: def.evolution.desc,
          emoji: '🌟',
          color: '#ffd166',
          badge: 'EVO',
        });
      }

      // 2. 整理候選主動與被動
      const pool = [];
      for (const w of state.weapons) {
        const def = D.WEAPON_MAP[w.id];
        if (!w.evolved && w.level < def.maxLevel) {
          pool.push({
            type: 'weapon_up',
            id: w.id,
            title: def.name,
            subtitle: '主動升級 Lv.' + w.level + ' → Lv.' + (w.level + 1),
            desc: def.levelNotes[w.level] || def.desc,
            emoji: def.emoji,
            color: def.color,
            badge: 'LV' + (w.level + 1),
          });
        }
      }
      if (state.weapons.length < D.MAX_WEAPON_SLOTS) {
        const owned = new Set(state.weapons.map((w) => w.id));
        for (const def of D.WEAPONS) {
          if (!owned.has(def.id)) {
            const pas = D.PASSIVE_MAP[def.pairPassive];
            pool.push({
              type: 'weapon_new',
              id: def.id,
              title: def.name,
              subtitle: '新主動招式・配對：' + (pas ? pas.name : ''),
              desc: def.desc,
              emoji: def.emoji,
              color: def.color,
              badge: 'NEW',
            });
          }
        }
      }

      for (const p of state.passives) {
        const def = D.PASSIVE_MAP[p.id];
        if (p.level < def.maxLevel) {
          pool.push({
            type: 'passive_up',
            id: p.id,
            title: def.name,
            subtitle: '被動升級 Lv.' + p.level + ' → Lv.' + (p.level + 1),
            desc: def.desc,
            emoji: def.emoji,
            color: def.color,
            badge: 'LV' + (p.level + 1),
          });
        }
      }
      if (state.passives.length < D.MAX_PASSIVE_SLOTS) {
        const owned = new Set(state.passives.map((p) => p.id));
        for (const def of D.PASSIVES) {
          if (!owned.has(def.id)) {
            const pairNames = D.WEAPONS
              .filter((w) => w.pairPassive === def.id)
              .slice(0, 2)
              .map((w) => w.name)
              .join('／');
            pool.push({
              type: 'passive_new',
              id: def.id,
              title: def.name,
              subtitle: '新被動・可進化：' + pairNames,
              desc: def.desc,
              emoji: def.emoji,
              color: def.color,
              badge: 'NEW',
            });
          }
        }
      }

      // 隨機洗牌
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
      }

      while (choices.length < 3 && pool.length > 0) {
        choices.push(pool.shift());
      }

      // 滿裝保底卡片
      while (choices.length < 3) {
        choices.push({
          type: 'bonus',
          id: choices.length === 0 ? 'heal' : 'coins',
          title: choices.length === 0 ? '夏夜露珠補給' : '金音幣大合奏',
          subtitle: '滿級加碼獎勵',
          desc: choices.length === 0 ? '立即回復 35% 最大 HP' : '立即獲得 35 枚金音幣',
          emoji: choices.length === 0 ? '💖' : '♪',
          color: '#ffd166',
          badge: 'MAX',
        });
      }

      return choices;
    }

    function checkFiveEvoCelebration(deferForChest) {
      if (!state || state.fiveEvoCelebrated) return false;
      const evolvedIds = state.weapons.filter((w) => w.evolved).map((w) => w.id);
      if (evolvedIds.length < MCS.Data.MAX_WEAPON_SLOTS) return false;
      state.fiveEvoCelebrated = true;
      if (deferForChest) {
        state.pendingFiveEvoIds = evolvedIds;
        return true;
      }
      if (!onFiveEvo) return false;
      clearInput();
      state.paused = true;
      getAudio().playEvolve();
      onFiveEvo(evolvedIds);
      return true;
    }

    function applyChoice(choice) {
      if (!state || !choice) return;
      const D = MCS.Data;
      if (choice.type === 'evolve') {
        const w = state.weapons.find((x) => x.id === choice.id);
        if (w) {
          w.evolved = true;
          w.timer = 0.05;
          state.evolutions += 1;
          if (MCS.Storage && MCS.Storage.markEvolutionDiscovered) {
            MCS.Storage.markEvolutionDiscovered(w.id);
          }
          addBurstParticles(state.player.x, state.player.y, '#ffd166', 16);
          addFloatingText(state.player.x, state.player.y - 36, '★ 大合奏進化！', '#ffd166', 1.4);
          getAudio().playEvolve();
        }
      } else if (choice.type === 'weapon_new') {
        if (state.weapons.length < D.MAX_WEAPON_SLOTS) {
          state.weapons.push({ id: choice.id, level: 1, evolved: false, timer: 0.15 });
          state.weaponDamage[choice.id] = state.weaponDamage[choice.id] || 0;
        }
      } else if (choice.type === 'weapon_up') {
        const w = state.weapons.find((x) => x.id === choice.id);
        if (w) w.level = Math.min(5, w.level + 1);
      } else if (choice.type === 'passive_new') {
        if (state.passives.length < D.MAX_PASSIVE_SLOTS) {
          state.passives.push({ id: choice.id, level: 1 });
        }
      } else if (choice.type === 'passive_up') {
        const p = state.passives.find((x) => x.id === choice.id);
        if (p) p.level = Math.min(5, p.level + 1);
      } else if (choice.type === 'bonus') {
        if (choice.id === 'heal') {
          state.player.hp = Math.min(state.player.maxHp, state.player.hp + Math.round(state.player.maxHp * 0.35));
        } else {
          state.coins += 35;
        }
      }

      computeStats(state);
      state.pendingChoices = null;
      emitHud();
      if (checkFiveEvoCelebration(false)) return;
      state.paused = false;
      lastTs = 0;
      triggerLevelUpIfNeeded();
    }

    function rerollChoices() {
      if (!state || state.rerollsLeft <= 0) return null;
      state.rerollsLeft -= 1;
      state.pendingChoices = generateLevelUpChoices();
      return state.pendingChoices;
    }

    function openChest() {
      const D = MCS.Data;
      const evolvable = getEvolvableWeapons();
      const rewards = [];
      let bonusCoins = Math.round((30 + Math.random() * 25) * state.mode.coinMult);

      if (evolvable.length > 0) {
        const w = evolvable[0];
        const def = D.WEAPON_MAP[w.id];
        w.evolved = true;
        w.timer = 0.05;
        state.evolutions += 1;
        if (MCS.Storage && MCS.Storage.markEvolutionDiscovered) {
          MCS.Storage.markEvolutionDiscovered(w.id);
        }
        rewards.push({
          type: 'evolve',
          id: w.id,
          emoji: '🌟',
          title: '★ ' + def.evolution.name,
          desc: '金色大合奏進化完成！',
          color: '#ffd166',
        });
        getAudio().playEvolve();
        checkFiveEvoCelebration(true);
      } else {
        getAudio().playChest();
        const upgradable = [];
        for (const w of state.weapons) {
          if (!w.evolved && w.level < 5) upgradable.push({ kind: 'w', obj: w });
        }
        for (const p of state.passives) {
          if (p.level < 5) upgradable.push({ kind: 'p', obj: p });
        }
        const rolls = Math.random() < 0.25 * state.stats.luck ? 3 : Math.random() < 0.55 ? 2 : 1;
        for (let i = 0; i < rolls && upgradable.length > 0; i++) {
          const pickIdx = Math.floor(Math.random() * upgradable.length);
          const pick = upgradable.splice(pickIdx, 1)[0];
          if (pick.kind === 'w') {
            pick.obj.level += 1;
            const def = D.WEAPON_MAP[pick.obj.id];
            rewards.push({
              type: 'weapon_up',
              id: pick.obj.id,
              emoji: def.emoji,
              title: def.name + ' → Lv.' + pick.obj.level,
              desc: def.levelNotes[pick.obj.level - 1] || '',
              color: def.color,
            });
          } else {
            pick.obj.level += 1;
            const def = D.PASSIVE_MAP[pick.obj.id];
            rewards.push({
              type: 'passive_up',
              id: pick.obj.id,
              emoji: def.emoji,
              title: def.name + ' → Lv.' + pick.obj.level,
              desc: def.desc,
              color: def.color,
            });
          }
        }
      }

      if (rewards.length === 0) {
        bonusCoins += 60;
        rewards.push({ type: 'coins', id: 'coin', emoji: '♪', title: '金音幣大豐收', desc: '全部技能已滿級，改發豐富金音幣！', color: '#ffd166' });
      }
      state.coins += bonusCoins;
      computeStats(state);
      return { rewards, coins: bonusCoins };
    }

    function hurtPlayer(rawDmg, opts) {
      const p = state.player;
      if (p.invuln > 0 || state.ended) return;
      const o = opts || {};
      const effectiveArmor = o.armorPierce > 0 ? state.stats.armor * (1 - Math.min(1, o.armorPierce)) : state.stats.armor;
      const dmg = Math.max(1, Math.round(rawDmg - effectiveArmor));
      p.hp -= dmg;
      p.invuln = o.invuln > 0 ? o.invuln : 0.72;
      p.hitFlash = 0.16;
      state.screenShake = 0.25;
      addFloatingText(p.x, p.y - 28, '-' + dmg, '#ff6b6b', 1.2);
      getAudio().playPlayerHurt();

      if (p.hp <= 0) {
        p.hp = 0;
        state.ended = true;
        state.paused = true;
        getAudio().playGameOver();
        onGameOver(buildSummary(false));
      }
    }

    function buildSummary(victory, extra) {
      return {
        victory: Boolean(victory || state.reachedFiveMinClear || state.elapsed >= 600),
        quitEarly: Boolean(extra && extra.quitEarly),
        insectId: state.insectId,
        modeId: state.modeId,
        time: Math.floor(state.elapsed),
        level: state.level,
        kills: state.kills,
        coins: state.coins,
        bossesDefeated: state.bossesDefeated,
        evolutions: state.evolutions,
        finalBossDamage: Math.round(state.finalBossDamage || 0),
        finalBossSpawned: Boolean(state.finalBossSpawned),
        weaponDamage: Object.assign({}, state.weaponDamage),
      };
    }

    function finishRunEarly() {
      if (!state || state.ended) return null;
      state.ended = true;
      state.paused = true;
      clearInput();
      getAudio().stopBgm();
      return buildSummary(false, { quitEarly: true });
    }

    function triggerLevelUpIfNeeded() {
      if (!state || state.ended || state.paused) return false;
      if (state.xp < state.xpNext) return false;
      state.xp -= state.xpNext;
      state.level += 1;
      state.xpNext = MCS.Data.getXpRequired(state.level);
      if (state.stats.levelHealPct > 0) {
        state.player.hp = Math.min(
          state.player.maxHp,
          state.player.hp + Math.round(state.player.maxHp * state.stats.levelHealPct)
        );
      }
      getAudio().playLevelUp();
      clearInput();
      state.pendingChoices = generateLevelUpChoices();
      state.paused = true;
      onLevelUp(state.pendingChoices, state.level, state.rerollsLeft);
      return true;
    }

    function gainXp(val) {
      state.xp += val * state.stats.xpMult;
      state.gemCombo = Math.min(20, state.gemCombo + 1);
      state.gemComboTimer = 0.65;
      getAudio().playGem(state.gemCombo);
      triggerLevelUpIfNeeded();
    }

    // 核心物理與 AI 更新（純資料更新，可供 Node headless 測試直接呼叫）
    function step(dt) {
      if (!state || !state.running || state.paused || state.ended) return;

      const p = state.player;
      state.elapsed += dt;
      if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt);
      if (state.gemComboTimer > 0) {
        state.gemComboTimer -= dt;
        if (state.gemComboTimer <= 0) state.gemCombo = 0;
      }

      // 生命回復
      if (state.stats.regen > 0 && p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + state.stats.regen * dt);
      }
      if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
      if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);

      // 玩家移動向量
      let mx = 0;
      let my = 0;
      if (keys.KeyW || keys.ArrowUp) my -= 1;
      if (keys.KeyS || keys.ArrowDown) my += 1;
      if (keys.KeyA || keys.ArrowLeft) mx -= 1;
      if (keys.KeyD || keys.ArrowRight) mx += 1;

      if (joy.active && (Math.abs(joy.dx) > 0.05 || Math.abs(joy.dy) > 0.05)) {
        mx = joy.dx;
        my = joy.dy;
      }

      const mLen = Math.hypot(mx, my);
      if (mLen > 0.01) {
        mx /= Math.max(1, mLen);
        my /= Math.max(1, mLen);
        p.x += mx * state.stats.speed * dt;
        p.y += my * state.stats.speed * dt;
        p.dirX = mx;
        p.dirY = my;
        if (Math.abs(mx) > 0.05) p.facing = mx > 0 ? 1 : -1;
      }

      // 波次與特殊事件生成
      const D = MCS.Data;
      const wave = D.getWaveAt(state.elapsed);
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        state.spawnTimer = wave.interval / (state.mode.spawnRateMult || 1);
        if (state.enemies.length < MAX_ENEMIES) {
          const batchCount = wave.batch + (state.mode.extraBatch || 0);
          let spawnPool = wave.pool;
          if (state.mode.hellMode) {
            if (state.elapsed < 60) spawnPool = ['mosquito', 'frog', 'spider', 'mantis'];
            else if (state.elapsed < 120) spawnPool = ['frog', 'spider', 'mantis', 'beetle'];
          }
          for (let i = 0; i < batchCount; i++) {
            const pick = spawnPool[Math.floor(Math.random() * spawnPool.length)];
            spawnEnemy(pick, false);
          }
        }
      }

      if (state.mode.hellMode && Array.isArray(D.HELL_AMBUSH_EVENTS)) {
        for (const ev of D.HELL_AMBUSH_EVENTS) {
          const key = 'hell_' + ev.time;
          if (!state.firedEvents[key] && state.elapsed >= ev.time) {
            state.firedEvents[key] = true;
            const cnt = ev.count || 1;
            for (let i = 0; i < cnt; i++) {
              spawnEnemy(ev.enemy, ev.type === 'elite');
            }
            onBossWarn(ev.title, ev.type);
          }
        }
      }

      for (const ev of D.EVENTS) {
        if (!state.firedEvents[ev.time] && state.elapsed >= ev.time) {
          state.firedEvents[ev.time] = true;
          const cnt = ev.count || 1;
          for (let i = 0; i < cnt; i++) {
            spawnEnemy(ev.enemy, ev.type === 'elite');
          }
          onBossWarn(ev.title, ev.type);
          if (ev.type === 'boss') getAudio().playBossWarn();
        }
      }

      // 定期生成可破壞暖光燈籠
      state.lanternTimer -= dt;
      if (state.lanternTimer <= 0) {
        state.lanternTimer = 11;
        const a = Math.random() * Math.PI * 2;
        const d = 260 + Math.random() * 180;
        let lanternCount = 0;
        for (let i = 0; i < state.props.length; i++) {
          if (state.props[i].kind === 'lantern') lanternCount += 1;
        }
        if (lanternCount < 10) {
          state.props.push({
            kind: 'lantern',
            x: p.x + Math.cos(a) * d,
            y: p.y + Math.sin(a) * d,
            hp: 15,
            phase: Math.random() * 6,
          });
        }
      }

      // 快照本幀場上燈籠清單，避免各招式每幀重複掃描數百顆經驗寶石
      frameLanterns.length = 0;
      for (let i = 0; i < state.props.length; i++) {
        const pr = state.props[i];
        if (pr.kind === 'lantern' && !pr.deadLantern) frameLanterns.push(pr);
      }
      frameLanternsReady = true;

      // 主動武器冷卻與施放
      for (const w of state.weapons) {
        if (w.id === 'firefly_orbit') continue;
        const def = D.WEAPON_MAP[w.id];
        if (!def) continue;
        w.timer -= dt;
        if (w.timer <= 0) {
          const st = w.evolved ? def.evolution.stats : def.stats[w.level - 1];
          w.timer = st.cd * state.stats.cooldown;
          fireWeapon(w);
        }
      }
      updateOrbitals(dt);

      // 更新聲波環／地底震鼓
      for (let i = state.rings.length - 1; i >= 0; i--) {
        const rg = state.rings[i];
        if (rg.delay > 0) {
          rg.delay -= dt;
          continue;
        }
        rg.x = p.x;
        rg.y = p.y;
        rg.r += (rg.maxR * 2.4) * dt;
        for (const e of state.enemies) {
          if (e.dead || rg.hitIds.has(e.uid)) continue;
          const dx = e.x - rg.x;
          const dy = e.y - rg.y;
          const maxR = rg.r + e.radius;
          const d2 = dx * dx + dy * dy;
          if (d2 > maxR * maxR) continue;
          const minR = rg.r - rg.thick - e.radius - 20;
          if (minR <= 0 || d2 >= minR * minR) {
            rg.hitIds.add(e.uid);
            damageEnemy(e, rg.dmg, rg.weaponId, { knock: rg.knock, slow: rg.slow });
          }
        }
        checkLanternHit(rg.x, rg.y, rg.r, rg.dmg, { hitSet: rg.hitIds, minR: Math.max(0, rg.r - rg.thick - 32) });
        if (rg.r >= rg.maxR) state.rings.splice(i, 1);
      }

      // 更新投射物（音符彈／鐵拳波／苦無／迴旋葉刃）
      for (let i = state.projectiles.length - 1; i >= 0; i--) {
        const pr = state.projectiles[i];
        if (pr.kind === 'note' || pr.kind === 'fist' || pr.kind === 'kunai') {
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          pr.life -= dt;
          for (const e of state.enemies) {
            if (e.dead || pr.hitIds.has(e.uid)) continue;
            if (distSq(pr.x, pr.y, e.x, e.y) <= (pr.r + e.radius) * (pr.r + e.radius)) {
              pr.hitIds.add(e.uid);
              damageEnemy(e, pr.dmg, pr.weaponId, { knock: pr.knock || 75, srcX: pr.x, srcY: pr.y });
              if (pr.pierce <= 0) {
                pr.life = -1;
                break;
              }
              pr.pierce -= 1;
            }
          }
          // 檢查打破燈籠
          checkLanternHit(pr.x, pr.y, pr.r, pr.dmg);
          if (pr.life <= 0) {
            if (pr.boom) {
              state.rings.push({
                weaponId: pr.weaponId,
                x: pr.x, y: pr.y, r: 10, maxR: pr.r * 2.6,
                dmg: pr.dmg * 0.55, knock: 200, slow: 0,
                color: '#ffb703', thick: 8, delay: 0, hitIds: new Set(),
              });
            }
            state.projectiles.splice(i, 1);
          }
        } else if (pr.kind === 'boomerang') {
          pr.rot += 14 * dt;
          if (!pr.returning) {
            const stepDist = pr.speed * dt;
            pr.x += pr.dirX * stepDist;
            pr.y += pr.dirY * stepDist;
            pr.traveled += stepDist;
            if (pr.traveled >= pr.dist) {
              pr.returning = true;
              pr.hitIds.clear();
            }
          } else {
            const dx = p.x - pr.x;
            const dy = p.y - pr.y;
            const d = Math.hypot(dx, dy) || 1;
            pr.x += (dx / d) * pr.speed * 1.15 * dt;
            pr.y += (dy / d) * pr.speed * 1.15 * dt;
            if (d < 26) {
              state.projectiles.splice(i, 1);
              continue;
            }
          }
          for (const e of state.enemies) {
            if (e.dead || pr.hitIds.has(e.uid)) continue;
            if (distSq(pr.x, pr.y, e.x, e.y) <= (pr.r + e.radius) * (pr.r + e.radius)) {
              pr.hitIds.add(e.uid);
              damageEnemy(e, pr.dmg, pr.weaponId, { knock: 65, srcX: pr.x, srcY: pr.y });
            }
          }
          checkLanternHit(pr.x, pr.y, pr.r, pr.dmg);
        }
      }

      // 更新鈴蟲星光落
      for (let i = state.meteors.length - 1; i >= 0; i--) {
        const m = state.meteors[i];
        m.timer -= dt;
        if (m.timer <= 0) {
          addBurstParticles(m.x, m.y, m.color, 9);
          for (const e of state.enemies) {
            if (e.dead) continue;
            if (distSq(m.x, m.y, e.x, e.y) <= (m.r + e.radius) * (m.r + e.radius)) {
              damageEnemy(e, m.dmg, m.weaponId, { knock: 120, srcX: m.x, srcY: m.y });
            }
          }
          checkLanternHit(m.x, m.y, m.r, m.dmg);
          if (m.echo) {
            state.rings.push({
              weaponId: m.weaponId,
              x: m.x, y: m.y, r: 16, maxR: m.r * 1.35,
              dmg: m.dmg * 0.5, knock: 90, slow: 0,
              color: m.color, thick: 7, delay: 0, hitIds: new Set(),
            });
          }
          state.meteors.splice(i, 1);
        }
      }

      // 更新童玩竹蟬旋風
      for (let i = state.tornadoes.length - 1; i >= 0; i--) {
        const tn = state.tornadoes[i];
        tn.x += tn.vx * dt;
        tn.y += tn.vy * dt;
        tn.life -= dt;
        tn.tickTimer -= dt;
        const doDmg = tn.tickTimer <= 0;
        if (doDmg) tn.tickTimer = 0.25;
        for (const e of state.enemies) {
          if (e.dead) continue;
          const ex = tn.x - e.x;
          const ey = tn.y - e.y;
          const maxR = tn.r + e.radius;
          const d2 = ex * ex + ey * ey;
          if (d2 <= maxR * maxR) {
            if (d2 > 64 && e.knockResist < 0.85) {
              const d = Math.sqrt(d2);
              const pull = tn.pull * (1 - e.knockResist) * dt;
              e.x += (ex / d) * pull;
              e.y += (ey / d) * pull;
            }
            if (doDmg) damageEnemy(e, tn.dmg, tn.weaponId, { knock: 0 });
          }
        }
        if (doDmg) checkLanternHit(tn.x, tn.y, tn.r, tn.dmg);
        if (tn.life <= 0) state.tornadoes.splice(i, 1);
      }

      // 更新揮砍殘影
      for (let i = state.slashes.length - 1; i >= 0; i--) {
        state.slashes[i].life -= dt;
        if (state.slashes[i].life <= 0) state.slashes.splice(i, 1);
      }

      // 更新持續地形領域（火海／冰霧）
      for (let i = state.zones.length - 1; i >= 0; i--) {
        const z = state.zones[i];
        z.life -= dt;
        z.tickTimer -= dt;
        if (z.tickTimer <= 0) {
          z.tickTimer = z.tick;
          for (const e of state.enemies) {
            if (e.dead) continue;
            if (distSq(z.x, z.y, e.x, e.y) <= (z.r + e.radius) * (z.r + e.radius)) {
              damageEnemy(e, z.dmg, z.weaponId, {
                slow: z.slow || 0,
                healOnHit: z.healOnHit || 0,
                knock: 0,
              });
            }
          }
          checkLanternHit(z.x, z.y, z.r, z.dmg);
        }
        if (z.life <= 0) state.zones.splice(i, 1);
      }

      // 更新紫電閃電鏈特效
      for (let i = state.lightnings.length - 1; i >= 0; i--) {
        state.lightnings[i].life -= dt;
        if (state.lightnings[i].life <= 0) state.lightnings.splice(i, 1);
      }

      // 更新旋風連環腿
      for (let i = state.kicks.length - 1; i >= 0; i--) {
        const k = state.kicks[i];
        k.life -= dt;
        k.rot += 15 * dt;
        k.tickTimer -= dt;
        if (k.tickTimer <= 0) {
          k.tickTimer = k.tick;
          for (const e of state.enemies) {
            if (e.dead) continue;
            if (distSq(p.x, p.y, e.x, e.y) <= (k.r + e.radius) * (k.r + e.radius)) {
              damageEnemy(e, k.dmg, k.weaponId, { knock: k.knock });
            }
          }
          checkLanternHit(p.x, p.y, k.r, k.dmg);
        }
        if (k.life <= 0) state.kicks.splice(i, 1);
      }

      // 更新 Boss / 青蛙預警圈
      for (let i = state.telegraphs.length - 1; i >= 0; i--) {
        const tg = state.telegraphs[i];
        tg.timer -= dt;
        if (tg.timer <= 0) {
          if (tg.owner && !tg.owner.dead) {
            tg.owner.x = tg.x;
            tg.owner.y = tg.y;
          }
          addBurstParticles(tg.x, tg.y, '#ff758f', 10);
          if (distSq(p.x, p.y, tg.x, tg.y) <= tg.r * tg.r) {
            hurtPlayer(tg.dmg);
          }
          state.telegraphs.splice(i, 1);
        }
      }

      // 更新敵人移動、特殊 AI 與群體分離
      for (let i = state.enemies.length - 1; i >= 0; i--) {
        const e = state.enemies[i];
        if (e.dead) {
          state.enemies.splice(i, 1);
          continue;
        }
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
        if (e.immuneToSlow) {
          e.slowTimer = 0;
        } else if (e.slowTimer > 0) {
          e.slowTimer = Math.max(0, e.slowTimer - dt);
        }

        // 10:00 無法擊敗最終 BOSS：速度越來越快，最終比玩家快一點點（1.08 倍玩家速度），不受減速影響；登場 60 秒後（11:00+）狂暴增傷、逐步破甲並縮短無敵間隔
        let sp;
        if (e.unbeatable) {
          e.enrageTime = (e.enrageTime || 0) + dt;
          const ramp = Math.min(1, e.enrageTime / 120);
          e.speed = state.stats.speed * (0.72 + ramp * 0.36); // 0.72x -> 1.08x
          sp = e.speed;
          if (e.enrageTime > 60) {
            const overtime = e.enrageTime - 60;
            const dmgMult = 1 + Math.pow(overtime / 24, 1.55) * 0.85;
            e.dmg = Math.round((e.baseDmg || e.dmg) * dmgMult);
            e.armorPierce = Math.min(1, overtime / 90);
            e.invulnOnHit = Math.max(0.22, 0.72 - (overtime / 120) * 0.5);
          }
        } else {
          sp = e.speed * (e.slowTimer > 0 ? 0.55 : 1);
        }
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        // 若普通敵人被拉開太遠在螢幕外，自動重新環繞投放於視野邊緣，保持滿畫面緊張感與效能
        if (!e.isBoss && !e.isElite && d > Math.max(viewW, viewH) * 1.15) {
          const ang = Math.random() * Math.PI * 2;
          e.x = p.x + Math.cos(ang) * (viewW * 0.53 + 42);
          e.y = p.y + Math.sin(ang) * (viewH * 0.53 + 42);
          continue;
        }
        e.x += (dx / d) * sp * dt;
        e.y += (dy / d) * sp * dt;
        if (Math.abs(dx) > 2) e.facing = dx > 0 ? 1 : -1;

        // 簡易群體分離（取樣附近敵人避免 O(n^2) 卡頓）
        if (!e.isBoss) {
          const checkStart = Math.max(0, i - 6);
          for (let j = checkStart; j < i; j++) {
            const o = state.enemies[j];
            if (!o || o.dead) continue;
            const sdx = e.x - o.x;
            const sdy = e.y - o.y;
            const minD = (e.radius + o.radius) * 0.72;
            if (Math.abs(sdx) < minD && Math.abs(sdy) < minD) {
              const sd2 = sdx * sdx + sdy * sdy;
              if (sd2 < minD * minD) {
                const sd = Math.sqrt(sd2) || 0.1;
                const push = (minD - sd) * 0.25;
                e.x += (sdx / sd) * push;
                e.y += (sdy / sd) * push;
              }
            }
          }
        }

        // 特殊敵人行為
        e.actionTimer -= dt;
        if (e.actionTimer <= 0) {
          if (e.behavior === 'hop' && d < 320) {
            e.actionTimer = 3.8;
            state.telegraphs.push({
              x: p.x, y: p.y, r: 42, dmg: e.dmg, timer: 0.75, maxTimer: 0.75, owner: e,
            });
          } else if (e.behavior === 'shooter' && d < 380) {
            e.actionTimer = 3.0;
            const bSp = 190;
            state.enemyBullets.push({
              x: e.x, y: e.y,
              vx: (dx / d) * bSp, vy: (dy / d) * bSp,
              r: 7, dmg: e.dmg, life: 2.8, color: '#e0aaff',
            });
          } else if (e.behavior === 'hornet') {
            e.actionTimer = 3.2;
            // 虎頭蜂環形針彈
            const count = 8;
            for (let k = 0; k < count; k++) {
              const a = (Math.PI * 2 * k) / count + state.elapsed;
              state.enemyBullets.push({
                x: e.x, y: e.y,
                vx: Math.cos(a) * 200, vy: Math.sin(a) * 200,
                r: 8, dmg: e.dmg, life: 3.0, color: '#fbbf24',
              });
            }
          } else if (e.behavior === 'charger') {
            e.actionTimer = 3.4;
            state.telegraphs.push({
              x: p.x, y: p.y, r: 64, dmg: e.dmg, timer: 0.85, maxTimer: 0.85, owner: e,
            });
          } else if (e.behavior === 'blade') {
            e.actionTimer = 2.6;
            const baseAng = Math.atan2(dy, dx);
            for (let k = -2; k <= 2; k++) {
              const a = baseAng + k * 0.24;
              state.enemyBullets.push({
                x: e.x, y: e.y,
                vx: Math.cos(a) * 235, vy: Math.sin(a) * 235,
                r: 8, dmg: e.dmg, life: 2.8, color: '#86efac',
              });
            }
          } else if (e.behavior === 'webber') {
            e.actionTimer = 2.8;
            const count = 10;
            for (let k = 0; k < count; k++) {
              const a = (Math.PI * 2 * k) / count + state.elapsed * 0.7;
              state.enemyBullets.push({
                x: e.x, y: e.y,
                vx: Math.cos(a) * 165, vy: Math.sin(a) * 165,
                r: 9, dmg: e.dmg, life: 3.4, color: '#c084fc',
              });
            }
          } else if (e.behavior === 'eternal') {
            e.actionTimer = 2.4;
            const count = 12;
            const gap = Math.floor(Math.random() * count);
            for (let k = 0; k < count; k++) {
              if (k === gap || k === (gap + 1) % count) continue;
              const a = (Math.PI * 2 * k) / count + state.elapsed;
              state.enemyBullets.push({
                x: e.x, y: e.y,
                vx: Math.cos(a) * 210, vy: Math.sin(a) * 210,
                r: 10, dmg: e.dmg, life: 3.5, color: '#c084fc',
                armorPierce: e.armorPierce || 0,
                invulnOnHit: e.invulnOnHit,
              });
            }
          } else if (e.behavior === 'toad') {
            e.actionTimer = 2.9;
            if (Math.random() < 0.5) {
              // 震地跳躍預警圈
              state.telegraphs.push({
                x: p.x, y: p.y, r: 90, dmg: e.dmg, timer: 0.9, maxTimer: 0.9, owner: e,
              });
            } else {
              // 噪音聲波環（有缺口可躲！）
              const count = 10;
              const gap = Math.floor(Math.random() * count);
              for (let k = 0; k < count; k++) {
                if (k === gap || k === (gap + 1) % count) continue;
                const a = (Math.PI * 2 * k) / count;
                state.enemyBullets.push({
                  x: e.x, y: e.y,
                  vx: Math.cos(a) * 185, vy: Math.sin(a) * 185,
                  r: 10, dmg: e.dmg, life: 3.6, color: '#ff6b6b',
                });
              }
            }
          } else {
            e.actionTimer = 2.0;
          }
        }

        // 碰撞玩家
        if (distSq(e.x, e.y, p.x, p.y) <= (e.radius + 14) * (e.radius + 14)) {
          hurtPlayer(e.dmg, e.unbeatable ? { armorPierce: e.armorPierce, invuln: e.invulnOnHit } : null);
        }
      }

      // 更新敵方彈幕
      for (let i = state.enemyBullets.length - 1; i >= 0; i--) {
        const b = state.enemyBullets[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;
        if (distSq(b.x, b.y, p.x, p.y) <= (b.r + 12) * (b.r + 12)) {
          hurtPlayer(b.dmg, b.armorPierce > 0 || b.invulnOnHit ? { armorPierce: b.armorPierce, invuln: b.invulnOnHit } : null);
          state.enemyBullets.splice(i, 1);
          continue;
        }
        if (b.life <= 0) state.enemyBullets.splice(i, 1);
      }

      // 更新地上道具／經驗磁吸與拾取（玩家拾取範圍可吸引經驗、金幣、補血、炸彈、磁鐵、寶箱；吃到磁鐵道具時只吸引非磁鐵道具）
      const magR2 = state.stats.magnet * state.stats.magnet;
      for (let i = state.props.length - 1; i >= 0; i--) {
        const pr = state.props[i];
        if (pr.kind === 'lantern') continue;
        const d2 = distSq(pr.x, pr.y, p.x, p.y);
        if (pr.pulled || d2 <= magR2) {
          pr.pulled = true;
          const d = Math.sqrt(d2) || 1;
          pr.x += ((p.x - pr.x) / d) * 440 * dt;
          pr.y += ((p.y - pr.y) / d) * 440 * dt;
        }
        if (d2 <= 26 * 26) {
          state.props.splice(i, 1);
          if (pr.kind === 'xp') {
            gainXp(pr.value);
          } else if (pr.kind === 'coin') {
            state.coins += pr.value;
            addFloatingText(p.x, p.y - 24, '+' + pr.value + '♪', '#ffd166', 0.95);
          } else if (pr.kind === 'heal') {
            const heal = Math.round(state.player.maxHp * 0.3);
            p.hp = Math.min(p.maxHp, p.hp + heal);
            addFloatingText(p.x, p.y - 28, '+' + heal + ' HP', '#80ed99', 1.15);
          } else if (pr.kind === 'magnet') {
            for (const x of state.props) {
              if (x.kind !== 'lantern' && x.kind !== 'magnet') x.pulled = true;
            }
            addFloatingText(p.x, p.y - 30, '共鳴吸引！', '#72efdd', 1.2);
          } else if (pr.kind === 'bomb') {
            for (const e of state.enemies) {
              if (!e.isBoss && distSq(e.x, e.y, p.x, p.y) < 420 * 420) {
                damageEnemy(e, 180, null, { knock: 200 });
              }
            }
            addFloatingText(p.x, p.y - 30, '清音大掃除！', '#ffd166', 1.3);
          } else if (pr.kind === 'chest') {
            const chestRes = openChest();
            clearInput();
            state.paused = true;
            onChest(chestRes);
          }
          if (state.paused || state.ended) break;
        }
      }

      // 更新粒子與浮字
      for (let i = state.particles.length - 1; i >= 0; i--) {
        const pt = state.particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) state.particles.splice(i, 1);
      }
      for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
        const ft = state.floatingTexts[i];
        ft.y += ft.vy * dt;
        ft.life -= dt;
        if (ft.life <= 0) state.floatingTexts.splice(i, 1);
      }

      frameLanternsReady = false;
      frameLanterns.length = 0;

      // 定期更新 HUD（約每 0.1 秒）
      hudTimer += dt;
      if (hudTimer >= 0.1) {
        hudTimer = 0;
        emitHud();
      }
    }

    function checkLanternHit(x, y, r, dmg, opts) {
      const o = opts || {};
      const maxR2 = (r + 16) * (r + 16);
      const minR2 = o.minR > 0 ? o.minR * o.minR : 0;
      const hasCone = o.ang !== undefined && o.arc !== undefined;
      const list = frameLanternsReady ? frameLanterns : state.props;
      for (let i = list.length - 1; i >= 0; i--) {
        const pr = list[i];
        if (pr.kind !== 'lantern' || pr.deadLantern) continue;
        if (o.hitSet && o.hitSet.has(pr)) continue;
        const d2 = distSq(x, y, pr.x, pr.y);
        if (d2 > maxR2 || (minR2 > 0 && d2 < minR2)) continue;
        if (hasCone) {
          const diff = wrapAngleDiff(Math.atan2(pr.y - y, pr.x - x) - o.ang);
          if (Math.abs(diff) > o.arc * 0.6) continue;
        }
        if (o.hitSet) o.hitSet.add(pr);
        pr.hp -= dmg;
        if (pr.hp <= 0) {
          pr.deadLantern = true;
          const propIdx = state.props.indexOf(pr);
          if (propIdx !== -1) state.props.splice(propIdx, 1);
          addBurstParticles(pr.x, pr.y, '#ffd166', 8);
          const roll = Math.random();
          if (roll < 0.4) {
            state.props.push({ kind: 'heal', x: pr.x, y: pr.y, phase: 0 });
          } else if (roll < 0.65) {
            state.props.push({ kind: 'coin', x: pr.x, y: pr.y, value: 8, phase: 0 });
          } else if (roll < 0.85) {
            state.props.push({ kind: 'magnet', x: pr.x, y: pr.y, phase: 0 });
          } else {
            state.props.push({ kind: 'bomb', x: pr.x, y: pr.y, phase: 0 });
          }
        }
      }
    }

    function emitHud() {
      if (!state) return;
      if (!state.activeBoss || state.activeBoss.dead) {
        state.activeBoss = pickNextActiveBoss();
      }
      const wave = MCS.Data.getWaveAt(state.elapsed);
      onHud({
        elapsed: state.elapsed,
        level: state.level,
        xp: state.xp,
        xpNext: state.xpNext,
        hp: state.player.hp,
        maxHp: state.player.maxHp,
        kills: state.kills,
        coins: state.coins,
        waveLabel: wave.label,
        weapons: state.weapons,
        passives: state.passives,
        boss: state.activeBoss && !state.activeBoss.dead
          ? {
              name: state.activeBoss.name,
              hp: state.activeBoss.hp,
              maxHp: state.activeBoss.maxHp,
              unbeatable: Boolean(state.activeBoss.unbeatable),
              totalDamage: Math.round(state.finalBossDamage || 0),
              speedPct: state.stats.speed > 0 ? Math.round((state.activeBoss.speed / state.stats.speed) * 100) : 0,
            }
          : null,
        finalBossDamage: Math.round(state.finalBossDamage || 0),
        modeId: state.modeId,
        endless: Boolean(state.mode.endless),
      });
    }

    function getBossIndicators() {
      if (!state) return [];
      const ox = viewW / 2 - state.player.x;
      const oy = viewH / 2 - state.player.y;
      const cx = viewW / 2;
      const cy = viewH / 2;
      const padX = 46;
      const padTop = 118;
      const padBottom = 76;
      const minX = padX;
      const maxX = Math.max(padX, viewW - padX);
      const minY = padTop;
      const maxY = Math.max(padTop, viewH - padBottom);
      const halfW = Math.max(1, (maxX - minX) / 2);
      const halfH = Math.max(1, (maxY - minY) / 2);
      const boxCx = (minX + maxX) / 2;
      const boxCy = (minY + maxY) / 2;

      const list = [];
      for (const e of state.enemies) {
        if (!e.isBoss || e.dead) continue;
        const sx = e.x + ox;
        const sy = e.y + oy;
        const dx = e.x - state.player.x;
        const dy = e.y - state.player.y;
        const dist = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const offscreen = sx < 24 || sx > viewW - 24 || sy < 72 || sy > viewH - 24;
        let ix = sx;
        let iy = sy - e.radius * 1.75 - 20;

        if (offscreen) {
          const rdx = sx - boxCx;
          const rdy = sy - boxCy;
          const tx = Math.abs(rdx) > 0.001 ? halfW / Math.abs(rdx) : Infinity;
          const ty = Math.abs(rdy) > 0.001 ? halfH / Math.abs(rdy) : Infinity;
          const scale = Math.min(tx, ty, 1);
          ix = clamp(boxCx + rdx * scale, minX, maxX);
          iy = clamp(boxCy + rdy * scale, minY, maxY);
        }

        list.push({
          uid: e.uid,
          id: e.id,
          name: e.name,
          unbeatable: Boolean(e.unbeatable),
          offscreen,
          x: ix,
          y: iy,
          angle,
          distMeters: Math.max(1, Math.round(dist / 10)),
        });
      }
      return list;
    }

    function render() {
      if (!ctx || !canvas) return;
      const SP = MCS.Sprites;
      const t = state ? state.elapsed : performance.now() / 1000;
      const camX = state ? state.player.x : Math.sin(t * 0.25) * 60;
      const camY = state ? state.player.y : Math.cos(t * 0.2) * 40;

      ctx.save();
      if (state && state.screenShake > 0) {
        const mag = state.screenShake * 18;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      SP.drawBackground(ctx, camX, camY, viewW, viewH, t);

      if (!state) {
        ctx.restore();
        return;
      }

      const ox = viewW / 2 - camX;
      const oy = viewH / 2 - camY;

      // 預警圈
      for (const tg of state.telegraphs) {
        const prog = 1 - tg.timer / tg.maxTimer;
        ctx.save();
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
        ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(tg.x + ox, tg.y + oy, tg.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
        ctx.beginPath();
        ctx.arc(tg.x + ox, tg.y + oy, tg.r * prog, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const px = state.player.x + ox;
      const py = state.player.y + oy;

      // 持續地形領域（麻辣火海／紅豆冰霧，繪於腳下層；上限同屏 8 塊並限制貼圖伸縮尺寸，防止滿地覆繪卡頓）
      const zoneStart = Math.max(0, state.zones.length - 8);
      for (let zi = zoneStart; zi < state.zones.length; zi++) {
        const z = state.zones[zi];
        const sx = z.x + ox;
        const sy = z.y + oy;
        const pad = z.r + 24;
        if (sx < -pad || sx > viewW + pad || sy < -pad || sy > viewH + pad) continue;
        const alpha = clamp(z.life / z.maxLife, 0.2, 0.85);
        const pulse = 1 + Math.sin(t * 5.5 + z.x * 0.02) * 0.04;
        const vfxSize = Math.min(200, z.r * 1.9 * pulse);
        if (z.r * 1.9 > 200) {
          ctx.globalAlpha = alpha * 0.35;
          ctx.strokeStyle = z.color;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(sx, sy, z.r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        const drawn = SP.drawVfxSprite && SP.drawVfxSprite(
          ctx,
          z.kind === 'fire' ? 'fire_zone' : 'frost_zone',
          sx,
          sy,
          vfxSize,
          vfxSize,
          { rot: t * (z.kind === 'fire' ? 1.2 : -0.95), alpha: alpha * 0.65, evolved: z.evolved }
        );
        if (!drawn) {
          ctx.save();
          ctx.globalAlpha = alpha * 0.45;
          ctx.fillStyle = z.kind === 'fire' ? '#ff6b35' : '#72efdd';
          ctx.beginPath();
          ctx.arc(sx, sy, z.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = alpha * 0.78;
          ctx.strokeStyle = z.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(sx, sy, z.r * (0.92 + Math.sin(t * 7) * 0.05), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 聲波環／地裂大鼓衝擊波（位於腳下，不遮住玩家；半徑大於 135 時改以雙層高亮度衝擊波環繪製，避免 600px 貼圖重採樣造成 Paint 延遲）
      const ringStart = Math.max(0, state.rings.length - 6);
      for (let ri = ringStart; ri < state.rings.length; ri++) {
        const rg = state.rings[ri];
        if (rg.delay > 0) continue;
        const rx = rg.x + ox;
        const ry = rg.y + oy;
        const pad = rg.r + 24;
        if (rx < -pad || rx > viewW + pad || ry < -pad || ry > viewH + pad) continue;
        const alpha = clamp(1 - rg.r / rg.maxR, 0.12, 0.9);
        const vfxKey = rg.weaponId === 'earth_drum' ? 'earth_quake' : 'sonic_wave';
        const useSprite = rg.r <= 135 && SP.drawVfxSprite;
        const drawn = useSprite && SP.drawVfxSprite(
          ctx,
          vfxKey,
          rx,
          ry,
          rg.r * 2.05,
          rg.r * 2.05,
          { rot: rg.weaponId === 'earth_drum' ? rg.r * 0.004 : -rg.r * 0.01, alpha: alpha * 0.68, evolved: rg.evolved }
        );
        if (!drawn) {
          ctx.globalAlpha = alpha * 0.72;
          ctx.strokeStyle = rg.evolved ? '#fde047' : rg.color;
          ctx.lineWidth = Math.max(3, rg.thick * 0.75);
          ctx.beginPath();
          ctx.arc(rx, ry, rg.r, 0, Math.PI * 2);
          ctx.stroke();
          if (rg.evolved || rg.thick >= 10) {
            ctx.globalAlpha = alpha * 0.38;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(rx, ry, Math.max(4, rg.r - 6), 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
      }

      // 旋風連環腿氣勁（繪於玩家腳底，上限同時繪製 3 層並限制貼圖尺寸）
      const kickStart = Math.max(0, state.kicks.length - 3);
      for (let ki = kickStart; ki < state.kicks.length; ki++) {
        const k = state.kicks[ki];
        const alpha = clamp(k.life / k.maxLife, 0.15, 0.88);
        const kSize = Math.min(210, k.r * 2.0);
        const drawn = SP.drawVfxSprite && SP.drawVfxSprite(
          ctx,
          'whirlwind_arc',
          px,
          py,
          kSize,
          kSize,
          { rot: k.rot, alpha: alpha * 0.62, evolved: k.evolved }
        );
        if (!drawn) {
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(k.rot);
          ctx.globalAlpha = alpha * 0.72;
          ctx.strokeStyle = k.color;
          ctx.lineWidth = 8;
          ctx.lineCap = 'round';
          for (let a = 0; a < 3; a++) {
            ctx.beginPath();
            ctx.arc(0, 0, k.r * 0.9, a * 2.1, a * 2.1 + 1.35);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 竹蟬旋風（同屏上限 6 道並進行螢幕裁切）
      const tornStart = Math.max(0, state.tornadoes.length - 6);
      for (let ti = tornStart; ti < state.tornadoes.length; ti++) {
        const tn = state.tornadoes[ti];
        const tx = tn.x + ox;
        const ty = tn.y + oy;
        const pad = tn.r + 24;
        if (tx < -pad || tx > viewW + pad || ty < -pad || ty > viewH + pad) continue;
        const alpha = clamp(tn.life / 1.2, 0.3, 0.9);
        const tnSize = Math.min(190, tn.r * 2.0);
        const drawn = SP.drawVfxSprite && SP.drawVfxSprite(
          ctx,
          'cyclone_tornado',
          tx,
          ty,
          tnSize,
          tnSize,
          { rot: t * 9.5, alpha: alpha * 0.74, evolved: tn.evolved }
        );
        if (!drawn) {
          ctx.save();
          ctx.translate(tx, ty);
          ctx.rotate(t * 11);
          ctx.strokeStyle = tn.color;
          ctx.lineWidth = 4;
          for (let k = 0; k < 3; k++) {
            ctx.beginPath();
            ctx.arc(0, 0, tn.r * (0.45 + k * 0.25), k * 1.4, k * 1.4 + Math.PI * 1.3);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 地上道具與寶石（清楚顯示於地面特效之上）
      for (const pr of state.props) {
        const sx = pr.x + ox;
        const sy = pr.y + oy;
        if (sx < -60 || sx > viewW + 60 || sy < -60 || sy > viewH + 60) continue;
        SP.drawProp(ctx, pr, sx, sy, t);
      }

      // 敵人（統一放大 20%）
      for (const e of state.enemies) {
        const sx = e.x + ox;
        const sy = e.y + oy;
        if (sx < -104 || sx > viewW + 104 || sy < -104 || sy > viewH + 104) continue;
        const sc = (e.isBoss ? 1.45 : e.isElite ? 1.3 : 1.0) * 1.2;
        SP.drawEnemy(ctx, e.id, sx, sy, sc, t, {
          flip: e.facing < 0,
          hitFlash: e.hitFlash > 0,
          isElite: e.isElite,
          slowed: e.slowTimer > 0,
          phase: e.phase,
        });
      }

      // 螢火音符環
      const orbW = state.weapons.find((w) => w.id === 'firefly_orbit');
      if (orbW) {
        const def = MCS.Data.WEAPON_MAP.firefly_orbit;
        const st = orbW.evolved ? def.evolution.stats : def.stats[orbW.level - 1];
        const rad = st.radius * state.stats.area;
        ctx.save();
        ctx.strokeStyle = orbW.evolved ? 'rgba(254, 240, 138, 0.28)' : 'rgba(255, 224, 102, 0.16)';
        ctx.lineWidth = orbW.evolved ? 2.5 : 1.5;
        ctx.setLineDash([8, 10]);
        ctx.beginPath();
        ctx.arc(state.player.x + ox, state.player.y + oy, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        for (let i = 0; i < st.count; i++) {
          const a = state.player.orbitAngle + (Math.PI * 2 * i) / st.count;
          const sx = state.player.x + Math.cos(a) * rad + ox;
          const sy = state.player.y + Math.sin(a) * rad + oy;
          const orbSz = st.orbSize * (orbW.evolved ? 3.2 : 2.6);
          const drawn = SP.drawVfxSprite && SP.drawVfxSprite(
            ctx,
            orbW.evolved ? 'firefly_orb_evo' : 'firefly_orb',
            sx,
            sy,
            orbSz,
            orbSz,
            { rot: Math.sin(t * 6 + i) * 0.18, evolved: orbW.evolved }
          );
          if (!drawn) {
            ctx.fillStyle = orbW.evolved ? 'rgba(255, 243, 160, 0.45)' : 'rgba(255, 224, 102, 0.35)';
            ctx.beginPath();
            ctx.arc(sx, sy, st.orbSize * 1.45, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = orbW.evolved ? '#fff3a0' : '#ffe066';
            ctx.strokeStyle = '#173b2e';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(sx, sy, st.orbSize * 0.72, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      }

      // 揮砍月牙（位於主角圖層之下）
      for (const sl of state.slashes) {
        const alpha = clamp(sl.life / sl.maxLife, 0, 1);
        const expand = 1 + (1 - alpha) * 0.2;
        const slashW = sl.range * 1.35 * expand;
        const slashH = sl.range * 1.55 * expand;
        const cxSlash = sl.x + ox + Math.cos(sl.ang) * sl.range * 0.48;
        const cySlash = sl.y + oy + Math.sin(sl.ang) * sl.range * 0.48;
        const drawn = SP.drawVfxSprite && SP.drawVfxSprite(
          ctx,
          'slash_crescent',
          cxSlash,
          cySlash,
          slashW * 0.72,
          slashH,
          { rot: sl.ang, alpha: alpha * 0.85, evolved: sl.evolved }
        );
        if (!drawn) {
          ctx.save();
          ctx.translate(sl.x + ox, sl.y + oy);
          ctx.rotate(sl.ang);
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = sl.color;
          ctx.lineWidth = 14 * alpha + 4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 0, sl.range * 0.85, -sl.arc * 0.45, sl.arc * 0.45);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 紫電閃電鏈（位於主角圖層之下）
      for (const lt of state.lightnings) {
        if (!lt.points || lt.points.length < 2) continue;
        const alpha = clamp(lt.life / lt.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = lt.evolved ? 'rgba(253, 224, 71, 0.45)' : 'rgba(199, 125, 255, 0.42)';
        ctx.lineWidth = (lt.evolved ? 14 : 11) * alpha + 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(lt.points[0].x + ox, lt.points[0].y + oy);
        for (let i = 1; i < lt.points.length; i++) {
          const prev = lt.points[i - 1];
          const curr = lt.points[i];
          const mx = (prev.x + curr.x) / 2 + (Math.random() - 0.5) * 20;
          const my = (prev.y + curr.y) / 2 + (Math.random() - 0.5) * 20;
          ctx.lineTo(mx + ox, my + oy);
          ctx.lineTo(curr.x + ox, curr.y + oy);
        }
        ctx.stroke();
        ctx.strokeStyle = lt.color;
        ctx.lineWidth = 5 * alpha + 1.5;
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2 * alpha;
        ctx.stroke();
        ctx.restore();

        if (SP.drawVfxSprite) {
          const burstSz = (lt.evolved ? 54 : 42) * (0.65 + alpha * 0.45);
          for (let i = 1; i < lt.points.length; i++) {
            SP.drawVfxSprite(ctx, 'lightning_burst', lt.points[i].x + ox, lt.points[i].y + oy, burstSz, burstSz, {
              rot: t * 4 + i,
              alpha: alpha * 0.9,
              evolved: lt.evolved,
            });
          }
        }
      }

      // 我方投射物（位於主角圖層之下，並排除螢幕外物件）
      for (const pr of state.projectiles) {
        const sx = pr.x + ox;
        const sy = pr.y + oy;
        if (sx < -64 || sx > viewW + 64 || sy < -64 || sy > viewH + 64) continue;
        if (pr.kind === 'note') {
          const ang = pr.ang !== undefined ? pr.ang : Math.atan2(pr.vy || 0, pr.vx || 1);
          const sz = pr.r * 3.8;
          if (!SP.drawVfxSprite || !SP.drawVfxSprite(ctx, 'note_projectile', sx, sy, sz * 1.25, sz, { rot: ang, alpha: 0.92, evolved: pr.evolved })) {
            ctx.save();
            ctx.translate(sx, sy);
            ctx.fillStyle = pr.color;
            ctx.strokeStyle = '#173b2e';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, pr.r * 0.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#173b2e';
            ctx.font = 'bold 13px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('♪', 0, 0.5);
            ctx.restore();
          }
        } else if (pr.kind === 'fist') {
          const ang = pr.ang || 0;
          const sz = pr.r * 3.5;
          if (!SP.drawVfxSprite || !SP.drawVfxSprite(ctx, 'fist_blast', sx, sy, sz * 1.35, sz, { rot: ang, alpha: 0.92, evolved: pr.evolved })) {
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(ang);
            ctx.fillStyle = pr.color;
            ctx.strokeStyle = '#173b2e';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(0, 0, pr.r * 0.82, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fff3a0';
            ctx.font = 'bold ' + Math.round(pr.r * 0.95) + 'px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('👊', 0, 1);
            ctx.restore();
          }
        } else if (pr.kind === 'kunai') {
          const ang = pr.ang || 0;
          const sz = pr.r * 3.6;
          if (!SP.drawVfxSprite || !SP.drawVfxSprite(ctx, 'kunai_streak', sx, sy, sz * 1.35, sz, { rot: ang, alpha: 0.92, evolved: pr.evolved })) {
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(ang);
            ctx.fillStyle = pr.color;
            ctx.strokeStyle = '#173b2e';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(pr.r * 1.25, 0);
            ctx.lineTo(-pr.r * 0.7, -pr.r * 0.42);
            ctx.lineTo(-pr.r * 0.35, 0);
            ctx.lineTo(-pr.r * 0.7, pr.r * 0.42);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        } else {
          const sz = pr.r * 2.7;
          if (!SP.drawVfxSprite || !SP.drawVfxSprite(ctx, 'leaf_blade', sx, sy, sz, sz, { rot: pr.rot, alpha: 0.92, evolved: pr.evolved })) {
            ctx.save();
            ctx.translate(sx, sy);
            ctx.rotate(pr.rot);
            ctx.fillStyle = pr.color;
            ctx.strokeStyle = '#173b2e';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(0, 0, pr.r, pr.r * 0.45, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // 玩家主角聚光背光圈＋角色本體＋頭頂血條（使用離屏預烘烤光暈，零即時漸層建立）
      const heroGlow = SP.getGlowSprite && SP.getGlowSprite('hero');
      if (heroGlow) {
        ctx.drawImage(heroGlow, px - 34, py - 34, 68, 68);
      } else {
        ctx.save();
        const heroHalo = ctx.createRadialGradient(px, py, 4, px, py, 34);
        heroHalo.addColorStop(0, 'rgba(255, 252, 224, 0.55)');
        heroHalo.addColorStop(0.6, 'rgba(134, 239, 172, 0.22)');
        heroHalo.addColorStop(1, 'rgba(134, 239, 172, 0)');
        ctx.fillStyle = heroHalo;
        ctx.beginPath();
        ctx.arc(px, py, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      SP.drawInsect(ctx, state.insectId, px, py, 1.18, t, {
        flip: state.player.facing < 0,
        hitFlash: state.player.hitFlash > 0,
      });
      const bw = 46;
      const hpRatio = clamp(state.player.hp / state.player.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(23, 59, 46, 0.85)';
      ctx.fillRect(px - bw / 2, py + 25, bw, 7);
      ctx.fillStyle = hpRatio > 0.35 ? '#63d471' : '#ff6b6b';
      ctx.fillRect(px - bw / 2 + 1, py + 26, (bw - 2) * hpRatio, 5);

      // 鈴蟲星光落提示與隕星光柱（保留天降層次）
      for (const m of state.meteors) {
        const prog = 1 - m.timer / m.maxTimer;
        ctx.save();
        ctx.strokeStyle = m.evolved ? '#fde047' : m.color;
        ctx.fillStyle = m.evolved ? 'rgba(253, 224, 71, 0.16)' : 'rgba(255, 198, 255, 0.14)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(m.x + ox, m.y + oy, m.r * (0.4 + prog * 0.6), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        const starX = m.x + ox + (1 - prog) * 45;
        const starY = m.y + oy - (1 - prog) * 260;
        const starSize = 68 + prog * 44;
        const drawn = SP.drawVfxSprite && SP.drawVfxSprite(
          ctx,
          'meteor_star',
          starX,
          starY,
          starSize,
          starSize,
          { rot: -0.35 + prog * 0.4, alpha: 0.92, evolved: m.evolved }
        );
        if (!drawn) {
          ctx.save();
          ctx.fillStyle = m.color;
          ctx.beginPath();
          ctx.arc(m.x + ox, starY, 12 + prog * 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // 敵方彈幕
      for (const b of state.enemyBullets) {
        ctx.fillStyle = b.color;
        ctx.strokeStyle = '#173b2e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.x + ox, b.y + oy, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // 粒子（快速方點繪製，避免 140 次 arc 路徑耗時）
      for (const pt of state.particles) {
        ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x + ox - pt.r, pt.y + oy - pt.r, pt.r * 2, pt.r * 2);
      }
      ctx.globalAlpha = 1;

      // 傷害浮字（分大小字型避免每幀重設 ctx.font，一般傷字用陰影代替耗時的 strokeText）
      if (state.floatingTexts.length > 0) {
        const FONT_SM = '900 14px "Microsoft JhengHei", sans-serif';
        const FONT_LG = '900 19px "Microsoft JhengHei", sans-serif';
        let curFont = '';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const ft of state.floatingTexts) {
          const isLarge = ft.scale > 1.1;
          const nextFont = isLarge ? FONT_LG : FONT_SM;
          if (curFont !== nextFont) {
            ctx.font = nextFont;
            curFont = nextFont;
          }
          const alpha = clamp(ft.life / ft.maxLife, 0, 1);
          const fx = ft.x + ox;
          const fy = ft.y + oy;
          ctx.globalAlpha = alpha;
          if (isLarge) {
            ctx.strokeStyle = '#173b2e';
            ctx.lineWidth = 3.5;
            ctx.strokeText(ft.text, fx, fy);
          } else {
            ctx.fillStyle = '#173b2e';
            ctx.fillText(ft.text, fx + 1.5, fy + 1.5);
          }
          ctx.fillStyle = ft.color;
          ctx.fillText(ft.text, fx, fy);
        }
        ctx.globalAlpha = 1;
      }

      // BOSS 所在方向提示（螢幕邊緣指向箭頭與距離，場內顯示頭頂標記）
      const bossInds = getBossIndicators();
      for (const ind of bossInds) {
        ctx.save();
        if (ind.offscreen) {
          const pulse = 1 + Math.sin(t * 7) * 0.1;
          const mainColor = ind.unbeatable ? '#6d28d9' : '#dc2626';
          const rimColor = ind.unbeatable ? '#fde047' : '#ffd166';

          // 外圈光暈
          ctx.translate(ind.x, ind.y);
          ctx.fillStyle = ind.unbeatable ? 'rgba(192, 132, 252, 0.35)' : 'rgba(239, 68, 68, 0.32)';
          ctx.beginPath();
          ctx.arc(0, 0, 26 * pulse, 0, Math.PI * 2);
          ctx.fill();

          // 旋轉箭頭指向 BOSS
          ctx.save();
          ctx.rotate(ind.angle);
          ctx.fillStyle = rimColor;
          ctx.strokeStyle = '#173b2e';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(31, 0);
          ctx.lineTo(14, -11);
          ctx.lineTo(14, 11);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();

          // 中央圓形徽章
          ctx.fillStyle = mainColor;
          ctx.strokeStyle = rimColor;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, 17, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#fffef8';
          ctx.font = '900 15px "Microsoft JhengHei", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(ind.unbeatable ? '⚡' : '👑', 0, 0.5);

          // 距離文字（自動靠內偏移避免切邊）
          const label = (ind.unbeatable ? '最終 ' : 'BOSS ') + ind.distMeters + 'm';
          const lx = ind.x > viewW - 88 ? -20 : ind.x < 88 ? 20 : 0;
          const ly = ind.y > viewH - 96 ? -30 : 30;
          ctx.font = '900 12px "Microsoft JhengHei", sans-serif';
          ctx.strokeStyle = '#173b2e';
          ctx.lineWidth = 3.5;
          ctx.strokeText(label, lx, ly);
          ctx.fillStyle = rimColor;
          ctx.fillText(label, lx, ly);
        } else {
          // 場內 BOSS 頭頂浮動標記
          const bob = Math.sin(t * 6) * 4;
          const label = ind.unbeatable ? '▼ 最終 BOSS' : '▼ BOSS';
          ctx.font = '900 12px "Microsoft JhengHei", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.strokeStyle = '#173b2e';
          ctx.lineWidth = 3.5;
          ctx.strokeText(label, ind.x, ind.y + bob);
          ctx.fillStyle = ind.unbeatable ? '#fde047' : '#ff6b6b';
          ctx.fillText(label, ind.x, ind.y + bob);
        }
        ctx.restore();
      }

      // 動態觸控虛擬搖桿
      if (joy.active) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 254, 248, 0.65)';
        ctx.fillStyle = 'rgba(23, 59, 46, 0.25)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(joy.originX, joy.originY, joy.maxR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 209, 102, 0.85)';
        ctx.beginPath();
        ctx.arc(
          joy.originX + joy.dx * joy.maxR,
          joy.originY + joy.dy * joy.maxR,
          22, 0, Math.PI * 2
        );
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }

    function loop(ts) {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;

      try {
        if (state && state.paused) {
          if (!pauseRendered) {
            render();
            pauseRendered = true;
          }
        } else if (!state) {
          if (ts - lastIdleRenderTs >= 140) {
            lastIdleRenderTs = ts;
            render();
          }
        } else {
          pauseRendered = false;
          step(dt);
          render();
        }
      } catch (err) {
        if (typeof console !== 'undefined' && console.error) {
          console.error('[MCS.Engine] loop error:', err);
        }
      }

      if (typeof root.requestAnimationFrame === 'function') {
        rafId = root.requestAnimationFrame(loop);
      }
    }

    function resize() {
      if (!canvas) return;
      const dpr = Math.min(1.25, root.devicePixelRatio || 1);
      viewW = root.innerWidth || 960;
      viewH = root.innerHeight || 600;
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      canvas.style.width = viewW + 'px';
      canvas.style.height = viewH + 'px';
      pauseRendered = false;
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'low';
      }
    }

    function bindInput() {
      if (!canvas || typeof root.addEventListener !== 'function') return;
      root.addEventListener('keydown', (e) => {
        keys[e.code] = true;
      });
      root.addEventListener('keyup', (e) => {
        keys[e.code] = false;
      });
      root.addEventListener('blur', () => {
        for (const k of Object.keys(keys)) keys[k] = false;
        joy.active = false;
      });

      canvas.addEventListener('pointerdown', (e) => {
        if (!state || state.paused || state.ended) return;
        joy.active = true;
        joy.pointerId = e.pointerId;
        joy.originX = e.clientX;
        joy.originY = e.clientY;
        joy.dx = 0;
        joy.dy = 0;
        if (canvas.setPointerCapture) {
          try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        }
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!joy.active || e.pointerId !== joy.pointerId) return;
        const rx = e.clientX - joy.originX;
        const ry = e.clientY - joy.originY;
        const d = Math.hypot(rx, ry);
        const clamped = Math.min(joy.maxR, d);
        if (d > 0.1) {
          joy.dx = (rx / d) * (clamped / joy.maxR);
          joy.dy = (ry / d) * (clamped / joy.maxR);
        }
      });
      const endJoy = (e) => {
        if (e.pointerId === joy.pointerId) {
          joy.active = false;
          joy.pointerId = null;
          joy.dx = 0;
          joy.dy = 0;
        }
      };
      canvas.addEventListener('pointerup', endJoy);
      canvas.addEventListener('pointercancel', endJoy);
    }

    function startLoop() {
      resize();
      if (rafId === null && typeof root.requestAnimationFrame === 'function') {
        rafId = root.requestAnimationFrame(loop);
      }
    }

    return {
      startRun,
      continueEndless,
      pause,
      resume,
      stop,
      step,
      render,
      resize,
      bindInput,
      startLoop,
      applyChoice,
      rerollChoices,
      generateLevelUpChoices,
      getEvolvableWeapons,
      openChest,
      buildSummary,
      finishRunEarly,
      spawnEnemy,
      gainXp,
      getBossIndicators,
      getState: () => state,
      setKey: (code, val) => { keys[code] = val; },
    };
  }

  MCS.Engine = { createEngine };
})(typeof window !== 'undefined' ? window : globalThis);
