/* global window */
(function (root) {
  'use strict';

  const MCS = (root.MCS = root.MCS || {});
  const INK = '#173b2e';

  const NANO_WEAPON_IDS = new Set([
    'sonic_ring',
    'note_shot',
    'leaf_boomerang',
    'bell_meteor',
    'earth_drum',
    'firefly_orbit',
    'bamboo_cicada',
    'jaw_slash',
    'iron_fist',
    'chili_flame',
    'purple_lightning',
    'kunai_fan',
    'ice_shave',
    'whirlwind_kick',
  ]);
  const NANO_PASSIVE_IDS = new Set([
    'p_area',
    'p_haste',
    'p_speed',
    'p_might',
    'p_armor',
    'p_magnet',
    'p_luck',
    'p_regen',
  ]);
  const NANO_EVO_IDS = new Set([
    'sonic_ring',
    'note_shot',
    'leaf_boomerang',
    'bell_meteor',
    'earth_drum',
    'firefly_orbit',
    'bamboo_cicada',
    'jaw_slash',
    'iron_fist',
    'chili_flame',
    'purple_lightning',
    'kunai_fan',
    'ice_shave',
    'whirlwind_kick',
  ]);
  const NANO_CHAR_IDS = new Set([
    'cicada', 'cricket', 'katydid', 'bellcricket',
    'molecricket', 'locust', 'kingcricket', 'glasscicada',
    'black_kong', 'golden_throat', 'grass_wind', 'huatan_uncle',
    'flame_general', 'bamboo_ronin', 'pink_tail', 'iron_head',
    'chili_king', 'amber_armor', 'ink_assassin', 'bagua_tiger',
    'sprout_kid', 'oolong_brother', 'violet_fang', 'redbean_girl',
    'causeway_boss', 'whirlwind_xiang', 'stone_tough', 'pinghe_gold',
  ]);
  const EQUIP_PNG_SLOTS = new Set([
    'weapon',
    'hands',
    'legs',
    'head',
    'chest',
    'abdomen',
    'accessory',
    'emblem',
  ]);
  const PROP_ICON_SRCS = {
    xp_green: 'assets/icons/props/xp_green.png',
    xp_gold: 'assets/icons/props/xp_gold.png',
    coin: 'assets/icons/props/coin.png',
    heal: 'assets/icons/props/heal.png',
    magnet: 'assets/icons/props/magnet.png',
    bomb: 'assets/icons/props/bomb.png',
    chest: 'assets/icons/props/chest.png',
    lantern: 'assets/icons/props/lantern.png',
  };
  const VFX_SRCS = {
    slash_crescent: 'assets/icons/vfx/slash_crescent.png',
    sonic_wave: 'assets/icons/vfx/sonic_wave.png',
    earth_quake: 'assets/icons/vfx/earth_quake.png',
    cyclone_tornado: 'assets/icons/vfx/cyclone_tornado.png',
    fire_zone: 'assets/icons/vfx/fire_zone.png',
    frost_zone: 'assets/icons/vfx/frost_zone.png',
    meteor_star: 'assets/icons/vfx/meteor_star.png',
    whirlwind_arc: 'assets/icons/vfx/whirlwind_arc.png',
    note_projectile: 'assets/icons/vfx/note_projectile.png',
    leaf_blade: 'assets/icons/vfx/leaf_blade.png',
    fist_blast: 'assets/icons/vfx/fist_blast.png',
    kunai_streak: 'assets/icons/vfx/kunai_streak.png',
    firefly_orb: 'assets/icons/weapons/firefly_orbit.png',
    firefly_orb_evo: 'assets/icons/evos/evo_firefly_orbit.png',
    lightning_burst: 'assets/icons/evos/evo_purple_lightning.png',
  };
  const ENEMY_SRCS = {
    ant: 'assets/icons/enemies/ant.png',
    caterpillar: 'assets/icons/enemies/caterpillar.png',
    mosquito: 'assets/icons/enemies/mosquito.png',
    frog: 'assets/icons/enemies/frog.png',
    spider: 'assets/icons/enemies/spider.png',
    mantis: 'assets/icons/enemies/mantis.png',
    beetle: 'assets/icons/enemies/beetle.png',
    hornet_boss: 'assets/icons/enemies/hornet_boss.png',
    beetle_boss: 'assets/icons/enemies/beetle_boss.png',
    mantis_boss: 'assets/icons/enemies/mantis_boss.png',
    spider_boss: 'assets/icons/enemies/spider_boss.png',
    toad_king_boss: 'assets/icons/enemies/toad_king_boss.png',
    ant_king_boss: 'assets/icons/enemies/ant_king_boss.png',
    centipede_boss: 'assets/icons/enemies/centipede_boss.png',
    bat_boss: 'assets/icons/enemies/bat_boss.png',
    stag_boss: 'assets/icons/enemies/stag_boss.png',
    eternal_boss: 'assets/icons/enemies/eternal_boss.png',
  };
  const ENEMY_BASE_SIZES = {
    ant: 42,
    caterpillar: 44,
    mosquito: 44,
    frog: 46,
    spider: 46,
    mantis: 48,
    beetle: 50,
    hornet_boss: 68,
    beetle_boss: 68,
    mantis_boss: 68,
    spider_boss: 68,
    toad_king_boss: 74,
    ant_king_boss: 68,
    centipede_boss: 70,
    bat_boss: 64,
    stag_boss: 68,
    eternal_boss: 82,
  };
  const BG_SRCS = {
    forest_ground: 'assets/bg/forest_ground.jpg',
    tree_stump: 'assets/bg/tree_stump.png',
    glow_mushroom: 'assets/bg/glow_mushroom.png',
    stone_lantern: 'assets/bg/stone_lantern.png',
  };
  let cachedGroundCanvas = null;
  let cachedGroundImg = null;
  const ICON_IMG_CACHE = Object.create(null);
  const BAKED_CANVAS_CACHE = Object.create(null);
  const BAKED_ENEMY_CACHE = Object.create(null);
  const BAKED_PROP_CACHE = Object.create(null);
  const GLOW_SPRITE_CACHE = Object.create(null);
  const SMALL_VFX_KEYS = new Set([
    'note_projectile',
    'leaf_blade',
    'fist_blast',
    'kunai_streak',
    'firefly_orb',
    'firefly_orb_evo',
    'lightning_burst',
  ]);

  function getCachedImage(src) {
    if (!src || typeof Image === 'undefined') return null;
    let img = ICON_IMG_CACHE[src];
    if (!img) {
      img = new Image();
      img.decoding = 'async';
      img.src = src;
      ICON_IMG_CACHE[src] = img;
    }
    return img;
  }

  // 將高解析度貼圖預先縮放烘烤至離屏小畫布（搭配 alpha 可一次寫入），大幅降低即時雙線性採樣與 save/restore 開銷
  function getBakedSprite(src, maxDim, alpha) {
    const img = getCachedImage(src);
    if (!img || !img.complete || img.naturalWidth <= 0) return null;
    if (typeof document === 'undefined' || !document.createElement) return img;
    const a = alpha !== undefined ? alpha : 1;
    const key = src + '|' + maxDim + '|' + a;
    if (BAKED_CANVAS_CACHE[key]) return BAKED_CANVAS_CACHE[key];
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const scale = Math.min(1, maxDim / Math.max(iw, ih));
    const w = Math.max(8, Math.round(iw * scale));
    const h = Math.max(8, Math.round(ih * scale));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const c = cv.getContext('2d');
    if (!c) return img;
    if (a < 1) c.globalAlpha = a;
    c.drawImage(img, 0, 0, w, h);
    BAKED_CANVAS_CACHE[key] = cv;
    return cv;
  }

  // 預烘烤含地面陰影／左右翻轉／受擊閃白的敵人畫布，讓大量敵人皆可零 save/restore 單次 drawImage 繪製
  function getBakedEnemySprite(type, box, hitFlash, flip) {
    const src = ENEMY_SRCS[type];
    if (!src || typeof document === 'undefined' || !document.createElement) return null;
    const baseTex = getBakedSprite(src, Math.round(box * 1.5), 1);
    if (!baseTex || !baseTex.width) return null;
    const dir = flip < 0 ? 'L' : 'R';
    const key = type + '|' + box + '|' + (hitFlash ? '1' : '0') + '|' + dir;
    if (BAKED_ENEMY_CACHE[key]) return BAKED_ENEMY_CACHE[key];

    const iw = baseTex.width;
    const ih = baseTex.height;
    const fit = Math.min(box / iw, box / ih);
    const dw = Math.max(8, Math.round(iw * fit));
    const dh = Math.max(8, Math.round(ih * fit));
    const cw = Math.max(dw + 8, Math.round(box * 1.1));
    const ch = Math.max(dh + 16, Math.round(box * 1.15));

    const cv = document.createElement('canvas');
    cv.width = cw;
    cv.height = ch;
    const c = cv.getContext('2d');
    if (!c) return null;
    const cx = cw / 2;
    const cy = ch / 2;

    c.fillStyle = 'rgba(10, 28, 20, 0.25)';
    c.beginPath();
    c.ellipse(cx, cy + 14, 14, 5, 0, 0, Math.PI * 2);
    c.fill();

    if (flip < 0) {
      c.save();
      c.translate(cx, cy);
      c.scale(-1, 1);
      c.drawImage(baseTex, -dw / 2, -dh / 2 - 2, dw, dh);
      c.restore();
    } else {
      c.drawImage(baseTex, cx - dw / 2, cy - dh / 2 - 2, dw, dh);
    }
    if (hitFlash) {
      c.globalCompositeOperation = 'source-atop';
      c.fillStyle = 'rgba(255, 255, 255, 0.72)';
      c.fillRect(0, 0, cw, ch);
    }
    BAKED_ENEMY_CACHE[key] = cv;
    return cv;
  }

  // 預烘烤含外圍微光圈的道具／經驗寶石畫布，渲染時只需單次 drawImage
  function getBakedPropSprite(kind, iconSize, auraColor) {
    const src = PROP_ICON_SRCS[kind];
    if (!src || typeof document === 'undefined' || !document.createElement) return null;
    const baseTex = getBakedSprite(src, Math.round(iconSize * 1.4), 1);
    if (!baseTex || !baseTex.width) return null;
    const key = kind + '|' + iconSize;
    if (BAKED_PROP_CACHE[key]) return BAKED_PROP_CACHE[key];

    const pad = Math.ceil(iconSize * 0.22);
    const dim = iconSize + pad * 2;
    const cv = document.createElement('canvas');
    cv.width = dim;
    cv.height = dim;
    const c = cv.getContext('2d');
    if (!c) return null;
    const half = dim / 2;
    if (auraColor) {
      c.fillStyle = auraColor;
      c.beginPath();
      c.arc(half, half, iconSize * 0.56, 0, Math.PI * 2);
      c.fill();
    }
    c.drawImage(baseTex, pad, pad, iconSize, iconSize);
    BAKED_PROP_CACHE[key] = cv;
    return cv;
  }

  function getGlowSprite(kind) {
    if (GLOW_SPRITE_CACHE[kind]) return GLOW_SPRITE_CACHE[kind];
    if (typeof document === 'undefined' || !document.createElement) return null;
    const cv = document.createElement('canvas');
    if (kind === 'vignette') {
      cv.width = 256;
      cv.height = 256;
      const c = cv.getContext('2d');
      if (c) {
        const g = c.createRadialGradient(128, 128, 86, 128, 128, 190);
        g.addColorStop(0, 'rgba(6, 20, 15, 0)');
        g.addColorStop(1, 'rgba(6, 20, 15, 0.44)');
        c.fillStyle = g;
        c.fillRect(0, 0, 256, 256);
      }
    } else {
      cv.width = 128;
      cv.height = 128;
      const c = cv.getContext('2d');
      if (c) {
        const g = c.createRadialGradient(64, 64, 4, 64, 64, 62);
        if (kind === 'gold') {
          g.addColorStop(0, 'rgba(255, 224, 120, 0.34)');
          g.addColorStop(1, 'rgba(255, 224, 120, 0)');
        } else if (kind === 'cyan') {
          g.addColorStop(0, 'rgba(103, 232, 249, 0.26)');
          g.addColorStop(1, 'rgba(103, 232, 249, 0)');
        } else if (kind === 'hero') {
          g.addColorStop(0, 'rgba(255, 252, 224, 0.56)');
          g.addColorStop(0.6, 'rgba(134, 239, 172, 0.2)');
          g.addColorStop(1, 'rgba(134, 239, 172, 0)');
        } else {
          g.addColorStop(0, 'rgba(255, 232, 118, 0.38)');
          g.addColorStop(1, 'rgba(255, 209, 102, 0)');
        }
        c.fillStyle = g;
        c.fillRect(0, 0, 128, 128);
      }
    }
    GLOW_SPRITE_CACHE[kind] = cv;
    return cv;
  }

  // 在瀏覽器啟動時預載道具、戰鬥特效、敵人與地圖貼圖，減少初次顯示延遲
  if (typeof Image !== 'undefined') {
    Object.values(PROP_ICON_SRCS).forEach(getCachedImage);
    Object.values(VFX_SRCS).forEach(getCachedImage);
    Object.values(ENEMY_SRCS).forEach(getCachedImage);
    Object.values(BG_SRCS).forEach(getCachedImage);
    NANO_CHAR_IDS.forEach((id) => getCachedImage('assets/icons/chars/' + id + '.png'));
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawEyes(ctx, x, y, gap, r, blink) {
    for (const side of [-1, 1]) {
      const ex = x + side * gap;
      if (blink) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.5, r * 0.45);
        ctx.beginPath();
        ctx.moveTo(ex - r, y);
        ctx.lineTo(ex + r, y);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#1b1d21';
        ctx.beginPath();
        ctx.arc(ex, y, r, 0, Math.PI * 2);
        ctx.fill();
        // 複眼晶格光澤
        ctx.fillStyle = 'rgba(148, 210, 189, 0.28)';
        ctx.beginPath();
        ctx.arc(ex + r * 0.12, y + r * 0.12, r * 0.65, 0, Math.PI * 2);
        ctx.fill();
        // 主副高光
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex - r * 0.34, y - r * 0.34, r * 0.38, 0, Math.PI * 2);
        ctx.arc(ex + r * 0.28, y + r * 0.28, r * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
      // 可愛腮紅
      ctx.fillStyle = 'rgba(255, 134, 146, 0.55)';
      ctx.beginPath();
      ctx.ellipse(ex + side * r * 0.65, y + r * 0.9, r * 0.68, r * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSmile(ctx, x, y, r) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, y, r, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();
  }

  // 蟋蟀細節：後跳躍足（粗壯股節＋肌紋、帶棘刺脛節、跗節爪）＋前中步足（含聽器）
  function drawCricketHindLegs(ctx, legColor, hiColor, t, opts) {
    const o = opts || {};
    const spread = o.spread || 1;
    const kick = Math.sin(t * 7.5) * 0.08;
    const darkChitin = o.dark || '#2f4b3e';

    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (const s of [-1, 1]) {
      ctx.save();
      ctx.scale(s, 1);

      // 中／前足（微露於身體兩側，帶鼓膜聽器小點）
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(10 * spread, 5);
      ctx.lineTo(15.5 * spread, 10);
      ctx.lineTo(13.5 * spread, 15.5);
      ctx.stroke();
      ctx.fillStyle = hiColor || '#d8f3dc';
      ctx.beginPath();
      ctx.arc(13.5 * spread, 8.2, 1.35, 0, Math.PI * 2);
      ctx.fill();

      // 後跳躍足（股節向上彎折再伸出帶刺脛節）
      ctx.save();
      ctx.translate(9.5 * spread, 6);
      ctx.rotate(-0.42 + kick * s);

      // 粗壯後腿節 Femur
      ctx.fillStyle = legColor;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.ellipse(7, -6.5, 9.2, 4.3, -0.78, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 腿節肌節人字紋（蟋蟀標誌性跳躍肌紋）
      ctx.strokeStyle = darkChitin;
      ctx.lineWidth = 1.25;
      for (let k = 0; k < 3; k++) {
        const kx = 4.2 + k * 2.4;
        const ky = -4.2 - k * 2.1;
        ctx.beginPath();
        ctx.moveTo(kx - 1.5, ky + 0.6);
        ctx.lineTo(kx + 0.3, ky - 0.9);
        ctx.lineTo(kx + 1.4, ky + 0.7);
        ctx.stroke();
      }

      // 脛節 Tibia 與 3 根鋸齒棘刺（Tibial Spurs）
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(12.2, -11.8);
      ctx.lineTo(16.2, 4.2);
      ctx.lineTo(19.2, 6.2);
      ctx.stroke();

      ctx.strokeStyle = legColor;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(12.2, -11.8);
      ctx.lineTo(16.2, 4.2);
      ctx.stroke();

      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.55;
      for (let sp = 0; sp < 3; sp++) {
        const sy = -7.5 + sp * 4.2;
        const sx = 13.3 + sp * 1.05;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 3.2, sy - 1.4);
        ctx.stroke();
      }

      ctx.restore();
      ctx.restore();
    }
    ctx.restore();
  }

  // 蟋蟀細節：腹部末端雙尾毛 Cerci（雌蟲可附帶纖細產卵管）
  function drawCricketCerci(ctx, color, t, isFemale) {
    const wag = Math.sin(t * 6.5) * 1.4;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 5.2, 15.5);
      ctx.quadraticCurveTo(s * 9.5, 20.5, s * 11.8, 24.5 + wag * s * 0.4);
      ctx.stroke();
      ctx.strokeStyle = color || '#d4a373';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(s * 5.2, 15.5);
      ctx.quadraticCurveTo(s * 9.5, 20.5, s * 11.8, 24.5 + wag * s * 0.4);
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
    }
    if (isFemale) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 16.5);
      ctx.lineTo(0, 25);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 蟋蟀細節：前胸背板 Pronotum 護領與鳴音覆翅翅脈
  function drawPronotumCollar(ctx, fillCol, hiCol, yCenter) {
    ctx.save();
    ctx.fillStyle = fillCol;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, yCenter, 13.8, 4.6, 0, Math.PI * 0.08, Math.PI * 0.92, true);
    ctx.ellipse(0, yCenter + 1.8, 13.2, 4.4, 0, 0, Math.PI, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = hiCol || 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, yCenter - 0.5, 9.5, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();
    ctx.restore();
  }

  function drawVeinedWing(ctx, fillCol, veinCol, cx, cy, rx, ry, rot) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = fillCol;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 覆翅摩擦音檔脈紋（Harp & Mirror Veins）
    ctx.strokeStyle = veinCol || 'rgba(23, 59, 46, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-rx * 0.72, 0);
    ctx.quadraticCurveTo(0, -ry * 0.42, rx * 0.78, 0);
    ctx.moveTo(-rx * 0.45, ry * 0.25);
    ctx.quadraticCurveTo(0, ry * 0.55, rx * 0.55, ry * 0.15);
    ctx.stroke();
    ctx.restore();
  }

  function drawMandibles(ctx, y, fillCol) {
    ctx.save();
    ctx.fillStyle = fillCol || '#f5d08c';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.3;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 3.8, y);
      ctx.quadraticCurveTo(s * 3.4, y + 3.8, s * 1.1, y + 3.2);
      ctx.quadraticCurveTo(s * 1.8, y + 1.2, s * 2.2, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Q 版繪本風 8 隻鳴蟲主角
  function drawInsect(ctx, id, x, y, scale, t, opts) {
    const o = opts || {};
    const flip = o.flip ? -1 : 1;
    const hitFlash = o.hitFlash || false;
    const bob = Math.sin(t * 7.5 + (o.phase || 0)) * 2.2;
    const wingBeat = Math.sin(t * 18) * 0.18;
    const blink = o.blink !== undefined ? o.blink : (Math.sin(t * 0.9) > 0.985);
    const ins = (MCS.Data && MCS.Data.INSECT_MAP[id]) || { color: '#58a83c', accent: '#f5b942', belly: '#eef7e9' };

    ctx.save();
    ctx.translate(x, y + bob);
    ctx.scale(scale * flip, scale);

    // 地面柔影
    if (o.shadow !== false) {
      ctx.fillStyle = 'rgba(10, 32, 24, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 19 - bob * 0.5, 16, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const bodyColor = hitFlash ? '#ffffff' : ins.color;
    const bellyColor = hitFlash ? '#ffffff' : ins.belly;
    const accentColor = hitFlash ? '#ffe8a3' : ins.accent;

    if (id === 'cicada' || id === 'glasscicada') {
      const isGlass = id === 'glasscicada';
      // 透明雙翅
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 6, -4);
        ctx.rotate(side * (0.45 + wingBeat));
        ctx.fillStyle = isGlass ? 'rgba(173, 232, 244, 0.72)' : 'rgba(235, 250, 224, 0.78)';
        ctx.beginPath();
        ctx.ellipse(side * 12, 8, 15, 7.5, side * 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isGlass ? '#2b8fb8' : '#3a6b54';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        // 翅脈
        ctx.beginPath();
        ctx.moveTo(0, 4);
        ctx.lineTo(side * 18, 10);
        ctx.moveTo(side * 4, 8);
        ctx.lineTo(side * 16, 13);
        ctx.stroke();
        ctx.restore();
      }
      // 步足細節
      drawCricketHindLegs(ctx, bodyColor, accentColor, t, { spread: 0.82 });
      // 胖嘟嘟身體
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 2, 14, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 肚皮共鳴箱
      ctx.fillStyle = bellyColor;
      ctx.beginPath();
      ctx.ellipse(0, 8, 9.5, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      drawPronotumCollar(ctx, bodyColor, 'rgba(255,255,255,0.45)', -0.5);
      // 領巾 / 月光星冠
      if (isGlass) {
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.moveTo(-7, -14);
        ctx.lineTo(-4, -22);
        ctx.lineTo(0, -16);
        ctx.lineTo(4, -23);
        ctx.lineTo(7, -14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.ellipse(0, -1, 11, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      // 臉部大眼
      drawEyes(ctx, 0, -6.5, 6.2, 3.3, blink);
      drawSmile(ctx, 0, -3.5, 3.2);
      // 麥克風 / 指揮棒
      if (isGlass) {
        ctx.strokeStyle = '#6b4c2e';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(12, 6);
        ctx.lineTo(22, -8);
        ctx.stroke();
        ctx.fillStyle = '#ffe066';
        ctx.beginPath();
        ctx.arc(22, -9, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(11, 5);
        ctx.lineTo(17, -4);
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(17.5, -6, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
    } else if (id === 'cricket' || id === 'kingcricket') {
      const isKing = id === 'kingcricket';
      // 雙尾毛＋雙側後跳躍足（蟋蟀經典粗壯跳腿＋脛節棘刺）
      drawCricketCerci(ctx, bellyColor, t, false);
      drawCricketHindLegs(ctx, bodyColor, accentColor, t, { spread: 1.05 });
      // 長長分段觸角
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 5, -13);
        ctx.quadraticCurveTo(side * 16, -24 + Math.sin(t * 6) * 2, side * 23, -15);
        ctx.stroke();
      }
      // 雙側摺疊覆翅 Tegmina（含鳴音脈紋）
      drawVeinedWing(
        ctx,
        isKing ? '#f5b82e' : '#c6925c',
        isKing ? '#7c2d12' : '#5c3b1e',
        -11,
        2.5,
        10.5,
        5.2,
        -0.4 - wingBeat
      );
      drawVeinedWing(
        ctx,
        isKing ? '#ffd166' : '#d6a56e',
        isKing ? '#7c2d12' : '#5c3b1e',
        10,
        3.5,
        8.5,
        4.4,
        0.38 + wingBeat * 0.7
      );
      // 身體與頭
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 3, 14, 14.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 肚皮 / 蟀王金紋 + 前胸背板
      ctx.fillStyle = bellyColor;
      ctx.beginPath();
      ctx.ellipse(1, 7.5, 8.5, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      drawPronotumCollar(ctx, isKing ? '#92400e' : bodyColor, accentColor, 0.2);
      if (isKing) {
        // 金黃王冠與雙金斑
        ctx.fillStyle = '#ffd447';
        ctx.beginPath();
        ctx.moveTo(-9, -11);
        ctx.lineTo(-6, -21);
        ctx.lineTo(0, -14);
        ctx.lineTo(6, -21);
        ctx.lineTo(9, -11);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 霸氣紅披風領巾
        ctx.fillStyle = '#e63946';
        ctx.beginPath();
        ctx.ellipse(0, 1, 11.5, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // 眼神更帥氣
        ctx.fillStyle = '#ffef9f';
        ctx.beginPath();
        ctx.arc(-5.5, -5.5, 3.2, 0, Math.PI * 2);
        ctx.arc(5.5, -5.5, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#111827';
        ctx.beginPath();
        ctx.arc(-5, -5.5, 1.8, 0, Math.PI * 2);
        ctx.arc(6, -5.5, 1.8, 0, Math.PI * 2);
        ctx.fill();
        drawMandibles(ctx, -1.2, '#ffd166');
      } else {
        drawEyes(ctx, 0.5, -5.5, 5.8, 3.1, blink);
        drawSmile(ctx, 0.5, -2.5, 3);
        drawMandibles(ctx, -0.5, bellyColor);
      }
      // 小刮胡棒 / 音符刀
      ctx.strokeStyle = isKing ? '#ffd447' : '#d97706';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(10, 6);
      ctx.lineTo(20, -4);
      ctx.stroke();
    } else if (id === 'katydid' || id === 'locust') {
      const isLocust = id === 'locust';
      drawCricketCerci(ctx, bellyColor, t, !isLocust);
      drawCricketHindLegs(ctx, bodyColor, accentColor, t, { spread: 1.08 });
      // 葉狀大翅（帶清晰葉脈紋理）
      drawVeinedWing(
        ctx,
        isLocust ? '#94cc52' : '#4fa83c',
        '#14532d',
        -11,
        1,
        13.5,
        6.5,
        -0.42 - wingBeat * 0.7
      );
      // 圓頭身
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 2, 13, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = bellyColor;
      ctx.beginPath();
      ctx.ellipse(1, 7, 8, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      drawPronotumCollar(ctx, isLocust ? '#65a30d' : '#3a862c', bellyColor, 0);
      // 觸角 + 小花
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, -12);
      ctx.quadraticCurveTo(-14, -22, -20, -14);
      ctx.moveTo(4, -12);
      ctx.quadraticCurveTo(13, -24, 18, -16);
      ctx.stroke();
      if (!isLocust) {
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.arc(-7, -11, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // 蝗哥橘色頭帶
        ctx.fillStyle = accentColor;
        roundRectPath(ctx, -11, -12, 22, 4.6, 2);
        ctx.fill();
        ctx.stroke();
      }
      drawEyes(ctx, 1, -5, 5.5, 3, blink);
      drawSmile(ctx, 1, -2, 2.8);
      drawMandibles(ctx, 0.2, bellyColor);
      // 木吉他 / 貝斯
      ctx.save();
      ctx.translate(10, 6);
      ctx.rotate(-0.45);
      ctx.fillStyle = isLocust ? '#d97706' : '#c68b59';
      ctx.beginPath();
      ctx.ellipse(0, 2, 7.5, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#5c3b1e';
      ctx.fillRect(5, -1.6, 12, 3.2);
      ctx.restore();
    } else if (id === 'bellcricket') {
      // 鈴蟲小樂手：雙尾毛、後跳躍足、透亮音檔覆翅、奶油黃＋愛心額頭＋銀鈴木琴
      drawCricketCerci(ctx, accentColor, t, true);
      drawCricketHindLegs(ctx, bodyColor, accentColor, t, { spread: 1.0 });
      drawVeinedWing(ctx, 'rgba(255, 243, 176, 0.85)', '#b45309', -10, 2, 11, 5.5, -0.35 - wingBeat);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.9;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 4, -13);
        ctx.quadraticCurveTo(side * 12, -23, side * 17, -18);
        ctx.stroke();
      }
      ctx.fillStyle = bodyColor;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.ellipse(0, 2, 14, 14.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = bellyColor;
      ctx.beginPath();
      ctx.ellipse(0, 6.5, 9.5, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
      drawPronotumCollar(ctx, bodyColor, accentColor, 0.8);
      // 額頭粉紅小鈴鐺/愛心記號
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.arc(-2.5, -10, 2.8, 0, Math.PI * 2);
      ctx.arc(2.5, -10, 2.8, 0, Math.PI * 2);
      ctx.moveTo(-5, -9);
      ctx.lineTo(0, -4.5);
      ctx.lineTo(5, -9);
      ctx.fill();
      drawEyes(ctx, 0, -3.5, 5.8, 3.1, blink);
      drawSmile(ctx, 0, -0.5, 2.6);
      drawMandibles(ctx, 1.5, '#fef3c7');
      // 迷你彩虹木琴
      const colors = ['#ff758f', '#ffd166', '#80ed99', '#64dfdf'];
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = colors[i];
        ctx.fillRect(6 + i * 4.5, 5, 3.8, 9 - i * 0.8);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(6 + i * 4.5, 5, 3.8, 9 - i * 0.8);
      }
    } else if (id === 'molecricket') {
      // 土猴・台灣螻蛄：雙尾毛＋挖掘鋸齒前爪＋花環＋葉子大鼓
      drawCricketCerci(ctx, '#c59d78', t, false);
      drawCricketHindLegs(ctx, bodyColor, bellyColor, t, { spread: 0.96 });
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.ellipse(0, 2, 16, 15.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = bellyColor;
      ctx.beginPath();
      ctx.ellipse(0, 7, 10.5, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();
      drawPronotumCollar(ctx, '#9c6644', '#ddb892', -0.5);
      // 鋸齒開土小鏟子前腳（螻蛄特徵）
      ctx.fillStyle = '#c59d78';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(s * 15, 5, 5.5, 3.8, s * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // 三齒挖掘爪尖
        ctx.beginPath();
        ctx.moveTo(s * 18, 3);
        ctx.lineTo(s * 21.5, 4);
        ctx.moveTo(s * 18.5, 5.5);
        ctx.lineTo(s * 22, 6.8);
        ctx.moveTo(s * 17, 7.5);
        ctx.lineTo(s * 20, 9.2);
        ctx.stroke();
      }
      // 頭頂小花環
      const fCols = ['#ffe066', '#fffef8', '#ff9ebb', '#ffe066'];
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = fCols[i];
        ctx.beginPath();
        ctx.arc(-8 + i * 5.4, -12, 3.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      drawEyes(ctx, 0, -4, 6.2, 2.9, blink);
      // 鼻子
      ctx.fillStyle = '#ff9ebb';
      ctx.beginPath();
      ctx.ellipse(0, 0.5, 3.5, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();
      drawSmile(ctx, 0, 2.2, 3.2);
      // 小鼓
      ctx.fillStyle = '#f6e7c1';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(14, 10, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#58a83c';
      ctx.beginPath();
      ctx.arc(14, 10, 2.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      drawChampionInsect(ctx, id, ins, t, blink, wingBeat, hitFlash);
    }

    ctx.restore();
  }

  // 20 位江湖蟀王 Q 版造型繪製（具雙跳躍後足、脛節棘刺、前胸背板、翅脈覆翅與雙尾毛）
  function drawChampionInsect(ctx, id, ins, t, blink, wingBeat, hitFlash) {
    const bodyColor = hitFlash ? '#ffffff' : ins.color;
    const bellyColor = hitFlash ? '#ffffff' : ins.belly;
    const accentColor = hitFlash ? '#ffe8a3' : ins.accent;
    const isFemale = id === 'pink_tail' || id === 'redbean_girl';

    // 腹部末端雙尾毛 + 蟋蟀跳躍後腿與聽器步足
    drawCricketCerci(ctx, bellyColor, t, isFemale);
    drawCricketHindLegs(ctx, bodyColor, accentColor, t, { spread: 1.06 });

    // 分段長觸角（大多數角色皆有）
    if (id !== 'bamboo_ronin' && id !== 'oolong_brother') {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * 5, -13);
        ctx.quadraticCurveTo(s * 14, -23 + Math.sin(t * 6) * 2, s * 20, -15);
        ctx.stroke();
      }
    }

    // 背後翅膀／披風／旗幟
    if (id === 'pinghe_gold' || id === 'causeway_boss' || id === 'flame_general') {
      ctx.fillStyle = id === 'causeway_boss' ? '#7f1d1d' : '#e63946';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-10, -2);
      ctx.quadraticCurveTo(-24, 12 + Math.sin(t * 7) * 2, -16, 19);
      ctx.lineTo(14, 16);
      ctx.lineTo(10, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === 'pink_tail') {
      // 蓬鬆粉紅尾巴＋小音翅
      drawVeinedWing(ctx, 'rgba(255, 224, 240, 0.85)', '#be185d', -10, 0, 9.5, 4.6, -0.35 - wingBeat);
      ctx.fillStyle = '#ff99c8';
      ctx.beginPath();
      ctx.ellipse(-16, 7, 10, 7, -0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (id === 'bagua_tiger') {
      // 紅底「虎」字戰旗＋覆翅
      drawVeinedWing(ctx, 'rgba(254, 215, 170, 0.82)', '#9a3412', 11, 2, 9.5, 4.8, 0.35 + wingBeat);
      ctx.strokeStyle = '#6b4226';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-14, 14);
      ctx.lineTo(-14, -20);
      ctx.stroke();
      ctx.fillStyle = '#e63946';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.fillRect(-14, -20, 12, 11);
      ctx.strokeRect(-14, -20, 12, 11);
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('虎', -8, -11.5);
    } else {
      // 雙側帶翅脈覆翅（Tegmina）
      drawVeinedWing(
        ctx,
        id === 'amber_armor' ? 'rgba(255, 240, 160, 0.88)' : 'rgba(225, 240, 230, 0.78)',
        INK,
        -11,
        2.5,
        10.5,
        5.2,
        -0.4 - wingBeat
      );
      drawVeinedWing(
        ctx,
        id === 'amber_armor' ? 'rgba(255, 248, 196, 0.85)' : 'rgba(235, 248, 240, 0.75)',
        INK,
        11,
        3.2,
        8.8,
        4.4,
        0.38 + wingBeat * 0.7
      );
    }

    // 圓潤主身體、前胸背板領片與肚皮
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.ellipse(0, 3, 14.5, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = bellyColor;
    ctx.beginPath();
    ctx.ellipse(0, 8, 9.2, 7.2, 0, 0, Math.PI * 2);
    ctx.fill();
    drawPronotumCollar(ctx, bodyColor, bellyColor, 0.5);

    // 頭部／服裝專屬特色
    if (id === 'black_kong') {
      // 紅底「俠」頭帶 + 紅拳套
      ctx.fillStyle = '#e63946';
      roundRectPath(ctx, -14, -12, 28, 6, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 6px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('俠', 0, -7);
      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.arc(14, 7, 5.8, 0, Math.PI * 2);
      ctx.arc(-13, 8, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (id === 'golden_throat') {
      // 綠葉披肩 + 漂浮音符
      ctx.fillStyle = '#48b566';
      ctx.beginPath();
      ctx.ellipse(0, 1, 13, 4.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#48b566';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('♪', 16, -12 + Math.sin(t * 5) * 2);
    } else if (id === 'grass_wind') {
      // 白色疾風頭帶與飄尾
      ctx.fillStyle = '#e9f7ca';
      roundRectPath(ctx, -14, -12, 28, 5, 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-14, -9);
      ctx.lineTo(-24, -12 + Math.sin(t * 14) * 3);
      ctx.lineTo(-22, -6 + Math.sin(t * 14) * 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === 'huatan_uncle') {
      // 草繩腰帶
      ctx.strokeStyle = '#d4a373';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-13, 7);
      ctx.lineTo(13, 7);
      ctx.stroke();
    } else if (id === 'flame_general') {
      // 雙角紅金戰盔 + 青玉寶劍
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(-12, -10);
      ctx.lineTo(-19, -22);
      ctx.lineTo(-7, -14);
      ctx.moveTo(12, -10);
      ctx.lineTo(19, -22);
      ctx.lineTo(7, -14);
      ctx.fill();
      ctx.stroke();
      // 青劍
      ctx.save();
      ctx.translate(14, 5);
      ctx.rotate(-0.6);
      ctx.fillStyle = '#48cae4';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(4, -18);
      ctx.lineTo(0, -23);
      ctx.lineTo(-4, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (id === 'bamboo_ronin') {
      // 寬邊竹斗笠 + 雙竹劍
      ctx.strokeStyle = '#6b4f2a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-14, 14);
      ctx.lineTo(15, -14);
      ctx.stroke();
      ctx.fillStyle = '#c8a96e';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-24, -7);
      ctx.lineTo(0, -21);
      ctx.lineTo(24, -7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === 'pink_tail') {
      // 粉紅蝴蝶結
      ctx.fillStyle = '#ff75a0';
      ctx.beginPath();
      ctx.ellipse(-6, -13, 5.5, 3.8, -0.3, 0, Math.PI * 2);
      ctx.ellipse(6, -13, 5.5, 3.8, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -13, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (id === 'iron_head') {
      // 銀鐵甲護額
      ctx.fillStyle = '#cbd5e1';
      roundRectPath(ctx, -12, -13, 24, 7.5, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(-6, -9.2, 1.5, 0, Math.PI * 2);
      ctx.arc(6, -9.2, 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'chili_king') {
      // 紅辣椒冠
      ctx.fillStyle = '#ef233c';
      ctx.beginPath();
      ctx.moveTo(-10, -10);
      ctx.quadraticCurveTo(0, -24, 14, -14);
      ctx.quadraticCurveTo(4, -6, -10, -10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#58a83c';
      ctx.beginPath();
      ctx.arc(-10, -11, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (id === 'amber_armor' || id === 'pinghe_gold') {
      // 小皇冠
      ctx.fillStyle = '#ffd447';
      ctx.beginPath();
      ctx.moveTo(-9, -11);
      ctx.lineTo(-7, -21);
      ctx.lineTo(0, -15);
      ctx.lineTo(7, -21);
      ctx.lineTo(9, -11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (id === 'pinghe_gold') {
        // 「平和」金牌
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(12, 9, 5.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#7c2d12';
        ctx.font = 'bold 5.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('和', 12, 11);
      }
    } else if (id === 'ink_assassin') {
      // 藍忍者圍巾 + 苦無
      ctx.fillStyle = '#3b82f6';
      roundRectPath(ctx, -13, -1, 26, 5.2, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(15, 2);
      ctx.lineTo(24, -4);
      ctx.lineTo(18, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (id === 'bagua_tiger') {
      // 虎頭帽耳
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(-9, -12, 4.5, 0, Math.PI * 2);
      ctx.arc(9, -12, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (id === 'sprout_kid') {
      // 頭頂雙葉嫩芽
      ctx.strokeStyle = '#3a7d2c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(0, -20);
      ctx.stroke();
      ctx.fillStyle = '#80ed99';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(-5, -20, 5.5, 3, -0.5, 0, Math.PI * 2);
      ctx.ellipse(5, -20, 5.5, 3, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (id === 'oolong_brother') {
      // 棕色小茶帽 + 小茶杯
      ctx.fillStyle = '#6b4226';
      ctx.beginPath();
      ctx.ellipse(0, -10, 14, 7.5, 0, Math.PI, 0);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fffef8';
      roundRectPath(ctx, 11, 5, 7, 7, 2);
      ctx.fill();
      ctx.stroke();
    } else if (id === 'violet_fang') {
      // 紫電雙角與閃電
      ctx.strokeStyle = '#e0aaff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-16, -6);
      ctx.lineTo(-22, -1);
      ctx.lineTo(-17, 1);
      ctx.lineTo(-21, 7);
      ctx.stroke();
      // 鋒利白牙
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(-2, 4.5);
      ctx.lineTo(0, 0);
      ctx.moveTo(0, 0);
      ctx.lineTo(2, 4.5);
      ctx.lineTo(4, 0);
      ctx.fill();
      ctx.stroke();
    } else if (id === 'redbean_girl') {
      // 小花髮夾 + 紅豆冰杯
      ctx.fillStyle = '#ff6b81';
      ctx.beginPath();
      ctx.arc(-8, -11, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(-8, -11, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd6e0';
      roundRectPath(ctx, 11, 3, 8, 9, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(15, 2, 4, Math.PI, 0);
      ctx.fill();
    } else if (id === 'causeway_boss') {
      // 墨鏡 + 大金鍊「帥」
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(0, 5, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (id === 'whirlwind_xiang') {
      // 護目鏡 + 白色武道腰帶
      ctx.fillStyle = '#f8fafc';
      roundRectPath(ctx, -13, 3, 26, 4.6, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(-6, -12, 4.2, 0, Math.PI * 2);
      ctx.arc(6, -12, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (id === 'stone_tough') {
      // 金黃「石敢當」守護牌
      ctx.fillStyle = '#f5b942';
      roundRectPath(ctx, -5, -16, 10, 10, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7c2d12';
      ctx.font = 'bold 6px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('石', 0, -9);
    }

    // 臉部眼睛（墨鏡大帥改戴帥氣黑墨鏡）
    if (id === 'causeway_boss') {
      ctx.fillStyle = '#111827';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, -11, -9, 9.5, 6.2, 2);
      ctx.fill();
      roundRectPath(ctx, 1.5, -9, 9.5, 6.2, 2);
      ctx.fill();
      ctx.fillRect(-2, -7.2, 4, 2);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(-9, -8, 3, 1.5);
      ctx.fillRect(3.5, -8, 3, 1.5);
      drawSmile(ctx, 0, -1, 3);
    } else {
      drawEyes(ctx, 0, -5, 5.8, 3.0, blink);
      if (id !== 'violet_fang') {
        drawSmile(ctx, 0, -2, 2.8);
      }
      drawMandibles(ctx, 0.2, bellyColor);
    }
  }

  // 7 種生態敵人 + 2 隻巨型 Boss
  function drawEnemy(ctx, type, x, y, scale, t, opts) {
    const o = opts || {};
    const flip = o.flip ? -1 : 1;
    const hitFlash = o.hitFlash || false;
    const isElite = o.isElite || false;
    const slowed = o.slowed || false;
    const bob = Math.sin(t * 9 + (o.phase || 0)) * 2;

    const box = ENEMY_BASE_SIZES[type] || 48;
    const baked = ENEMY_SRCS[type] ? getBakedEnemySprite(type, box, hitFlash, flip) : null;
    if (baked) {
      const dw = (baked.width * scale) | 0;
      const dh = (baked.height * scale) | 0;
      if (!isElite && !slowed && type !== 'eternal_boss') {
        ctx.drawImage(baked, (x - dw / 2) | 0, (y + bob - dh / 2) | 0, dw, dh);
        return;
      }
      ctx.save();
      ctx.translate(x | 0, (y + bob) | 0);
      if (isElite) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 3 * scale;
        ctx.beginPath();
        ctx.arc(0, 2 * scale, 22 * scale, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (type === 'eternal_boss') {
        const auraR = (44 + Math.sin(t * 7) * 4) * scale;
        ctx.save();
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.85)';
        ctx.lineWidth = 3.5 * scale;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.rotate(t * 2.2);
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.6 * scale;
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6;
          ctx.beginPath();
          ctx.arc(0, 0, auraR - 6 * scale, a, a + 0.55);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (slowed) {
        ctx.fillStyle = 'rgba(123, 223, 242, 0.28)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2 * scale;
        ctx.beginPath();
        ctx.arc(0, 0, box * 0.44 * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.drawImage(baked, (-dw / 2) | 0, (-dh / 2) | 0, dw, dh);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(x, y + bob);
    ctx.scale(scale * flip, scale);

    // 地面陰影
    ctx.fillStyle = 'rgba(10, 28, 20, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, 14, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 菁英金圈
    if (isElite) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 2, 22, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 未建立離屏貼圖時（例如 Node headless 測試或貼圖尚未載入）走原本貼圖／向量備援
    const enemyTex = ENEMY_SRCS[type] ? getBakedSprite(ENEMY_SRCS[type], Math.round(box * 1.45), 1) : null;
    if (enemyTex) {
      if (type === 'eternal_boss') {
        const auraR = 44 + Math.sin(t * 7) * 4;
        ctx.save();
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.85)';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, auraR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.rotate(t * 2.2);
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2.6;
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI * 2 * i) / 6;
          ctx.beginPath();
          ctx.arc(0, 0, auraR - 6, a, a + 0.55);
          ctx.stroke();
        }
        ctx.restore();
      }
      const iw = enemyTex.width || enemyTex.naturalWidth || box;
      const ih = enemyTex.height || enemyTex.naturalHeight || box;
      const fit = Math.min(box / iw, box / ih);
      const dw = iw * fit;
      const dh = ih * fit;
      if (slowed) {
        ctx.fillStyle = 'rgba(123, 223, 242, 0.28)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, box * 0.44, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.drawImage(enemyTex, -dw / 2, -dh / 2 - 2, dw, dh);
      if (hitFlash) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.beginPath();
        ctx.arc(0, -1, box * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const flashCol = (normal) => (hitFlash ? '#ffffff' : slowed ? '#7bdff2' : normal);

    if (type === 'ant') {
      ctx.fillStyle = flashCol('#6f4e37');
      ctx.beginPath();
      ctx.ellipse(-7, 4, 6.5, 5.5, 0, 0, Math.PI * 2);
      ctx.ellipse(2, 3, 5.5, 5, 0, 0, Math.PI * 2);
      ctx.ellipse(10, 0, 6.5, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(12, -2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(12.6, -2, 1.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'caterpillar') {
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = flashCol(i % 2 === 0 ? '#8bc34a' : '#a8e063');
        ctx.beginPath();
        ctx.arc(-12 + i * 7.5, 4 - (i === 3 ? 2 : 0) + Math.sin(t * 8 + i) * 1.4, 7.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(12.5, 0, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'mosquito') {
      // 翅膀
      const wb = Math.sin(t * 32) * 0.4;
      ctx.fillStyle = 'rgba(220, 232, 240, 0.72)';
      ctx.save();
      ctx.rotate(wb);
      ctx.beginPath();
      ctx.ellipse(-2, -9, 9, 4, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = flashCol('#64748b');
      ctx.beginPath();
      ctx.ellipse(0, 1, 10, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 長嘴
      ctx.strokeStyle = INK;
      ctx.beginPath();
      ctx.moveTo(9, 1);
      ctx.lineTo(19, 3);
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(5, -1, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'frog') {
      ctx.fillStyle = flashCol('#43a047');
      ctx.beginPath();
      ctx.ellipse(0, 4, 15, 11.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = flashCol('#c8e6c9');
      ctx.beginPath();
      ctx.ellipse(0, 8, 9, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // 凸凸蛙眼
      for (const s of [-1, 1]) {
        ctx.fillStyle = flashCol('#43a047');
        ctx.beginPath();
        ctx.arc(s * 7.5, -6, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(s * 7.5, -6.5, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(s * 7.8, -6.5, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === 'spider') {
      // 蛛腳
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.1;
      for (const s of [-1, 1]) {
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(s * 6, i * 4);
          ctx.lineTo(s * 18, i * 7 - 2);
          ctx.stroke();
        }
      }
      ctx.fillStyle = flashCol('#6d4c7d');
      ctx.beginPath();
      ctx.ellipse(0, 2, 13, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (const s of [-1, 1]) {
        ctx.fillStyle = '#ff9ebb';
        ctx.beginPath();
        ctx.arc(s * 4.5, -1, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === 'mantis') {
      ctx.fillStyle = flashCol('#7cb342');
      ctx.beginPath();
      ctx.ellipse(-4, 4, 14, 9, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 三角頭
      ctx.beginPath();
      ctx.moveTo(6, -12);
      ctx.lineTo(18, -5);
      ctx.lineTo(6, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 鐮刀前足
      ctx.strokeStyle = '#d9f99d';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(4, 2);
      ctx.lineTo(14, 11);
      ctx.lineTo(22, 2);
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(11, -6, 2.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'beetle') {
      ctx.fillStyle = flashCol('#5d4037');
      ctx.beginPath();
      ctx.ellipse(0, 3, 17, 13.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 獨角
      ctx.fillStyle = flashCol('#3e2723');
      ctx.beginPath();
      ctx.moveTo(10, -3);
      ctx.quadraticCurveTo(22, -16, 26, -11);
      ctx.quadraticCurveTo(20, -4, 14, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(9, -1, 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'hornet_boss') {
      // 虎頭蜂巡邏長（中 Boss）
      const wb = Math.sin(t * 34) * 0.25;
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(s * 8, -10);
        ctx.rotate(s * (0.4 + wb));
        ctx.fillStyle = 'rgba(255, 251, 235, 0.78)';
        ctx.beginPath();
        ctx.ellipse(s * 14, -4, 20, 9, s * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      // 黃黑條紋腹
      ctx.fillStyle = flashCol('#f59e0b');
      ctx.beginPath();
      ctx.ellipse(-6, 4, 26, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (!hitFlash) {
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(-20, -13, 7, 34);
        ctx.fillRect(-6, -16, 7, 39);
        ctx.fillRect(8, -12, 6, 31);
      }
      // 蜂尾針
      ctx.fillStyle = '#1f2937';
      ctx.beginPath();
      ctx.moveTo(-30, 4);
      ctx.lineTo(-42, 6);
      ctx.lineTo(-29, 12);
      ctx.closePath();
      ctx.fill();
      // 頭盔與怒目
      ctx.fillStyle = flashCol('#fbbf24');
      ctx.beginPath();
      ctx.arc(16, -2, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.ellipse(22, -4, 5, 4, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(15, -10);
      ctx.lineTo(27, -6);
      ctx.stroke();
    } else if (type === 'toad_king_boss') {
      // 暗夜噪音巨蟾王（最終 Boss）
      ctx.fillStyle = flashCol('#2e6b54');
      ctx.beginPath();
      ctx.ellipse(0, 6, 36, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 膨脹鳴囊
      const puff = 1 + Math.sin(t * 6) * 0.14;
      ctx.fillStyle = flashCol('#fbbf24');
      ctx.beginPath();
      ctx.ellipse(0, 14, 24 * puff, 15 * puff, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 巨眼與王冠
      for (const s of [-1, 1]) {
        ctx.fillStyle = flashCol('#2e6b54');
        ctx.beginPath();
        ctx.arc(s * 18, -16, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(s * 18, -16, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(s * 19, -16, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      // 暗金王冠
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(-14, -22);
      ctx.lineTo(-10, -39);
      ctx.lineTo(0, -28);
      ctx.lineTo(10, -39);
      ctx.lineTo(14, -22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (type === 'eternal_boss') {
      // 10:00 無法擊敗最終 BOSS：寂靜夜神・暗黑鳴煞
      const auraR = 46 + Math.sin(t * 7) * 5;
      ctx.save();
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.85)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(t * 2.2);
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6;
        ctx.beginPath();
        ctx.arc(0, 0, auraR - 6, a, a + 0.55);
        ctx.stroke();
      }
      ctx.restore();
      // 暗紫羽翼
      const wb = Math.sin(t * 14) * 0.2;
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(s * 16, -6);
        ctx.rotate(s * (0.35 + wb));
        ctx.fillStyle = flashCol('#3b0764');
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(s * 34, -20);
        ctx.lineTo(s * 26, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      // 神煞本體
      ctx.fillStyle = flashCol('#1e1b4b');
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 2, 28, 30, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 金紫神冠
      ctx.fillStyle = '#ffd166';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-18, -22);
      ctx.lineTo(-14, -40);
      ctx.lineTo(-5, -28);
      ctx.lineTo(0, -45);
      ctx.lineTo(5, -28);
      ctx.lineTo(14, -40);
      ctx.lineTo(18, -22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // 發光神眼
      for (const s of [-1, 1]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(s * 10, -4, 6, 4, s * -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#a855f7';
        ctx.beginPath();
        ctx.arc(s * 10, -4, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === 'beetle_boss' || type === 'stag_boss') {
      const isStag = type === 'stag_boss';
      ctx.fillStyle = flashCol(isStag ? '#334155' : '#5d4037');
      ctx.beginPath();
      ctx.ellipse(0, 4, 26, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isStag ? '#94a3b8' : '#3e2723';
      ctx.beginPath();
      if (isStag) {
        ctx.moveTo(14, -8); ctx.quadraticCurveTo(36, -24, 30, -2);
        ctx.moveTo(14, 12); ctx.quadraticCurveTo(36, 26, 30, 6);
      } else {
        ctx.moveTo(14, -4); ctx.quadraticCurveTo(34, -26, 40, -16);
        ctx.quadraticCurveTo(28, -4, 20, 6);
      }
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(14, -2, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'mantis_boss') {
      ctx.fillStyle = flashCol('#689f38');
      ctx.beginPath();
      ctx.ellipse(-4, 4, 22, 16, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e6ee9c';
      ctx.beginPath();
      ctx.moveTo(8, -2); ctx.lineTo(28, -20); ctx.lineTo(24, 4);
      ctx.moveTo(8, 10); ctx.lineTo(30, 22); ctx.lineTo(24, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(14, -8, 3.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'spider_boss') {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      for (const s of [-1, 1]) {
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(s * 10, i * 6);
          ctx.lineTo(s * 30, i * 12 - 4);
          ctx.stroke();
        }
      }
      ctx.fillStyle = flashCol('#4a1d6e');
      ctx.beginPath();
      ctx.ellipse(0, 2, 24, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(0, -4); ctx.lineTo(6, 4); ctx.lineTo(0, 12); ctx.lineTo(-6, 4); ctx.closePath();
      ctx.fill();
      for (const s of [-1, 1]) {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(s * 7, -6, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === 'ant_king_boss') {
      ctx.fillStyle = flashCol('#b91c1c');
      ctx.beginPath();
      ctx.ellipse(-12, 6, 14, 12, 0, 0, Math.PI * 2);
      ctx.ellipse(2, 4, 12, 11, 0, 0, Math.PI * 2);
      ctx.ellipse(16, 0, 14, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.moveTo(8, -12); ctx.lineTo(14, -24); ctx.lineTo(20, -14); ctx.lineTo(24, -24); ctx.lineTo(26, -12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(20, -2, 3.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'centipede_boss') {
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = flashCol(i % 2 === 0 ? '#7c2d12' : '#c2410c');
        ctx.beginPath();
        ctx.arc(-18 + i * 12, Math.sin(t * 9 + i) * 3, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(22, -3, 3.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'bat_boss') {
      const wb = Math.sin(t * 20) * 0.3;
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(s * 10, -2);
        ctx.rotate(s * wb);
        ctx.fillStyle = flashCol('#312e81');
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(s * 32, -16); ctx.lineTo(s * 24, 12); ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = flashCol('#1e1b4b');
      ctx.beginPath();
      ctx.ellipse(0, 2, 18, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(-6, -2, 3, 0, Math.PI * 2);
      ctx.arc(6, -2, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // 夏夜森林草地背景（快速整數雜湊＋預烘烤圖磚，降低每幀三角函數運算）
  function seededRand(n) {
    let h = (n ^ 61) ^ (n >>> 16);
    h = Math.imul(h, 9);
    h = h ^ (h >>> 4);
    h = Math.imul(h, 0x27d4eb2d);
    h = h ^ (h >>> 15);
    return (h >>> 0) / 4294967296;
  }

  function getBakedVfxSprite(key, maxDim, evolved) {
    const src = VFX_SRCS[key];
    if (!src) return null;
    const baseTex = getBakedSprite(src, maxDim, 1);
    if (!baseTex) return null;
    if (!evolved || typeof document === 'undefined' || !document.createElement || !baseTex.width) {
      return baseTex;
    }
    const cacheKey = 'vfx|' + key + '|' + maxDim + '|evo';
    if (BAKED_CANVAS_CACHE[cacheKey]) return BAKED_CANVAS_CACHE[cacheKey];
    const w = baseTex.width;
    const h = baseTex.height;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const c = cv.getContext('2d');
    if (!c) return baseTex;
    const evoGlow = getGlowSprite('evo');
    if (evoGlow) c.drawImage(evoGlow, 0, 0, w, h);
    c.drawImage(baseTex, 0, 0, w, h);
    BAKED_CANVAS_CACHE[cacheKey] = cv;
    return cv;
  }

  function getBakedGroundTile() {
    const groundImg = getCachedImage(BG_SRCS.forest_ground);
    if (!groundImg || !groundImg.complete || groundImg.naturalWidth <= 0) return null;
    if (cachedGroundCanvas && cachedGroundImg === groundImg) return cachedGroundCanvas;
    if (typeof document === 'undefined' || !document.createElement) return groundImg;
    const cv = document.createElement('canvas');
    cv.width = groundImg.naturalWidth;
    cv.height = groundImg.naturalHeight;
    const c = cv.getContext('2d', { alpha: false });
    if (!c) return groundImg;
    c.drawImage(groundImg, 0, 0);
    cachedGroundCanvas = cv;
    cachedGroundImg = groundImg;
    return cv;
  }

  function drawBackground(ctx, camX, camY, w, h, t) {
    // 第一層：將森林地磚預烘烤至不透明離屏畫布並以整數座標拼貼，避免 createPattern 與全螢幕 vignette 反覆混合造成 Paint 卡頓
    const groundTile = getBakedGroundTile();
    if (groundTile) {
      const tw = groundTile.width || groundTile.naturalWidth || 512;
      const th = groundTile.height || groundTile.naturalHeight || 512;
      let startTileX = -((Math.floor(camX - w / 2) % tw + tw) % tw);
      let startTileY = -((Math.floor(camY - h / 2) % th + th) % th);
      if (startTileX > 0) startTileX -= tw;
      if (startTileY > 0) startTileY -= th;
      for (let x = startTileX; x < w; x += tw) {
        for (let y = startTileY; y < h; y += th) {
          ctx.drawImage(groundTile, x, y);
        }
      }
    } else {
      ctx.fillStyle = '#183f33';
      ctx.fillRect(0, 0, w, h);
    }

    // 第二層：世界座標地景裝飾（使用預烘烤貼圖與預烘烤光暈，零即時漸層建立）
    const tile = 260;
    const startX = Math.floor((camX - w / 2) / tile) - 1;
    const endX = Math.ceil((camX + w / 2) / tile) + 1;
    const startY = Math.floor((camY - h / 2) / tile) - 1;
    const endY = Math.ceil((camY + h / 2) / tile) + 1;

    const stumpTex = getBakedSprite(BG_SRCS.tree_stump, 84, 0.8);
    const mushTex = getBakedSprite(BG_SRCS.glow_mushroom, 72, 0.82);
    const stoneLampTex = getBakedSprite(BG_SRCS.stone_lantern, 76, 0.84);
    const goldGlow = getGlowSprite('gold');
    const cyanGlow = getGlowSprite('cyan');

    for (let gx = startX; gx <= endX; gx++) {
      for (let gy = startY; gy <= endY; gy++) {
        const seed = gx * 73856093 ^ gy * 19349663;
        const wx = gx * tile - (camX - w / 2);
        const wy = gy * tile - (camY - h / 2);

        const rFlower = seededRand(seed + 25);
        if (rFlower > 0.56) {
          const fx = (wx + seededRand(seed + 26) * (tile - 44) + 22) | 0;
          const fy = (wy + seededRand(seed + 27) * (tile - 44) + 22) | 0;
          ctx.fillStyle = rFlower > 0.8 ? 'rgba(255, 204, 213, 0.7)' : 'rgba(255, 248, 220, 0.68)';
          ctx.fillRect(fx - 2, fy - 2, 5, 5);
          ctx.fillStyle = '#f5b942';
          ctx.fillRect(fx - 1, fy - 1, 2, 2);
        }

        const decoRoll = seededRand(seed + 77);
        const dx = (wx + 40 + seededRand(seed + 78) * (tile - 80)) | 0;
        const dy = (wy + 40 + seededRand(seed + 79) * (tile - 80)) | 0;

        if (decoRoll > 0.89) {
          if (goldGlow) {
            const gR = (64 + Math.sin(t * 2.4 + gx + gy) * 5) | 0;
            ctx.drawImage(goldGlow, dx - gR, dy - 6 - gR, gR * 2, gR * 2);
          }
          if (stoneLampTex) ctx.drawImage(stoneLampTex, dx - 30, dy - 36, 60, 60);
        } else if (decoRoll < 0.08) {
          if (cyanGlow) ctx.drawImage(cyanGlow, dx - 48, dy - 48, 96, 96);
          if (mushTex) ctx.drawImage(mushTex, dx - 28, dy - 28, 56, 56);
        } else if (decoRoll >= 0.44 && decoRoll <= 0.51) {
          if (stumpTex) ctx.drawImage(stumpTex, dx - 34, dy - 34, 68, 68);
        }
      }
    }

    // 第三層：飄動夏夜螢火蟲（快速方點繪製；暗角由 #hud CSS 靜態層負責，避免 Canvas 每幀全螢幕覆繪）
    ctx.fillStyle = 'rgba(255, 238, 130, 0.62)';
    for (let i = 0; i < 12; i++) {
      const fx = (((seededRand(i * 17 + 1) * w + Math.sin(t * 0.5 + i) * 45) % w + w) % w) | 0;
      const fy = (((seededRand(i * 17 + 2) * h + Math.cos(t * 0.4 + i * 2) * 35) % h + h) % h) | 0;
      const alpha = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2.4 + i * 1.9));
      ctx.globalAlpha = alpha;
      const sz = i % 2 === 0 ? 4 : 3;
      ctx.fillRect(fx, fy, sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  // 繪製寶石 / 道具 / 紅木補給燈籠 / 樂譜寶箱（優先使用精細繪圖 PNG，並保留向量繪圖作為備援）
  function drawProp(ctx, prop, x, y, t) {
    const bob = Math.sin(t * 5 + (prop.phase || 0)) * 2.5;

    let iconKey = null;
    let iconSize = 28;
    let auraColor = null;
    let pulseScale = 1;
    if (prop.kind === 'xp') {
      iconKey = prop.tier === 3 ? 'xp_gold' : 'xp_green';
      iconSize = prop.tier === 3 ? 34 : prop.tier === 2 ? 27 : 22;
      auraColor = prop.tier === 3 ? 'rgba(255, 209, 102, 0.28)' : 'rgba(114, 239, 221, 0.18)';
    } else if (prop.kind === 'coin') {
      iconKey = 'coin';
      iconSize = 28;
      auraColor = 'rgba(255, 203, 59, 0.25)';
    } else if (prop.kind === 'heal') {
      iconKey = 'heal';
      iconSize = 34;
      auraColor = 'rgba(255, 107, 129, 0.25)';
    } else if (prop.kind === 'magnet') {
      iconKey = 'magnet';
      iconSize = 36;
      auraColor = 'rgba(78, 168, 222, 0.26)';
    } else if (prop.kind === 'bomb') {
      iconKey = 'bomb';
      iconSize = 38;
      auraColor = 'rgba(168, 85, 247, 0.28)';
      pulseScale = 1 + Math.sin(t * 9) * 0.06;
    } else if (prop.kind === 'chest') {
      iconKey = 'chest';
      iconSize = 48;
      auraColor = 'rgba(255, 215, 102, 0.34)';
      pulseScale = 1 + Math.sin(t * 7) * 0.08;
    } else if (prop.kind === 'lantern') {
      iconKey = 'lantern';
      iconSize = 44;
      auraColor = 'rgba(239, 68, 68, 0.25)';
      pulseScale = 1 + Math.sin(t * 4 + (prop.phase || 0)) * 0.05;
    }

    const bakedProp = iconKey ? getBakedPropSprite(iconKey, iconSize, auraColor) : null;
    if (bakedProp) {
      const dw = (bakedProp.width * pulseScale) | 0;
      const dh = (bakedProp.height * pulseScale) | 0;
      ctx.drawImage(bakedProp, (x - dw / 2) | 0, (y + bob - dh / 2) | 0, dw, dh);
      return;
    }

    ctx.save();
    ctx.translate(x, y + bob);
    const spriteTex = iconKey ? getBakedSprite(PROP_ICON_SRCS[iconKey], Math.round(iconSize * 1.4), 1) : null;
    if (spriteTex) {
      if (pulseScale !== 1) ctx.scale(pulseScale, pulseScale);
      if (auraColor) {
        ctx.fillStyle = auraColor;
        ctx.beginPath();
        ctx.arc(0, 0, iconSize * 0.56, 0, Math.PI * 2);
        ctx.fill();
      }
      const half = iconSize / 2;
      ctx.drawImage(spriteTex, -half, -half, iconSize, iconSize);
      ctx.restore();
      return;
    }

    if (prop.kind === 'xp') {
      const color = prop.tier === 3 ? '#ffd166' : prop.tier === 2 ? '#80ed99' : '#72efdd';
      const inner = prop.tier === 3 ? '#fff3b0' : prop.tier === 2 ? '#c7f9cc' : '#caf0f8';
      const r = prop.tier === 3 ? 15 : prop.tier === 2 ? 12 : 9.5;
      ctx.fillStyle = prop.tier === 3 ? 'rgba(255, 209, 102, 0.25)' : 'rgba(114, 239, 221, 0.2)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.82, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * 0.82, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = inner;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.65);
      ctx.lineTo(r * 0.42, -r * 0.05);
      ctx.lineTo(0, r * 0.25);
      ctx.lineTo(-r * 0.42, -r * 0.05);
      ctx.closePath();
      ctx.fill();
      // 小光點
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-r * 0.24, -r * 0.3, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (prop.kind === 'coin') {
      ctx.fillStyle = 'rgba(255, 203, 59, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffcb3b';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#ffe885';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 8.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#7c4700';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('♪', 0, 0.8);
    } else if (prop.kind === 'heal') {
      ctx.fillStyle = 'rgba(255, 107, 129, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff4d6d';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-7.5, -2.6, 15, 5.2);
      ctx.fillRect(-2.6, -7.5, 5.2, 15);
    } else if (prop.kind === 'magnet') {
      // 經典紅藍 U 型磁鐵
      ctx.fillStyle = 'rgba(78, 168, 222, 0.26)';
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 左紅右藍馬蹄磁鐵
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, 1, 7.5, Math.PI, Math.PI * 1.5, false);
      ctx.stroke();
      ctx.strokeStyle = '#2563eb';
      ctx.beginPath();
      ctx.arc(0, 1, 7.5, Math.PI * 1.5, 0, false);
      ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.fillRect(-10.5, 1, 6, 6);
      ctx.strokeRect(-10.5, 1, 6, 6);
      ctx.fillRect(4.5, 1, 6, 6);
      ctx.strokeRect(4.5, 1, 6, 6);
    } else if (prop.kind === 'bomb') {
      // 深紫星爆清場炸彈（與金幣完全區分）
      const pulse = 1 + Math.sin(t * 9) * 0.06;
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(168, 85, 247, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      // 導火線與火星
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(4, -14);
      ctx.quadraticCurveTo(9, -20, 13, -18);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(13, -18, 3.6, 0, Math.PI * 2);
      ctx.fill();
      // 炸彈本體
      ctx.fillStyle = '#4c1d95';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 17px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✦', 0, 0.5);
    } else if (prop.kind === 'chest') {
      // 金邊樂譜寶箱
      const pulse = 1 + Math.sin(t * 7) * 0.08;
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(255, 215, 102, 0.34)';
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9a4d1e';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      roundRectPath(ctx, -19, -14, 38, 28, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#c26d38';
      roundRectPath(ctx, -19, -14, 38, 12, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-19, -3.5, 38, 6);
      ctx.strokeRect(-5.5, -6.5, 11, 13);
      ctx.fillRect(-5.5, -6.5, 11, 13);
    } else if (prop.kind === 'lantern') {
      // 可破壞的夏夜紅燈籠補給（朱紅燈籠＋木框流蘇，避免與金幣混淆）
      const pulse = 1 + Math.sin(t * 4 + (prop.phase || 0)) * 0.05;
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();
      // 上方吊環
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, -19, 4, 0, Math.PI * 2);
      ctx.stroke();
      // 下方流蘇
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-3, 15);
      ctx.lineTo(-4.5, 22);
      ctx.moveTo(0, 15);
      ctx.lineTo(0, 24);
      ctx.moveTo(3, 15);
      ctx.lineTo(4.5, 22);
      ctx.stroke();
      // 朱紅燈籠本體
      ctx.fillStyle = '#e63946';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      roundRectPath(ctx, -14, -14, 28, 28, 10);
      ctx.fill();
      ctx.stroke();
      // 中央暖光亮面與竹骨橫紋
      ctx.fillStyle = '#ff758f';
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-13, -5);
      ctx.lineTo(13, -5);
      ctx.moveTo(-13, 5);
      ctx.lineTo(13, 5);
      ctx.stroke();
      // 上下深木蓋座
      ctx.fillStyle = '#4a2c18';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.fillRect(-10, -17, 20, 4.5);
      ctx.strokeRect(-10, -17, 20, 4.5);
      ctx.fillRect(-9, 12.5, 18, 4.5);
      ctx.strokeRect(-9, 12.5, 18, 4.5);
    }

    ctx.restore();
  }

  const EQUIP_PALETTES = {
    N: { main: '#cbd5e1', dark: '#64748b', light: '#f1f5f9', gem: '#94a3b8', bg: '#f1f5f9' },
    R: { main: '#7dd3fc', dark: '#0284c7', light: '#e0f2fe', gem: '#38bdf8', bg: '#e0f2fe' },
    SR: { main: '#d8b4fe', dark: '#7e22ce', light: '#f3e8ff', gem: '#c084fc', bg: '#f3e8ff' },
    SSR: { main: '#fcd34d', dark: '#b45309', light: '#fef9c3', gem: '#f59e0b', bg: '#fef3c7' },
    UR: { main: '#fda4af', dark: '#be123c', light: '#fef08a', gem: '#ef4444', bg: '#fee2e2' },
    EMPTY: { main: '#e2e8f0', dark: '#94a3b8', light: '#f8fafc', gem: '#cbd5e1', bg: '#f8fafc' },
  };

  function getEquipmentSvg(slotId, rarity, opts) {
    const o = opts || {};
    const size = Math.max(16, Math.round(Number(o.size) || 48));
    const rar = EQUIP_PALETTES[rarity] ? rarity : 'N';
    const p = EQUIP_PALETTES[rar];
    const stroke = rar === 'EMPTY' ? '#94a3b8' : INK;
    const isTop = rar === 'SSR' || rar === 'UR';
    const isEmpty = rar === 'EMPTY';

    let art = '';
    if (slotId === 'weapon') {
      art =
        `<path d="M48 10 L54 10 L54 16 L28 42 L22 36 Z" fill="${p.light}" stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round"/>` +
        `<path d="M48 10 L54 16 L28 42 L25 39 Z" fill="${p.main}"/>` +
        `<path d="M18 32 L32 46 L27 50 L14 37 Z" fill="${p.dark}" stroke="${stroke}" stroke-width="2.4" stroke-linejoin="round"/>` +
        `<path d="M16 40 L24 48 L15 56 L9 50 Z" fill="#8b5a2b" stroke="${stroke}" stroke-width="2.4" stroke-linejoin="round"/>` +
        `<circle cx="11" cy="54" r="4.5" fill="${p.gem}" stroke="${stroke}" stroke-width="2.2"/>` +
        `<circle cx="24" cy="40" r="3" fill="${p.gem}" stroke="${stroke}" stroke-width="1.8"/>`;
    } else if (slotId === 'hands') {
      art =
        `<path d="M18 30 L18 18 C18 14 24 14 24 18 L24 27 L24 14 C24 10 31 10 31 14 L31 27 L31 15 C31 11 38 11 38 15 L38 28 L38 19 C38 15 45 15 45 19 L45 35 C45 45 39 51 31 51 C23 51 18 45 18 36 Z" fill="${p.main}" stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round"/>` +
        `<path d="M18 31 L11 34 C8 35 9 41 13 40 L18 38" fill="${p.main}" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round"/>` +
        `<rect x="17" y="42" width="29" height="11" rx="5" fill="${p.dark}" stroke="${stroke}" stroke-width="2.5"/>` +
        `<rect x="20" y="29" width="23" height="6" rx="3" fill="${p.light}" stroke="${stroke}" stroke-width="2"/>` +
        `<circle cx="31.5" cy="47.5" r="3.4" fill="${p.gem}" stroke="${stroke}" stroke-width="1.8"/>`;
    } else if (slotId === 'legs') {
      art =
        `<path d="M24 12 L42 12 L40 39 L51 44 C54 45 55 52 50 53 L18 53 C15 53 15 47 18 45 L22 39 Z" fill="${p.main}" stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round"/>` +
        `<path d="M22 12 L44 12 L44 21 L22 21 Z" fill="${p.dark}" stroke="${stroke}" stroke-width="2.4" stroke-linejoin="round"/>` +
        `<path d="M23 28 L41 28 L40 35 L23 35 Z" fill="${p.light}" stroke="${stroke}" stroke-width="2"/>` +
        `<path d="M18 50 L52 50 L51 54 L17 54 Z" fill="${p.dark}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>` +
        `<path d="M22 22 L10 15 L14 25 L9 27 L21 31 Z" fill="${p.light}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>` +
        `<circle cx="33" cy="16.5" r="3" fill="${p.gem}" stroke="${stroke}" stroke-width="1.8"/>`;
    } else if (slotId === 'head') {
      art =
        `<path d="M22 21 L12 9 L19 15" fill="none" stroke="${stroke}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<path d="M42 21 L52 9 L45 15" fill="none" stroke="${stroke}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<path d="M14 39 C14 23 22 16 32 16 C42 16 50 23 50 39 L47 50 L37 44 L32 49 L27 44 L17 50 Z" fill="${p.main}" stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round"/>` +
        `<path d="M29 12 L35 12 L37 28 L27 28 Z" fill="${p.dark}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>` +
        `<path d="M19 33 Q32 29 45 33 L43 41 Q32 37 21 41 Z" fill="${p.light}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>` +
        `<circle cx="32" cy="24" r="3.6" fill="${p.gem}" stroke="${stroke}" stroke-width="1.8"/>`;
    } else if (slotId === 'chest') {
      art =
        `<path d="M14 15 L23 12 L32 19 L41 12 L50 15 L54 27 L46 30 L43 52 L21 52 L18 30 L10 27 Z" fill="${p.main}" stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round"/>` +
        `<path d="M14 15 L23 12 L25 26 L12 28 Z" fill="${p.dark}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>` +
        `<path d="M50 15 L41 12 L39 26 L52 28 Z" fill="${p.dark}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>` +
        `<path d="M21 42 Q32 38 43 42 L43 52 L21 52 Z" fill="${p.dark}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>` +
        `<path d="M24 27 Q32 24 40 27" fill="none" stroke="${p.light}" stroke-width="3" stroke-linecap="round"/>` +
        `<path d="M32 24 L38 32 L32 40 L26 32 Z" fill="${p.gem}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`;
    } else if (slotId === 'abdomen') {
      art =
        `<path d="M14 23 Q32 13 50 23 L48 33 Q32 25 16 33 Z" fill="${p.light}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>` +
        `<path d="M15 31 Q32 23 49 31 L46 42 Q32 35 18 42 Z" fill="${p.main}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>` +
        `<path d="M18 40 Q32 34 46 40 L42 52 Q32 56 22 52 Z" fill="${p.dark}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>` +
        `<path d="M32 21 L39 30 L32 39 L25 30 Z" fill="${p.gem}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>` +
        `<circle cx="32" cy="30" r="2.2" fill="#ffffff"/>`;
    } else {
      // accessory：星光飾品墜鍊
      art =
        `<path d="M20 12 Q32 4 44 12 Q38 22 32 26 Q26 22 20 12 Z" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round"/>` +
        `<circle cx="32" cy="24" r="4" fill="${p.light}" stroke="${stroke}" stroke-width="2.2"/>` +
        `<path d="M32 26 L46 37 L40 53 L24 53 L18 37 Z" fill="${p.dark}" stroke="${stroke}" stroke-width="2.6" stroke-linejoin="round"/>` +
        `<path d="M32 29 L42 38 L37 49 L27 49 L22 38 Z" fill="${p.main}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/>` +
        `<path d="M32 31 L37 39 L32 47 L27 39 Z" fill="${p.gem}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/>` +
        `<circle cx="29.5" cy="36" r="2" fill="#ffffff" opacity="0.85"/>`;
    }

    const bgCircle = isEmpty
      ? `<circle cx="32" cy="32" r="26" fill="${p.bg}" stroke="${stroke}" stroke-width="1.8" stroke-dasharray="4 3" opacity="0.7"/>`
      : `<circle cx="32" cy="32" r="28" fill="${p.bg}" stroke="${p.dark}" stroke-width="1.8" opacity="0.85"/>`;
    const sparkle = isTop
      ? `<path d="M52 10 L53.5 14.5 L58 16 L53.5 17.5 L52 22 L50.5 17.5 L46 16 L50.5 14.5 Z" fill="#fef08a" stroke="${stroke}" stroke-width="1.4"/>` +
        (rar === 'UR'
          ? `<path d="M12 12 L13 15 L16 16 L13 17 L12 20 L11 17 L8 16 L11 15 Z" fill="#fde047" stroke="${stroke}" stroke-width="1.2"/>`
          : '')
      : '';

    return `<svg class="equip-svg" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">${bgCircle}${art}${sparkle}</svg>`;
  }

  function getWeaponIconUrl(weaponId, evolved) {
    if (!weaponId) return '';
    if (evolved) {
      const ext = NANO_EVO_IDS.has(weaponId) ? '.png' : '.svg';
      return 'assets/icons/evos/evo_' + weaponId + ext;
    }
    const ext = NANO_WEAPON_IDS.has(weaponId) ? '.png' : '.svg';
    return 'assets/icons/weapons/' + weaponId + ext;
  }

  function getPassiveIconUrl(passiveId) {
    if (!passiveId) return '';
    const ext = NANO_PASSIVE_IDS.has(passiveId) ? '.png' : '.svg';
    return 'assets/icons/passives/' + passiveId + ext;
  }

  function getCharacterIconUrl(insectId) {
    if (!insectId || !NANO_CHAR_IDS.has(insectId)) return '';
    return 'assets/icons/chars/' + insectId + '.png';
  }

  function getEquipIconUrl(slotId) {
    if (!slotId || !EQUIP_PNG_SLOTS.has(slotId)) return '';
    return 'assets/icons/equip/' + slotId + '.png';
  }

  function getPropIconUrl(kind) {
    return PROP_ICON_SRCS[kind] || '';
  }

  function renderIconImgTag(src, alt, size, extraClass) {
    const px = Math.max(14, Math.round(Number(size) || 32));
    const cls = extraClass ? ' ' + extraClass : '';
    return (
      `<img class="mcs-icon-img${cls}" src="${src}" alt="${alt || ''}" width="${px}" height="${px}" loading="lazy" decoding="async">`
    );
  }

  function getWeaponIconHtml(weaponId, evolved, opts) {
    const o = opts || {};
    const size = Math.max(16, Math.round(Number(o.size) || 36));
    const url = getWeaponIconUrl(weaponId, Boolean(evolved));
    if (!url) return o.fallback || '🎵';
    return renderIconImgTag(url, o.alt || weaponId, size, (evolved ? 'is-evo-icon ' : '') + (o.className || ''));
  }

  function getPassiveIconHtml(passiveId, opts) {
    const o = opts || {};
    const size = Math.max(16, Math.round(Number(o.size) || 32));
    const url = getPassiveIconUrl(passiveId);
    if (!url) return o.fallback || '✨';
    return renderIconImgTag(url, o.alt || passiveId, size, o.className || '');
  }

  function getEquipIconHtml(slotId, rarity, opts) {
    const o = opts || {};
    const size = Math.max(18, Math.round(Number(o.size) || 44));
    const rar = EQUIP_PALETTES[rarity] ? rarity : 'N';
    const url = getEquipIconUrl(slotId);
    if (!url) return getEquipmentSvg(slotId, rarity, opts);
    const imgPx = Math.max(14, Math.round(size * 0.8));
    const cls = 'equip-icon-medallion rarity-bg-' + rar + (rar === 'EMPTY' ? ' is-empty' : '') + (o.className ? ' ' + o.className : '');
    return (
      `<span class="${cls}" style="width:${size}px;height:${size}px" aria-hidden="true">` +
      `<img class="mcs-icon-img equip-png-img" src="${url}" alt="" width="${imgPx}" height="${imgPx}" loading="lazy" decoding="async">` +
      `</span>`
    );
  }

  function getPropIconHtml(kind, opts) {
    const o = opts || {};
    const size = Math.max(14, Math.round(Number(o.size) || 28));
    const url = getPropIconUrl(kind);
    if (!url) return o.fallback || '';
    return renderIconImgTag(url, o.alt || kind, size, o.className || '');
  }

  function getCharacterIconHtml(insectId, opts) {
    const o = opts || {};
    const size = Math.max(24, Math.round(Number(o.size) || 64));
    const url = getCharacterIconUrl(insectId);
    if (!url) return '';
    return renderIconImgTag(url, o.alt || insectId, size, 'char-portrait-img' + (o.className ? ' ' + o.className : ''));
  }

  // 於 Canvas 上繪製細緻角色立繪（已載入 PNG 優先，未載入時自動以 drawInsect 備援）
  function drawCharacterPortrait(ctx, id, x, y, boxSize, t, opts) {
    const o = opts || {};
    const url = getCharacterIconUrl(id);
    const img = url ? getCachedImage(url) : null;
    if (img && img.complete && img.naturalWidth > 0) {
      const size = Number(boxSize) || 120;
      const bob = o.bob === false ? 0 : Math.sin((t || 0) * 3.8) * 3.2;
      const flip = o.flip ? -1 : 1;
      const iw = img.naturalWidth || size;
      const ih = img.naturalHeight || size;
      const scale = Math.min(size / iw, size / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.save();
      ctx.translate(x, y + bob);
      ctx.scale(flip, 1);
      if (o.shadow !== false) {
        ctx.fillStyle = 'rgba(10, 32, 24, 0.25)';
        ctx.beginPath();
        ctx.ellipse(0, dh * 0.46, dw * 0.36, Math.max(4, dh * 0.08), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
      return true;
    }
    const fallbackScale = Math.max(0.9, (Number(boxSize) || 120) / 56);
    drawInsect(ctx, id, x, y, fallbackScale, t || 0, o);
    return false;
  }

  // 戰鬥招式特效圖層繪製（將金色進化光暈直接預烘烤至同一張小畫布，避免重複疊繪兩張半透明大圖造成 Paint 卡頓）
  function drawVfxSprite(ctx, key, x, y, w, h, opts) {
    const o = opts || {};
    const maxDim = SMALL_VFX_KEYS.has(key) ? 80 : 112;
    const tex = getBakedVfxSprite(key, maxDim, Boolean(o.evolved));
    if (!tex) return false;
    const dw = w | 0;
    const dh = h | 0;
    if (dw <= 0 || dh <= 0) return true;
    const rot = o.rot || 0;
    const hasAlpha = o.alpha !== undefined && o.alpha < 0.99;
    if (!rot && !hasAlpha) {
      ctx.drawImage(tex, (x - dw / 2) | 0, (y - dh / 2) | 0, dw, dh);
      return true;
    }
    ctx.save();
    ctx.translate(x | 0, y | 0);
    if (rot) ctx.rotate(rot);
    if (hasAlpha) ctx.globalAlpha = o.alpha;
    ctx.drawImage(tex, (-dw / 2) | 0, (-dh / 2) | 0, dw, dh);
    ctx.restore();
    return true;
  }

  function getVfxUrl(key) {
    return VFX_SRCS[key] || '';
  }

  function getEnemyUrl(type) {
    return ENEMY_SRCS[type] || '';
  }

  function getBgUrl(key) {
    return BG_SRCS[key] || '';
  }

  MCS.Sprites = {
    drawInsect,
    drawCharacterPortrait,
    drawEnemy,
    drawBackground,
    drawProp,
    drawVfxSprite,
    getGlowSprite,
    getVfxUrl,
    getEnemyUrl,
    getBgUrl,
    getEquipmentSvg,
    getWeaponIconUrl,
    getPassiveIconUrl,
    getCharacterIconUrl,
    getEquipIconUrl,
    getPropIconUrl,
    getWeaponIconHtml,
    getPassiveIconHtml,
    getCharacterIconHtml,
    getEquipIconHtml,
    getPropIconHtml,
  };
})(typeof window !== 'undefined' ? window : globalThis);
