/* global window, document */
(function (root) {
  'use strict';

  const MCS = (root.MCS = root.MCS || {});

  function $(id) {
    return document.getElementById(id);
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function createUI(engine) {
    let previewInsectId = MCS.Storage.get().selectedInsect;
    let bugdexSelectedId = previewInsectId;
    let bugdexFilter = 'all';
    let quizIndex = 0;
    let quizFeedback = null;
    let bellTempC = 25;
    let recipesReturnToPause = false;
    let lbPeriod = 'today';
    let lbReqId = 0;
    let waveBuf = new Uint8Array(128);
    let menuAnimId = null;
    let bossBannerTimer = null;
    let lastLevelChoices = null;

    function showToast(msg) {
      const el = $('toast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(el._timer);
      el._timer = setTimeout(() => el.classList.remove('show'), 2200);
    }

    function hideAllModals() {
      const ids = [
        'scr-levelup', 'scr-chest', 'scr-bugdex', 'scr-upgrades',
        'scr-gacha', 'scr-achievements', 'scr-pause', 'scr-result', 'scr-login', 'scr-recipes', 'scr-leaderboard',
      ];
      for (const id of ids) {
        const el = $(id);
        if (el) el.classList.add('hidden');
      }
      const banner = $('boss-banner');
      if (banner) banner.classList.add('hidden');
      clearTimeout(bossBannerTimer);
      lastLevelChoices = null;
    }

    function showScreen(mode) {
      // mode: 'menu' | 'play'
      hideAllModals();
      if (mode === 'menu') {
        $('scr-menu').classList.remove('hidden');
        $('hud').classList.add('hidden');
        refreshMenu();
      } else {
        $('scr-menu').classList.add('hidden');
        $('hud').classList.remove('hidden');
      }
    }

    function refreshAccountBar() {
      const barLabel = $('account-label');
      const syncEl = $('sync-status');
      const loginBtn = $('btn-open-login');
      const syncBtn = $('btn-sync-now');
      const logoutBtn = $('btn-logout');
      if (!barLabel || !syncEl || !loginBtn || !logoutBtn || !MCS.Auth) return;

      const status = MCS.Auth.getStatus();
      if (status.authenticated && status.user) {
        const displayName = status.user.displayName || status.user.account;
        barLabel.textContent = '🎓 ' + displayName + '（' + status.user.account + '）';
        loginBtn.classList.add('hidden');
        logoutBtn.classList.remove('hidden');
        if (syncBtn) {
          if (status.mode === 'gas' || status.mode === 'server') {
            syncBtn.classList.remove('hidden');
          } else {
            syncBtn.classList.add('hidden');
          }
        }
      } else {
        barLabel.textContent = '👤 訪客模式';
        loginBtn.classList.remove('hidden');
        logoutBtn.classList.add('hidden');
        if (syncBtn) syncBtn.classList.add('hidden');
      }

      if (status.syncState === 'saving') {
        syncEl.textContent = '☁️ 同步中…';
        syncEl.className = 'sync-pill saving';
      } else if (status.syncState === 'saved') {
        syncEl.textContent = '☁️ 已自動存檔';
        syncEl.className = 'sync-pill saved';
      } else if (status.syncState === 'error') {
        syncEl.textContent = '⚠️ 雲端暫時離線';
        syncEl.className = 'sync-pill error';
      } else if (status.authenticated && status.user) {
        syncEl.textContent = '💾 已自動存檔（' + status.user.account + '）';
        syncEl.className = 'sync-pill saved';
      } else {
        syncEl.textContent = '💾 僅本機暫存';
        syncEl.className = 'sync-pill local';
      }
    }

    function refreshMenu() {
      refreshAccountBar();
      const st = MCS.Storage.get();
      const D = MCS.Data;
      const ins = D.INSECT_MAP[st.selectedInsect] || D.INSECTS[0];
      previewInsectId = ins.id;

      $('menu-coins').textContent = st.coins;
      $('menu-partner-name').textContent = ins.name + '・' + ins.species;
      $('menu-partner-role').textContent = ins.order + '｜' + ins.role;
      $('menu-partner-trait').textContent = ins.traitText;
      if ($('menu-partner-tip')) {
        $('menu-partner-tip').textContent = '💡 小知識：' + ins.funFact;
      }
      $('menu-unlocked-count').textContent = st.unlockedInsects.length + '/' + D.INSECTS.length;
      $('menu-listen-count').textContent = st.listenedInsects.length + '/' + D.INSECTS.length;
      if ($('menu-recipe-count')) {
        const discCount = Array.isArray(st.discoveredEvolutions) ? st.discoveredEvolutions.length : 0;
        $('menu-recipe-count').textContent = discCount + '/' + D.WEAPONS.length;
      }
      $('menu-best-time').textContent = formatTime(st.bestTime);
      $('menu-best-kills').textContent = st.bestKills;
      $('menu-clears').textContent = st.clears;

      const claimable = MCS.Storage.getClaimableAchievements().length;
      const badge = $('ach-badge');
      if (claimable > 0) {
        badge.textContent = claimable;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }

      // 屬性條
      const bars = $('menu-partner-bars');
      const labels = [
        ['威力', ins.previewBars.power],
        ['速度', ins.previewBars.speed],
        ['範圍', ins.previewBars.range],
        ['防禦', ins.previewBars.defense],
      ];
      bars.innerHTML = labels
        .map(
          ([lb, val]) =>
            '<div class="stat-bar"><span>' + lb + '</span><div class="bar-track"><i style="width:' +
            val * 20 + '%"></i></div></div>'
        )
        .join('');

      // 遊戲模式按鈕
      const modeRow = $('menu-mode-row');
      modeRow.innerHTML = D.GAME_MODES.map(
        (m) =>
          '<button type="button" class="mode-pill ' +
          (st.selectedMode === m.id ? 'active' : '') +
          '" data-mode="' + m.id + '"><b>' + escapeHtml(m.name) + '</b><small>' + escapeHtml(m.desc) + '</small></button>'
      ).join('');
      modeRow.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          MCS.Storage.selectMode(btn.dataset.mode);
          refreshMenu();
        });
      });

      updateSoundButtons();
    }

    function updateSoundButtons() {
      const s = MCS.Storage.get().settings;
      const iconText = s.bgm ? '🎵 音樂開' : '🔇 音樂關';
      const sfxText = s.sfx ? '🔊 音效開' : '🔈 音效關';
      if ($('btn-toggle-bgm')) $('btn-toggle-bgm').textContent = iconText;
      if ($('btn-toggle-sfx')) $('btn-toggle-sfx').textContent = sfxText;
      if ($('btn-hud-mute')) $('btn-hud-mute').textContent = s.bgm || s.sfx ? '🔊' : '🔇';
      if ($('btn-pause-bgm')) $('btn-pause-bgm').textContent = iconText;
      if ($('btn-pause-sfx')) $('btn-pause-sfx').textContent = sfxText;
    }

    function drawPreviewLoops() {
      const t = performance.now() / 1000;

      // 主選單夥伴動態預覽
      const menuCanvas = $('menu-partner-canvas');
      if (menuCanvas && !$('scr-menu').classList.contains('hidden')) {
        const ctx = menuCanvas.getContext('2d');
        ctx.clearRect(0, 0, menuCanvas.width, menuCanvas.height);
        // 暖光圓環
        const g = ctx.createRadialGradient(
          menuCanvas.width / 2, menuCanvas.height / 2 + 4, 8,
          menuCanvas.width / 2, menuCanvas.height / 2 + 4, 80
        );
        g.addColorStop(0, 'rgba(255, 226, 122, 0.35)');
        g.addColorStop(1, 'rgba(255, 226, 122, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, menuCanvas.width, menuCanvas.height);
        MCS.Sprites.drawInsect(ctx, previewInsectId, menuCanvas.width / 2, menuCanvas.height / 2 + 6, 2.55, t);
      }

      // 圖鑑角色預覽 & 示波器波形
      if (!$('scr-bugdex').classList.contains('hidden')) {
        const dCanvas = $('bugdex-sprite-canvas');
        if (dCanvas) {
          const ctx = dCanvas.getContext('2d');
          ctx.clearRect(0, 0, dCanvas.width, dCanvas.height);
          MCS.Sprites.drawInsect(ctx, bugdexSelectedId, dCanvas.width / 2, dCanvas.height / 2 + 4, 2.3, t);
        }
        const wCanvas = $('sound-wave-canvas');
        if (wCanvas) {
          const wctx = wCanvas.getContext('2d');
          const w = wCanvas.width;
          const h = wCanvas.height;
          wctx.fillStyle = '#0f2f26';
          wctx.fillRect(0, 0, w, h);
          wctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          wctx.lineWidth = 1;
          wctx.beginPath();
          wctx.moveTo(0, h / 2);
          wctx.lineTo(w, h / 2);
          wctx.stroke();

          wctx.strokeStyle = MCS.Audio.isCallPlaying() ? '#ffd166' : '#58d6a8';
          wctx.lineWidth = 2.5;
          wctx.beginPath();
          const hasAudio = MCS.Audio.isCallPlaying() && MCS.Audio.getWaveformData(waveBuf);
          const slice = w / waveBuf.length;
          for (let i = 0; i < waveBuf.length; i++) {
            const v = hasAudio ? waveBuf[i] / 128.0 : 1 + Math.sin(t * 2 + i * 0.12) * 0.05;
            const y = (v * h) / 2;
            if (i === 0) wctx.moveTo(0, y);
            else wctx.lineTo(i * slice, y);
          }
          wctx.stroke();
        }
      }

      menuAnimId = root.requestAnimationFrame(drawPreviewLoops);
    }

    // 局內 HUD 更新
    function updateHud(info) {
      const D = MCS.Data;
      const pct = Math.min(100, Math.round((info.xp / info.xpNext) * 100));
      $('hud-xp-fill').style.width = pct + '%';
      $('hud-level').textContent = 'Lv.' + info.level;
      $('hud-time').textContent = formatTime(info.elapsed);
      $('hud-kills').textContent = info.kills;
      $('hud-coins').textContent = info.coins;
      $('hud-wave').textContent = info.endless ? '無盡夏夜・' + info.waveLabel : info.waveLabel;

      const bossBar = $('boss-bar');
      if (info.boss) {
        bossBar.classList.remove('hidden');
        bossBar.classList.toggle('is-eternal', Boolean(info.boss.unbeatable));
        if (info.boss.unbeatable) {
          $('boss-name').textContent = '⚡ ' + info.boss.name + '（無法擊敗）｜累計傷害：' + (info.boss.totalDamage || 0).toLocaleString();
          $('boss-hp-fill').style.width = '100%';
        } else {
          $('boss-name').textContent = info.boss.name;
          const bp = Math.max(0, Math.min(100, (info.boss.hp / info.boss.maxHp) * 100));
          $('boss-hp-fill').style.width = bp + '%';
        }
      } else {
        bossBar.classList.add('hidden');
        bossBar.classList.remove('is-eternal');
      }

      // 裝備槽位
      const wSlots = $('hud-weapons');
      const wHtml = [];
      for (let i = 0; i < D.MAX_WEAPON_SLOTS; i++) {
        const w = info.weapons[i];
        if (w) {
          const def = D.WEAPON_MAP[w.id];
          wHtml.push(
            '<div class="slot ' + (w.evolved ? 'evolved' : '') + '" title="' +
              escapeHtml(w.evolved ? def.evolution.name : def.name) + '">' +
              '<span>' + (w.evolved ? '🌟' : def.emoji) + '</span>' +
              '<b>' + (w.evolved ? 'MAX' : 'L' + w.level) + '</b></div>'
          );
        } else {
          wHtml.push('<div class="slot empty"></div>');
        }
      }
      wSlots.innerHTML = wHtml.join('');

      const pSlots = $('hud-passives');
      const pHtml = [];
      for (let i = 0; i < D.MAX_PASSIVE_SLOTS; i++) {
        const p = info.passives[i];
        if (p) {
          const def = D.PASSIVE_MAP[p.id];
          pHtml.push(
            '<div class="slot passive" title="' + escapeHtml(def.name) + '">' +
              '<span>' + def.emoji + '</span><b>L' + p.level + '</b></div>'
          );
        } else {
          pHtml.push('<div class="slot empty"></div>');
        }
      }
      pSlots.innerHTML = pHtml.join('');
    }

    function showBossBanner(text, type) {
      const el = $('boss-banner');
      if (!el) return;
      el.textContent = text;
      el.className = 'boss-banner ' + (type === 'boss' ? 'is-boss' : 'is-elite');
      el.classList.remove('hidden');
      clearTimeout(bossBannerTimer);
      bossBannerTimer = setTimeout(() => el.classList.add('hidden'), 3200);
    }

    // 升級三選一
    function showLevelUp(choices, level, rerollsLeft) {
      lastLevelChoices = choices;
      $('levelup-title').textContent = '🎉 升到 Lv.' + level + '！選擇一項強化';
      $('reroll-count').textContent = rerollsLeft;
      $('btn-reroll').disabled = rerollsLeft <= 0;

      const wrap = $('levelup-cards');
      wrap.innerHTML = choices
        .map(
          (c, i) =>
            '<button type="button" class="choice-card ' + (c.type === 'evolve' ? 'is-evo' : '') +
            '" data-idx="' + i + '">' +
            '<span class="choice-key">' + (i + 1) + '</span>' +
            '<span class="choice-badge" style="background:' + c.color + '">' + escapeHtml(c.badge) + '</span>' +
            '<div class="choice-emoji">' + c.emoji + '</div>' +
            '<h3>' + escapeHtml(c.title) + '</h3>' +
            '<p class="choice-sub">' + escapeHtml(c.subtitle) + '</p>' +
            '<p class="choice-desc">' + escapeHtml(c.desc) + '</p>' +
            '</button>'
        )
        .join('');

      wrap.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          const idx = Number(btn.dataset.idx);
          $('scr-levelup').classList.add('hidden');
          engine.applyChoice(choices[idx]);
          lastLevelChoices = null;
        });
      });

      $('scr-levelup').classList.remove('hidden');
    }

    // 樂譜寶箱開箱彈窗
    function showChest(chestRes) {
      const wrap = $('chest-rewards');
      wrap.innerHTML = chestRes.rewards
        .map(
          (r) =>
            '<div class="chest-item ' + (r.type === 'evolve' ? 'is-evo' : '') + '">' +
            '<span class="chest-emoji">' + r.emoji + '</span>' +
            '<div><b>' + escapeHtml(r.title) + '</b><p>' + escapeHtml(r.desc || '') + '</p></div></div>'
        )
        .join('');
      $('chest-coins').textContent = '+' + chestRes.coins + ' 金音幣';
      $('scr-chest').classList.remove('hidden');
    }

    // 鳴蟲圖鑑＆夥伴選擇（含發聲原理 + Web Audio 試聽 + 鈴蟲氣溫計！）
    function openBugdex(selectedId) {
      if (selectedId) bugdexSelectedId = selectedId;
      else bugdexSelectedId = MCS.Storage.get().selectedInsect;
      renderBugdex();
      $('scr-bugdex').classList.remove('hidden');
    }

    function renderBugdex() {
      const D = MCS.Data;
      const st = MCS.Storage.get();
      $('bugdex-coins').textContent = st.coins;

      const tabsEl = $('bugdex-tabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('button[data-group]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.group === bugdexFilter);
        });
      }

      const rosterView = $('bugdex-roster-view');
      const wikiView = $('bugdex-wiki-view');
      if (bugdexFilter === 'wiki') {
        if (rosterView) rosterView.classList.add('hidden');
        if (wikiView) wikiView.classList.remove('hidden');
        renderWiki();
        return;
      }
      if (rosterView) rosterView.classList.remove('hidden');
      if (wikiView) wikiView.classList.add('hidden');

      const filtered = bugdexFilter === 'all'
        ? D.INSECTS
        : D.INSECTS.filter((ins) => ins.group === bugdexFilter);

      const grid = $('bugdex-grid');
      grid.innerHTML = filtered.map((ins) => {
        const unlocked = st.unlockedInsects.includes(ins.id);
        const listened = st.listenedInsects.includes(ins.id);
        const selected = bugdexSelectedId === ins.id;
        return (
          '<button type="button" class="dex-card ' +
          (selected ? 'selected ' : '') +
          (unlocked ? '' : 'locked') +
          '" data-id="' + ins.id + '">' +
          '<span class="dex-rarity ' + (unlocked ? ins.rarity : '') + '">' + (unlocked ? ins.rarity : '?') + '</span>' +
          (unlocked && listened ? '<span class="dex-listened" title="已試聽叫聲">♪</span>' : '') +
          '<canvas class="dex-thumb' + (unlocked ? '' : ' sil-canvas') + '" width="64" height="56" data-sprite="' + ins.id + '"></canvas>' +
          '<b>' + escapeHtml(unlocked ? ins.name : '？？？') + '</b>' +
          '<small>' + escapeHtml(unlocked ? ins.role : '尚未獲得') + '</small>' +
          (unlocked ? '' : '<span class="dex-lock">🎁 扭蛋</span>') +
          '</button>'
        );
      }).join('');

      grid.querySelectorAll('canvas[data-sprite]').forEach((cv) => {
        const cctx = cv.getContext('2d');
        if (cctx) {
          cctx.clearRect(0, 0, cv.width, cv.height);
          MCS.Sprites.drawInsect(cctx, cv.dataset.sprite, cv.width / 2, cv.height / 2 + 2, 1.05, 0, { shadow: false, blink: false });
        }
      });

      grid.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          bugdexSelectedId = btn.dataset.id;
          renderBugdex();
        });
      });

      const ins = D.INSECT_MAP[bugdexSelectedId] || D.INSECTS[0];
      const unlocked = st.unlockedInsects.includes(ins.id);
      const isActive = st.selectedInsect === ins.id;
      const startW = D.WEAPON_MAP[ins.startWeapon];

      const spriteStage = $('bugdex-sprite-stage');
      const spriteCanvas = $('bugdex-sprite-canvas');
      if (spriteStage) spriteStage.classList.toggle('is-sil', !unlocked);
      if (spriteCanvas) spriteCanvas.classList.toggle('sil-canvas', !unlocked);

      const listenBtn = $('btn-bugdex-listen');
      const thermo = $('bell-thermo-box');
      const actBtn = $('btn-bugdex-action');

      if (!unlocked) {
        $('bugdex-name').textContent = '？？？・尚未獲得夥伴';
        $('bugdex-meta').textContent = '獲得方式：夏夜扭蛋屋抽取（保底 5 抽必中新夥伴！）';
        $('bugdex-trait').textContent = '被動天賦：？？？';
        if ($('bugdex-eco-tags')) {
          $('bugdex-eco-tags').innerHTML = '<span class="eco-tag">尚未解鎖</span><span class="eco-tag">夏夜扭蛋屋限定</span>';
        }
        const mystery = '尚未獲得，前往夏夜扭蛋屋抽中此夥伴後即可解鎖完整介紹！';
        $('bugdex-organ').textContent = '？？？';
        $('bugdex-principle').textContent = mystery;
        if ($('bugdex-listen-tip')) $('bugdex-listen-tip').textContent = '？？？';
        if ($('bugdex-habitat')) $('bugdex-habitat').textContent = '？？？';
        if ($('bugdex-diet')) $('bugdex-diet').textContent = '？？？';
        if ($('bugdex-lifecycle')) $('bugdex-lifecycle').textContent = '？？？';
        $('bugdex-fact').textContent = mystery;
        if ($('bugdex-culture')) $('bugdex-culture').textContent = '？？？';
        if (thermo) thermo.classList.add('hidden');
        if (listenBtn) {
          listenBtn.disabled = true;
          listenBtn.textContent = '🔒 獲得後解鎖叫聲';
        }
        actBtn.textContent = '🎁 前往夏夜扭蛋屋抽取';
        actBtn.disabled = false;
        actBtn.className = 'btn gold';
        return;
      }

      if (listenBtn) {
        listenBtn.disabled = false;
        listenBtn.textContent = '♪ 播放模擬叫聲';
      }

      $('bugdex-name').textContent = ins.name + '・' + ins.species;
      $('bugdex-meta').textContent = ins.order + '｜' + ins.role + '｜起始招式：' + startW.name;
      $('bugdex-trait').textContent = '被動天賦：' + ins.traitText;
      if ($('bugdex-eco-tags')) {
        const metaType = ins.lifeCycle && ins.lifeCycle.includes('完全變態')
          ? (ins.lifeCycle.includes('不完全變態') ? '不完全變態' : '完全變態')
          : '不完全變態';
        const groupLabel = ins.group === 'champion' ? '江湖蟀王選手' : '蟲蟲大樂團';
        $('bugdex-eco-tags').innerHTML =
          '<span class="eco-tag">' + escapeHtml(groupLabel) + '</span>' +
          '<span class="eco-tag">' + escapeHtml(ins.order) + '</span>' +
          '<span class="eco-tag">' + escapeHtml(metaType) + '</span>' +
          '<span class="eco-tag">' + escapeHtml(ins.role) + '</span>';
      }
      $('bugdex-organ').textContent = ins.soundOrgan;
      $('bugdex-principle').textContent = ins.soundPrinciple;
      if ($('bugdex-listen-tip')) $('bugdex-listen-tip').textContent = ins.listenTip || '';
      if ($('bugdex-habitat')) $('bugdex-habitat').textContent = ins.habitat || '';
      if ($('bugdex-diet')) $('bugdex-diet').textContent = ins.diet || '';
      if ($('bugdex-lifecycle')) $('bugdex-lifecycle').textContent = ins.lifeCycle || '';
      $('bugdex-fact').textContent = ins.funFact;
      if ($('bugdex-culture')) $('bugdex-culture').textContent = ins.cultureNote || '';

      // 鈴蟲氣溫計互動滑桿僅於鈴蟲顯示
      if (ins.id === 'bellcricket') {
        thermo.classList.remove('hidden');
        $('bell-temp-val').textContent = bellTempC + '°C';
        $('bell-temp-slider').value = String(bellTempC);
      } else {
        thermo.classList.add('hidden');
      }

      if (isActive) {
        actBtn.textContent = '✓ 目前出戰夥伴';
        actBtn.disabled = true;
        actBtn.className = 'btn secondary';
      } else {
        actBtn.textContent = '設為出戰夥伴';
        actBtn.disabled = false;
        actBtn.className = 'btn primary';
      }
    }

    // 鳴蟲百科教室與有獎小問答
    function renderWiki() {
      const D = MCS.Data;
      const st = MCS.Storage.get();
      const topics = D.ENCYCLOPEDIA_TOPICS || [];
      const quizzes = D.QUIZZES || [];
      const answeredSet = new Set(Array.isArray(st.answeredQuizzes) ? st.answeredQuizzes : []);

      $('wiki-topics').innerHTML = topics
        .map(
          (tp) =>
            '<article class="wiki-card">' +
            '<h3>' + tp.emoji + ' ' + escapeHtml(tp.title) + '</h3>' +
            '<p>' + escapeHtml(tp.summary) + '</p>' +
            '<ul>' + tp.bullets.map((b) => '<li>' + escapeHtml(b) + '</li>').join('') + '</ul>' +
            '</article>'
        )
        .join('');

      $('wiki-quiz-progress').textContent = '已答對 ' + answeredSet.size + ' / ' + quizzes.length;
      if (quizIndex >= quizzes.length) quizIndex = 0;

      const navEl = $('wiki-quiz-nav');
      navEl.innerHTML = quizzes
        .map(
          (q, idx) =>
            '<button type="button" class="quiz-num ' +
            (idx === quizIndex ? 'active ' : '') +
            (answeredSet.has(q.id) ? 'done' : '') +
            '" data-qidx="' + idx + '">' + (idx + 1) + '</button>'
        )
        .join('');
      navEl.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          quizIndex = Number(btn.dataset.qidx);
          quizFeedback = null;
          renderWiki();
        });
      });

      const q = quizzes[quizIndex];
      if (!q) return;
      const alreadyDone = answeredSet.has(q.id);
      const cardEl = $('wiki-quiz-card');
      const fbHtml = quizFeedback && quizFeedback.quizId === q.id
        ? '<div class="quiz-feedback ' + (quizFeedback.correct ? 'ok' : 'bad') + '">' +
          escapeHtml(quizFeedback.text) + '</div>'
        : alreadyDone
          ? '<div class="quiz-feedback ok">✓ 本題已答對領獎！' + escapeHtml(q.explanation) + '</div>'
          : '';

      cardEl.innerHTML =
        '<div class="quiz-q">第 ' + (quizIndex + 1) + ' 題：' + escapeHtml(q.question) + '</div>' +
        '<div class="quiz-opts">' +
        q.options
          .map((opt, idx) => {
            let cls = 'quiz-opt';
            if (quizFeedback && quizFeedback.quizId === q.id && quizFeedback.chosen === idx) {
              cls += quizFeedback.correct ? ' correct' : ' wrong';
            } else if (alreadyDone && idx === q.answer) {
              cls += ' correct';
            }
            return '<button type="button" class="' + cls + '" data-opt="' + idx + '">' +
              String.fromCharCode(65 + idx) + '. ' + escapeHtml(opt) + '</button>';
          })
          .join('') +
        '</div>' +
        fbHtml;

      cardEl.querySelectorAll('button[data-opt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          MCS.Audio.unlock();
          const chosen = Number(btn.dataset.opt);
          const res = MCS.Storage.answerQuiz(q.id, chosen);
          if (!res.ok) return;
          if (res.correct) {
            if (res.newlyRewarded) {
              MCS.Audio.playChest();
              showToast('答對了！獲得 +' + res.reward + ' 金音幣！');
              refreshMenu();
            } else {
              MCS.Audio.playClick();
            }
            quizFeedback = {
              quizId: q.id,
              chosen,
              correct: true,
              text: (res.newlyRewarded ? '🎉 答對了！+' + res.reward + ' 金音幣！' : '✓ 答對了！') + res.explanation,
            };
          } else {
            MCS.Audio.playClick();
            quizFeedback = {
              quizId: q.id,
              chosen,
              correct: false,
              text: '再想想看喔！提示：可以回上方百科卡或角色圖鑑找線索。',
            };
          }
          $('bugdex-coins').textContent = MCS.Storage.get().coins;
          renderWiki();
        });
      });
    }

    // 樂團永久強化
    function openUpgrades() {
      renderUpgrades();
      $('scr-upgrades').classList.remove('hidden');
    }

    function renderUpgrades() {
      const D = MCS.Data;
      const st = MCS.Storage.get();
      $('upgrades-coins').textContent = st.coins;
      const list = $('upgrades-grid');
      list.innerHTML = D.META_UPGRADES.map((u) => {
        const lv = st.metaUpgrades[u.id] || 0;
        const max = lv >= u.maxLevel;
        const cost = D.getMetaUpgradeCost(u, lv);
        const pips = Array.from({ length: u.maxLevel }, (_, i) => '<i class="' + (i < lv ? 'on' : '') + '"></i>').join('');
        return (
          '<div class="upg-card">' +
          '<div class="upg-head"><span class="upg-emoji">' + u.emoji + '</span><div><b>' + escapeHtml(u.name) + '</b><div class="pips">' + pips + '</div></div></div>' +
          '<p>' + escapeHtml(u.desc) + '</p>' +
          '<button type="button" class="btn ' + (max ? 'secondary' : 'gold') + '" data-upg="' + u.id + '" ' +
          (max || st.coins < cost ? 'disabled' : '') + '>' +
          (max ? '已達滿級' : '強化（' + cost + ' ♪）') + '</button>' +
          '</div>'
        );
      }).join('');

      list.querySelectorAll('button[data-upg]').forEach((btn) => {
        btn.addEventListener('click', () => {
          MCS.Audio.unlock();
          const res = MCS.Storage.buyMetaUpgrade(btn.dataset.upg);
          if (res.ok) {
            MCS.Audio.playLevelUp();
            showToast('強化成功！');
            renderUpgrades();
            refreshMenu();
          }
        });
      });
    }

    // 夏夜扭蛋屋
    function openGacha() {
      renderGacha();
      $('scr-gacha').classList.remove('hidden');
    }

    function renderGacha(lastResults) {
      const D = MCS.Data;
      const st = MCS.Storage.get();
      $('gacha-coins').textContent = st.coins;
      const remain = Math.max(1, D.GACHA_PITY_THRESHOLD - st.gachaPity);
      const lockedCount = D.INSECTS.length - st.unlockedInsects.length;
      $('gacha-pity').textContent = lockedCount > 0
        ? '距離保底必出未解鎖鳴蟲或蟀王還差 ' + remain + ' 抽（剩餘 ' + lockedCount + ' 位可解鎖）'
        : '恭喜！全部 ' + D.INSECTS.length + ' 位夥伴皆已解鎖！現在可抽出強化秘笈與高額金音幣。';

      $('btn-gacha-1').disabled = st.coins < D.GACHA_SINGLE_COST;
      $('btn-gacha-5').disabled = st.coins < D.GACHA_MULTI_COST;

      const resBox = $('gacha-results');
      if (lastResults && lastResults.length > 0) {
        resBox.innerHTML = lastResults
          .map(
            (r) =>
              '<div class="gacha-drop ' + r.rarity + '">' +
              '<span class="dex-rarity ' + r.rarity + '">' + r.rarity + '</span>' +
              (r.type === 'insect' && r.insect
                ? '<canvas class="gacha-thumb" width="72" height="62" data-gacha-sprite="' + r.insect.id + '"></canvas>'
                : '') +
              '<b>' + escapeHtml(r.label) + '</b></div>'
          )
          .join('');
        resBox.querySelectorAll('canvas[data-gacha-sprite]').forEach((cv) => {
          const cctx = cv.getContext('2d');
          if (cctx) {
            cctx.clearRect(0, 0, cv.width, cv.height);
            MCS.Sprites.drawInsect(cctx, cv.dataset.gachaSprite, cv.width / 2, cv.height / 2 + 2, 1.15, 0, { shadow: false, blink: false });
          }
        });
      } else {
        resBox.innerHTML = '<p class="muted">除了基本 5 位夥伴外，其餘 23 位鳴蟲與江湖蟀王皆需透過夏夜扭蛋屋抽取獲得（每 5 抽保底必出 1 位新夥伴）！</p>';
      }
    }

    // 成就清單
    function openAchievements() {
      renderAchievements();
      $('scr-achievements').classList.remove('hidden');
    }

    function renderAchievements() {
      const D = MCS.Data;
      const st = MCS.Storage.get();
      $('ach-coins').textContent = st.coins;
      const claimable = MCS.Storage.getClaimableAchievements().length;
      $('btn-claim-all').disabled = claimable === 0;

      $('ach-list').innerHTML = D.ACHIEVEMENTS.map((a) => {
        const claimed = st.claimedAchievements.includes(a.id);
        const done = a.check(st);
        const [cur, max] = a.progress(st);
        const pct = Math.min(100, Math.round((cur / max) * 100));
        return (
          '<div class="ach-row ' + (claimed ? 'claimed' : done ? 'ready' : '') + '">' +
          '<div class="ach-info"><b>' + escapeHtml(a.name) + '</b><p>' + escapeHtml(a.desc) + '</p>' +
          '<div class="ach-bar"><i style="width:' + pct + '%"></i></div><small>' + cur + ' / ' + max + '</small></div>' +
          '<button type="button" class="btn small ' + (claimed ? 'secondary' : done ? 'gold' : 'secondary') + '" data-ach="' + a.id + '" ' +
          (done && !claimed ? '' : 'disabled') + '>' +
          (claimed ? '已領取' : '領 ' + a.reward + '♪') + '</button></div>'
        );
      }).join('');

      $('ach-list').querySelectorAll('button[data-ach]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = MCS.Storage.claimAchievement(btn.dataset.ach);
          if (res.ok) {
            MCS.Audio.playChest();
            showToast('領取 +' + res.reward + ' 金音幣！');
            renderAchievements();
            refreshMenu();
          }
        });
      });
    }

    // 技能合成表（已合成顯示配方、未合成顯示剪影）
    function openRecipes(fromPause) {
      recipesReturnToPause = Boolean(fromPause);
      renderRecipes();
      $('scr-recipes').classList.remove('hidden');
    }

    function renderRecipes() {
      const D = MCS.Data;
      const st = MCS.Storage.get();
      const discovered = new Set(Array.isArray(st.discoveredEvolutions) ? st.discoveredEvolutions : []);
      const total = D.WEAPONS.length;
      const count = D.WEAPONS.filter((w) => discovered.has(w.id)).length;
      $('recipes-progress').textContent = '已合成 ' + count + ' / ' + total;
      $('recipes-bar-fill').style.width = Math.round((count / total) * 100) + '%';

      $('recipes-grid').innerHTML = D.WEAPONS.map((w) => {
        const pas = D.PASSIVE_MAP[w.pairPassive];
        const unlocked = discovered.has(w.id);
        if (unlocked) {
          return (
            '<div class="recipe-card discovered">' +
            '<div class="recipe-eq">' +
            '<div class="recipe-node"><span class="recipe-icon">' + w.emoji + '</span><small>' + escapeHtml(w.name) + ' Lv.5</small></div>' +
            '<span class="recipe-op">+</span>' +
            '<div class="recipe-node"><span class="recipe-icon">' + (pas ? pas.emoji : '✨') + '</span><small>' + escapeHtml(pas ? pas.name : '') + '</small></div>' +
            '<span class="recipe-op">=</span>' +
            '<div class="recipe-node evo"><span class="recipe-icon">🌟</span><small>' + escapeHtml(w.evolution.name) + '</small></div>' +
            '</div>' +
            '<p class="recipe-desc">' + escapeHtml(w.evolution.desc) + '</p>' +
            '</div>'
          );
        }
        return (
          '<div class="recipe-card silhouette">' +
          '<div class="recipe-eq">' +
          '<div class="recipe-node"><span class="recipe-icon sil-icon">' + w.emoji + '</span><small>？？？</small></div>' +
          '<span class="recipe-op">+</span>' +
          '<div class="recipe-node"><span class="recipe-icon sil-icon">' + (pas ? pas.emoji : '✨') + '</span><small>？？？</small></div>' +
          '<span class="recipe-op">=</span>' +
          '<div class="recipe-node"><span class="recipe-icon sil-icon">🌟</span><small>？？？</small></div>' +
          '</div>' +
          '<p class="recipe-desc">尚未合成・於實戰觸發此金色大合奏進化後解鎖</p>' +
          '</div>'
        );
      }).join('');
    }

    // 排行榜（本日 / 本週・每週一 00:00 自動重新結算）
    function formatResetCountdown(nextResetMs) {
      const diff = Math.max(0, nextResetMs - Date.now());
      const days = Math.floor(diff / 86400000);
      const hrs = Math.floor((diff % 86400000) / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      return '下次每週一重置：' + days + ' 天 ' + hrs + ' 時 ' + mins + ' 分後';
    }

    function renderLbList(el, list, valueFormatter, myAccount) {
      if (!el) return;
      if (!list || list.length === 0) {
        el.innerHTML = '<p class="muted" style="text-align:center;margin:14px 0">目前還沒有紀錄，快來搶下第一名！</p>';
        return;
      }
      const D = MCS.Data;
      el.innerHTML = list.map((r, i) => {
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '#' + (i + 1);
        const ins = D.INSECT_MAP[r.insectId];
        const insName = ins ? ins.name : r.insectId;
        const isMe = myAccount && r.account === myAccount;
        return (
          '<div class="lb-row' + (isMe ? ' me' : '') + '">' +
          '<span class="lb-rank">' + medal + '</span>' +
          '<div class="lb-who"><b>' + escapeHtml(r.displayName || r.account) + '</b>' +
          '<small>' + escapeHtml(insName) + (r.account && r.account !== 'guest' ? '・' + escapeHtml(r.account) : '') + '</small></div>' +
          '<span class="lb-score">' + valueFormatter(r) + '</span>' +
          '</div>'
        );
      }).join('');
    }

    async function openLeaderboard(period) {
      if (period) lbPeriod = period;
      const myReq = ++lbReqId;
      $('scr-leaderboard').classList.remove('hidden');
      const tabsEl = $('lb-tabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('button[data-period]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.period === lbPeriod);
        });
      }
      const badgeEl = $('lb-source-badge');
      const authStatus = MCS.Auth ? MCS.Auth.getStatus() : { mode: 'offline' };
      if (badgeEl && (authStatus.mode === 'gas' || authStatus.mode === 'server')) {
        badgeEl.textContent = '☁️ 讀取中…';
        badgeEl.className = 'sync-pill saving';
      }
      const data = MCS.Auth && MCS.Auth.fetchLeaderboard
        ? await MCS.Auth.fetchLeaderboard(lbPeriod)
        : Object.assign({}, MCS.Storage.getLeaderboard(lbPeriod), { source: 'local' });
      if (myReq !== lbReqId) return;
      if (badgeEl) {
        if (data && data.source === 'cloud') {
          badgeEl.textContent = '☁️ 雲端跨裝置排行';
          badgeEl.className = 'sync-pill saved';
        } else {
          badgeEl.textContent = '💾 本機排行';
          badgeEl.className = 'sync-pill local';
        }
      }
      const st = MCS.Auth ? MCS.Auth.getStatus() : { authenticated: false, user: null };
      const myAccount = st.authenticated && st.user ? st.user.account : 'guest';
      $('lb-reset-info').textContent = formatResetCountdown(data.nextResetMs || MCS.Storage.getNextWeekResetMs());
      renderLbList($('lb-damage-list'), data.topDamage, (r) => r.bossDamage.toLocaleString() + ' 傷', myAccount);
      renderLbList($('lb-time-list'), data.topTime, (r) => formatTime(r.playTime), myAccount);
    }

    // 暫停
    function openPause() {
      const st = engine.getState();
      if (!st || st.ended) return;
      engine.pause();
      const D = MCS.Data;
      const ins = D.INSECT_MAP[st.insectId];
      $('pause-summary').innerHTML =
        '<div>夥伴：<b>' + escapeHtml(ins.name + '・' + ins.species) + '</b></div>' +
        '<div>等級：<b>Lv.' + st.level + '</b>｜存活：<b>' + formatTime(st.elapsed) + '</b>｜本輪金音幣：<b>+' + st.coins + ' ♪</b></div>' +
        '<div>傷害倍率：<b>' + Math.round(st.stats.might * 100) + '%</b>｜範圍：<b>' + Math.round(st.stats.area * 100) + '%</b>｜冷卻：<b>' + Math.round(st.stats.cooldown * 100) + '%</b></div>';
      updateSoundButtons();
      $('scr-pause').classList.remove('hidden');
    }

    // 結算
    function showResult(summary) {
      const newlyClaimable = MCS.Storage.recordRunResult(summary);
      if (MCS.Auth && MCS.Auth.submitLeaderboard) {
        MCS.Auth.submitLeaderboard(summary);
      }
      if (summary.finalBossSpawned || summary.finalBossDamage > 0) {
        $('result-title').textContent = '⚡ 最終 BOSS 挑戰結算';
        $('result-subtitle').textContent = '你對寂靜夜神造成了 ' + (summary.finalBossDamage || 0).toLocaleString() + ' 點傷害，成績已記入夏夜排行榜！';
      } else if (summary.quitEarly) {
        $('result-title').textContent = '🎵 本輪演奏已結束';
        $('result-subtitle').textContent = '已結算本場獲得的 +' + summary.coins + ' 金音幣與紀錄！';
      } else if (summary.victory) {
        $('result-title').textContent = '🎊 夏夜大合奏成功！';
        $('result-subtitle').textContent = '你守護了森林的夏夜歌聲，成績已記入排行榜！';
      } else {
        $('result-title').textContent = '🌙 音樂會暫時落幕';
        $('result-subtitle').textContent = '撐到 10:00 挑戰最終 BOSS 寂靜夜神吧！成績已記入排行榜。';
      }
      if ($('res-boss-dmg')) {
        $('res-boss-dmg').textContent = (summary.finalBossDamage || 0).toLocaleString();
      }
      $('res-time').textContent = formatTime(summary.time);
      $('res-level').textContent = 'Lv.' + summary.level;
      $('res-kills').textContent = summary.kills;
      $('res-coins').textContent = '+' + summary.coins;

      // 各武器傷害條
      const D = MCS.Data;
      const entries = Object.entries(summary.weaponDamage || {})
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1]);
      const maxDmg = entries.length > 0 ? entries[0][1] : 1;
      $('res-damage-list').innerHTML = entries
        .map(([wId, dmg]) => {
          const def = D.WEAPON_MAP[wId] || { name: wId, emoji: '🎵', color: '#58a83c' };
          return (
            '<div class="dmg-row"><span>' + def.emoji + ' ' + escapeHtml(def.name) + '</span>' +
            '<div class="dmg-bar"><i style="width:' + Math.max(4, Math.round((dmg / maxDmg) * 100)) + '%;background:' + def.color + '"></i></div>' +
            '<b>' + dmg.toLocaleString() + '</b></div>'
          );
        })
        .join('') || '<p class="muted">本場尚未造成傷害</p>';

      const endlessBtn = $('btn-res-endless');
      if (endlessBtn) {
        endlessBtn.classList.add('hidden');
      }

      if (newlyClaimable.length > 0) {
        $('res-ach-note').textContent = '🏆 解鎖了 ' + newlyClaimable.length + ' 項新成就！回主選單即可領取金音幣。';
        $('res-ach-note').classList.remove('hidden');
      } else {
        $('res-ach-note').classList.add('hidden');
      }

      hideAllModals();
      $('scr-result').classList.remove('hidden');
    }

    function bindEvents() {
      if (MCS.Auth && MCS.Auth.onChange) {
        MCS.Auth.onChange(() => refreshAccountBar());
      }
      if ($('btn-open-login')) {
        $('btn-open-login').addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          $('login-error').classList.add('hidden');
          $('login-password').value = '';
          const accInput = $('login-account');
          const preview = $('login-account-preview');
          const curAcc = accInput.value.trim();
          preview.textContent = curAcc && MCS.Auth.validateAccount(curAcc)
            ? '👉 ' + MCS.Auth.formatDisplayName(curAcc)
            : '';
          $('scr-login').classList.remove('hidden');
          accInput.focus();
        });
      }
      if ($('login-account')) {
        $('login-account').addEventListener('input', (e) => {
          const digits = String(e.target.value || '').replace(/\D+/g, '').slice(0, 5);
          if (e.target.value !== digits) e.target.value = digits;
          const preview = $('login-account-preview');
          if (digits.length === 5 && MCS.Auth.validateAccount(digits)) {
            preview.textContent = '👉 ' + MCS.Auth.formatDisplayName(digits);
          } else if (digits.length === 5) {
            preview.textContent = '⚠ 班級或座號不可為 00';
          } else {
            preview.textContent = '';
          }
          $('login-error').classList.add('hidden');
        });
      }
      if ($('login-form')) {
        $('login-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          MCS.Audio.unlock();
          const acc = $('login-account').value.trim();
          const pw = $('login-password').value.trim();
          const errEl = $('login-error');
          const submitBtn = $('btn-login-submit');
          submitBtn.disabled = true;
          const res = await MCS.Auth.loginWithCredentials(acc, pw);
          submitBtn.disabled = false;
          if (!res.ok) {
            errEl.textContent = '⚠️ ' + res.error;
            errEl.classList.remove('hidden');
            return;
          }
          MCS.Audio.playChest();
          $('scr-login').classList.add('hidden');
          refreshMenu();
          showToast('歡迎 ' + res.user.displayName + '！已載入專屬存檔');
        });
      }
      if ($('btn-sync-now')) {
        $('btn-sync-now').addEventListener('click', async () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          if (!MCS.Auth || !MCS.Auth.syncFromCloud) return;
          const btn = $('btn-sync-now');
          btn.disabled = true;
          const ok = await MCS.Auth.syncFromCloud(true);
          btn.disabled = false;
          refreshMenu();
          showToast(ok ? '☁️ 已同步最新雲端存檔' : '⚠️ 雲端同步失敗，請稍後再試');
        });
      }
      if ($('btn-logout')) {
        $('btn-logout').addEventListener('click', async () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          if (MCS.Auth) {
            await MCS.Auth.logout();
            showToast('已登出並切換回訪客模式');
            refreshMenu();
          }
        });
      }

      $('btn-start-play').addEventListener('click', () => {
        MCS.Audio.unlock();
        MCS.Audio.playClick();
        const st = MCS.Storage.get();
        showScreen('play');
        engine.startRun(st.selectedInsect, st.selectedMode);
      });

      $('btn-menu-call').addEventListener('click', () => {
        MCS.Audio.unlock();
        const id = MCS.Storage.get().selectedInsect;
        MCS.Audio.playInsectCall(id, { tempC: 25 });
        MCS.Storage.markListened(id);
        refreshMenu();
        showToast('♪ 已播放「' + MCS.Data.INSECT_MAP[id].species + '」的叫聲');
      });

      $('btn-open-bugdex').addEventListener('click', () => { MCS.Audio.unlock(); MCS.Audio.playClick(); openBugdex(); });
      $('btn-partner-change').addEventListener('click', () => { MCS.Audio.unlock(); MCS.Audio.playClick(); openBugdex(); });
      $('btn-open-upgrades').addEventListener('click', () => { MCS.Audio.unlock(); MCS.Audio.playClick(); openUpgrades(); });
      $('btn-open-gacha').addEventListener('click', () => { MCS.Audio.unlock(); MCS.Audio.playClick(); openGacha(); });
      $('btn-open-ach').addEventListener('click', () => { MCS.Audio.unlock(); MCS.Audio.playClick(); openAchievements(); });
      $('btn-open-recipes').addEventListener('click', () => { MCS.Audio.unlock(); MCS.Audio.playClick(); openRecipes(false); });
      if ($('btn-open-leaderboard')) {
        $('btn-open-leaderboard').addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          openLeaderboard('today');
        });
      }
      if ($('btn-res-leaderboard')) {
        $('btn-res-leaderboard').addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          openLeaderboard('today');
        });
      }
      const lbTabs = $('lb-tabs');
      if (lbTabs) {
        lbTabs.querySelectorAll('button[data-period]').forEach((btn) => {
          btn.addEventListener('click', () => {
            MCS.Audio.unlock();
            MCS.Audio.playClick();
            openLeaderboard(btn.dataset.period);
          });
        });
      }
      if ($('btn-lb-refresh')) {
        $('btn-lb-refresh').addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          openLeaderboard(lbPeriod);
        });
      }
      $('btn-pause-recipes').addEventListener('click', () => {
        MCS.Audio.unlock();
        MCS.Audio.playClick();
        $('scr-pause').classList.add('hidden');
        openRecipes(true);
      });
      $('btn-recipes-close').addEventListener('click', () => {
        MCS.Audio.playClick();
        $('scr-recipes').classList.add('hidden');
        if (recipesReturnToPause) {
          recipesReturnToPause = false;
          $('scr-pause').classList.remove('hidden');
        } else {
          refreshMenu();
        }
      });

      // 關閉彈窗按鈕
      document.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => {
          MCS.Audio.playClick();
          $(btn.dataset.close).classList.add('hidden');
          refreshMenu();
        });
      });

      // 圖鑑分類頁籤
      const dexTabs = $('bugdex-tabs');
      if (dexTabs) {
        dexTabs.querySelectorAll('button[data-group]').forEach((btn) => {
          btn.addEventListener('click', () => {
            MCS.Audio.unlock();
            MCS.Audio.playClick();
            bugdexFilter = btn.dataset.group;
            renderBugdex();
          });
        });
      }

      // 圖鑑試聽與操作
      $('btn-bugdex-listen').addEventListener('click', () => {
        if (!MCS.Storage.get().unlockedInsects.includes(bugdexSelectedId)) return;
        MCS.Audio.unlock();
        MCS.Audio.playInsectCall(bugdexSelectedId, { tempC: bellTempC });
        const newly = MCS.Storage.markListened(bugdexSelectedId);
        renderBugdex();
        refreshMenu();
        if (newly) showToast('♪ 已記錄至鳴蟲聲學圖鑑！');
      });

      $('bell-temp-slider').addEventListener('input', (e) => {
        bellTempC = Number(e.target.value);
        $('bell-temp-val').textContent = bellTempC + '°C';
      });
      $('bell-temp-slider').addEventListener('change', () => {
        MCS.Audio.unlock();
        MCS.Audio.playInsectCall('bellcricket', { tempC: bellTempC });
      });

      $('btn-bugdex-action').addEventListener('click', () => {
        MCS.Audio.unlock();
        const st = MCS.Storage.get();
        if (!st.unlockedInsects.includes(bugdexSelectedId)) {
          MCS.Audio.playClick();
          $('scr-bugdex').classList.add('hidden');
          openGacha();
          return;
        }
        MCS.Storage.selectInsect(bugdexSelectedId);
        MCS.Audio.playClick();
        showToast('已設為出戰夥伴！');
        renderBugdex();
        refreshMenu();
      });

      // 重骰
      $('btn-reroll').addEventListener('click', () => {
        MCS.Audio.unlock();
        MCS.Audio.playClick();
        const next = engine.rerollChoices();
        if (next) {
          const st = engine.getState();
          showLevelUp(next, st.level, st.rerollsLeft);
        }
      });

      // 寶箱確認
      $('btn-chest-ok').addEventListener('click', () => {
        MCS.Audio.playClick();
        $('scr-chest').classList.add('hidden');
        engine.resume();
      });

      // 扭蛋
      const doGacha = (count) => {
        MCS.Audio.unlock();
        const res = MCS.Storage.rollGacha(count);
        if (!res.ok) {
          showToast('金音幣不足，多玩一局收集吧！');
          return;
        }
        const gotInsect = res.results.some((r) => r.type === 'insect');
        if (gotInsect) MCS.Audio.playEvolve();
        else MCS.Audio.playChest();
        renderGacha(res.results);
        refreshMenu();
      };
      $('btn-gacha-1').addEventListener('click', () => doGacha(1));
      $('btn-gacha-5').addEventListener('click', () => doGacha(5));

      // 成就一鍵全領
      $('btn-claim-all').addEventListener('click', () => {
        const res = MCS.Storage.claimAllAchievements();
        if (res.total > 0) {
          MCS.Audio.playChest();
          showToast('一次領取 +' + res.total + ' 金音幣！');
          renderAchievements();
          refreshMenu();
        }
      });

      // 聲音開關
      const toggleBgm = () => {
        MCS.Audio.unlock();
        const cur = MCS.Storage.get().settings.bgm;
        MCS.Storage.setSetting('bgm', !cur);
        MCS.Audio.refreshBgm();
        updateSoundButtons();
      };
      const toggleSfx = () => {
        MCS.Audio.unlock();
        const cur = MCS.Storage.get().settings.sfx;
        MCS.Storage.setSetting('sfx', !cur);
        updateSoundButtons();
      };
      $('btn-toggle-bgm').addEventListener('click', toggleBgm);
      $('btn-toggle-sfx').addEventListener('click', toggleSfx);
      $('btn-pause-bgm').addEventListener('click', toggleBgm);
      $('btn-pause-sfx').addEventListener('click', toggleSfx);
      $('btn-hud-mute').addEventListener('click', () => {
        const s = MCS.Storage.get().settings;
        const next = !(s.bgm || s.sfx);
        MCS.Storage.setSetting('bgm', next);
        MCS.Storage.setSetting('sfx', next);
        MCS.Audio.refreshBgm();
        updateSoundButtons();
      });

      // HUD 暫停與暫停彈窗按鈕
      $('btn-hud-pause').addEventListener('click', openPause);
      $('btn-resume').addEventListener('click', () => {
        MCS.Audio.playClick();
        $('scr-pause').classList.add('hidden');
        engine.resume();
      });
      $('btn-pause-restart').addEventListener('click', () => {
        MCS.Audio.playClick();
        const prev = engine.finishRunEarly();
        if (prev && (prev.coins > 0 || prev.kills > 0)) {
          MCS.Storage.recordRunResult(prev);
          showToast('已結算上一輪 +' + prev.coins + ' 金音幣！');
        }
        const st = MCS.Storage.get();
        showScreen('play');
        engine.startRun(st.selectedInsect, st.selectedMode);
      });
      $('btn-pause-menu').addEventListener('click', () => {
        MCS.Audio.playClick();
        const summary = engine.finishRunEarly();
        if (summary) {
          showResult(summary);
        } else {
          engine.stop();
          showScreen('menu');
        }
      });

      // 結算按鈕
      $('btn-res-retry').addEventListener('click', () => {
        MCS.Audio.playClick();
        const st = MCS.Storage.get();
        showScreen('play');
        engine.startRun(st.selectedInsect, st.selectedMode);
      });
      $('btn-res-endless').addEventListener('click', () => {
        MCS.Audio.playClick();
        hideAllModals();
        engine.continueEndless();
      });
      $('btn-res-menu').addEventListener('click', () => {
        MCS.Audio.playClick();
        engine.stop();
        showScreen('menu');
      });

      // 鍵盤快捷鍵（1/2/3 選卡、R 重骰、Esc/P 暫停）
      root.addEventListener('keydown', (e) => {
        if (!$('scr-levelup').classList.contains('hidden')) {
          if (e.key === '1' || e.key === '2' || e.key === '3') {
            const idx = Number(e.key) - 1;
            if (lastLevelChoices && lastLevelChoices[idx]) {
              $('scr-levelup').classList.add('hidden');
              engine.applyChoice(lastLevelChoices[idx]);
              lastLevelChoices = null;
            }
          } else if (e.key === 'r' || e.key === 'R') {
            $('btn-reroll').click();
          }
          return;
        }
        if (e.code === 'Escape' || e.code === 'KeyP') {
          if (!$('scr-leaderboard').classList.contains('hidden')) {
            $('scr-leaderboard').classList.add('hidden');
            refreshMenu();
          } else if (!$('scr-recipes').classList.contains('hidden')) {
            $('btn-recipes-close').click();
          } else if (!$('scr-pause').classList.contains('hidden')) {
            $('btn-resume').click();
          } else if ($('scr-menu').classList.contains('hidden') && $('scr-result').classList.contains('hidden') && $('scr-chest').classList.contains('hidden')) {
            openPause();
          }
        }
      });

      menuAnimId = root.requestAnimationFrame(drawPreviewLoops);
    }

    return {
      showScreen,
      refreshMenu,
      updateHud,
      showBossBanner,
      showLevelUp,
      showChest,
      showResult,
      bindEvents,
      destroy: () => {
        if (menuAnimId !== null) root.cancelAnimationFrame(menuAnimId);
      },
    };
  }

  MCS.UI = { createUI };
})(typeof window !== 'undefined' ? window : globalThis);
