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

  function renderEquipIcon(slotId, rarity, size) {
    const SP = MCS.Sprites;
    if (SP && SP.getEquipIconHtml) return SP.getEquipIconHtml(slotId, rarity, { size: size });
    if (SP && SP.getEquipmentSvg) return SP.getEquipmentSvg(slotId, rarity, { size: size });
    return '';
  }

  function renderChoiceIcon(item, size) {
    const SP = MCS.Sprites;
    if (!SP || !item) return item ? item.emoji : '';
    const s = size || 40;
    if (item.type === 'evolve' && SP.getWeaponIconHtml && item.id) {
      return SP.getWeaponIconHtml(item.id, true, { size: s, fallback: item.emoji });
    }
    if ((item.type === 'weapon_up' || item.type === 'weapon_new') && SP.getWeaponIconHtml && item.id) {
      return SP.getWeaponIconHtml(item.id, false, { size: s, fallback: item.emoji });
    }
    if ((item.type === 'passive_up' || item.type === 'passive_new') && SP.getPassiveIconHtml && item.id) {
      return SP.getPassiveIconHtml(item.id, { size: s, fallback: item.emoji });
    }
    if ((item.type === 'bonus' || item.type === 'coins') && SP.getPropIconHtml) {
      const kind = item.id === 'heal' ? 'heal' : 'coin';
      return SP.getPropIconHtml(kind, { size: s, fallback: item.emoji });
    }
    return item.emoji || '';
  }

  function createUI(engine) {
    let previewInsectId = MCS.Storage.get().selectedInsect;
    let bugdexSelectedId = previewInsectId;
    let bugdexFilter = 'all';
    let bugdexGearSlot = null;
    let quizIndex = 0;
    let quizFeedback = null;
    let quizMode = 'practice'; // 'practice' | 'challenge'
    let quizChallenge = null;
    let achTab = 'daily'; // 'daily' | 'ach'
    let bellTempC = 25;
    let recipesReturnToPause = false;
    let guideSlideIdx = 0;
    let guideReturnToPause = false;
    const GUIDE_SEEN_KEY = 'mcs_guide_seen_v1';
    let gachaPool = 'insect'; // 'insect' | 'equip'
    let vaultCharId = null;
    let vaultSort = 'obtained_desc';
    let vaultFilterInsect = 'all';
    let vaultFilterSlot = 'all';
    let vaultFilterRarity = 'all';
    let lbPeriod = 'today';
    let lbGrade = 'all';
    let lbReqId = 0;
    let pendingLbSubmit = null;
    let waveBuf = new Uint8Array(128);
    let menuAnimId = null;
    let lastUiPreviewAt = 0;
    let bossBannerTimer = null;
    let lastLevelChoices = null;
    let chestOpenedAt = 0;
    let fiveEvoState = null;
    let pendingConfirmFn = null;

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
        'scr-levelup', 'scr-chest', 'scr-five-evo', 'scr-bugdex', 'scr-upgrades',
        'scr-gacha', 'scr-vault', 'scr-achievements', 'scr-pause', 'scr-result', 'scr-login', 'scr-recipes', 'scr-leaderboard', 'scr-lb-char', 'scr-confirm', 'scr-guide',
      ];
      for (const id of ids) {
        const el = $(id);
        if (el) el.classList.add('hidden');
      }
      pendingConfirmFn = null;
      fiveEvoState = null;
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
        const isAdmin = MCS.Auth.isAdminAccount && MCS.Auth.isAdminAccount(status.user.account);
        barLabel.textContent = isAdmin
          ? '👑 ' + displayName + '（不計入排行榜）'
          : '🎓 ' + displayName + '（' + status.user.account + '）';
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
      if ($('menu-vault-count')) {
        const invCount = Array.isArray(st.equipmentInventory) ? st.equipmentInventory.length : 0;
        $('menu-vault-count').textContent = invCount;
      }
      if ($('menu-partner-gear-count') && MCS.Storage.getCharacterGearBonuses) {
        const gb = MCS.Storage.getCharacterGearBonuses(ins.id);
        $('menu-partner-gear-count').textContent = gb.equippedCount + '/7';
      }
      $('menu-best-time').textContent = formatTime(st.bestTime);
      $('menu-best-kills').textContent = st.bestKills;
      $('menu-clears').textContent = st.clears;

      const dailyStatus = MCS.Storage.getDailyMissionStatus ? MCS.Storage.getDailyMissionStatus() : { claimableCount: 0 };
      const achClaimable = MCS.Storage.getClaimableAchievements().length;
      const totalClaimable = dailyStatus.claimableCount + achClaimable;
      const badge = $('ach-badge');
      if (totalClaimable > 0) {
        badge.textContent = totalClaimable;
        badge.classList.remove('hidden');
      } else {
        badge.classList.add('hidden');
      }

      const bugdexBadge = $('bugdex-badge');
      if (bugdexBadge && MCS.Storage.getQuizMilestoneStatus) {
        const qMs = MCS.Storage.getQuizMilestoneStatus();
        if (qMs.claimableCount > 0) {
          bugdexBadge.textContent = qMs.claimableCount;
          bugdexBadge.classList.remove('hidden');
        } else {
          bugdexBadge.classList.add('hidden');
        }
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
          (m.hellMode ? 'is-hell ' : '') +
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
      const nowMs = performance.now();
      const t = nowMs / 1000;
      const shouldDrawMenuOrDex = nowMs - lastUiPreviewAt >= 38;
      if (shouldDrawMenuOrDex) lastUiPreviewAt = nowMs;

      // 主選單夥伴動態預覽（約 26fps 且圖鑑未覆蓋時才重繪，降低主畫面與選單 CPU 負擔）
      const menuCanvas = $('menu-partner-canvas');
      if (shouldDrawMenuOrDex && menuCanvas && !$('scr-menu').classList.contains('hidden')) {
        const ctx = menuCanvas.getContext('2d');
        ctx.clearRect(0, 0, menuCanvas.width, menuCanvas.height);
        const goldGlow = MCS.Sprites.getGlowSprite && MCS.Sprites.getGlowSprite('gold');
        if (goldGlow) {
          ctx.drawImage(goldGlow, menuCanvas.width / 2 - 80, menuCanvas.height / 2 - 76, 160, 160);
        } else {
          const g = ctx.createRadialGradient(
            menuCanvas.width / 2, menuCanvas.height / 2 + 4, 8,
            menuCanvas.width / 2, menuCanvas.height / 2 + 4, 80
          );
          g.addColorStop(0, 'rgba(255, 226, 122, 0.35)');
          g.addColorStop(1, 'rgba(255, 226, 122, 0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, menuCanvas.width, menuCanvas.height);
        }
        if (MCS.Sprites.drawCharacterPortrait) {
          MCS.Sprites.drawCharacterPortrait(ctx, previewInsectId, menuCanvas.width / 2, menuCanvas.height / 2 + 2, 152, t);
        } else {
          MCS.Sprites.drawInsect(ctx, previewInsectId, menuCanvas.width / 2, menuCanvas.height / 2 + 6, 2.55, t);
        }
      }

      // 圖鑑角色預覽 & 示波器波形
      if (shouldDrawMenuOrDex && !$('scr-bugdex').classList.contains('hidden')) {
        const dCanvas = $('bugdex-sprite-canvas');
        if (dCanvas) {
          const ctx = dCanvas.getContext('2d');
          ctx.clearRect(0, 0, dCanvas.width, dCanvas.height);
          if (MCS.Sprites.drawCharacterPortrait) {
            MCS.Sprites.drawCharacterPortrait(ctx, bugdexSelectedId, dCanvas.width / 2, dCanvas.height / 2 + 2, 88, t, { shadow: false });
          } else {
            MCS.Sprites.drawInsect(ctx, bugdexSelectedId, dCanvas.width / 2, dCanvas.height / 2 + 4, 2.3, t);
          }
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

      // 五種金色招式集齊大合奏動畫
      const fiveCanvas = $('five-evo-canvas');
      if (fiveCanvas && $('scr-five-evo') && !$('scr-five-evo').classList.contains('hidden') && fiveEvoState) {
        drawFiveEvoCanvas(fiveCanvas, t, fiveEvoState);
      }

      menuAnimId = root.requestAnimationFrame(drawPreviewLoops);
    }

    function drawFiveEvoCanvas(canvas, t, anim) {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const D = MCS.Data;
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2 + 4;
      const el = Math.max(0, t - anim.startedAt);

      // 夏夜星空底景
      const bg = ctx.createRadialGradient(cx, cy, 12, cx, cy, w * 0.65);
      bg.addColorStop(0, '#22543d');
      bg.addColorStop(0.55, '#113025');
      bg.addColorStop(1, '#081711');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 閃爍星點與飄浮音符
      for (let i = 0; i < 24; i++) {
        const sx = ((i * 97 + 41) % (w - 20)) + 10;
        const sy = ((i * 53 + 23) % (h - 20)) + 10;
        const tw = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * 3.2 + i * 1.3));
        ctx.fillStyle = i % 3 === 0 ? `rgba(254, 240, 138, ${tw})` : `rgba(167, 243, 208, ${tw * 0.75})`;
        ctx.beginPath();
        ctx.arc(sx, sy, (i % 2) + 1.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // 階段一：雙層金色合奏五芒星陣展開 (0.0s -> 0.8s)
      const ringProg = Math.min(1, el / 0.7);
      const easeRing = 1 - Math.pow(1 - ringProg, 3);
      const outerR = 104 * easeRing;
      const innerR = 64 * easeRing;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.28);
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.5)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.75)';
      ctx.beginPath();
      ctx.arc(0, 0, outerR + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 五角星連線
      const pts = [];
      for (let i = 0; i < 5; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        pts.push({ x: Math.cos(ang) * outerR, y: Math.sin(ang) * outerR });
      }
      if (easeRing > 0.15) {
        ctx.strokeStyle = 'rgba(255, 209, 102, 0.36)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
          const a = pts[i];
          const b = pts[(i + 2) % 5];
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
      }
      ctx.restore();

      // 五行金色共鳴匯聚光束 (el >= 1.95s)
      const beamAlpha = el >= 1.95 ? Math.min(1, (el - 1.95) / 0.55) : 0;
      const rotBase = t * 0.28;
      const dockedPts = [];
      for (let i = 0; i < 5; i++) {
        const ang = rotBase - Math.PI / 2 + (i * Math.PI * 2) / 5;
        dockedPts.push({ x: cx + Math.cos(ang) * outerR, y: cy + Math.sin(ang) * outerR });
      }
      if (beamAlpha > 0) {
        ctx.save();
        for (let i = 0; i < 5; i++) {
          const pt = dockedPts[i];
          const grad = ctx.createLinearGradient(pt.x, pt.y, cx, cy);
          grad.addColorStop(0, `rgba(254, 240, 138, ${0.85 * beamAlpha})`);
          grad.addColorStop(1, `rgba(245, 158, 11, ${0.25 * beamAlpha})`);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 3.5 + Math.sin(t * 9 + i) * 1.2;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(cx, cy);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 中央鳴蟲主角金色氣場
      const heroGlowR = innerR + 18 + Math.sin(t * 6) * 5;
      const heroGlow = ctx.createRadialGradient(cx, cy, 8, cx, cy, Math.max(12, heroGlowR));
      heroGlow.addColorStop(0, `rgba(254, 240, 138, ${0.42 + beamAlpha * 0.3})`);
      heroGlow.addColorStop(0.65, 'rgba(255, 209, 102, 0.16)');
      heroGlow.addColorStop(1, 'rgba(255, 209, 102, 0)');
      ctx.fillStyle = heroGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(12, heroGlowR), 0, Math.PI * 2);
      ctx.fill();

      if (MCS.Sprites && MCS.Sprites.drawCharacterPortrait) {
        MCS.Sprites.drawCharacterPortrait(ctx, anim.insectId, cx, cy, 114, t, { shadow: false });
      } else if (MCS.Sprites && MCS.Sprites.drawInsect) {
        MCS.Sprites.drawInsect(ctx, anim.insectId, cx, cy, 2.25, t, { shadow: false });
      }

      // 階段二：五枚金色大合奏招式逐一飛入定位 (0.45s + i * 0.28s)
      const count = Math.min(5, anim.ids.length);
      for (let i = 0; i < count; i++) {
        const wId = anim.ids[i];
        const def = D.WEAPON_MAP[wId];
        const enterStart = 0.42 + i * 0.26;
        const flyP = Math.max(0, Math.min(1, (el - enterStart) / 0.42));
        if (flyP <= 0) continue;
        const ease = 1 - Math.pow(1 - flyP, 3);
        const targetPt = dockedPts[i];
        const startX = cx + Math.cos(-Math.PI / 2 + (i * Math.PI * 2) / 5) * 260;
        const startY = cy + Math.sin(-Math.PI / 2 + (i * Math.PI * 2) / 5) * 210;
        const px = startX + (targetPt.x - startX) * ease;
        const py = startY + (targetPt.y - startY) * ease;

        // 剛落地脈衝光圈
        const settleAge = el - (enterStart + 0.42);
        if (settleAge >= 0 && settleAge < 0.6) {
          const sr = 22 + settleAge * 58;
          ctx.strokeStyle = `rgba(254, 240, 138, ${Math.max(0, 1 - settleAge / 0.6)})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(px, py, sr, 0, Math.PI * 2);
          ctx.stroke();
        }

        // 徽章底圓
        ctx.save();
        ctx.translate(px, py);
        ctx.fillStyle = '#fef08a';
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const img = anim.imgs[wId];
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, -17, -17, 34, 34);
        } else {
          ctx.font = '20px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(def ? def.emoji : '🌟', 0, 1);
        }
        ctx.restore();
      }

      // 階段三：大合奏完成瞬間金白閃耀波 (2.1s -> 2.8s)
      if (el >= 2.1 && el <= 2.95) {
        const flashT = (el - 2.1) / 0.85;
        const waveR = 24 + flashT * 260;
        ctx.strokeStyle = `rgba(254, 249, 195, ${Math.max(0, (1 - flashT) * 0.9)})`;
        ctx.lineWidth = 6 * (1 - flashT * 0.6);
        ctx.beginPath();
        ctx.arc(cx, cy, waveR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 飄浮動態音符裝飾
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      for (let m = 0; m < 6; m++) {
        const ang = t * 1.4 + (m * Math.PI) / 3;
        const mx = cx + Math.cos(ang) * (outerR + 36);
        const my = cy + Math.sin(ang) * (outerR * 0.78 + 20) + Math.sin(t * 4 + m) * 4;
        ctx.fillStyle = m % 2 === 0 ? '#fde047' : '#80ed99';
        ctx.fillText(m % 2 === 0 ? '♪' : '♫', mx, my);
      }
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
          const wIcon = MCS.Sprites && MCS.Sprites.getWeaponIconHtml
            ? MCS.Sprites.getWeaponIconHtml(w.id, w.evolved, { size: 28, fallback: w.evolved ? '🌟' : def.emoji })
            : (w.evolved ? '🌟' : def.emoji);
          wHtml.push(
            '<div class="slot ' + (w.evolved ? 'evolved' : '') + '" title="' +
              escapeHtml(w.evolved ? def.evolution.name : def.name) + '">' +
              '<span class="slot-icon-wrap">' + wIcon + '</span>' +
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
          const pIcon = MCS.Sprites && MCS.Sprites.getPassiveIconHtml
            ? MCS.Sprites.getPassiveIconHtml(p.id, { size: 24, fallback: def.emoji })
            : def.emoji;
          pHtml.push(
            '<div class="slot passive" title="' + escapeHtml(def.name) + '">' +
              '<span class="slot-icon-wrap">' + pIcon + '</span><b>L' + p.level + '</b></div>'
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
            '<div class="choice-emoji">' + renderChoiceIcon(c, 52) + '</div>' +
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
          const picked = choices[idx];
          lastLevelChoices = null;
          $('scr-levelup').classList.add('hidden');
          engine.applyChoice(picked);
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
            '<span class="chest-emoji">' + renderChoiceIcon(r, 42) + '</span>' +
            '<div><b>' + escapeHtml(r.title) + '</b><p>' + escapeHtml(r.desc || '') + '</p></div></div>'
        )
        .join('');
      $('chest-coins').textContent = '+' + chestRes.coins + ' 金音幣';
      chestOpenedAt = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      $('scr-chest').classList.remove('hidden');
    }

    // 集齊五種金色進化招式・特殊大合奏動畫彈窗
    function showFiveEvo(evolvedIds) {
      const D = MCS.Data;
      const SP = MCS.Sprites;
      const st = engine.getState ? engine.getState() : null;
      const ids = (Array.isArray(evolvedIds) && evolvedIds.length > 0
        ? evolvedIds
        : (st ? st.weapons.filter((w) => w.evolved).map((w) => w.id) : [])
      ).slice(0, D.MAX_WEAPON_SLOTS);

      const imgs = {};
      if (typeof Image !== 'undefined' && SP && SP.getWeaponIconUrl) {
        for (const id of ids) {
          const im = new Image();
          im.decoding = 'async';
          im.src = SP.getWeaponIconUrl(id, true);
          imgs[id] = im;
        }
      }
      fiveEvoState = {
        ids,
        startedAt: (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000,
        insectId: st ? st.insectId : MCS.Storage.get().selectedInsect,
        imgs,
      };

      const listEl = $('five-evo-list');
      if (listEl) {
        listEl.innerHTML = ids
          .map((id) => {
            const def = D.WEAPON_MAP[id];
            if (!def) return '';
            const icon = SP && SP.getWeaponIconHtml
              ? SP.getWeaponIconHtml(id, true, { size: 40, fallback: '🌟' })
              : '🌟';
            return (
              '<div class="five-evo-pill">' +
              icon +
              '<b>' + escapeHtml(def.evolution.name) + '</b>' +
              '</div>'
            );
          })
          .join('');
      }
      if ($('scr-five-evo')) {
        $('scr-five-evo').classList.remove('hidden');
      }
    }

    // 鳴蟲圖鑑＆夥伴選擇（含發聲原理 + Web Audio 試聽 + 鈴蟲氣溫計！）
    function openBugdex(selectedId) {
      if (selectedId) bugdexSelectedId = selectedId;
      else bugdexSelectedId = MCS.Storage.get().selectedInsect;
      bugdexGearSlot = null;
      renderBugdex();
      $('scr-bugdex').classList.remove('hidden');
    }

    function renderBugdexGear(insectId) {
      const box = $('bugdex-gear-box');
      if (!box) return;
      const D = MCS.Data;
      const st = MCS.Storage.get();
      const unlocked = st.unlockedInsects.includes(insectId);
      if (!unlocked) {
        box.classList.add('hidden');
        return;
      }
      box.classList.remove('hidden');

      const ownedForChar = st.equipmentInventory.filter((x) => x.insectId === insectId);
      const bonuses = MCS.Storage.getCharacterGearBonuses(insectId);
      if ($('bugdex-gear-count')) {
        $('bugdex-gear-count').textContent = bonuses.equippedCount + '/7';
      }
      if ($('btn-bugdex-auto-equip')) {
        $('btn-bugdex-auto-equip').disabled = ownedForChar.length === 0;
      }

      const slotsEl = $('bugdex-gear-slots');
      if (slotsEl) {
        slotsEl.innerHTML = D.EQUIP_SLOTS.map((sl) => {
          const eq = MCS.Storage.getEquippedItem(insectId, sl.id);
          const spareCount = ownedForChar.filter((x) => x.slot === sl.id).length;
          const isActiveSlot = bugdexGearSlot === sl.id;
          const icon = renderEquipIcon(sl.id, eq ? eq.rarity : 'EMPTY', 32) || sl.emoji;
          if (eq) {
            return (
              '<button type="button" class="vault-slot dex-gear-slot filled rarity-border-' + eq.rarity + (isActiveSlot ? ' active-slot' : '') +
              '" data-dex-slot="' + sl.id + '" title="點擊查看或升級「' + escapeHtml(sl.name) + '」（已穿戴裝備無法卸下）">' +
              '<span class="rarity-badge rarity-' + eq.rarity + '" style="font-size:0.58rem;padding:1px 4px">' + eq.rarity + ' +' + eq.level + '</span>' +
              '<span class="vault-slot-icon">' + icon + '</span>' +
              '<b>' + escapeHtml(sl.name) + '</b>' +
              '</button>'
            );
          }
          return (
            '<button type="button" class="vault-slot dex-gear-slot' + (isActiveSlot ? ' active-slot' : '') +
            '" data-dex-slot="' + sl.id + '" title="點擊穿戴「' + escapeHtml(sl.name) + '」">' +
            '<span class="vault-slot-icon" style="opacity:0.75">' + icon + '</span>' +
            '<b>' + escapeHtml(sl.name) + '</b>' +
            '<small class="muted">' + (spareCount > 0 ? spareCount + '件可穿' : '未穿戴') + '</small>' +
            '</button>'
          );
        }).join('');

        slotsEl.querySelectorAll('button[data-dex-slot]').forEach((btn) => {
          btn.addEventListener('click', () => {
            MCS.Audio.unlock();
            MCS.Audio.playClick();
            const slId = btn.dataset.dexSlot;
            bugdexGearSlot = bugdexGearSlot === slId ? null : slId;
            renderBugdexGear(insectId);
          });
        });
      }

      const summaryEl = $('bugdex-gear-summary');
      if (summaryEl) {
        summaryEl.textContent = bonuses.equippedCount > 0
          ? '裝備加成（自動穿上更高級・已裝備鎖定不可卸下）：' + D.formatEquipStatsText(bonuses)
          : '尚未穿戴專屬裝備（點選上方部位即可穿戴，抽出更高級裝備也會自動穿上）';
      }

      const pickerEl = $('bugdex-gear-picker');
      if (!pickerEl) return;
      if (!bugdexGearSlot || !D.EQUIP_SLOT_MAP[bugdexGearSlot]) {
        pickerEl.classList.add('hidden');
        pickerEl.innerHTML = '';
        return;
      }

      const slotDef = D.EQUIP_SLOT_MAP[bugdexGearSlot];
      const curEq = MCS.Storage.getEquippedItem(insectId, bugdexGearSlot);
      const candidates = ownedForChar
        .filter((x) => x.slot === bugdexGearSlot)
        .sort((a, b) => {
          const aEq = curEq && curEq.uid === a.uid ? 1 : 0;
          const bEq = curEq && curEq.uid === b.uid ? 1 : 0;
          if (bEq !== aEq) return bEq - aEq;
          return (D.getEquipPowerScore(b) - D.getEquipPowerScore(a)) || (b.obtainedAt - a.obtainedAt);
        });

      const listHtml = candidates.length === 0
        ? '<div class="muted" style="font-size:0.8rem;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">' +
          '<span>尚無此角色的「' + escapeHtml(slotDef.name) + '」專屬裝備</span>' +
          '<button type="button" class="btn small gold" data-dex-go-gacha="1">🎁 前往裝備扭蛋</button></div>'
        : '<div class="dex-gear-cand-list">' + candidates.map((item) => {
          const isEq = Boolean(curEq && curEq.uid === item.uid);
          const rarDef = D.EQUIP_RARITY_MAP[item.rarity];
          const icon = renderEquipIcon(item.slot, item.rarity, 36) || slotDef.emoji;
          const statText = D.formatEquipStatsText(D.getEquipStats(item));
          const canUpgrade = !curEq || (MCS.Storage.canReplaceEquippedItem && MCS.Storage.canReplaceEquippedItem(item, curEq));
          const btnHtml = isEq
            ? '<button type="button" class="btn small secondary" disabled title="已穿戴裝備無法卸下">🔒 裝備中</button>'
            : canUpgrade
              ? '<button type="button" class="btn small primary" data-dex-equip="' + item.uid + '">' + (curEq ? '升級替換' : '裝備') + '</button>'
              : '<button type="button" class="btn small secondary" disabled title="不可替換為同級或較低階裝備">已穿更佳</button>';
          return (
            '<div class="dex-gear-cand rarity-border-' + item.rarity + (isEq ? ' is-equipped' : '') + '">' +
            icon +
            '<div class="dex-gear-cand-info">' +
            '<b><span class="rarity-badge rarity-' + item.rarity + '" style="font-size:0.62rem;padding:1px 5px">' + item.rarity + '</span> ' +
            escapeHtml(D.getEquipDisplayName(item)) + ' +' + item.level + (isEq ? '（裝備中）' : '') + '</b>' +
            '<small>' + escapeHtml(statText) + (rarDef ? '｜' + escapeHtml(rarDef.name) : '') + '</small>' +
            '</div>' +
            btnHtml +
            '</div>'
          );
        }).join('') + '</div>';

      pickerEl.innerHTML =
        '<div class="dex-gear-picker-head">' +
        '<b>' + slotDef.emoji + '「' + escapeHtml(slotDef.name) + '」專屬裝備清單</b>' +
        '<button type="button" class="btn small secondary" data-dex-picker-close="1">收合</button>' +
        '</div>' +
        listHtml;
      pickerEl.classList.remove('hidden');

      const closePickerBtn = pickerEl.querySelector('[data-dex-picker-close]');
      if (closePickerBtn) {
        closePickerBtn.addEventListener('click', () => {
          MCS.Audio.playClick();
          bugdexGearSlot = null;
          renderBugdexGear(insectId);
        });
      }
      const goGachaBtn = pickerEl.querySelector('[data-dex-go-gacha]');
      if (goGachaBtn) {
        goGachaBtn.addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          $('scr-bugdex').classList.add('hidden');
          openGacha('equip');
        });
      }
      pickerEl.querySelectorAll('button[data-dex-equip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          MCS.Audio.unlock();
          const res = MCS.Storage.equipItem(btn.dataset.dexEquip);
          if (res.ok) {
            MCS.Audio.playClick();
            showToast('已穿戴「' + D.getEquipDisplayName(res.item) + '」');
            renderBugdexGear(insectId);
            refreshMenu();
          } else if (res.reason === 'cannot_downgrade') {
            showToast('不可替換為同級或較低階裝備');
          }
        });
      });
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
      const SP = MCS.Sprites;
      grid.innerHTML = filtered.map((ins) => {
        const unlocked = st.unlockedInsects.includes(ins.id);
        const listened = st.listenedInsects.includes(ins.id);
        const selected = bugdexSelectedId === ins.id;
        const portraitHtml = SP && SP.getCharacterIconHtml
          ? SP.getCharacterIconHtml(ins.id, { size: 62, className: 'dex-thumb' + (unlocked ? '' : ' sil-canvas') })
          : '<canvas class="dex-thumb' + (unlocked ? '' : ' sil-canvas') + '" width="64" height="56" data-sprite="' + ins.id + '"></canvas>';
        return (
          '<button type="button" class="dex-card ' +
          (selected ? 'selected ' : '') +
          (unlocked ? '' : 'locked') +
          '" data-id="' + ins.id + '">' +
          '<span class="dex-rarity ' + (unlocked ? ins.rarity : '') + '">' + (unlocked ? ins.rarity : '?') + '</span>' +
          (unlocked && listened ? '<span class="dex-listened" title="已試聽叫聲">♪</span>' : '') +
          portraitHtml +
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
          bugdexGearSlot = null;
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
        renderBugdexGear(ins.id);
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
      renderBugdexGear(ins.id);
    }

    function shuffleCopy(list) {
      const arr = list.slice();
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      return arr;
    }

    function startQuizChallenge(tierId) {
      const D = MCS.Data;
      const tier = (D.QUIZ_CHALLENGE_TIERS || []).find((t) => t.id === tierId);
      if (!tier) return;
      const pool = shuffleCopy(D.QUIZZES || []);
      const questions = pool.slice(0, Math.min(tier.questionCount, pool.length));
      quizMode = 'challenge';
      quizFeedback = null;
      quizChallenge = {
        tierId: tier.id,
        questions,
        index: 0,
        correctCount: 0,
        combo: 0,
        maxCombo: 0,
        startedAt: Date.now(),
        answeredCurrent: false,
        chosenIdx: -1,
        isCorrect: false,
        firstTimeCoins: 0,
        result: null,
      };
      renderWiki();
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

      // 累計答題里程碑獎勵條
      const msEl = $('wiki-quiz-milestones');
      if (msEl && MCS.Storage.getQuizMilestoneStatus) {
        const msStatus = MCS.Storage.getQuizMilestoneStatus();
        msEl.innerHTML = msStatus.milestones
          .map((m) => {
            const rewardText = m.equipRarity
              ? '+' + m.coins + '♪ ＋ ' + m.equipRarity + '以上裝備'
              : '+' + m.coins + '♪';
            const cls = m.claimed ? 'claimed' : m.reached ? 'ready' : '';
            const btnText = m.claimed
              ? '已領取 ✓'
              : m.reached
                ? '領取獎勵'
                : '進度 ' + Math.min(m.answeredCount, m.count) + '/' + m.count;
            return (
              '<div class="quiz-ms-card ' + cls + '">' +
              '<div class="quiz-ms-head"><span>' + m.emoji + ' ' + escapeHtml(m.name) + '</span><span>' + rewardText + '</span></div>' +
              '<small class="muted">' + escapeHtml(m.desc) + '</small>' +
              '<button type="button" class="btn small ' + (m.claimed ? 'secondary' : m.reached ? 'gold' : 'secondary') + '" data-quiz-ms="' + m.id + '" ' +
              (m.reached && !m.claimed ? '' : 'disabled') + '>' + btnText + '</button>' +
              '</div>'
            );
          })
          .join('');

        msEl.querySelectorAll('button[data-quiz-ms]').forEach((btn) => {
          btn.addEventListener('click', () => {
            MCS.Audio.unlock();
            const res = MCS.Storage.claimQuizMilestone(btn.dataset.quizMs);
            if (!res.ok) return;
            if (res.equipItem) {
              MCS.Audio.playEvolve();
              showToast('🎁 里程碑達標！+' + res.coinsAdded + ' 金音幣＆獲得「' + D.getEquipDisplayName(res.equipItem) + '」！');
            } else {
              MCS.Audio.playChest();
              showToast('🎉 里程碑達標！獲得 +' + res.coinsAdded + ' 金音幣！');
            }
            $('bugdex-coins').textContent = MCS.Storage.get().coins;
            renderWiki();
            refreshMenu();
          });
        });
      }

      // 模式切換列（自由練習／初階闖關／大師全能戰）
      const modesEl = $('wiki-quiz-modes');
      if (modesEl) {
        const dailyClears = (st.daily && st.daily.dayKey === MCS.Storage.getDayKey() && Array.isArray(st.daily.quizDailyClears))
          ? st.daily.quizDailyClears
          : [];
        const firstClears = Array.isArray(st.quizChallengeClears) ? st.quizChallengeClears : [];
        const tiers = D.QUIZ_CHALLENGE_TIERS || [];
        modesEl.innerHTML =
          '<button type="button" class="quiz-mode-btn ' + (quizMode === 'practice' ? 'active' : '') + '" data-qmode="practice">' +
          '<b>📖 自由練習模式</b>' +
          '<small>10 題自由翻閱・首次答對 +20♪</small>' +
          '</button>' +
          tiers.map((t) => {
            const active = quizMode === 'challenge' && quizChallenge && quizChallenge.tierId === t.id;
            const isFirstPending = !firstClears.includes(t.id);
            const isDailyDone = dailyClears.includes(t.id);
            const sub = (isFirstPending ? '首通 +' + t.firstClearCoins + '♪' + (t.firstClearRarity ? '+' + t.firstClearRarity + '裝' : '') + '｜' : '') +
              (isDailyDone ? '今日闖關已領 ✓' : '每日獎勵 +' + t.dailyCoins + '♪');
            return (
              '<button type="button" class="quiz-mode-btn ' + (active ? 'active' : '') + '" data-qtier="' + t.id + '">' +
              '<b>' + t.emoji + ' ' + escapeHtml(t.name) + '</b>' +
              '<small>' + escapeHtml(sub) + '</small>' +
              '</button>'
            );
          }).join('');

        modesEl.querySelectorAll('button[data-qmode="practice"]').forEach((btn) => {
          btn.addEventListener('click', () => {
            MCS.Audio.unlock();
            MCS.Audio.playClick();
            quizMode = 'practice';
            quizChallenge = null;
            quizFeedback = null;
            renderWiki();
          });
        });
        modesEl.querySelectorAll('button[data-qtier]').forEach((btn) => {
          btn.addEventListener('click', () => {
            MCS.Audio.unlock();
            MCS.Audio.playClick();
            startQuizChallenge(btn.dataset.qtier);
          });
        });
      }

      const navEl = $('wiki-quiz-nav');
      const cardEl = $('wiki-quiz-card');

      // 問答連戰闖關視圖
      if (quizMode === 'challenge' && quizChallenge) {
        navEl.classList.add('hidden');
        const tier = (D.QUIZ_CHALLENGE_TIERS || []).find((t) => t.id === quizChallenge.tierId);
        if (quizChallenge.result) {
          const r = quizChallenge.result;
          const elapsedSec = Math.max(1, Math.round((quizChallenge.finishedAt - quizChallenge.startedAt) / 1000));
          const tags = [];
          if (r.coinsAdded > 0) tags.push('💰 共獲得 +' + r.coinsAdded + ' 金音幣');
          if (quizChallenge.firstTimeCoins > 0) tags.push('💡 新題目獎勵 +' + quizChallenge.firstTimeCoins + '♪');
          if (r.firstClear) tags.push('🏅 首次過關達成！');
          if (r.dailyClear) tags.push('📅 今日闖關首勝！');
          if (r.perfectBonus) tags.push('👑 滿分 S 級加碼！');
          if (r.equipItem) tags.push('🎁 獲得專屬裝備：' + D.getEquipDisplayName(r.equipItem));

          cardEl.innerHTML =
            '<div class="quiz-result-card">' +
            '<div class="quiz-result-head">' +
            '<div><h4 style="margin:0">' + (r.passed ? '🎉 闖關成功！' : '💪 差一點點，再接再厲！') + ' — ' + escapeHtml(tier ? tier.name : '') + '</h4>' +
            '<small class="muted">答對 ' + r.correct + ' / ' + r.total + ' 題（過關門檻 ' + (tier ? tier.passScore : 0) + ' 題）・最高連擊 ' + quizChallenge.maxCombo + '・耗時 ' + elapsedSec + ' 秒</small></div>' +
            '<div class="quiz-rank-badge rank-' + r.rank + '">' + r.rank + '</div>' +
            '</div>' +
            (tags.length > 0
              ? '<div class="quiz-reward-tags">' + tags.map((tg) => '<span class="quiz-reward-tag">' + escapeHtml(tg) + '</span>').join('') + '</div>'
              : '<div class="muted" style="font-size:0.84rem">本關今日獎勵已領取或未達過關門檻，仍可重複練習累積知識！</div>') +
            '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
            '<button type="button" class="btn gold" data-quiz-action="retry">🔄 再挑戰一次</button>' +
            '<button type="button" class="btn secondary" data-quiz-action="back">📖 回到自由練習</button>' +
            '</div></div>';

          const retryBtn = cardEl.querySelector('[data-quiz-action="retry"]');
          if (retryBtn) {
            retryBtn.addEventListener('click', () => {
              MCS.Audio.unlock();
              MCS.Audio.playClick();
              startQuizChallenge(quizChallenge.tierId);
            });
          }
          const backBtn = cardEl.querySelector('[data-quiz-action="back"]');
          if (backBtn) {
            backBtn.addEventListener('click', () => {
              MCS.Audio.unlock();
              MCS.Audio.playClick();
              quizMode = 'practice';
              quizChallenge = null;
              renderWiki();
            });
          }
          return;
        }

        const q = quizChallenge.questions[quizChallenge.index];
        if (!q) return;
        const total = quizChallenge.questions.length;
        const isLast = quizChallenge.index >= total - 1;
        const fbHtml = quizChallenge.answeredCurrent
          ? '<div class="quiz-feedback ' + (quizChallenge.isCorrect ? 'ok' : 'bad') + '">' +
            (quizChallenge.isCorrect ? '✓ 答對了！' : '✗ 答錯了，正確答案是 ' + String.fromCharCode(65 + q.answer) + '！') +
            escapeHtml(q.explanation) + '</div>' +
            '<div style="margin-top:10px;display:flex;justify-content:flex-end">' +
            '<button type="button" class="btn primary" data-quiz-action="next">' + (isLast ? '🏆 查看闖關結算' : '下一題 ➡') + '</button></div>'
          : '';

        cardEl.innerHTML =
          '<div class="quiz-challenge-bar">' +
          '<span>' + (tier ? tier.emoji + ' ' + escapeHtml(tier.name) : '') + '｜第 ' + (quizChallenge.index + 1) + ' / ' + total + ' 題</span>' +
          '<span>✓ 答對 ' + quizChallenge.correctCount + '｜🔥 連擊 ' + quizChallenge.combo + '</span>' +
          '<button type="button" class="btn small secondary" data-quiz-action="abort">結束返回</button>' +
          '</div>' +
          '<div class="quiz-q">' + escapeHtml(q.question) + '</div>' +
          '<div class="quiz-opts">' +
          q.options.map((opt, idx) => {
            let cls = 'quiz-opt';
            if (quizChallenge.answeredCurrent) {
              if (idx === q.answer) cls += ' correct';
              else if (idx === quizChallenge.chosenIdx) cls += ' wrong';
            }
            return '<button type="button" class="' + cls + '" data-ch-opt="' + idx + '" ' +
              (quizChallenge.answeredCurrent ? 'disabled' : '') + '>' +
              String.fromCharCode(65 + idx) + '. ' + escapeHtml(opt) + '</button>';
          }).join('') +
          '</div>' + fbHtml;

        const abortBtn = cardEl.querySelector('[data-quiz-action="abort"]');
        if (abortBtn) {
          abortBtn.addEventListener('click', () => {
            MCS.Audio.unlock();
            MCS.Audio.playClick();
            quizMode = 'practice';
            quizChallenge = null;
            renderWiki();
          });
        }
        cardEl.querySelectorAll('button[data-ch-opt]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (quizChallenge.answeredCurrent) return;
            MCS.Audio.unlock();
            const chosen = Number(btn.dataset.chOpt);
            const res = MCS.Storage.answerQuiz(q.id, chosen, { skipDailyCount: true });
            if (!res.ok) return;
            quizChallenge.answeredCurrent = true;
            quizChallenge.chosenIdx = chosen;
            quizChallenge.isCorrect = Boolean(res.correct);
            if (res.correct) {
              quizChallenge.correctCount += 1;
              quizChallenge.combo += 1;
              if (quizChallenge.combo > quizChallenge.maxCombo) quizChallenge.maxCombo = quizChallenge.combo;
              if (res.newlyRewarded) {
                quizChallenge.firstTimeCoins += res.reward;
                MCS.Audio.playChest();
              } else {
                MCS.Audio.playLevelUp();
              }
            } else {
              quizChallenge.combo = 0;
              MCS.Audio.playClick();
            }
            $('bugdex-coins').textContent = MCS.Storage.get().coins;
            renderWiki();
            refreshMenu();
          });
        });
        const nextBtn = cardEl.querySelector('[data-quiz-action="next"]');
        if (nextBtn) {
          nextBtn.addEventListener('click', () => {
            MCS.Audio.unlock();
            if (!isLast) {
              MCS.Audio.playClick();
              quizChallenge.index += 1;
              quizChallenge.answeredCurrent = false;
              quizChallenge.chosenIdx = -1;
              quizChallenge.isCorrect = false;
              renderWiki();
            } else {
              quizChallenge.finishedAt = Date.now();
              const finishRes = MCS.Storage.completeQuizChallenge(
                quizChallenge.tierId,
                quizChallenge.correctCount,
                quizChallenge.questions.length
              );
              quizChallenge.result = finishRes;
              if (finishRes.equipItem) {
                MCS.Audio.playEvolve();
                showToast('🎊 闖關成功！獲得「' + D.getEquipDisplayName(finishRes.equipItem) + '」！');
              } else if (finishRes.passed) {
                MCS.Audio.playChest();
                if (finishRes.coinsAdded > 0) showToast('🎉 闖關過關！獲得 +' + finishRes.coinsAdded + ' 金音幣！');
              } else {
                MCS.Audio.playClick();
              }
              $('bugdex-coins').textContent = MCS.Storage.get().coins;
              renderWiki();
              refreshMenu();
            }
          });
        }
        return;
      }

      // 自由練習模式
      navEl.classList.remove('hidden');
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
          refreshMenu();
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

    // 夏夜扭蛋屋（雙卡池：鳴蟲夥伴 / 專屬武具＆護甲）
    function openGacha(pool) {
      if (pool === 'insect' || pool === 'equip') gachaPool = pool;
      renderGacha();
      $('scr-gacha').classList.remove('hidden');
    }

    function renderGacha(lastResults) {
      const D = MCS.Data;
      const st = MCS.Storage.get();
      $('gacha-coins').textContent = st.coins;

      const tabsEl = $('gacha-tabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('button[data-pool]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.pool === gachaPool);
        });
      }

      const resBox = $('gacha-results');

      if (gachaPool === 'equip') {
        const remain = Math.max(1, D.EQUIP_GACHA_PITY_THRESHOLD - (st.equipGachaPity || 0));
        const invLen = Array.isArray(st.equipmentInventory) ? st.equipmentInventory.length : 0;
        $('gacha-pity').textContent =
          '距離保底必出 SR 以上專屬裝備還差 ' + remain + ' 抽｜稀有度 N / R / SR / SSR / UR｜收藏庫 ' + invLen + ' / ' + D.EQUIP_MAX_INVENTORY;
        $('btn-gacha-1').textContent = '單抽（' + D.EQUIP_GACHA_SINGLE_COST + ' ♪）';
        $('btn-gacha-5').textContent = '五連抽特惠（' + D.EQUIP_GACHA_MULTI_COST + ' ♪）';
        if ($('btn-gacha-100')) {
          $('btn-gacha-100').textContent = '百連抽狂歡（' + D.EQUIP_GACHA_MEGA_COST.toLocaleString() + ' ♪）';
          $('btn-gacha-100').disabled = st.coins < D.EQUIP_GACHA_MEGA_COST || invLen + 100 > D.EQUIP_MAX_INVENTORY;
        }
        $('btn-gacha-1').disabled = st.coins < D.EQUIP_GACHA_SINGLE_COST || invLen + 1 > D.EQUIP_MAX_INVENTORY;
        $('btn-gacha-5').disabled = st.coins < D.EQUIP_GACHA_MULTI_COST || invLen + 5 > D.EQUIP_MAX_INVENTORY;

        const isMega = Boolean(lastResults && lastResults.length > 10);
        resBox.classList.toggle('is-mega', isMega);

        if (lastResults && lastResults.length > 0 && lastResults[0].type === 'equip') {
          let displayList = lastResults;
          let summaryHtml = '';
          if (isMega) {
            const counts = { UR: 0, SSR: 0, SR: 0, R: 0, N: 0 };
            for (const r of lastResults) {
              if (counts[r.rarity] !== undefined) counts[r.rarity] += 1;
            }
            summaryHtml =
              '<div class="gacha-summary">🎊 專屬裝備百連抽戰果：' +
              'UR ×' + counts.UR + '｜SSR ×' + counts.SSR + '｜SR ×' + counts.SR + '｜R ×' + counts.R + '｜N ×' + counts.N +
              '（依稀有度由高到低排列）</div>';
            displayList = lastResults.slice().sort((a, b) => {
              const ra = D.EQUIP_RARITY_MAP[a.rarity] ? D.EQUIP_RARITY_MAP[a.rarity].rank : 0;
              const rb = D.EQUIP_RARITY_MAP[b.rarity] ? D.EQUIP_RARITY_MAP[b.rarity].rank : 0;
              return rb - ra;
            });
          }
          resBox.innerHTML = summaryHtml + displayList
            .map((r) => {
              const item = r.item;
              const slotDef = D.EQUIP_SLOT_MAP[item.slot];
              const rarDef = D.EQUIP_RARITY_MAP[item.rarity];
              const ins = D.INSECT_MAP[item.insectId];
              const statText = D.formatEquipStatsText(D.getEquipStats(item));
              const equipIcon = renderEquipIcon(item.slot, item.rarity, isMega ? 46 : 60) || (slotDef ? slotDef.emoji : '⚔️');
              return (
                '<div class="gacha-drop rarity-border-' + item.rarity + '">' +
                '<span class="dex-rarity rarity-badge rarity-' + item.rarity + '">' + item.rarity + ' ' + escapeHtml(rarDef ? rarDef.name : '') + '</span>' +
                '<div class="gacha-equip-icon">' + equipIcon + '</div>' +
                '<b>' + escapeHtml(r.label) + '</b>' +
                '<small>' + escapeHtml(slotDef ? slotDef.name : '') + '・專屬：' + escapeHtml(ins ? ins.name : '') + '</small>' +
                '<small style="color:var(--teal-dark);font-weight:700">' + escapeHtml(statText) + '</small>' +
                (r.autoEquipped ? '<small style="color:#b45309;font-weight:900">✨ 已自動穿上！</small>' : '') +
                '</div>'
              );
            })
            .join('');
        } else {
          resBox.innerHTML = '<p class="muted">可抽出 <b>武具、手部、腿部、頭部、胸部、腹部護甲、飾品</b> 共 7 個部位專屬冠名裝備（每隻角色不共用），分為 N／R／SR／SSR／UR 五個稀有度，抽到後可前往「裝備收藏庫」強化至 +10！</p>';
        }
        return;
      }

      const remain = Math.max(1, D.GACHA_PITY_THRESHOLD - st.gachaPity);
      const lockedCount = D.INSECTS.length - st.unlockedInsects.length;
      $('gacha-pity').textContent = lockedCount > 0
        ? '距離保底必出未解鎖鳴蟲或蟀王還差 ' + remain + ' 抽（剩餘 ' + lockedCount + ' 位可解鎖）'
        : '恭喜！全部 ' + D.INSECTS.length + ' 位夥伴皆已解鎖！現在可抽出強化秘笈與高額金音幣。';

      $('btn-gacha-1').textContent = '單抽（' + D.GACHA_SINGLE_COST + ' ♪）';
      $('btn-gacha-5').textContent = '五連抽特惠（' + D.GACHA_MULTI_COST + ' ♪）';
      if ($('btn-gacha-100')) {
        $('btn-gacha-100').textContent = '百連抽狂歡（' + D.GACHA_MEGA_COST.toLocaleString() + ' ♪）';
        $('btn-gacha-100').disabled = st.coins < D.GACHA_MEGA_COST;
      }
      $('btn-gacha-1').disabled = st.coins < D.GACHA_SINGLE_COST;
      $('btn-gacha-5').disabled = st.coins < D.GACHA_MULTI_COST;

      const isMegaInsect = Boolean(lastResults && lastResults.length > 10);
      resBox.classList.toggle('is-mega', isMegaInsect);

      if (lastResults && lastResults.length > 0 && lastResults[0].type !== 'equip') {
        let displayList = lastResults;
        let summaryHtml = '';
        if (isMegaInsect) {
          let newInsects = 0;
          let upgrades = 0;
          let totalCoinsBack = 0;
          const coinGroups = {};
          const specials = [];
          for (const r of lastResults) {
            if (r.type === 'insect') {
              newInsects += 1;
              specials.push(r);
            } else if (r.type === 'upgrade') {
              upgrades += 1;
              specials.push(r);
            } else if (r.type === 'coins') {
              const amt = Number(r.amount) || 0;
              totalCoinsBack += amt;
              if (!coinGroups[r.rarity]) coinGroups[r.rarity] = { type: 'coins', rarity: r.rarity, count: 0, total: 0 };
              coinGroups[r.rarity].count += 1;
              coinGroups[r.rarity].total += amt;
            }
          }
          summaryHtml =
            '<div class="gacha-summary">🎊 鳴蟲夥伴百連抽戰果：' +
            '新夥伴 ×' + newInsects + ' 位｜秘笈強化 ×' + upgrades + ' 次｜返還金音幣 +' + totalCoinsBack.toLocaleString() + ' ♪</div>';
          const coinCards = ['SSR', 'SR', 'R']
            .filter((rar) => coinGroups[rar])
            .map((rar) => ({
              type: 'coins',
              rarity: rar,
              label: (rar === 'SSR' ? '金音幣大福袋' : rar === 'SR' ? '閃亮金音幣' : '夏夜小音幣') +
                ' ×' + coinGroups[rar].count + '（共 +' + coinGroups[rar].total.toLocaleString() + ' ♪）',
            }));
          displayList = specials.concat(coinCards);
        }
        resBox.innerHTML = summaryHtml + displayList
          .map(
            (r) => {
              const gachaPortrait = r.type === 'insect' && r.insect
                ? (MCS.Sprites && MCS.Sprites.getCharacterIconHtml
                  ? MCS.Sprites.getCharacterIconHtml(r.insect.id, { size: 68, className: 'gacha-thumb' })
                  : '<canvas class="gacha-thumb" width="72" height="62" data-gacha-sprite="' + r.insect.id + '"></canvas>')
                : '';
              return (
                '<div class="gacha-drop ' + r.rarity + '">' +
                '<span class="dex-rarity ' + r.rarity + '">' + r.rarity + '</span>' +
                gachaPortrait +
                '<b>' + escapeHtml(r.label) + '</b></div>'
              );
            }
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

    function openConfirmModal(opts) {
      const o = opts || {};
      if ($('confirm-title')) $('confirm-title').textContent = o.title || '⚠️ 再次確認';
      if ($('confirm-message')) $('confirm-message').textContent = o.message || '';
      if ($('btn-confirm-ok')) $('btn-confirm-ok').textContent = o.okText || '確定';
      pendingConfirmFn = typeof o.onConfirm === 'function' ? o.onConfirm : null;
      if ($('scr-confirm')) $('scr-confirm').classList.remove('hidden');
    }

    function closeConfirmModal() {
      pendingConfirmFn = null;
      if ($('scr-confirm')) $('scr-confirm').classList.add('hidden');
    }

    // 裝備收藏庫
    function formatEquipDate(ts) {
      const d = new Date(Number(ts) || Date.now());
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mi = String(d.getMinutes()).padStart(2, '0');
      return mm + '/' + dd + ' ' + hh + ':' + mi;
    }

    function openVault(charId) {
      const st = MCS.Storage.get();
      vaultCharId = charId || st.selectedInsect;
      renderVault();
      $('scr-vault').classList.remove('hidden');
    }

    function renderVault() {
      const D = MCS.Data;
      const st = MCS.Storage.get();
      if (!vaultCharId || !D.INSECT_MAP[vaultCharId]) vaultCharId = st.selectedInsect;
      $('vault-coins').textContent = st.coins;

      // 填充配裝角色下拉
      const charSel = $('vault-char-select');
      if (charSel) {
        charSel.innerHTML = D.INSECTS.map((ins) => {
          const owned = st.unlockedInsects.includes(ins.id);
          return '<option value="' + ins.id + '"' + (ins.id === vaultCharId ? ' selected' : '') + '>' +
            escapeHtml(ins.name + '・' + ins.species + (owned ? '' : '（未解鎖）')) + '</option>';
        }).join('');
      }
      const autoBtn = $('vault-auto-equip');
      if (autoBtn) {
        autoBtn.disabled = !st.unlockedInsects.includes(vaultCharId);
      }

      // 填充篩選角色與部位下拉（已填充則不重設 DOM）
      const insFilterSel = $('vault-filter-insect');
      if (insFilterSel && insFilterSel.options.length === 0) {
        const opts = ['<option value="all">全部角色</option>', '<option value="selected">僅看目前配裝角色</option>'];
        for (const ins of D.INSECTS) {
          opts.push('<option value="' + ins.id + '">' + escapeHtml(ins.name) + '</option>');
        }
        insFilterSel.innerHTML = opts.join('');
      }
      if (insFilterSel) insFilterSel.value = vaultFilterInsect;
      const slotFilterSel = $('vault-filter-slot');
      if (slotFilterSel && slotFilterSel.options.length === 0) {
        slotFilterSel.innerHTML = ['<option value="all">全部部位</option>']
          .concat(D.EQUIP_SLOTS.map((sl) => '<option value="' + sl.id + '">' + sl.emoji + ' ' + escapeHtml(sl.name) + '</option>'))
          .join('');
      }
      if (slotFilterSel) slotFilterSel.value = vaultFilterSlot;
      if ($('vault-sort')) $('vault-sort').value = vaultSort;
      if ($('vault-filter-rarity')) $('vault-filter-rarity').value = vaultFilterRarity;

      // 顯示該角色 7 部位目前穿戴
      const slotsEl = $('vault-slots');
      if (slotsEl) {
        slotsEl.innerHTML = D.EQUIP_SLOTS.map((sl) => {
          const eq = MCS.Storage.getEquippedItem(vaultCharId, sl.id);
          if (eq) {
            const rarDef = D.EQUIP_RARITY_MAP[eq.rarity];
            const slotIcon = renderEquipIcon(sl.id, eq.rarity, 40) || sl.emoji;
            return (
              '<div class="vault-slot filled rarity-border-' + eq.rarity + '">' +
              '<span class="rarity-badge rarity-' + eq.rarity + '" style="font-size:0.62rem;padding:1px 5px">' + eq.rarity + ' +' + eq.level + '</span>' +
              '<span class="vault-slot-icon">' + slotIcon + '</span>' +
              '<b>' + escapeHtml(sl.name) + '</b>' +
              '<small>' + escapeHtml(rarDef ? rarDef.name : '') + '</small>' +
              '</div>'
            );
          }
          const emptyIcon = renderEquipIcon(sl.id, 'EMPTY', 36) || sl.emoji;
          return (
            '<div class="vault-slot">' +
            '<span class="vault-slot-icon" style="opacity:0.75">' + emptyIcon + '</span>' +
            '<b>' + escapeHtml(sl.name) + '</b>' +
            '<small class="muted">未穿戴</small>' +
            '</div>'
          );
        }).join('');
      }

      const bonuses = MCS.Storage.getCharacterGearBonuses(vaultCharId);
      const summaryEl = $('vault-char-summary');
      if (summaryEl) {
        summaryEl.textContent = bonuses.equippedCount > 0
          ? '目前裝備加成（' + bonuses.equippedCount + '/7 件）：' + D.formatEquipStatsText(bonuses)
          : '目前裝備加成：尚未穿戴裝備（請先於扭蛋屋抽取「專屬武具＆護甲池」）';
      }

      const filterInsId = vaultFilterInsect === 'selected' ? vaultCharId : vaultFilterInsect;
      const items = MCS.Storage.getSortedEquipment({
        sortBy: vaultSort,
        insectId: filterInsId,
        slot: vaultFilterSlot,
        rarity: vaultFilterRarity,
      });
      $('vault-count-label').textContent = '顯示 ' + items.length + ' / 共 ' + st.equipmentInventory.length + ' 件（上限 ' + D.EQUIP_MAX_INVENTORY + '）';

      const nrTargets = st.equipmentInventory.filter(
        (x) => (x.rarity === 'N' || x.rarity === 'R') && !MCS.Storage.isItemEquipped(x.uid)
      );
      if ($('vault-dismantle-nr')) {
        $('vault-dismantle-nr').disabled = nrTargets.length === 0;
        $('vault-dismantle-nr').textContent = '🧹 一鍵分解 N / R（' + nrTargets.length + '）';
      }
      const filteredTargets = items.filter((x) => !MCS.Storage.isItemEquipped(x.uid));
      if ($('vault-dismantle-filtered')) {
        $('vault-dismantle-filtered').disabled = filteredTargets.length === 0;
        $('vault-dismantle-filtered').textContent = '🗑️ 分解目前篩選（' + filteredTargets.length + '）';
      }

      const grid = $('vault-grid');
      const prevScrollTop = grid ? grid.scrollTop : 0;
      if (items.length === 0) {
        grid.innerHTML = '<p class="muted" style="grid-column:1/-1;text-align:center;margin:20px 0">找不到符合條件的裝備，快去「夏夜扭蛋屋 → 專屬武具＆護甲池」抽取吧！</p>';
        return;
      }

      grid.innerHTML = items.map((item) => {
        const rarDef = D.EQUIP_RARITY_MAP[item.rarity];
        const slotDef = D.EQUIP_SLOT_MAP[item.slot];
        const ins = D.INSECT_MAP[item.insectId];
        const equipped = MCS.Storage.isItemEquipped(item.uid);
        const ownerUnlocked = st.unlockedInsects.includes(item.insectId);
        const isMax = item.level >= D.EQUIP_MAX_LEVEL;
        const enhCost = D.getEquipEnhanceCost(item.level);
        const refund = D.getEquipDismantleValue(item);
        const statText = D.formatEquipStatsText(D.getEquipStats(item));
        const curSlotItem = MCS.Storage.getEquippedItem(item.insectId, item.slot);
        const canUpgrade = !curSlotItem || (MCS.Storage.canReplaceEquippedItem && MCS.Storage.canReplaceEquippedItem(item, curSlotItem));
        const equipBtnHtml = equipped
          ? '<button type="button" class="btn small secondary" disabled title="已穿戴裝備無法卸下">🔒 已裝備鎖定</button>'
          : !ownerUnlocked
            ? '<button type="button" class="btn small primary" disabled title="需先解鎖此角色">角色未解鎖</button>'
            : canUpgrade
              ? '<button type="button" class="btn small primary" data-equip-uid="' + item.uid + '">' + (curSlotItem ? '升級替換' : '裝備') + '</button>'
              : '<button type="button" class="btn small secondary" disabled title="不可替換為同級或較低階裝備">已穿同級/更佳</button>';
        const enhBtnHtml = isMax
          ? '<button type="button" class="btn small secondary" disabled>已滿 +10</button>'
          : '<button type="button" class="btn small gold" data-enh-uid="' + item.uid + '"' +
            (st.coins < enhCost ? ' disabled' : '') + '>強化 +' + (item.level + 1) + '（' + enhCost.toLocaleString() + '♪）</button>';
        const disBtnHtml = '<button type="button" class="btn small secondary" data-dis-uid="' + item.uid + '"' +
          (equipped ? ' disabled title="請先卸下再分解"' : '') + '>分解 +' + refund.toLocaleString() + '♪</button>';

        const cardIcon = renderEquipIcon(item.slot, item.rarity, 44) || (slotDef ? slotDef.emoji : '⚔️');
        return (
          '<div class="vault-card rarity-border-' + item.rarity + (equipped ? ' is-equipped' : '') + '">' +
          '<div class="vault-card-top">' +
          '<span class="rarity-badge rarity-' + item.rarity + '">' + item.rarity + ' ' + escapeHtml(rarDef ? rarDef.name : '') + '</span>' +
          '<b>' + (equipped ? '✓ 裝備中・' : '') + '+' + item.level + '</b>' +
          '</div>' +
          '<div class="vault-card-title">' + cardIcon + '<b>' + escapeHtml(D.getEquipDisplayName(item)) + '</b></div>' +
          '<div class="vault-card-meta"><span>' + escapeHtml(slotDef ? slotDef.name : '') + '・專屬：' + escapeHtml(ins ? ins.name : '') + '</span><span>' + formatEquipDate(item.obtainedAt) + '</span></div>' +
          '<div class="vault-card-stats">' + escapeHtml(statText) + '</div>' +
          '<div class="vault-card-actions">' + equipBtnHtml + enhBtnHtml + disBtnHtml + '</div>' +
          '</div>'
        );
      }).join('');

      grid.querySelectorAll('button[data-equip-uid]').forEach((btn) => {
        btn.addEventListener('click', () => {
          MCS.Audio.unlock();
          const res = MCS.Storage.equipItem(btn.dataset.equipUid);
          if (res.ok) {
            vaultCharId = res.item.insectId;
            MCS.Audio.playClick();
            showToast('已穿戴「' + D.getEquipDisplayName(res.item) + '」');
            renderVault();
            refreshMenu();
          } else if (res.reason === 'cannot_downgrade') {
            showToast('不可替換為同級或較低階裝備');
          } else {
            showToast('此角色尚未解鎖，無法穿戴');
          }
        });
      });

      grid.querySelectorAll('button[data-enh-uid]').forEach((btn) => {
        btn.addEventListener('click', () => {
          MCS.Audio.unlock();
          const res = MCS.Storage.enhanceEquip(btn.dataset.enhUid);
          if (res.ok) {
            MCS.Audio.playLevelUp();
            showToast('強化成功！' + D.getEquipDisplayName(res.item) + ' +' + res.level);
            renderVault();
            refreshMenu();
          } else if (res.reason === 'not_enough_coins') {
            showToast('金音幣不足（需要 ' + res.cost.toLocaleString() + ' ♪）');
          }
        });
      });

      const doDismantle = (uid) => {
        const res = MCS.Storage.dismantleEquip(uid);
        if (res.ok) {
          MCS.Audio.playChest();
          showToast('已分解裝備，獲得 +' + res.refund.toLocaleString() + ' 金音幣');
          renderVault();
          refreshMenu();
        }
      };

      grid.querySelectorAll('button[data-dis-uid]').forEach((btn) => {
        btn.addEventListener('click', () => {
          MCS.Audio.unlock();
          const uid = btn.dataset.disUid;
          const item = MCS.Storage.get().equipmentInventory.find((x) => x.uid === uid);
          if (!item) return;
          if (D.needsDismantleConfirm(item)) {
            const rarDef = D.EQUIP_RARITY_MAP[item.rarity];
            const refund = D.getEquipDismantleValue(item);
            MCS.Audio.playClick();
            openConfirmModal({
              title: '⚠️ 分解高稀有度裝備確認',
              message:
                '確定要分解【' + item.rarity + ' ' + (rarDef ? rarDef.name : '') + '】' +
                D.getEquipDisplayName(item) + ' (+' + item.level + ') 嗎？\n' +
                '分解後裝備將永久消失，並返還 +' + refund.toLocaleString() + ' 金音幣。',
              okText: '確定分解',
              onConfirm: () => doDismantle(uid),
            });
            return;
          }
          doDismantle(uid);
        });
      });

      if (grid) grid.scrollTop = prevScrollTop;
    }

    function formatResetCountdown(targetMs) {
      const diff = Math.max(0, targetMs - Date.now());
      const totalSec = Math.floor(diff / 1000);
      const hrs = Math.floor(totalSec / 3600);
      const mins = Math.floor((totalSec % 3600) / 60);
      const secs = totalSec % 60;
      if (hrs > 0) return hrs + ' 小時 ' + mins + ' 分';
      return mins + ' 分 ' + secs + ' 秒';
    }

    // 每日任務與成就清單
    function openAchievements(initialTab) {
      if (initialTab === 'daily' || initialTab === 'ach') {
        achTab = initialTab;
      } else {
        const dailyReady = MCS.Storage.getDailyMissionStatus ? MCS.Storage.getDailyMissionStatus().claimableCount : 0;
        const achReady = MCS.Storage.getClaimableAchievements().length;
        if (dailyReady > 0) achTab = 'daily';
        else if (achReady > 0) achTab = 'ach';
      }
      renderAchievements();
      $('scr-achievements').classList.remove('hidden');
    }

    function renderAchievements() {
      const D = MCS.Data;
      const st = MCS.Storage.get();
      $('ach-coins').textContent = st.coins;

      const dailyStatus = MCS.Storage.getDailyMissionStatus();
      const achClaimable = MCS.Storage.getClaimableAchievements().length;

      const tabsEl = $('ach-tabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('button[data-achtab]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.achtab === achTab);
        });
      }
      if ($('daily-tab-count')) {
        $('daily-tab-count').textContent = dailyStatus.claimableCount;
        $('daily-tab-count').classList.toggle('hidden', dailyStatus.claimableCount === 0);
      }
      if ($('ach-tab-count')) {
        $('ach-tab-count').textContent = achClaimable;
        $('ach-tab-count').classList.toggle('hidden', achClaimable === 0);
      }

      const dailyPanel = $('daily-panel');
      const achListEl = $('ach-list');
      if (achTab === 'daily') {
        if (dailyPanel) dailyPanel.classList.remove('hidden');
        if (achListEl) achListEl.classList.add('hidden');
        $('btn-claim-all').disabled = dailyStatus.claimableCount === 0;
        renderDailyMissions(dailyStatus);
        return;
      }

      if (dailyPanel) dailyPanel.classList.add('hidden');
      if (achListEl) achListEl.classList.remove('hidden');
      $('btn-claim-all').disabled = achClaimable === 0;

      achListEl.innerHTML = D.ACHIEVEMENTS.map((a) => {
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

      achListEl.querySelectorAll('button[data-ach]').forEach((btn) => {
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

    function renderDailyMissions(dailyStatus) {
      const D = MCS.Data;
      const status = dailyStatus || MCS.Storage.getDailyMissionStatus();
      const resetEl = $('daily-reset-note');
      if (resetEl) {
        resetEl.innerHTML =
          '<span>📅 今日任務（' + escapeHtml(status.dayKey) + '）｜已完成 ' + status.completedCount + ' / ' + status.totalCount + '</span>' +
          '<span>⏳ 距離 00:00 重置還有 ' + escapeHtml(formatResetCountdown(status.nextResetMs)) + '</span>';
      }

      const listEl = $('daily-list');
      if (listEl) {
        listEl.innerHTML = status.missions.map((m) => {
          const pct = Math.min(100, Math.round((m.current / m.target) * 100));
          return (
            '<div class="ach-row ' + (m.claimed ? 'claimed' : m.done ? 'ready' : '') + '">' +
            '<div class="ach-info"><b>' + m.emoji + ' ' + escapeHtml(m.name) + '</b><p>' + escapeHtml(m.desc) + '</p>' +
            '<div class="ach-bar"><i style="width:' + pct + '%"></i></div><small>' + m.current + ' / ' + m.target + '</small></div>' +
            '<button type="button" class="btn small ' + (m.claimed ? 'secondary' : m.done ? 'gold' : 'secondary') + '" data-daily-id="' + m.id + '" ' +
            (m.done && !m.claimed ? '' : 'disabled') + '>' +
            (m.claimed ? '已領取' : '領 ' + m.reward + '♪') + '</button></div>'
          );
        }).join('');

        listEl.querySelectorAll('button[data-daily-id]').forEach((btn) => {
          btn.addEventListener('click', () => {
            MCS.Audio.unlock();
            const res = MCS.Storage.claimDailyMission(btn.dataset.dailyId);
            if (res.ok) {
              MCS.Audio.playChest();
              showToast('每日任務領取 +' + res.reward + ' 金音幣！');
              renderAchievements();
              refreshMenu();
            }
          });
        });
      }

      const bonusEl = $('daily-bonus-card');
      const bonusDef = D.DAILY_ALL_CLEAR_BONUS;
      if (bonusEl && bonusDef) {
        bonusEl.className = 'daily-bonus-card ' + (status.bonusClaimed ? 'claimed' : status.bonusReady ? 'ready' : '');
        bonusEl.innerHTML =
          '<div class="ach-info"><b>🎁 ' + escapeHtml(bonusDef.name) + '（' + status.completedCount + ' / ' + status.totalCount + '）</b>' +
          '<p style="margin:3px 0 0;font-size:0.84rem;color:var(--muted)">' + escapeHtml(bonusDef.desc) + '</p></div>' +
          '<button type="button" class="btn small ' + (status.bonusClaimed ? 'secondary' : status.bonusReady ? 'gold' : 'secondary') + '" data-daily-bonus="1" ' +
          (status.bonusReady ? '' : 'disabled') + '>' +
          (status.bonusClaimed ? '今日已領 ✓' : status.bonusReady ? '領取大禮包' : '完成全部解鎖') + '</button>';

        const bonusBtn = bonusEl.querySelector('[data-daily-bonus="1"]');
        if (bonusBtn) {
          bonusBtn.addEventListener('click', () => {
            MCS.Audio.unlock();
            const res = MCS.Storage.claimDailyAllClearBonus();
            if (res.ok) {
              if (res.equipItem) {
                MCS.Audio.playEvolve();
                showToast('🎁 今日全勤！+' + res.coinsAdded + ' ♪＆獲得「' + D.getEquipDisplayName(res.equipItem) + '」！');
              } else {
                MCS.Audio.playChest();
                showToast('🎁 今日全勤！獲得 +' + res.coinsAdded + ' 金音幣！');
              }
              renderAchievements();
              refreshMenu();
            }
          });
        }
      }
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
        const SP = MCS.Sprites;
        const wImg = SP && SP.getWeaponIconHtml ? SP.getWeaponIconHtml(w.id, false, { size: 34, fallback: w.emoji }) : w.emoji;
        const pImg = pas && SP && SP.getPassiveIconHtml ? SP.getPassiveIconHtml(pas.id, { size: 34, fallback: pas.emoji }) : (pas ? pas.emoji : '✨');
        const eImg = SP && SP.getWeaponIconHtml ? SP.getWeaponIconHtml(w.id, true, { size: 34, fallback: '🌟' }) : '🌟';
        if (unlocked) {
          return (
            '<div class="recipe-card discovered">' +
            '<div class="recipe-eq">' +
            '<div class="recipe-node"><span class="recipe-icon">' + wImg + '</span><small>' + escapeHtml(w.name) + ' Lv.5</small></div>' +
            '<span class="recipe-op">+</span>' +
            '<div class="recipe-node"><span class="recipe-icon">' + pImg + '</span><small>' + escapeHtml(pas ? pas.name : '') + '</small></div>' +
            '<span class="recipe-op">=</span>' +
            '<div class="recipe-node evo"><span class="recipe-icon">' + eImg + '</span><small>' + escapeHtml(w.evolution.name) + '</small></div>' +
            '</div>' +
            '<p class="recipe-desc">' + escapeHtml(w.evolution.desc) + '</p>' +
            '</div>'
          );
        }
        return (
          '<div class="recipe-card silhouette">' +
          '<div class="recipe-eq">' +
          '<div class="recipe-node"><span class="recipe-icon sil-icon">' + wImg + '</span><small>？？？</small></div>' +
          '<span class="recipe-op">+</span>' +
          '<div class="recipe-node"><span class="recipe-icon sil-icon">' + pImg + '</span><small>？？？</small></div>' +
          '<span class="recipe-op">=</span>' +
          '<div class="recipe-node"><span class="recipe-icon sil-icon">' + eImg + '</span><small>？？？</small></div>' +
          '</div>' +
          '<p class="recipe-desc">尚未合成・於實戰觸發此金色大合奏進化後解鎖</p>' +
          '</div>'
        );
      }).join('');
    }

    // 簡報式遊玩介紹導覽（初次進入自動顯示／主選單／暫停皆可開啟）
    function getGuideSlides() {
      const SP = MCS.Sprites;
      const ch = (id, label) => ({
        html: SP && SP.getCharacterIconHtml ? SP.getCharacterIconHtml(id, { size: 54 }) : '🦗',
        label,
      });
      const wp = (id, evolved, label) => ({
        html: SP && SP.getWeaponIconHtml ? SP.getWeaponIconHtml(id, evolved, { size: 48 }) : '🎵',
        label,
      });
      const ps = (id, label) => ({
        html: SP && SP.getPassiveIconHtml ? SP.getPassiveIconHtml(id, { size: 46 }) : '✨',
        label,
      });
      const pr = (kind, label) => ({
        html: SP && SP.getPropIconHtml ? SP.getPropIconHtml(kind, { size: 46 }) : '🎁',
        label,
      });
      const eq = (slotId, rarity, label) => ({
        html: renderEquipIcon(slotId, rarity, 48) || '⚔️',
        label,
      });

      return [
        {
          badge: '第 1 頁｜基礎操作',
          title: '🎹 專心走位閃避・角色會自動演奏攻擊！',
          visuals: [
            ch('cricket', '出戰夥伴'),
            { op: '➜' },
            wp('sonic_ring', false, '自動音浪攻擊'),
            { op: '•' },
            wp('note_shot', false, '多招自動連發'),
          ],
          points: [
            '<b>電腦操作</b>：使用 <b>WASD</b> 或 <b>方向鍵</b> 控制移動方向；不用按任何攻擊鍵。',
            '<b>手機／滑鼠操作</b>：在遊戲畫面任意處按住拖曳，就能透過虛擬搖桿自由走位。',
            '遊戲進行時點右上角 <b>⏸ 暫停</b> 或按 <b>Esc / P</b>，可隨時查看目前招式傷害與角色數值！',
          ],
        },
        {
          badge: '第 2 頁｜升級與金色進化',
          title: '🌟 收集音符晶石・配對合出金色大合奏！',
          visuals: [
            pr('xp_green', '音符經驗'),
            { op: '➜' },
            wp('earth_drum', false, '主動 Lv.5'),
            { op: '+' },
            ps('p_area', '配對被動'),
            { op: '=' },
            wp('earth_drum', true, '金色大合奏'),
          ],
          points: [
            '拾取地上綠／金晶石升級，每次可從三張卡片挑選強化，最多攜帶 <b>5 種主動 ＋ 5 種被動</b>。',
            '將主動招式升到 <b>Lv.5</b> 且持有它的<b>配對被動</b>，下次升級或撿寶箱就會觸發「🌟 金色大合奏進化」！',
            '一場內集齊全部 <b>5 種金色進化招式</b>，還會立即播放專屬的「五金合奏・夏夜大滿貫」紀念動畫！',
          ],
        },
        {
          badge: '第 3 頁｜地圖紅燈籠與 Boss 寶箱',
          title: '🏮 打破夏夜紅燈籠・搶拿強力補給！',
          visuals: [
            pr('lantern', '打爆紅燈籠'),
            { op: '➜' },
            pr('heal', '回復愛心'),
            pr('magnet', '全圖吸金'),
            pr('bomb', '清場炸彈'),
            pr('chest', 'Boss 寶箱'),
          ],
          points: [
            '森林各處會亮起可破壞的<b>夏夜紅燈籠</b>，打爆有機會掉出補血愛心、吸金磁鐵、清場炸彈或金音幣。',
            '每分鐘都有<b>菁英或森林 Boss</b> 登場，畫面邊緣會有方向箭頭提示位置！',
            '擊倒 Boss 掉落的<b>金色樂譜寶箱</b>，開啟能直接連抽升級或瞬間完成進化！',
          ],
        },
        {
          badge: '第 4 頁｜10 分鐘挑戰與快捷鍵',
          title: '⏱️ 衝刺 10:00 決戰・快捷操作超順手！',
          visuals: [
            ch('kingcricket', '挑戰 10:00'),
            { op: '➜' },
            pr('xp_gold', '大量經驗'),
            { op: '•' },
            pr('coin', '累積金音幣'),
          ],
          points: [
            '存活滿 <b>5:00</b> 擊退森林指揮官即算通關；撐到 <b>10:00</b> 會登場「寂靜夜神」，比拼誰打出的 Boss 傷害最高！',
            '<b>鍵盤快捷鍵</b>：升級選卡按 <b>1 / 2 / 3</b>、重骰卡片按 <b>R</b>、開寶箱後按<b>任意鍵</b>繼續、暫停按 <b>Esc / P</b>。',
            '升級三選一與寶箱連開時都已支援快速連按，不會再誤觸或遺漏進化卡片。',
          ],
        },
        {
          badge: '第 5 頁｜養成強化與班級排行',
          title: '🎒 抽夥伴、配裝備・登入衝刺各年級榜單！',
          visuals: [
            ch('pinghe_gold', '28 位角色'),
            eq('weapon', 'UR', '7 部位裝備'),
            { op: '+' },
            pr('coin', '永久強化'),
          ],
          points: [
            '回主選單可用金音幣升級「✨ 樂團永久強化」、到「🎁 夏夜扭蛋屋」抽新夥伴與 7 部位專屬裝備。',
            '在「🦗 鳴蟲夥伴＆圖鑑」可試聽真實蟲鳴、玩鈴蟲氣溫計，也能直接幫角色穿脫裝備提升戰力！',
            '記得點左上角使用 <b>5 位數班級座號（例：50101，密碼 0000）</b>登入，雲端同步存檔並挑戰各年級排行榜！',
          ],
        },
      ];
    }

    function markGuideSeen() {
      try {
        if (root.localStorage) root.localStorage.setItem(GUIDE_SEEN_KEY, '1');
      } catch (_) {}
    }

    function shouldShowFirstVisitGuide() {
      try {
        return Boolean(root.localStorage && !root.localStorage.getItem(GUIDE_SEEN_KEY));
      } catch (_) {
        return false;
      }
    }

    function renderGuideSlide() {
      const slides = getGuideSlides();
      const total = slides.length;
      guideSlideIdx = Math.max(0, Math.min(total - 1, guideSlideIdx));
      const cur = slides[guideSlideIdx];

      if ($('guide-step-pill')) {
        $('guide-step-pill').textContent = (guideSlideIdx + 1) + ' / ' + total;
      }
      if ($('guide-progress-fill')) {
        $('guide-progress-fill').style.width = Math.round(((guideSlideIdx + 1) / total) * 100) + '%';
      }

      const stage = $('guide-slide-stage');
      if (stage) {
        const visualHtml = cur.visuals
          .map((v) => {
            if (v.op) return '<span class="guide-visual-op">' + escapeHtml(v.op) + '</span>';
            return '<div class="guide-visual-chip">' + v.html + '<span>' + escapeHtml(v.label) + '</span></div>';
          })
          .join('');
        stage.innerHTML =
          '<div class="guide-slide-head">' +
          '<span class="guide-slide-badge">' + escapeHtml(cur.badge) + '</span>' +
          '<h3>' + escapeHtml(cur.title) + '</h3>' +
          '</div>' +
          '<div class="guide-visual-row">' + visualHtml + '</div>' +
          '<ul class="guide-points">' +
          cur.points.map((p) => '<li>' + p + '</li>').join('') +
          '</ul>';
      }

      const dotsEl = $('guide-dots');
      if (dotsEl) {
        dotsEl.innerHTML = slides
          .map(
            (_, i) =>
              '<button type="button" class="guide-dot' + (i === guideSlideIdx ? ' active' : '') +
              '" data-guide-dot="' + i + '" aria-label="第 ' + (i + 1) + ' 頁"></button>'
          )
          .join('');
        dotsEl.querySelectorAll('button[data-guide-dot]').forEach((btn) => {
          btn.addEventListener('click', () => {
            MCS.Audio.playClick();
            guideSlideIdx = Number(btn.dataset.guideDot) || 0;
            renderGuideSlide();
          });
        });
      }

      if ($('btn-guide-prev')) {
        $('btn-guide-prev').disabled = guideSlideIdx === 0;
      }
      if ($('btn-guide-next')) {
        $('btn-guide-next').textContent = guideSlideIdx >= total - 1
          ? (guideReturnToPause ? '✔ 看完了，返回暫停' : '🎉 懂了，開始演奏！')
          : '下一頁 ▶';
      }
    }

    function openGuide(fromPause, startIndex) {
      guideReturnToPause = Boolean(fromPause);
      guideSlideIdx = Number.isFinite(Number(startIndex)) ? Number(startIndex) : 0;
      renderGuideSlide();
      if ($('scr-guide')) $('scr-guide').classList.remove('hidden');
    }

    function closeGuide() {
      markGuideSeen();
      if ($('scr-guide')) $('scr-guide').classList.add('hidden');
      if (guideReturnToPause) {
        guideReturnToPause = false;
        if ($('scr-pause')) $('scr-pause').classList.remove('hidden');
      } else {
        refreshMenu();
      }
    }

    // 排行榜（本日 / 本週 / 本月）
    function formatResetCountdown(nextResetMs, period) {
      const diff = Math.max(0, nextResetMs - Date.now());
      const days = Math.floor(diff / 86400000);
      const hrs = Math.floor((diff % 86400000) / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      if (period === 'today') {
        return '下次每日 00:00 重置：' + hrs + ' 時 ' + mins + ' 分後';
      }
      if (period === 'month') {
        return '下次每月 1 日重置：' + days + ' 天 ' + hrs + ' 時 ' + mins + ' 分後';
      }
      return '下次每週一重置：' + days + ' 天 ' + hrs + ' 時 ' + mins + ' 分後';
    }

    const LB_GRADE_LABELS = {
      all: '全部年級',
      1: '一年級', 2: '二年級', 3: '三年級', 4: '四年級',
      5: '五年級', 6: '六年級', 7: '七年級', 8: '八年級', 9: '九年級',
    };

    function openLeaderboardCharInfo(row) {
      if (!row || !$('scr-lb-char') || !$('lb-char-body')) return;
      const D = MCS.Data;
      const SP = MCS.Sprites;
      const ins = D.INSECT_MAP[row.insectId] || D.INSECTS[0];
      const startWep = ins ? D.WEAPON_MAP[ins.startWeapon] : null;
      const portraitHtml = SP && SP.getCharacterIconHtml
        ? SP.getCharacterIconHtml(ins.id, { size: 74, className: 'dex-thumb' })
        : '<div style="font-size:2.4rem">🦗</div>';

      const hasGearSnapshot = Array.isArray(row.gear);
      const gearMap = new Map();
      const totalBonuses = {
        maxHp: 0, might: 0, crit: 0, cooldown: 0, area: 0,
        speed: 0, magnet: 0, xpMult: 0, armor: 0, regen: 0, luck: 0,
      };
      if (hasGearSnapshot) {
        for (const g of row.gear) {
          if (!g || !D.EQUIP_SLOT_MAP[g.slot] || !D.EQUIP_RARITY_MAP[g.rarity]) continue;
          gearMap.set(g.slot, g);
          const st = D.getEquipStats(g);
          for (const [k, v] of Object.entries(st)) {
            if (typeof totalBonuses[k] === 'number') totalBonuses[k] += v;
          }
        }
      }

      const accText = row.account && row.account !== 'guest' ? '（' + escapeHtml(row.account) + '）' : '';
      const playerHtml =
        '<div class="lb-char-player">' +
        '<div><b>👤 ' + escapeHtml(row.displayName || row.account || '訪客') + accText + '</b></div>' +
        '<div style="font-size:0.84rem;font-weight:800;color:var(--teal-dark)">' +
        '⚡ 傷害 ' + (Number(row.bossDamage) || 0).toLocaleString() + '｜⏱ 存活 ' + formatTime(Number(row.playTime) || 0) +
        '</div></div>';

      const heroHtml =
        '<div class="lb-char-hero">' +
        '<div style="flex-shrink:0">' + portraitHtml + '</div>' +
        '<div class="lb-char-hero-info">' +
        '<h3><span class="rarity-badge rarity-' + escapeHtml(ins.rarity) + '" style="font-size:0.7rem;padding:2px 6px;vertical-align:middle">' + escapeHtml(ins.rarity) + '</span> ' +
        escapeHtml(ins.name + '・' + ins.species) + '</h3>' +
        '<div class="muted" style="font-size:0.84rem;font-weight:700">' + escapeHtml(ins.order + '｜' + ins.role) +
        (startWep ? '｜起始招式：' + escapeHtml(startWep.name) : '') + '</div>' +
        '<div style="margin-top:4px;font-size:0.84rem;font-weight:900;color:var(--coral)">✨ 天賦：' + escapeHtml(ins.traitText) + '</div>' +
        '</div></div>';

      let gearSectionHtml = '';
      if (!hasGearSnapshot) {
        gearSectionHtml =
          '<div class="vault-summary muted" style="margin-top:8px">此筆為舊版排行榜紀錄，當時尚未記錄裝備快照。</div>';
      } else {
        const equippedCount = gearMap.size;
        const summaryText = equippedCount > 0
          ? '總裝備加成（' + equippedCount + '/7 件）：' + D.formatEquipStatsText(totalBonuses)
          : '本場出戰時尚未穿戴專屬裝備（0/7 件）';
        const slotsHtml = D.EQUIP_SLOTS.map((sl) => {
          const eq = gearMap.get(sl.id);
          if (!eq) {
            const emptyIcon = renderEquipIcon(sl.id, 'EMPTY', 34) || sl.emoji;
            return (
              '<div class="lb-char-slot empty">' +
              emptyIcon +
              '<div class="lb-char-slot-info"><b>' + escapeHtml(sl.name) + '</b><small>未穿戴</small></div>' +
              '</div>'
            );
          }
          const icon = renderEquipIcon(sl.id, eq.rarity, 36) || sl.emoji;
          const itemObj = { insectId: ins.id, slot: sl.id, rarity: eq.rarity, level: eq.level };
          const statsText = D.formatEquipStatsText(D.getEquipStats(itemObj));
          return (
            '<div class="lb-char-slot rarity-border-' + eq.rarity + '">' +
            icon +
            '<div class="lb-char-slot-info">' +
            '<b><span class="rarity-badge rarity-' + eq.rarity + '" style="font-size:0.6rem;padding:1px 5px">' + eq.rarity + ' +' + eq.level + '</span> ' +
            escapeHtml(D.getEquipDisplayName(itemObj)) + '</b>' +
            '<small>' + escapeHtml(sl.name) + '｜' + escapeHtml(statsText) + '</small>' +
            '</div></div>'
          );
        }).join('');
        gearSectionHtml =
          '<div style="font-weight:900;color:var(--teal-dark);margin-bottom:4px">⚔️ 通關使用裝備（' + equippedCount + '/7）</div>' +
          '<div class="vault-summary muted">' + escapeHtml(summaryText) + '</div>' +
          '<div class="lb-char-slots">' + slotsHtml + '</div>';
      }

      $('lb-char-body').innerHTML = playerHtml + heroHtml + gearSectionHtml;
      $('scr-lb-char').classList.remove('hidden');
    }

    function renderLbList(el, list, valueFormatter, myAccount, grade) {
      if (!el) return;
      if (!list || list.length === 0) {
        const gLabel = grade && grade !== 'all' ? LB_GRADE_LABELS[grade] : '';
        el.innerHTML = '<p class="muted" style="text-align:center;margin:14px 0">' +
          (gLabel ? '目前' + gLabel + '還沒有紀錄，快來搶下第一名！' : '目前還沒有紀錄，快來搶下第一名！') +
          '</p>';
        return;
      }
      const D = MCS.Data;
      el.innerHTML = list.map((r, i) => {
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '#' + (i + 1);
        const ins = D.INSECT_MAP[r.insectId];
        const insName = ins ? ins.name : r.insectId;
        const isMe = myAccount && r.account === myAccount;
        const gearCount = Array.isArray(r.gear) ? r.gear.length : null;
        const btnLabel = gearCount !== null ? ('🦗 角色裝備(' + gearCount + ')') : '🦗 角色資訊';
        return (
          '<div class="lb-row' + (isMe ? ' me' : '') + '">' +
          '<span class="lb-rank">' + medal + '</span>' +
          '<div class="lb-who">' +
          '<div class="lb-who-top"><b>' + escapeHtml(r.displayName || r.account) + '</b>' +
          '<button type="button" class="lb-inspect-btn" data-lb-idx="' + i + '" title="查看通關角色與裝備資訊">' + btnLabel + '</button></div>' +
          '<small>' + escapeHtml(insName) + (r.account && r.account !== 'guest' ? '・' + escapeHtml(r.account) : '') + '</small></div>' +
          '<span class="lb-score">' + valueFormatter(r) + '</span>' +
          '</div>'
        );
      }).join('');

      el.querySelectorAll('button[data-lb-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          const row = list[Number(btn.dataset.lbIdx)];
          if (row) openLeaderboardCharInfo(row);
        });
      });
    }

    async function openLeaderboard(period, grade) {
      if (period) lbPeriod = period;
      if (grade !== undefined) lbGrade = grade;
      const myReq = ++lbReqId;
      $('scr-leaderboard').classList.remove('hidden');
      const tabsEl = $('lb-tabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('button[data-period]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.period === lbPeriod);
        });
      }
      const stInit = MCS.Auth ? MCS.Auth.getStatus() : { authenticated: false, user: null };
      const myGrade = stInit.authenticated && stInit.user && /^[1-9]\d{4}$/.test(stInit.user.account)
        ? stInit.user.account[0]
        : '';
      const gradeTabsEl = $('lb-grade-tabs');
      if (gradeTabsEl) {
        gradeTabsEl.querySelectorAll('button[data-grade]').forEach((btn) => {
          btn.classList.toggle('active', btn.dataset.grade === lbGrade);
          btn.classList.toggle('is-my-grade', Boolean(myGrade && btn.dataset.grade === myGrade));
        });
      }
      const badgeEl = $('lb-source-badge');
      const authStatus = MCS.Auth ? MCS.Auth.getStatus() : { mode: 'offline' };
      if (badgeEl && (authStatus.mode === 'gas' || authStatus.mode === 'server')) {
        badgeEl.textContent = '☁️ 讀取中…';
        badgeEl.className = 'sync-pill saving';
      }
      if (pendingLbSubmit) {
        const sub = pendingLbSubmit;
        pendingLbSubmit = null;
        await sub;
        if (myReq !== lbReqId) return;
      }
      const data = MCS.Auth && MCS.Auth.fetchLeaderboard
        ? await MCS.Auth.fetchLeaderboard(lbPeriod, lbGrade)
        : Object.assign({}, MCS.Storage.getLeaderboard(lbPeriod, undefined, lbGrade), { source: 'local' });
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
      if ($('lb-guest-hint')) {
        $('lb-guest-hint').classList.toggle('hidden', Boolean(st.authenticated && st.user));
      }
      const myAccount = st.authenticated && st.user ? st.user.account : 'guest';
      let topDamage = Array.isArray(data.topDamage) ? data.topDamage : [];
      let topTime = Array.isArray(data.topTime) ? data.topTime : [];
      const needGasUpdateForMonth = lbPeriod === 'month' && data.source === 'cloud' && data.period !== 'month';
      const needGasUpdateForGrade = lbGrade !== 'all' && data.source === 'cloud' && data.grade !== lbGrade;
      if (needGasUpdateForGrade) {
        topDamage = topDamage.filter((r) => /^[1-9]\d{4}$/.test(String(r.account || '')) && String(r.account)[0] === lbGrade);
        topTime = topTime.filter((r) => /^[1-9]\d{4}$/.test(String(r.account || '')) && String(r.account)[0] === lbGrade);
      }
      if (needGasUpdateForMonth || needGasUpdateForGrade) {
        $('lb-reset-info').textContent = '⚠️ 請先更新部署新版 Apps Script 啟用雲端分年級／本月排行';
      } else {
        const resetMs = lbPeriod === 'today'
          ? (data.nextDayResetMs || MCS.Storage.getNextDayResetMs())
          : lbPeriod === 'month'
            ? (data.nextMonthResetMs || MCS.Storage.getNextMonthResetMs())
            : (data.nextResetMs || MCS.Storage.getNextWeekResetMs());
        const gPrefix = lbGrade !== 'all' ? (LB_GRADE_LABELS[lbGrade] + '｜') : '';
        $('lb-reset-info').textContent = gPrefix + formatResetCountdown(resetMs, lbPeriod);
      }
      renderLbList($('lb-damage-list'), topDamage, (r) => r.bossDamage.toLocaleString() + ' 傷', myAccount, lbGrade);
      renderLbList($('lb-time-list'), topTime, (r) => formatTime(r.playTime), myAccount, lbGrade);
    }

    // 暫停（顯示角色各項數值與招式詳細資料）
    function formatWeaponDetailMetrics(w, def, st) {
      const baseStat = w.evolved ? def.evolution.stats : def.stats[Math.max(0, w.level - 1)];
      if (!baseStat) return '';
      const areaMult = st.stats.area || 1;
      const cdMult = st.stats.cooldown || 1;
      const mightMult = st.stats.might || 1;
      const effectiveDmg = Math.max(1, Math.round((baseStat.dmg || 0) * mightMult));
      const effectiveCd = w.id === 'firefly_orbit'
        ? baseStat.cd
        : Math.max(0.05, Math.round(baseStat.cd * cdMult * 100) / 100);

      const parts = [
        '單擊傷害 ' + effectiveDmg + '（基礎 ' + baseStat.dmg + '）',
        (w.id === 'firefly_orbit' ? '攻擊間隔 ' : '冷卻 ') + effectiveCd.toFixed(2) + '秒',
      ];
      if (baseStat.count) parts.push('數量 ' + baseStat.count);
      if (baseStat.strikes) parts.push('雷擊 ' + baseStat.strikes + '道×連鎖 ' + (baseStat.chains || 1));
      if (baseStat.radius) parts.push('範圍半徑 ' + Math.round(baseStat.radius * areaMult));
      if (baseStat.range && !baseStat.strikes) parts.push('射程 ' + Math.round(baseStat.range * areaMult));
      if (baseStat.pierce !== undefined) parts.push('穿透 ' + baseStat.pierce);
      if (baseStat.life) parts.push('持續 ' + baseStat.life + '秒');
      if (baseStat.slow) parts.push('減速 ' + baseStat.slow + '秒');
      if (baseStat.healOnHit) parts.push('擊中回血 +' + baseStat.healOnHit);
      return parts.join('｜');
    }

    function formatPassiveTotalDesc(def, level) {
      if (!def) return '';
      const lv = Math.max(1, level || 1);
      if (def.stat === 'area') return '攻擊範圍 +' + Math.round(def.perLevel * lv * 100) + '%';
      if (def.stat === 'cooldown') return '招式冷卻 ' + Math.round(def.perLevel * lv * 100) + '%';
      if (def.stat === 'speed') return '移動速度 +' + Math.round(def.perLevel * lv * 100) + '%';
      if (def.stat === 'might') return '全傷害 +' + Math.round(def.perLevel * lv * 100) + '%';
      if (def.stat === 'armor') return '受傷減免 +' + (def.perLevel * lv) + '・最大 HP +' + ((def.bonusHp || 0) * lv);
      if (def.stat === 'magnet') return '拾取範圍 +' + Math.round(def.perLevel * lv * 100) + '%';
      if (def.stat === 'luck') return '暴擊 +' + Math.round((def.bonusCrit || 0) * lv * 100) + '%・幸運 +' + Math.round(def.perLevel * lv * 100) + '%';
      if (def.stat === 'regen') return '每秒回血 +' + (Math.round(def.perLevel * lv * 10) / 10) + '・最大 HP +' + ((def.bonusHp || 0) * lv);
      return def.desc;
    }

    function openPause() {
      const st = engine.getState();
      if (!st || st.ended) return;
      engine.pause();
      const D = MCS.Data;
      const ins = D.INSECT_MAP[st.insectId];
      const base = ins.baseStats;
      const modeName = st.mode ? st.mode.name : '夏夜音樂會';
      const gearCount = st.gearBonuses ? st.gearBonuses.equippedCount || 0 : 0;

      $('pause-summary').innerHTML =
        '<div>夥伴：<b>' + escapeHtml(ins.name + '・' + ins.species) + '</b>（' + escapeHtml(modeName) + (gearCount > 0 ? '｜專屬裝備 ' + gearCount + '/7 件' : '') + '）</div>' +
        '<div>等級：<b>Lv.' + st.level + '</b>｜存活：<b>' + formatTime(st.elapsed) + '</b>｜擊敗：<b>' + st.kills.toLocaleString() + '</b>｜本輪金音幣：<b>+' + st.coins.toLocaleString() + ' ♪</b>' +
        (st.finalBossDamage > 0 ? '｜對最終 BOSS 傷害：<b>' + Math.round(st.finalBossDamage).toLocaleString() + '</b>' : '') +
        '</div>' +
        '<div class="muted" style="font-size:0.8rem;margin-top:2px">天賦：' + escapeHtml(ins.traitText) + '</div>';

      const statsEl = $('pause-stats');
      if (statsEl) {
        const statRows = [
          ['❤️ 生命值', Math.round(st.player.hp) + ' / ' + st.player.maxHp],
          ['⚔️ 傷害倍率', Math.round(st.stats.might * 100) + '%'],
          ['💥 暴擊率', (Math.round(st.stats.crit * 1000) / 10) + '%'],
          ['⏱️ 冷卻倍率', Math.round(st.stats.cooldown * 100) + '%'],
          ['🎯 攻擊範圍', Math.round(st.stats.area * 100) + '%'],
          ['👟 移動速度', Math.round(st.stats.speed) + '（' + Math.round((st.stats.speed / base.speed) * 100) + '%）'],
          ['🛡️ 受傷減免', String(Math.round(st.stats.armor * 10) / 10)],
          ['💚 每秒回血', '+' + (Math.round(st.stats.regen * 10) / 10) + '/秒'],
          ['🧲 拾取範圍', Math.round(st.stats.magnet) + '（' + Math.round((st.stats.magnet / base.magnet) * 100) + '%）'],
          ['📚 經驗倍率', Math.round(st.stats.xpMult * 100) + '%'],
          ['🍀 幸運倍率', Math.round(st.stats.luck * 100) + '%'],
          ['🎲 剩餘重骰', st.rerollsLeft + ' 次'],
        ];
        statsEl.innerHTML = statRows
          .map(([label, val]) => '<div class="pause-stat-pill"><small>' + label + '</small><b>' + escapeHtml(val) + '</b></div>')
          .join('');
      }

      const weaponsEl = $('pause-weapons');
      if (weaponsEl) {
        const SP = MCS.Sprites;
        const passiveIds = new Set((st.passives || []).map((p) => p.id));
        weaponsEl.innerHTML = (st.weapons || []).map((w) => {
          const def = D.WEAPON_MAP[w.id];
          if (!def) return '';
          const pas = D.PASSIVE_MAP[def.pairPassive];
          const hasPair = pas && passiveIds.has(pas.id);
          const dmgDealt = Math.round((st.weaponDamage && st.weaponDamage[w.id]) || 0);
          const wIcon = SP && SP.getWeaponIconHtml ? SP.getWeaponIconHtml(w.id, w.evolved, { size: 28, fallback: w.evolved ? '🌟' : def.emoji }) : (w.evolved ? '🌟' : def.emoji);
          const title = w.evolved ? def.evolution.name : def.name;
          const lvLabel = w.evolved ? '大合奏進化 MAX' : ('Lv.' + w.level + ' / ' + def.maxLevel);
          const desc = w.evolved ? def.evolution.desc : def.desc;
          const metrics = formatWeaponDetailMetrics(w, def, st);
          const pasIcon = pas && SP && SP.getPassiveIconHtml ? SP.getPassiveIconHtml(pas.id, { size: 18, fallback: pas.emoji }) : (pas ? pas.emoji : '');
          const pairNote = w.evolved
            ? '★ 已完成金色大合奏進化'
            : ('進化配對：' + pasIcon + ' ' + escapeHtml(pas ? pas.name : '無') + (hasPair ? '（已持有）' : '（未取得）'));
          return (
            '<div class="pause-weapon-card' + (w.evolved ? ' is-evo' : '') + '">' +
            '<div class="pause-weapon-head"><b class="pause-icon-row">' + wIcon + ' ' + escapeHtml(title) + '</b><span>' + escapeHtml(lvLabel) + '</span></div>' +
            '<p class="pause-weapon-desc">' + escapeHtml(desc) + '</p>' +
            '<div class="pause-weapon-metrics">' + escapeHtml(metrics) + '</div>' +
            '<div class="pause-weapon-foot"><span class="pause-icon-row">' + pairNote + '</span><span>累計傷害：' + dmgDealt.toLocaleString() + '</span></div>' +
            '</div>'
          );
        }).join('') || '<p class="muted">目前尚未取得招式</p>';
      }

      const passivesEl = $('pause-passives');
      if (passivesEl) {
        const SP = MCS.Sprites;
        passivesEl.innerHTML = (st.passives || []).map((p) => {
          const def = D.PASSIVE_MAP[p.id];
          if (!def) return '';
          const pairW = D.WEAPON_MAP[def.pairWeapon];
          const pIcon = SP && SP.getPassiveIconHtml ? SP.getPassiveIconHtml(p.id, { size: 22, fallback: def.emoji }) : def.emoji;
          return (
            '<div class="pause-passive-card">' +
            '<b class="pause-icon-row">' + pIcon + ' ' + escapeHtml(def.name) + ' Lv.' + p.level + ' / ' + def.maxLevel + '</b>' +
            '<div>目前效果：' + escapeHtml(formatPassiveTotalDesc(def, p.level)) + '</div>' +
            '<small class="muted">可進化招式：' + escapeHtml(pairW ? pairW.name : '') + '</small>' +
            '</div>'
          );
        }).join('') || '<p class="muted" style="grid-column:1/-1;margin:4px 0">目前尚未取得被動道具（升級選卡時可獲得）</p>';
      }

      updateSoundButtons();
      $('scr-pause').classList.remove('hidden');
    }

    // 結算
    function showResult(summary) {
      const newlyClaimable = MCS.Storage.recordRunResult(summary);
      if (MCS.Auth && MCS.Auth.submitLeaderboard) {
        pendingLbSubmit = Promise.resolve(MCS.Auth.submitLeaderboard(summary)).catch(() => null);
      }
      if (summary.finalBossSpawned || summary.finalBossDamage > 0) {
        $('result-title').textContent = '⚡ 最終 BOSS 挑戰結算';
        $('result-subtitle').textContent = '你對寂靜夜神造成了 ' + (summary.finalBossDamage || 0).toLocaleString() + ' 點傷害，成績已記入夏夜排行榜！';
      } else if (summary.victory) {
        $('result-title').textContent = '🎊 夏夜大合奏成功！';
        $('result-subtitle').textContent = '你守護了森林的夏夜歌聲，成績已記入排行榜！';
      } else if (summary.quitEarly) {
        $('result-title').textContent = '🎵 本輪演奏已結束';
        $('result-subtitle').textContent = '已結算本場獲得的 +' + summary.coins + ' 金音幣與紀錄！';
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
          const wIcon = MCS.Sprites && MCS.Sprites.getWeaponIconHtml
            ? MCS.Sprites.getWeaponIconHtml(wId, false, { size: 22, fallback: def.emoji })
            : def.emoji;
          return (
            '<div class="dmg-row"><span class="pause-icon-row">' + wIcon + ' ' + escapeHtml(def.name) + '</span>' +
            '<div class="dmg-bar"><i style="width:' + Math.max(4, Math.round((dmg / maxDmg) * 100)) + '%;background:' + def.color + '"></i></div>' +
            '<b>' + dmg.toLocaleString() + '</b></div>'
          );
        })
        .join('') || '<p class="muted">本場尚未造成傷害</p>';

      const endlessBtn = $('btn-res-endless');
      if (endlessBtn) {
        endlessBtn.classList.add('hidden');
      }

      const dailyClaimable = MCS.Storage.getDailyMissionStatus ? MCS.Storage.getDailyMissionStatus().claimableCount : 0;
      const notes = [];
      if (dailyClaimable > 0) notes.push('📅 有 ' + dailyClaimable + ' 項每日任務獎勵可領取！');
      if (newlyClaimable.length > 0) notes.push('🏆 解鎖了 ' + newlyClaimable.length + ' 項新成就！');
      if (notes.length > 0) {
        $('res-ach-note').textContent = notes.join(' ') + ' 回主選單即可領取！';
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
          const raw = String(e.target.value || '').trim();
          const cleaned = /^[a-zA-Z]/.test(raw)
            ? raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16)
            : raw.replace(/\D+/g, '').slice(0, 5);
          if (e.target.value !== cleaned) e.target.value = cleaned;
          const preview = $('login-account-preview');
          const valid = MCS.Auth.validateAccount(cleaned);
          if (valid) {
            const isAdmin = MCS.Auth.isAdminAccount && MCS.Auth.isAdminAccount(valid);
            preview.textContent = '👉 ' + MCS.Auth.formatDisplayName(valid) + (isAdmin ? '（管理員・不上榜）' : '');
          } else if (/^\d{5}$/.test(cleaned)) {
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
      $('btn-open-gacha').addEventListener('click', () => { MCS.Audio.unlock(); MCS.Audio.playClick(); openGacha('insect'); });
      if ($('btn-open-vault')) {
        $('btn-open-vault').addEventListener('click', () => { MCS.Audio.unlock(); MCS.Audio.playClick(); openVault(); });
      }
      if ($('btn-partner-vault')) {
        $('btn-partner-vault').addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          openVault(MCS.Storage.get().selectedInsect);
        });
      }
      if ($('btn-gacha-to-vault')) {
        $('btn-gacha-to-vault').addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          $('scr-gacha').classList.add('hidden');
          openVault();
        });
      }
      const gachaTabs = $('gacha-tabs');
      if (gachaTabs) {
        gachaTabs.querySelectorAll('button[data-pool]').forEach((btn) => {
          btn.addEventListener('click', () => {
            MCS.Audio.unlock();
            MCS.Audio.playClick();
            gachaPool = btn.dataset.pool;
            renderGacha();
          });
        });
      }
      if ($('vault-char-select')) {
        $('vault-char-select').addEventListener('change', (e) => {
          vaultCharId = e.target.value;
          renderVault();
        });
      }
      if ($('vault-auto-equip')) {
        $('vault-auto-equip').addEventListener('click', () => {
          MCS.Audio.unlock();
          const res = MCS.Storage.autoEquipCharacter(vaultCharId);
          if (res.ok) {
            MCS.Audio.playLevelUp();
            showToast(res.equippedCount > 0 ? '已自動穿戴 ' + res.equippedCount + ' 件最強專屬裝備！' : '目前尚無此角色的專屬裝備');
            renderVault();
            refreshMenu();
          }
        });
      }
      if ($('vault-sort')) {
        $('vault-sort').addEventListener('change', (e) => {
          vaultSort = e.target.value;
          renderVault();
        });
      }
      if ($('vault-filter-insect')) {
        $('vault-filter-insect').addEventListener('change', (e) => {
          vaultFilterInsect = e.target.value;
          renderVault();
        });
      }
      if ($('vault-filter-slot')) {
        $('vault-filter-slot').addEventListener('change', (e) => {
          vaultFilterSlot = e.target.value;
          renderVault();
        });
      }
      if ($('btn-confirm-ok')) {
        $('btn-confirm-ok').addEventListener('click', () => {
          MCS.Audio.unlock();
          const fn = pendingConfirmFn;
          closeConfirmModal();
          if (fn) fn();
        });
      }
      if ($('btn-confirm-cancel')) {
        $('btn-confirm-cancel').addEventListener('click', () => {
          MCS.Audio.playClick();
          closeConfirmModal();
        });
      }

      if ($('vault-filter-rarity')) {
        $('vault-filter-rarity').addEventListener('change', (e) => {
          vaultFilterRarity = e.target.value;
          renderVault();
        });
      }
      const confirmBulkDismantle = (targets, title, scopeDesc) => {
        if (!targets || targets.length === 0) {
          showToast('目前沒有可分解的未穿戴裝備');
          return;
        }
        const D = MCS.Data;
        let totalRefund = 0;
        const counts = { UR: 0, SSR: 0, SR: 0, R: 0, N: 0 };
        for (const item of targets) {
          totalRefund += D.getEquipDismantleValue(item);
          if (counts[item.rarity] !== undefined) counts[item.rarity] += 1;
        }
        const breakdown = ['UR', 'SSR', 'SR', 'R', 'N']
          .filter((r) => counts[r] > 0)
          .map((r) => r + ' ×' + counts[r])
          .join('、');
        const hasHigh = counts.UR > 0 || counts.SSR > 0;
        MCS.Audio.playClick();
        openConfirmModal({
          title,
          message:
            scopeDesc + '共有 ' + targets.length + ' 件未穿戴裝備（' + breakdown + '）。\n' +
            (hasHigh ? '⚠️ 注意：其中包含 SSR／UR 高稀有度裝備！\n' : '') +
            '確定全部分解嗎？分解後將返還 +' + totalRefund.toLocaleString() + ' 金音幣。',
          okText: '確定全部分解',
          onConfirm: () => {
            const res = MCS.Storage.dismantleEquipBulk(targets.map((x) => x.uid));
            if (res.ok && res.count > 0) {
              MCS.Audio.playChest();
              showToast('已批次分解 ' + res.count + ' 件裝備，獲得 +' + res.refund.toLocaleString() + ' 金音幣！');
              renderVault();
              refreshMenu();
            }
          },
        });
      };
      if ($('vault-dismantle-nr')) {
        $('vault-dismantle-nr').addEventListener('click', () => {
          MCS.Audio.unlock();
          const st = MCS.Storage.get();
          const targets = st.equipmentInventory.filter(
            (x) => (x.rarity === 'N' || x.rarity === 'R') && !MCS.Storage.isItemEquipped(x.uid)
          );
          confirmBulkDismantle(targets, '🧹 一鍵分解 N / R 裝備', '全收藏庫中所有未穿戴的 N 與 R 裝備');
        });
      }
      if ($('vault-dismantle-filtered')) {
        $('vault-dismantle-filtered').addEventListener('click', () => {
          MCS.Audio.unlock();
          const filterInsId = vaultFilterInsect === 'selected' ? vaultCharId : vaultFilterInsect;
          const items = MCS.Storage.getSortedEquipment({
            sortBy: vaultSort,
            insectId: filterInsId,
            slot: vaultFilterSlot,
            rarity: vaultFilterRarity,
          });
          const targets = items.filter((x) => !MCS.Storage.isItemEquipped(x.uid));
          confirmBulkDismantle(targets, '🗑️ 批次分解目前篩選裝備', '目前篩選清單中的未穿戴裝備');
        });
      }
      $('btn-open-ach').addEventListener('click', () => { MCS.Audio.unlock(); MCS.Audio.playClick(); openAchievements(); });
      $('btn-open-recipes').addEventListener('click', () => { MCS.Audio.unlock(); MCS.Audio.playClick(); openRecipes(false); });
      if ($('btn-open-guide')) {
        $('btn-open-guide').addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          openGuide(false, 0);
        });
      }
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
            openLeaderboard(btn.dataset.period, lbGrade);
          });
        });
      }
      const lbGradeTabs = $('lb-grade-tabs');
      if (lbGradeTabs) {
        lbGradeTabs.querySelectorAll('button[data-grade]').forEach((btn) => {
          btn.addEventListener('click', () => {
            MCS.Audio.unlock();
            MCS.Audio.playClick();
            openLeaderboard(lbPeriod, btn.dataset.grade);
          });
        });
      }
      if ($('btn-lb-refresh')) {
        $('btn-lb-refresh').addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          openLeaderboard(lbPeriod, lbGrade);
        });
      }
      $('btn-pause-recipes').addEventListener('click', () => {
        MCS.Audio.unlock();
        MCS.Audio.playClick();
        $('scr-pause').classList.add('hidden');
        openRecipes(true);
      });
      if ($('btn-pause-guide')) {
        $('btn-pause-guide').addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          $('scr-pause').classList.add('hidden');
          openGuide(true, 0);
        });
      }
      if ($('btn-guide-prev')) {
        $('btn-guide-prev').addEventListener('click', () => {
          MCS.Audio.playClick();
          if (guideSlideIdx > 0) {
            guideSlideIdx -= 1;
            renderGuideSlide();
          }
        });
      }
      if ($('btn-guide-next')) {
        $('btn-guide-next').addEventListener('click', () => {
          MCS.Audio.unlock();
          MCS.Audio.playClick();
          const total = getGuideSlides().length;
          if (guideSlideIdx < total - 1) {
            guideSlideIdx += 1;
            renderGuideSlide();
          } else {
            closeGuide();
          }
        });
      }
      if ($('btn-guide-close')) {
        $('btn-guide-close').addEventListener('click', () => {
          MCS.Audio.playClick();
          closeGuide();
        });
      }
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
      if ($('btn-bugdex-auto-equip')) {
        $('btn-bugdex-auto-equip').addEventListener('click', () => {
          MCS.Audio.unlock();
          const res = MCS.Storage.autoEquipCharacter(bugdexSelectedId);
          if (res.ok) {
            MCS.Audio.playLevelUp();
            showToast(res.equippedCount > 0 ? '已自動穿戴 ' + res.equippedCount + ' 件最強專屬裝備！' : '目前尚無此角色的專屬裝備');
            renderBugdexGear(bugdexSelectedId);
            refreshMenu();
          }
        });
      }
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
          openGacha('insect');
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

      // 五種金色招式齊聚大合奏動畫確認
      if ($('btn-five-evo-ok')) {
        $('btn-five-evo-ok').addEventListener('click', () => {
          MCS.Audio.playClick();
          $('scr-five-evo').classList.add('hidden');
          fiveEvoState = null;
          engine.resume();
        });
      }

      // 扭蛋（雙卡池：鳴蟲夥伴／專屬武具＆護甲）
      const doGacha = (count) => {
        MCS.Audio.unlock();
        if (gachaPool === 'equip') {
          const res = MCS.Storage.rollEquipGacha(count);
          if (!res.ok) {
            showToast(res.reason === 'inventory_full' ? '收藏庫已滿，請先分解部分裝備！' : '金音幣不足，多玩一局收集吧！');
            return;
          }
          const gotRare = res.results.some((r) => r.rarity === 'SSR' || r.rarity === 'UR');
          if (gotRare) MCS.Audio.playEvolve();
          else MCS.Audio.playChest();
          if (res.results.some((r) => r.autoEquipped)) {
            showToast('✨ 取得更高級裝備，已自動穿上！');
          }
          renderGacha(res.results);
          refreshMenu();
          return;
        }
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
      if ($('btn-gacha-100')) {
        $('btn-gacha-100').addEventListener('click', () => doGacha(100));
      }

      // 每日任務＆成就切換與一鍵全領
      if ($('ach-tabs')) {
        $('ach-tabs').querySelectorAll('button[data-achtab]').forEach((btn) => {
          btn.addEventListener('click', () => {
            MCS.Audio.unlock();
            MCS.Audio.playClick();
            achTab = btn.dataset.achtab === 'ach' ? 'ach' : 'daily';
            renderAchievements();
          });
        });
      }
      $('btn-claim-all').addEventListener('click', () => {
        if (achTab === 'daily') {
          const res = MCS.Storage.claimAllDailyMissions();
          if (res.totalCoins > 0) {
            if (res.bonusResult && res.bonusResult.equipItem) {
              MCS.Audio.playEvolve();
              showToast('一次領取 +' + res.totalCoins + ' ♪＆「' + MCS.Data.getEquipDisplayName(res.bonusResult.equipItem) + '」！');
            } else {
              MCS.Audio.playChest();
              showToast('一次領取每日獎勵 +' + res.totalCoins + ' 金音幣！');
            }
            renderAchievements();
            refreshMenu();
          }
          return;
        }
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
        if (prev && (prev.coins > 0 || prev.kills > 0 || prev.time > 0)) {
          MCS.Storage.recordRunResult(prev);
          if (MCS.Auth && MCS.Auth.submitLeaderboard) {
            pendingLbSubmit = Promise.resolve(MCS.Auth.submitLeaderboard(prev)).catch(() => null);
          }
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

      // 鍵盤快捷鍵（1/2/3 選卡與寶箱確認、R 重骰、Esc 關閉彈窗、Esc/P 暫停）
      root.addEventListener('keydown', (e) => {
        const tag = (e.target && e.target.tagName ? String(e.target.tagName) : '').toUpperCase();
        const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
        if (isTyping && e.code !== 'Escape') return;

        const keyDigit = e.key === '1' || e.code === 'Digit1' || e.code === 'Numpad1'
          ? 1
          : e.key === '2' || e.code === 'Digit2' || e.code === 'Numpad2'
            ? 2
            : e.key === '3' || e.code === 'Digit3' || e.code === 'Numpad3'
              ? 3
              : 0;

        if ($('scr-guide') && !$('scr-guide').classList.contains('hidden')) {
          if ((e.code === 'ArrowLeft' || e.key === 'ArrowLeft') && !e.repeat) {
            e.preventDefault();
            if (guideSlideIdx > 0) {
              guideSlideIdx -= 1;
              renderGuideSlide();
            }
          } else if ((e.code === 'ArrowRight' || e.key === 'ArrowRight') && !e.repeat) {
            e.preventDefault();
            if ($('btn-guide-next')) $('btn-guide-next').click();
          } else if ((e.code === 'Escape' || e.code === 'Enter') && !e.repeat) {
            e.preventDefault();
            if (e.code === 'Escape') closeGuide();
            else if ($('btn-guide-next')) $('btn-guide-next').click();
          }
          return;
        }

        if (!$('scr-five-evo').classList.contains('hidden')) {
          const shownSec = fiveEvoState
            ? ((typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000 - fiveEvoState.startedAt)
            : 1;
          if (shownSec >= 0.65 && (keyDigit === 1 || e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape') && !e.repeat) {
            e.preventDefault();
            $('btn-five-evo-ok').click();
          }
          return;
        }

        if (!$('scr-chest').classList.contains('hidden')) {
          const modifierKeys = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'NumLock', 'ScrollLock']);
          const nowMs = (typeof performance !== 'undefined' ? performance.now() : Date.now());
          if (!e.repeat && !modifierKeys.has(e.key) && nowMs - chestOpenedAt >= 350) {
            e.preventDefault();
            $('btn-chest-ok').click();
          }
          return;
        }

        if (!$('scr-levelup').classList.contains('hidden')) {
          if (keyDigit >= 1 && keyDigit <= 3 && !e.repeat) {
            const idx = keyDigit - 1;
            if (lastLevelChoices && lastLevelChoices[idx]) {
              e.preventDefault();
              const picked = lastLevelChoices[idx];
              lastLevelChoices = null;
              $('scr-levelup').classList.add('hidden');
              engine.applyChoice(picked);
            }
          } else if ((e.key === 'r' || e.key === 'R' || e.code === 'KeyR') && !e.repeat) {
            $('btn-reroll').click();
          }
          return;
        }
        if (e.code === 'Escape' || (e.code === 'KeyP' && !isTyping)) {
          if (!$('scr-confirm').classList.contains('hidden')) {
            closeConfirmModal();
          } else if (!$('scr-login').classList.contains('hidden')) {
            $('scr-login').classList.add('hidden');
            refreshMenu();
          } else if (!$('scr-vault').classList.contains('hidden')) {
            $('scr-vault').classList.add('hidden');
            refreshMenu();
          } else if ($('scr-lb-char') && !$('scr-lb-char').classList.contains('hidden')) {
            $('scr-lb-char').classList.add('hidden');
          } else if (!$('scr-leaderboard').classList.contains('hidden')) {
            $('scr-leaderboard').classList.add('hidden');
            refreshMenu();
          } else if (!$('scr-recipes').classList.contains('hidden')) {
            $('btn-recipes-close').click();
          } else if (!$('scr-bugdex').classList.contains('hidden')) {
            $('scr-bugdex').classList.add('hidden');
            refreshMenu();
          } else if (!$('scr-upgrades').classList.contains('hidden')) {
            $('scr-upgrades').classList.add('hidden');
            refreshMenu();
          } else if (!$('scr-gacha').classList.contains('hidden')) {
            $('scr-gacha').classList.add('hidden');
            refreshMenu();
          } else if (!$('scr-achievements').classList.contains('hidden')) {
            $('scr-achievements').classList.add('hidden');
            refreshMenu();
          } else if (!$('scr-pause').classList.contains('hidden')) {
            $('btn-resume').click();
          } else if ($('scr-menu').classList.contains('hidden') && $('scr-result').classList.contains('hidden') && $('scr-chest').classList.contains('hidden') && $('scr-five-evo').classList.contains('hidden')) {
            openPause();
          }
        }
      });

      // 五種金色招式集齊大合奏動畫
      const fiveCanvas = $('five-evo-canvas');
      if (fiveCanvas && $('scr-five-evo') && !$('scr-five-evo').classList.contains('hidden') && fiveEvoState) {
        drawFiveEvoCanvas(fiveCanvas, t, fiveEvoState);
      }

      menuAnimId = root.requestAnimationFrame(drawPreviewLoops);
    }

    function drawFiveEvoCanvas(canvas, t, anim) {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const D = MCS.Data;
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2 + 4;
      const el = Math.max(0, t - anim.startedAt);

      // 夏夜星空底景
      const bg = ctx.createRadialGradient(cx, cy, 12, cx, cy, w * 0.65);
      bg.addColorStop(0, '#22543d');
      bg.addColorStop(0.55, '#113025');
      bg.addColorStop(1, '#081711');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 閃爍星點與飄浮音符
      for (let i = 0; i < 24; i++) {
        const sx = ((i * 97 + 41) % (w - 20)) + 10;
        const sy = ((i * 53 + 23) % (h - 20)) + 10;
        const tw = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * 3.2 + i * 1.3));
        ctx.fillStyle = i % 3 === 0 ? `rgba(254, 240, 138, ${tw})` : `rgba(167, 243, 208, ${tw * 0.75})`;
        ctx.beginPath();
        ctx.arc(sx, sy, (i % 2) + 1.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // 階段一：雙層金色合奏五芒星陣展開 (0.0s -> 0.8s)
      const ringProg = Math.min(1, el / 0.7);
      const easeRing = 1 - Math.pow(1 - ringProg, 3);
      const outerR = 104 * easeRing;
      const innerR = 64 * easeRing;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.28);
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.5)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.75)';
      ctx.beginPath();
      ctx.arc(0, 0, outerR + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 五角星連線
      const pts = [];
      for (let i = 0; i < 5; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        pts.push({ x: Math.cos(ang) * outerR, y: Math.sin(ang) * outerR });
      }
      if (easeRing > 0.15) {
        ctx.strokeStyle = 'rgba(255, 209, 102, 0.36)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 5; i++) {
          const a = pts[i];
          const b = pts[(i + 2) % 5];
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.stroke();
      }
      ctx.restore();

      // 五行金色共鳴匯聚光束 (el >= 1.95s)
      const beamAlpha = el >= 1.95 ? Math.min(1, (el - 1.95) / 0.55) : 0;
      const rotBase = t * 0.28;
      const dockedPts = [];
      for (let i = 0; i < 5; i++) {
        const ang = rotBase - Math.PI / 2 + (i * Math.PI * 2) / 5;
        dockedPts.push({ x: cx + Math.cos(ang) * outerR, y: cy + Math.sin(ang) * outerR });
      }
      if (beamAlpha > 0) {
        ctx.save();
        for (let i = 0; i < 5; i++) {
          const pt = dockedPts[i];
          const grad = ctx.createLinearGradient(pt.x, pt.y, cx, cy);
          grad.addColorStop(0, `rgba(254, 240, 138, ${0.85 * beamAlpha})`);
          grad.addColorStop(1, `rgba(245, 158, 11, ${0.25 * beamAlpha})`);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 3.5 + Math.sin(t * 9 + i) * 1.2;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(cx, cy);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 中央鳴蟲主角金色氣場
      const heroGlowR = innerR + 18 + Math.sin(t * 6) * 5;
      const heroGlow = ctx.createRadialGradient(cx, cy, 8, cx, cy, Math.max(12, heroGlowR));
      heroGlow.addColorStop(0, `rgba(254, 240, 138, ${0.42 + beamAlpha * 0.3})`);
      heroGlow.addColorStop(0.65, 'rgba(255, 209, 102, 0.16)');
      heroGlow.addColorStop(1, 'rgba(255, 209, 102, 0)');
      ctx.fillStyle = heroGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(12, heroGlowR), 0, Math.PI * 2);
      ctx.fill();

      if (MCS.Sprites && MCS.Sprites.drawCharacterPortrait) {
        MCS.Sprites.drawCharacterPortrait(ctx, anim.insectId, cx, cy, 114, t, { shadow: false });
      } else if (MCS.Sprites && MCS.Sprites.drawInsect) {
        MCS.Sprites.drawInsect(ctx, anim.insectId, cx, cy, 2.25, t, { shadow: false });
      }

      // 階段二：五枚金色大合奏招式逐一飛入定位 (0.45s + i * 0.28s)
      const count = Math.min(5, anim.ids.length);
      for (let i = 0; i < count; i++) {
        const wId = anim.ids[i];
        const def = D.WEAPON_MAP[wId];
        const enterStart = 0.42 + i * 0.26;
        const flyP = Math.max(0, Math.min(1, (el - enterStart) / 0.42));
        if (flyP <= 0) continue;
        const ease = 1 - Math.pow(1 - flyP, 3);
        const targetPt = dockedPts[i];
        const startX = cx + Math.cos(-Math.PI / 2 + (i * Math.PI * 2) / 5) * 260;
        const startY = cy + Math.sin(-Math.PI / 2 + (i * Math.PI * 2) / 5) * 210;
        const px = startX + (targetPt.x - startX) * ease;
        const py = startY + (targetPt.y - startY) * ease;

        // 剛落地脈衝光圈
        const settleAge = el - (enterStart + 0.42);
        if (settleAge >= 0 && settleAge < 0.6) {
          const sr = 22 + settleAge * 58;
          ctx.strokeStyle = `rgba(254, 240, 138, ${Math.max(0, 1 - settleAge / 0.6)})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(px, py, sr, 0, Math.PI * 2);
          ctx.stroke();
        }

        // 徽章底圓
        ctx.save();
        ctx.translate(px, py);
        ctx.fillStyle = '#fef08a';
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const img = anim.imgs[wId];
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, -17, -17, 34, 34);
        } else {
          ctx.font = '20px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(def ? def.emoji : '🌟', 0, 1);
        }
        ctx.restore();
      }

      // 階段三：大合奏完成瞬間金白閃耀波 (2.1s -> 2.8s)
      if (el >= 2.1 && el <= 2.95) {
        const flashT = (el - 2.1) / 0.85;
        const waveR = 24 + flashT * 260;
        ctx.strokeStyle = `rgba(254, 249, 195, ${Math.max(0, (1 - flashT) * 0.9)})`;
        ctx.lineWidth = 6 * (1 - flashT * 0.6);
        ctx.beginPath();
        ctx.arc(cx, cy, waveR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 飄浮動態音符裝飾
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      for (let m = 0; m < 6; m++) {
        const ang = t * 1.4 + (m * Math.PI) / 3;
        const mx = cx + Math.cos(ang) * (outerR + 36);
        const my = cy + Math.sin(ang) * (outerR * 0.78 + 20) + Math.sin(t * 4 + m) * 4;
        ctx.fillStyle = m % 2 === 0 ? '#fde047' : '#80ed99';
        ctx.fillText(m % 2 === 0 ? '♪' : '♫', mx, my);
      }
    }

    return {
      showScreen,
      refreshMenu,
      updateHud,
      showBossBanner,
      showLevelUp,
      showChest,
      showFiveEvo,
      showResult,
      openGuide,
      shouldShowFirstVisitGuide,
      bindEvents,
      destroy: () => {
        if (menuAnimId !== null) root.cancelAnimationFrame(menuAnimId);
      },
    };
  }

  MCS.UI = { createUI };
})(typeof window !== 'undefined' ? window : globalThis);
