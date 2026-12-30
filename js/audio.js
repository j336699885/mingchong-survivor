/* global window */
(function (root) {
  'use strict';

  const MCS = (root.MCS = root.MCS || {});

  let ctx = null;
  let masterGain = null;
  let bgmTimer = null;
  let bgmStep = 0;
  let lastHitAt = 0;
  let lastGemAt = 0;
  let waveAnalyser = null;
  let activeCallTimer = null;
  let sharedNoiseBuffer = null;

  function ensureContext() {
    if (typeof root === 'undefined') return null;
    const AudioCtx = root.AudioContext || root.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = 0.92;
        if (typeof ctx.createDynamicsCompressor === 'function') {
          const limiter = ctx.createDynamicsCompressor();
          limiter.threshold.value = -10;
          limiter.knee.value = 12;
          limiter.ratio.value = 4;
          limiter.attack.value = 0.005;
          limiter.release.value = 0.15;
          masterGain.connect(limiter);
          limiter.connect(ctx.destination);
        } else {
          masterGain.connect(ctx.destination);
        }
        waveAnalyser = ctx.createAnalyser();
        waveAnalyser.fftSize = 256;
        waveAnalyser.connect(masterGain);
      } catch (_) {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function sfxEnabled() {
    return MCS.Storage ? MCS.Storage.get().settings.sfx : true;
  }

  function bgmEnabled() {
    return MCS.Storage ? MCS.Storage.get().settings.bgm : true;
  }

  function tone(freq, startOffset, duration, gainVal, type, destNode) {
    const c = ensureContext();
    if (!c) return;
    const t0 = c.currentTime + (startOffset || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainVal), t0 + Math.min(0.015, duration * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(destNode || masterGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
    return osc;
  }

  function getNoiseBuffer(c) {
    if (sharedNoiseBuffer && sharedNoiseBuffer.sampleRate === c.sampleRate) {
      return sharedNoiseBuffer;
    }
    const len = Math.max(2048, Math.floor(c.sampleRate * 0.5));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    sharedNoiseBuffer = buf;
    return buf;
  }

  function noiseBurst(startOffset, duration, filterFreq, q, gainVal, destNode) {
    const c = ensureContext();
    if (!c) return;
    const t0 = c.currentTime + (startOffset || 0);
    const dur = Math.max(0.02, Math.min(0.48, duration || 0.05));
    const src = c.createBufferSource();
    src.buffer = getNoiseBuffer(c);

    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.Q.setValueAtTime(q || 4, t0);

    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainVal, t0 + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(destNode || masterGain);
    src.start(t0, 0, dur + 0.02);
  }

  // 全部鳴蟲與江湖蟀王專屬物理合成叫聲（依 soundType 映射；bellcricket 支援氣溫 18–32°C 調節！）
  function playInsectCall(insectId, options) {
    const opts = options || {};
    const c = ensureContext();
    if (!c || !waveAnalyser) return { durationMs: 900 };

    const insMeta = MCS.Data && MCS.Data.INSECT_MAP ? MCS.Data.INSECT_MAP[insectId] : null;
    const callType = (insMeta && insMeta.soundType) || insectId;

    const dest = waveAnalyser;
    let durationMs = 1100;

    if (callType === 'cicada') {
      // 台灣爺蟬：鳴膜高速振動的宏亮共鳴（FM 調變 + 濾波噪音）
      const t0 = c.currentTime;
      const dur = 1.45;
      const osc = c.createOscillator();
      const lfo = c.createOscillator();
      const lfoG = c.createGain();
      const g = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(2150, t0);
      osc.frequency.linearRampToValueAtTime(2580, t0 + 0.35);
      osc.frequency.linearRampToValueAtTime(2000, t0 + dur);
      lfo.frequency.setValueAtTime(34, t0);
      lfoG.gain.setValueAtTime(175, t0);
      lfo.connect(lfoG);
      lfoG.connect(osc.frequency);
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400, t0);
      bp.Q.setValueAtTime(2.6, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.36, t0 + 0.14);
      g.gain.setValueAtTime(0.32, t0 + 1.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(bp);
      bp.connect(g);
      g.connect(dest);
      osc.start(t0);
      lfo.start(t0);
      osc.stop(t0 + dur + 0.04);
      lfo.stop(t0 + dur + 0.04);
      noiseBurst(0, dur, 3600, 1.8, 0.18, dest);
      durationMs = 1500;
    } else if (callType === 'cricket') {
      // 黑龍仔蟋蟀：清脆前翅摩擦「唧唧—唧唧—唧唧」
      for (let grp = 0; grp < 3; grp++) {
        const base = grp * 0.42;
        for (let p = 0; p < 4; p++) {
          tone(4150 + p * 70, base + p * 0.048, 0.038, 0.3, 'triangle', dest);
        }
      }
      durationMs = 1350;
    } else if (callType === 'katydid') {
      // 紡織娘螽斯：像織布機般的沙沙刮弦
      for (let i = 0; i < 6; i++) {
        noiseBurst(i * 0.21, 0.13, 5200 + (i % 2) * 500, 5.5, 0.45, dest);
        tone(3400, i * 0.21, 0.09, 0.12, 'sine', dest);
      }
      durationMs = 1320;
    } else if (callType === 'bellcricket') {
      // 鈴蟲：隨溫度變化的清脆銀鈴脈衝！
      const tempC = Math.max(18, Math.min(32, Number(opts.tempC) || 25));
      // 溫度越高，間隔越短、音高越明亮
      const rate = 0.55 + ((tempC - 18) / 14) * 1.1; // 0.55x ~ 1.65x
      const interval = 0.28 / rate;
      const baseFreq = 3550 + (tempC - 18) * 65;
      const count = Math.max(4, Math.min(10, Math.round(1.15 / interval)));
      for (let i = 0; i < count; i++) {
        const t = i * interval;
        tone(baseFreq, t, 0.11, 0.3, 'sine', dest);
        tone(baseFreq * 1.5, t + 0.008, 0.08, 0.11, 'triangle', dest);
      }
      durationMs = Math.round(count * interval * 1000 + 200);
    } else if (callType === 'molecricket') {
      // 台灣螻蛄：地下雙喇叭洞穴放大的低沉圓潤連鼓鳴
      const t0 = c.currentTime;
      const dur = 1.3;
      const osc = c.createOscillator();
      const lfo = c.createOscillator();
      const lfoG = c.createGain();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1450, t0);
      lfo.type = 'square';
      lfo.frequency.setValueAtTime(22, t0);
      lfoG.gain.setValueAtTime(0.28, t0);
      g.gain.setValueAtTime(0.28, t0);
      osc.connect(g);
      lfo.connect(lfoG);
      lfoG.connect(g.gain);
      const env = c.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.95, t0 + 0.08);
      env.gain.setValueAtTime(0.9, t0 + 1.0);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      g.connect(env);
      env.connect(dest);
      osc.start(t0);
      lfo.start(t0);
      osc.stop(t0 + dur + 0.04);
      lfo.stop(t0 + dur + 0.04);
      durationMs = 1350;
    } else if (callType === 'locust') {
      // 台灣大蝗：後腿刮擦前翅的低音沙沙節奏
      for (let i = 0; i < 4; i++) {
        noiseBurst(i * 0.29, 0.16, 1750, 2.2, 0.52, dest);
        tone(680 + i * 25, i * 0.29, 0.11, 0.15, 'sawtooth', dest);
      }
      durationMs = 1250;
    } else if (callType === 'kingcricket') {
      // 黃斑黑蟋蟀（蟀王）：厚實雄渾的擂台戰歌
      for (let grp = 0; grp < 3; grp++) {
        const base = grp * 0.44;
        for (let p = 0; p < 5; p++) {
          tone(2880 + p * 40, base + p * 0.046, 0.044, 0.34, 'sawtooth', dest);
        }
      }
      durationMs = 1400;
    } else if (callType === 'glasscicada') {
      // 薄翅蟬：清透如玻璃風鈴的雙音共鳴
      const notes = [3135, 3520, 3951, 3520, 4186];
      notes.forEach((f, i) => {
        tone(f, i * 0.18, 0.45, 0.25, 'sine', dest);
        tone(f * 2, i * 0.18, 0.24, 0.07, 'triangle', dest);
      });
      durationMs = 1350;
    }

    if (activeCallTimer) clearTimeout(activeCallTimer);
    activeCallTimer = setTimeout(() => {
      activeCallTimer = null;
    }, durationMs);

    return { durationMs };
  }

  function getWaveformData(outArray) {
    if (!waveAnalyser || !outArray) return false;
    waveAnalyser.getByteTimeDomainData(outArray);
    return true;
  }

  function isCallPlaying() {
    return activeCallTimer !== null;
  }

  // 五聲音階寶石音效
  const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
  function playGem(combo) {
    if (!sfxEnabled()) return;
    const now = Date.now();
    if (now - lastGemAt < 55) return;
    lastGemAt = now;
    const freq = PENTA[(combo || 0) % PENTA.length];
    tone(freq, 0, 0.11, 0.22, 'triangle');
  }

  function playHit() {
    if (!sfxEnabled()) return;
    const now = Date.now();
    if (now - lastHitAt < 65) return;
    lastHitAt = now;
    noiseBurst(0, 0.045, 1100, 1.5, 0.22);
    tone(190, 0, 0.05, 0.15, 'square');
  }

  function playPlayerHurt() {
    if (!sfxEnabled()) return;
    tone(240, 0, 0.14, 0.36, 'sawtooth');
    tone(150, 0.06, 0.18, 0.3, 'sawtooth');
  }

  function playLevelUp() {
    if (!sfxEnabled()) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      tone(f, i * 0.075, 0.24, 0.32, 'triangle');
    });
  }

  function playEvolve() {
    if (!sfxEnabled()) return;
    [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5].forEach((f, i) => {
      tone(f, i * 0.09, 0.45, 0.36, 'triangle');
      tone(f * 0.5, i * 0.09, 0.4, 0.2, 'sine');
    });
  }

  function playChest() {
    if (!sfxEnabled()) return;
    [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
      tone(f, i * 0.08, 0.3, 0.32, 'sine');
    });
  }

  function playBossWarn() {
    if (!sfxEnabled()) return;
    for (let i = 0; i < 2; i++) {
      tone(220, i * 0.32, 0.24, 0.38, 'sawtooth');
      tone(277.18, i * 0.32 + 0.06, 0.22, 0.26, 'sawtooth');
    }
  }

  function playVictory() {
    if (!sfxEnabled()) return;
    [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5].forEach((f, i) => {
      tone(f, i * 0.12, 0.4, 0.35, 'triangle');
    });
  }

  function playGameOver() {
    if (!sfxEnabled()) return;
    [392, 349.23, 329.63, 261.63].forEach((f, i) => {
      tone(f, i * 0.16, 0.34, 0.32, 'triangle');
    });
  }

  function playClick() {
    if (!sfxEnabled()) return;
    tone(740, 0, 0.055, 0.18, 'sine');
  }

  // 輕柔夏夜馬林巴五聲音階背景旋律
  const BGM_MELODY = [523.25, 0, 659.25, 587.33, 783.99, 0, 659.25, 523.25, 440, 0, 523.25, 587.33, 659.25, 0, 392, 0];
  const BGM_BASS = [261.63, 0, 0, 0, 196, 0, 0, 0, 220, 0, 0, 0, 196, 0, 0, 0];

  function startBgm() {
    if (bgmTimer || !bgmEnabled()) return;
    ensureContext();
    bgmTimer = setInterval(() => {
      if (!bgmEnabled() || !ctx || ctx.state !== 'running') return;
      const idx = bgmStep % BGM_MELODY.length;
      const m = BGM_MELODY[idx];
      const b = BGM_BASS[idx];
      if (m > 0) tone(m, 0, 0.28, 0.14, 'sine');
      if (b > 0) tone(b, 0, 0.42, 0.15, 'triangle');
      bgmStep += 1;
    }, 340);
  }

  function stopBgm() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  function refreshBgm() {
    if (bgmEnabled()) {
      startBgm();
    } else {
      stopBgm();
    }
  }

  MCS.Audio = {
    unlock: ensureContext,
    playInsectCall,
    getWaveformData,
    isCallPlaying,
    playGem,
    playHit,
    playPlayerHurt,
    playLevelUp,
    playEvolve,
    playChest,
    playBossWarn,
    playVictory,
    playGameOver,
    playClick,
    startBgm,
    stopBgm,
    refreshBgm,
  };
})(typeof window !== 'undefined' ? window : globalThis);
