import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const ROOT = path.resolve('H:/0.113教學組/瓊賢/mingchong-survivor');

function loadIntoSandbox(files) {
  const sandbox = {
    console,
    Math,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    JSON,
    parseInt,
    parseFloat,
    isNaN,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    performance: { now: () => 0 },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  for (const rel of files) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInContext(code, sandbox, { filename: rel });
  }
  return sandbox;
}

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
    console.log('✅ ' + name);
  } catch (err) {
    results.push({ name, ok: false, err });
    console.error('❌ ' + name + '\n   ' + err.message);
  }
}

const sandbox = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/engine.js']);
const { Data, Storage, Engine } = sandbox.MCS;

test('資料完整性：28 角色（8 樂團 + 20 蟀王）、14 武器、14 進化、8 被動', () => {
  assert.equal(Data.INSECTS.length, 28);
  assert.equal(Data.INSECTS.filter((x) => x.group === 'band').length, 8);
  assert.equal(Data.INSECTS.filter((x) => x.group === 'champion').length, 20);
  assert.equal(Data.WEAPONS.length, 14);
  assert.equal(Data.PASSIVES.length, 8);
  assert.equal(Data.META_UPGRADES.length, 6);
  assert.equal(Data.ACHIEVEMENTS.length, 10);

  for (const ins of Data.INSECTS) {
    assert.ok(Data.WEAPON_MAP[ins.startWeapon], `缺少起始武器: ${ins.startWeapon}`);
    assert.ok(ins.soundOrgan && ins.soundPrinciple && ins.funFact, `${ins.id} 缺少生態欄位`);
    assert.ok(ins.habitat && ins.diet && ins.lifeCycle && ins.listenTip && ins.cultureNote, `${ins.id} 缺少進階圖鑑知識欄位`);
  }
  assert.equal(Data.ENCYCLOPEDIA_TOPICS.length, 5);
  assert.equal(Data.QUIZZES.length, 10);
  for (const q of Data.QUIZZES) {
    assert.equal(q.options.length, 4, `${q.id} 應有 4 個選項`);
    assert.ok(q.answer >= 0 && q.answer < 4, `${q.id} 答案索引無效`);
    assert.ok(q.explanation && q.reward > 0, `${q.id} 缺少詳解或獎勵`);
  }
  for (const w of Data.WEAPONS) {
    assert.equal(w.stats.length, 5, `${w.id} 等級數不為 5`);
    assert.ok(w.evolution && w.evolution.stats, `${w.id} 缺少進化定義`);
    const pas = Data.PASSIVE_MAP[w.pairPassive];
    assert.ok(pas, `${w.id} 配對被動不存在: ${w.pairPassive}`);
  }
  for (const ev of Data.EVENTS) {
    assert.ok(Data.ENEMIES[ev.enemy], `事件敵人不存在: ${ev.enemy}`);
  }
});

test('DOM ID 交叉驗證：ui.js 與 main.js 使用的所有 ID 皆存在於 index.html', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const sources = ['js/auth.js', 'js/ui.js', 'js/main.js']
    .map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8'))
    .join('\n');
  const refIds = new Set([
    ...[...sources.matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]),
    ...[...sources.matchAll(/getElementById\('([^']+)'\)/g)].map((m) => m[1]),
  ]);
  const missing = [...refIds].filter((id) => !htmlIds.has(id));
  assert.deepEqual(missing, [], `index.html 缺少以下 ID: ${missing.join(', ')}`);
});

test('存檔、強化、轉蛋保底與成就邏輯驗證', () => {
  Storage.reset();
  const s = Storage.get();
  const defaultUnlocked = Data.INSECTS.filter((x) => x.unlockedByDefault).length;
  assert.equal(defaultUnlocked, 5, '預設僅能解鎖基本 5 隻鳴蟲');
  assert.equal(s.unlockedInsects.length, 5);
  assert.equal(Data.GACHA_PITY_THRESHOLD, 5, '保底門檻應為 5 抽');
  assert.equal(Storage.unlockInsect('black_kong').ok, false, '非基本角色不可直接購買');
  assert.equal(Storage.unlockInsect('black_kong').reason, 'gacha_only');
  const startCoins = s.coins;

  // 購買強化
  const upgRes = Storage.buyMetaUpgrade('m_might');
  assert.equal(upgRes.ok, true);
  assert.equal(Storage.get().metaUpgrades.m_might, 1);
  assert.equal(Storage.getMetaBonuses().might, 0.08);
  assert.ok(Storage.get().coins < startCoins);

  // 補給音幣測試 5 連抽保底必出至少 1 位新角色
  Storage.get().coins = 1000;
  const gRes = Storage.rollGacha(5, () => 0.99);
  assert.equal(gRes.ok, true);
  assert.equal(gRes.results.length, 5);
  assert.ok(gRes.results.some((r) => r.type === 'insect'), '單次五連抽保底必出至少 1 位新角色');
  assert.ok(Storage.get().unlockedInsects.length >= 6);

  // 標記試聽與成就領獎
  for (const ins of Data.INSECTS.slice(0, 5)) Storage.markListened(ins.id);
  const claimable = Storage.getClaimableAchievements().map((a) => a.id);
  assert.ok(claimable.includes('listen_5'), '應可領取 listen_5 成就');
  const claimed = Storage.claimAllAchievements();
  assert.ok(claimed.total >= 70);
});

test('完整 310 秒 Headless 實戰模擬（含升級、金色進化、中 Boss 與大 Boss）', () => {
  Storage.reset();
  let bossEvents = [];
  let victoryTriggered = false;
  let gameOverTriggered = false;

  const engine = Engine.createEngine({
    onLevelUp: (choices) => {
      // 優先選擇進化卡
      const evo = choices.find((c) => c.type === 'evolve') || choices[0];
      engine.applyChoice(evo);
    },
    onChest: () => {
      engine.resume();
    },
    onBossWarn: (text, type) => {
      bossEvents.push({ time: engine.getState().elapsed, text, type });
    },
    onVictory: () => { victoryTriggered = true; },
    onGameOver: () => { gameOverTriggered = true; },
  });

  engine.startRun('cicada', 'normal');
  const st = engine.getState();

  // 手動驗證金色大合奏進化條件觸發
  st.weapons[0].level = 5;
  st.passives.push({ id: 'p_area', level: 1 });
  const evoChoices = engine.generateLevelUpChoices();
  assert.equal(evoChoices[0].type, 'evolve', 'Lv.5 武器 + 配對被動必須推出金色進化卡');
  engine.applyChoice(evoChoices[0]);
  assert.equal(st.weapons[0].evolved, true, '進化卡應成功進化武器');
  assert.equal(st.evolutions, 1);

  // 為了確保 310 秒模擬完整跑完而不提早陣亡，模擬高技巧走位並給予充足生命
  st.player.maxHp = 9999;
  st.player.hp = 9999;

  const dt = 0.05; // 20Hz 模擬
  const totalSteps = Math.ceil(310 / dt);
  for (let i = 0; i < totalSteps; i++) {
    // 模擬繞圈走位
    const phase = i % 160;
    engine.setKey('KeyD', phase < 40);
    engine.setKey('KeyS', phase >= 40 && phase < 80);
    engine.setKey('KeyA', phase >= 80 && phase < 120);
    engine.setKey('KeyW', phase >= 120);
    engine.step(dt);
    assert.ok(Number.isFinite(st.player.x) && Number.isFinite(st.player.y), '玩家座標出現 NaN');
    assert.ok(Number.isFinite(st.player.hp), '玩家 HP 出現 NaN');
    if (st.ended) break;
  }

  assert.equal(gameOverTriggered, false, '不應異常落敗');
  assert.ok(st.elapsed >= 300 || victoryTriggered, `模擬應至少推進至 300 秒，目前 ${st.elapsed}`);
  assert.ok(bossEvents.some((e) => e.text.includes('獨角仙王')), '1:00 Boss 獨角仙王必須登場');
  assert.ok(bossEvents.some((e) => e.text.includes('螳螂')), '2:00 Boss 螳螂必須登場');
  assert.ok(bossEvents.some((e) => e.text.includes('虎頭蜂')), '3:00 Boss 虎頭蜂必須登場');
  assert.ok(bossEvents.some((e) => e.text.includes('織網女王')), '4:00 Boss 織網女王必須登場');
  assert.ok(bossEvents.some((e) => e.text.includes('巨蟾王')), '5:00 Boss 巨蟾王必須登場');
  assert.ok(st.kills > 0, `應擊敗敵人，目前 kills=${st.kills}`);
  assert.ok((st.weaponDamage.sonic_ring || 0) > 0, '主力招式應累計傷害');
});

test('第二輪重開迴圈驗證（結算回主選單後開新局 & 直接再來一場）', () => {
  let nextRafId = 1;
  const rafQueue = new Map();
  let drawBgCalls = 0;

  const mockCtx = {
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
    setTransform() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, fillRect() {},
    strokeRect() {}, clearRect() {}, fillText() {}, strokeText() {},
    quadraticCurveTo() {}, arcTo() {},
    createRadialGradient() { return { addColorStop() {} }; },
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1,
    lineCap: 'round', lineJoin: 'round', font: '', textAlign: 'center', textBaseline: 'middle',
  };
  const mockCanvas = {
    width: 0,
    height: 0,
    style: {},
    getContext: () => mockCtx,
    addEventListener() {},
  };

  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/sprites.js', 'js/engine.js']);
  sb.requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  };
  sb.cancelAnimationFrame = (id) => {
    rafQueue.delete(id);
  };
  sb.innerWidth = 960;
  sb.innerHeight = 600;
  sb.devicePixelRatio = 1;
  const origDrawBg = sb.MCS.Sprites.drawBackground;
  sb.MCS.Sprites.drawBackground = function (...args) {
    drawBgCalls += 1;
    return origDrawBg.apply(this, args);
  };

  function flushFrame(ts) {
    const entries = [...rafQueue.entries()];
    rafQueue.clear();
    for (const [, cb] of entries) cb(ts);
  }

  sb.MCS.Storage.reset();
  const engine = sb.MCS.Engine.createEngine({ canvas: mockCanvas });
  engine.startRun('cicada', 'normal');
  engine.startLoop();

  assert.ok(rafQueue.size === 1, '第一輪應啟動 1 個 rAF 迴圈');
  flushFrame(100);
  flushFrame(140);
  assert.ok(engine.getState().elapsed > 0, '第一輪時間應前進');

  // 模擬玩家陣亡並點「回主選單」（呼叫 stop）
  engine.getState().ended = true;
  engine.getState().paused = true;
  engine.getState().player.hp = 0;
  engine.setKey('KeyD', true);
  engine.stop();
  assert.equal(engine.getState(), null, 'stop 後 state 應清空');
  assert.equal(rafQueue.size, 0, 'stop 後應取消 rAF');

  // 開啟第二輪（不額外手動呼叫 startLoop）
  const drawsBefore = drawBgCalls;
  engine.startRun('cricket', 'normal');
  assert.equal(rafQueue.size, 1, '第二輪 startRun 必須重新啟動 rAF 迴圈');
  const st2 = engine.getState();
  assert.equal(st2.ended, false);
  assert.equal(st2.paused, false);
  assert.equal(st2.elapsed, 0);
  assert.equal(st2.player.hp, st2.player.maxHp);
  assert.ok(drawBgCalls > drawsBefore, '第二輪開始時應立即重繪清除上一輪殘影');

  flushFrame(1000);
  flushFrame(1040);
  flushFrame(1080);
  assert.ok(st2.elapsed > 0, '第二輪 rAF 應持續推進時間');
  assert.equal(st2.player.x, 0, '第二輪應清空第一輪殘留的按鍵輸入');

  // 模擬結算直接點「再來一場」（不經 stop）
  st2.ended = true;
  st2.paused = true;
  st2.kills = 77;
  engine.startRun('katydid', 'normal');
  const st3 = engine.getState();
  assert.equal(rafQueue.size, 1, '直接再來一場不應重複排程多個 rAF 迴圈');
  assert.equal(st3.ended, false);
  assert.equal(st3.paused, false);
  assert.equal(st3.kills, 0);
  assert.equal(st3.insectId, 'katydid');
  flushFrame(2000);
  flushFrame(2050);
  assert.ok(st3.elapsed > 0, '第三輪時間應正常前進');
});

async function testAsync(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log('✅ ' + name);
  } catch (err) {
    results.push({ name, ok: false, err });
    console.error('❌ ' + name + '\n   ' + err.message);
  }
}

await testAsync('離線模式班級座號登入與個別帳號存檔隔離（50101 / 50102）', async () => {
  const store = new Map();
  const mockLocalStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/auth.js']);
  sb.localStorage = mockLocalStorage;
  sb.location = { protocol: 'file:' };

  await sb.MCS.Auth.init();
  assert.equal(sb.MCS.Auth.getStatus().mode, 'offline');
  assert.equal(sb.MCS.Auth.isAuthenticated(), false);

  // 錯誤密碼應被擋下
  const badPw = await sb.MCS.Auth.loginWithCredentials('50101', '9999');
  assert.equal(badPw.ok, false);

  // 登入 50101 並修改音幣
  const ok1 = await sb.MCS.Auth.loginWithCredentials('50101', '0000');
  assert.equal(ok1.ok, true);
  assert.equal(ok1.user.displayName, '五年 1 班 1 號');
  sb.MCS.Storage.get().coins = 888;
  sb.MCS.Storage.save();

  // 切換登入 50102，應為獨立預設值
  await sb.MCS.Auth.logout();
  const ok2 = await sb.MCS.Auth.loginWithCredentials('50102', '0000');
  assert.equal(ok2.ok, true);
  assert.equal(ok2.user.displayName, '五年 1 班 2 號');
  assert.equal(sb.MCS.Storage.get().coins, 120);
  sb.MCS.Storage.get().coins = 333;
  sb.MCS.Storage.save();

  // 切回 50101 應還原 888 音幣
  const ok3 = await sb.MCS.Auth.loginWithCredentials('50101', '0000');
  assert.equal(ok3.ok, true);
  assert.equal(sb.MCS.Storage.get().coins, 888);
});

test('28 位角色渲染無例外 & 6 種新攻擊招式與金色進化實戰測試', () => {
  const mockCtx = {
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
    setTransform() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, fillRect() {},
    strokeRect() {}, clearRect() {}, fillText() {}, strokeText() {},
    quadraticCurveTo() {}, arcTo() {},
    createRadialGradient() { return { addColorStop() {} }; },
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1,
    lineCap: 'round', lineJoin: 'round', font: '', textAlign: 'center', textBaseline: 'middle',
  };
  const mockCanvas = { width: 960, height: 600, style: {}, getContext: () => mockCtx, addEventListener() {} };

  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/sprites.js', 'js/engine.js']);
  for (const ins of sb.MCS.Data.INSECTS) {
    sb.MCS.Sprites.drawInsect(mockCtx, ins.id, 100, 100, 1, 0.5, {});
  }

  const newWeapons = ['iron_fist', 'chili_flame', 'purple_lightning', 'kunai_fan', 'ice_shave', 'whirlwind_kick'];
  for (const wid of newWeapons) {
    for (const evolved of [false, true]) {
      const engine = sb.MCS.Engine.createEngine({ canvas: mockCanvas });
      engine.startRun('pinghe_gold', 'normal');
      const st = engine.getState();
      st.weapons = [{ id: wid, level: 5, evolved, timer: 0.01 }];
      st.weaponDamage = { [wid]: 0 };
      st.player.maxHp = 9999;
      st.player.hp = 9999;
      // 在玩家附近生成敵群
      for (let i = 0; i < 6; i++) {
        engine.spawnEnemy('caterpillar', false, { x: 80 + i * 24, y: (i % 2 === 0 ? 1 : -1) * 20 });
      }
      for (let stepIdx = 0; stepIdx < 40; stepIdx++) {
        engine.step(0.05);
      }
      assert.ok((st.weaponDamage[wid] || 0) > 0, `招式 ${wid} (evolved=${evolved}) 應造成傷害`);
      assert.ok(Number.isFinite(st.player.hp), `招式 ${wid} 模擬出現 NaN`);
      engine.render();
    }
  }
});

test('主動結束結算金幣與技能合成表解鎖紀錄驗證', () => {
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/engine.js']);
  sb.MCS.Storage.reset();
  const baseCoins = sb.MCS.Storage.get().coins;
  assert.equal(sb.MCS.Storage.get().discoveredEvolutions.length, 0);

  const engine = sb.MCS.Engine.createEngine({});
  engine.startRun('cicada', 'normal');
  const st = engine.getState();

  // 1. 透過升級選卡進化 sonic_ring
  st.weapons = [{ id: 'sonic_ring', level: 5, evolved: false, timer: 1 }];
  st.passives = [{ id: 'p_area', level: 1 }];
  const evoChoices = engine.generateLevelUpChoices();
  assert.equal(evoChoices[0].type, 'evolve');
  engine.applyChoice(evoChoices[0]);
  assert.ok(sb.MCS.Storage.get().discoveredEvolutions.includes('sonic_ring'));

  // 2. 透過寶箱進化 iron_fist
  st.weapons.push({ id: 'iron_fist', level: 5, evolved: false, timer: 1 });
  st.passives.push({ id: 'p_might', level: 1 });
  const chestRes = engine.openChest();
  assert.ok(chestRes.rewards.some((r) => r.type === 'evolve'));
  assert.ok(sb.MCS.Storage.get().discoveredEvolutions.includes('iron_fist'));
  assert.equal(sb.MCS.Storage.get().discoveredEvolutions.length, 2);

  // 3. 主動結束結算金音幣且防重複入帳
  st.coins = 85;
  st.kills = 12;
  const summary = engine.finishRunEarly();
  assert.ok(summary);
  assert.equal(summary.quitEarly, true);
  assert.equal(summary.coins, 85);
  assert.equal(st.ended, true);
  assert.equal(engine.finishRunEarly(), null, '不可重複結算同一輪');

  sb.MCS.Storage.recordRunResult(summary);
  assert.equal(sb.MCS.Storage.get().coins, baseCoins + 85);
  assert.equal(sb.MCS.Storage.get().totalKills, 12);

  // 重載後仍保留技能合成紀錄
  sb.MCS.Storage.load();
  const savedEvos = Array.from(sb.MCS.Storage.get().discoveredEvolutions).sort();
  assert.deepEqual(savedEvos, ['iron_fist', 'sonic_ring']);
});

test('鳴蟲知識問答給獎、防重複領幣與存檔保留驗證', () => {
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js']);
  sb.MCS.Storage.reset();
  const q1 = sb.MCS.Data.QUIZZES[0];
  const coins0 = sb.MCS.Storage.get().coins;

  const wrongIdx = (q1.answer + 1) % 4;
  const rWrong = sb.MCS.Storage.answerQuiz(q1.id, wrongIdx);
  assert.equal(rWrong.correct, false);
  assert.equal(sb.MCS.Storage.get().coins, coins0);

  const rRight1 = sb.MCS.Storage.answerQuiz(q1.id, q1.answer);
  assert.equal(rRight1.correct, true);
  assert.equal(rRight1.newlyRewarded, true);
  assert.equal(sb.MCS.Storage.get().coins, coins0 + q1.reward);

  const rRight2 = sb.MCS.Storage.answerQuiz(q1.id, q1.answer);
  assert.equal(rRight2.correct, true);
  assert.equal(rRight2.newlyRewarded, false);
  assert.equal(sb.MCS.Storage.get().coins, coins0 + q1.reward, '同一題不可重複給幣');

  sb.MCS.Storage.load();
  assert.ok(sb.MCS.Storage.get().answeredQuizzes.includes(q1.id));
});

test('每分鐘 Boss 渲染、10:00 無法擊敗最終 BOSS 加速與免疫減速', () => {
  const mockCtx = {
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
    setTransform() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, fillRect() {},
    strokeRect() {}, clearRect() {}, fillText() {}, strokeText() {},
    quadraticCurveTo() {}, arcTo() {},
    createRadialGradient() { return { addColorStop() {} }; },
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1,
    lineCap: 'round', lineJoin: 'round', font: '', textAlign: 'center', textBaseline: 'middle',
  };
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/sprites.js', 'js/engine.js']);
  const D = sb.MCS.Data;
  const bossEvents = D.EVENTS.filter((ev) => ev.type === 'boss');
  assert.equal(bossEvents.length, 10, '1:00~10:00 應每分鐘各出現 1 隻 Boss（共 10 隻）');
  for (const ev of bossEvents) {
    sb.MCS.Sprites.drawEnemy(mockCtx, ev.enemy, 120, 120, 1.3, 0.5, {});
  }

  const engine = sb.MCS.Engine.createEngine({
    onLevelUp: (choices) => engine.applyChoice(choices[0]),
    onChest: () => engine.resume(),
  });
  engine.startRun('cicada', 'normal');
  const st = engine.getState();
  st.player.maxHp = 999999;
  st.player.hp = 999999;
  // 裝上帶強減速的武器測試免疫減速與累計傷害
  st.weapons = [{ id: 'ice_shave', level: 5, evolved: true, timer: 0.01 }];
  const boss = engine.spawnEnemy('eternal_boss', false, { x: 40, y: 0 });
  assert.equal(boss.unbeatable, true);
  assert.equal(boss.immuneToSlow, true);
  const startSpeed = boss.speed;
  assert.ok(startSpeed < st.stats.speed, '登場初期速度應低於玩家');

  // 模擬推進 130 秒（加速至上限）
  for (let i = 0; i < 2600; i++) {
    engine.step(0.05);
  }
  assert.equal(boss.dead, false, '最終 BOSS 絕不可被擊敗');
  assert.equal(boss.slowTimer, 0, '最終 BOSS 不可受減速影響');
  assert.ok(st.finalBossDamage > 0, `應累計對最終 BOSS 傷害，目前 ${st.finalBossDamage}`);
  assert.ok(boss.speed > st.stats.speed, `加速完成後速度應略快於玩家 (${boss.speed} vs ${st.stats.speed})`);
  assert.ok(boss.speed <= st.stats.speed * 1.12, '最終速度應僅比玩家快一點點');
  assert.ok(boss.dmg > boss.baseDmg, '11:00 後最終 BOSS 應進入狂暴增傷');
  assert.ok(boss.armorPierce > 0, '11:00 後最終 BOSS 應附加破甲效果');
  assert.ok(boss.invulnOnHit < 0.72, '11:00 後被最終 BOSS 擊中應縮短無敵間隔');
});

test('排行榜本日/本週統計、同帳號取最佳與每週一自動重新結算', () => {
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js']);
  const S = sb.MCS.Storage;
  S.clearLeaderboard();

  const lastWeek = new Date(2026, 11, 20, 20, 0, 0); // 上週日（同一月 2026-12）
  const mon = new Date(2026, 11, 21, 10, 0, 0);      // 本週一
  const tue = new Date(2026, 11, 22, 15, 0, 0);      // 本週二
  const nextMonth = new Date(2027, 0, 5, 10, 0, 0);  // 次月 2027-01

  S.recordLeaderboardRun({ account: '50101', displayName: '五年 1 班 1 號', insectId: 'cicada', bossDamage: 99999, playTime: 900 }, lastWeek);
  // 本週一：50101 兩次成績，只取最佳
  S.recordLeaderboardRun({ account: '50101', displayName: '五年 1 班 1 號', insectId: 'cicada', bossDamage: 12000, playTime: 610 }, mon);
  S.recordLeaderboardRun({ account: '50101', displayName: '五年 1 班 1 號', insectId: 'cricket', bossDamage: 25000, playTime: 580 }, mon);
  // 本週二：50102 上榜
  S.recordLeaderboardRun({ account: '50102', displayName: '五年 1 班 2 號', insectId: 'pinghe_gold', bossDamage: 18000, playTime: 680 }, tue);

  const todayTue = S.getLeaderboard('today', tue);
  assert.equal(todayTue.topDamage.length, 1, '本日榜應只含週二紀錄');
  assert.equal(todayTue.topDamage[0].account, '50102');

  const weekTue = S.getLeaderboard('week', tue);
  assert.equal(weekTue.topDamage.length, 2, '上週日紀錄應已在跨週一時排出本週榜');
  assert.equal(weekTue.topDamage[0].account, '50101');
  assert.equal(weekTue.topDamage[0].bossDamage, 25000, '本週榜同帳號應取最高傷害');
  assert.equal(weekTue.topTime[0].account, '50102');
  assert.equal(weekTue.topTime[0].playTime, 680, '時間榜應以單次最長遊玩時間排序');
  assert.equal(weekTue.topTime[1].playTime, 610, '50101 時間榜應取最佳 610 秒');

  const monthTue = S.getLeaderboard('month', tue);
  assert.equal(monthTue.monthKey, '2026-12');
  assert.equal(monthTue.topDamage[0].account, '50101');
  assert.equal(monthTue.topDamage[0].bossDamage, 99999, '本月榜應保留同月上一週的最高傷害紀錄');
  assert.equal(monthTue.topTime[0].playTime, 900, '本月榜應保留同月上一週的最長遊玩時間紀錄');
  assert.ok(S.getNextMonthResetMs(tue) > tue.getTime(), '次月重置時間應大於當下');

  // 年級排行榜（各年級獨立篩選，不含訪客與其他年級）
  S.recordLeaderboardRun({ account: '60305', displayName: '六年 3 班 5 號', insectId: 'cicada', bossDamage: 42000, playTime: 750 }, tue);
  S.recordLeaderboardRun({ account: 'guest', displayName: '訪客', insectId: 'cicada', bossDamage: 88888, playTime: 888 }, tue);

  const g5Week = S.getLeaderboard('week', tue, '5');
  assert.equal(g5Week.grade, '5');
  assert.equal(g5Week.topDamage.length, 2, '五年級榜應只包含 5 開頭帳號');
  assert.ok(g5Week.topDamage.every((r) => r.account.startsWith('5')));

  const g6Week = S.getLeaderboard('week', tue, '6');
  assert.equal(g6Week.grade, '6');
  assert.equal(g6Week.topDamage.length, 1, '六年級榜應只包含 6 開頭帳號');
  assert.equal(g6Week.topDamage[0].account, '60305');

  const g7Week = S.getLeaderboard('week', tue, '7');
  assert.equal(g7Week.topDamage.length, 0, '七年級尚無紀錄時應回傳空陣列');

  const monthNext = S.getLeaderboard('month', nextMonth);
  assert.equal(monthNext.topDamage.length, 0, '跨月後本月榜應重新計算');
});

await testAsync('Google Apps Script 跨裝置模式（CORS 無預檢、雲端存檔與排行榜 fallback）', async () => {
  // 先驗證 GAS 腳本語法正確
  const gasCode = fs.readFileSync(path.join(ROOT, 'cloud/google-apps-script.gs'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(gasCode, { filename: 'cloud/google-apps-script.gs' }), 'GAS 腳本語法應正確');

  const store = new Map();
  const mockLocalStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  const calls = [];
  let remoteSave = { coins: 777, bestTime: 650, unlockedInsects: ['cicada', 'cricket', 'katydid', 'bellcricket', 'molecricket'] };
  let failNetwork = false;
  const mockLbRows = [
    { account: '50102', displayName: '五年 1 班 2 號', insectId: 'pinghe_gold', bossDamage: 42000, playTime: 720 },
  ];

  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/cloud-config.js', 'js/auth.js']);
  sb.localStorage = mockLocalStorage;
  sb.location = { protocol: 'https:', hostname: 'j336699885.github.io' };
  sb.MCS.CLOUD_API_URL = 'https://script.google.com/macros/s/TEST_ID/exec';
  sb.fetch = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (failNetwork) throw new Error('network_down');
    if (opts.method === 'POST') {
      assert.equal(
        opts.headers && opts.headers['Content-Type'],
        'text/plain;charset=utf-8',
        'GAS POST 必須使用 text/plain;charset=utf-8 避免 CORS OPTIONS 預檢'
      );
      assert.notEqual(opts.keepalive, true, 'GAS POST 不可使用 keepalive: true（會被 302 轉址擋下）');
      assert.equal(opts.redirect, 'follow', 'GAS POST 必須設定 redirect: follow');
      const body = JSON.parse(opts.body);
      if (body.action === 'save_account') {
        remoteSave = body.save;
        return { ok: true, json: async () => ({ ok: true, account: body.account }) };
      }
      if (body.action === 'submit_score') {
        mockLbRows.push({
          account: body.account,
          displayName: body.displayName,
          insectId: body.insectId,
          bossDamage: body.bossDamage,
          playTime: body.playTime,
        });
        return {
          ok: true,
          json: async () => ({
            ok: true,
            source: 'cloud',
            period: 'week',
            nextResetMs: Date.now() + 86400000,
            topDamage: mockLbRows.slice().sort((a, b) => b.bossDamage - a.bossDamage),
            topTime: mockLbRows.slice().sort((a, b) => b.playTime - a.playTime),
          }),
        };
      }
    }
    if (String(url).includes('action=load_save')) {
      return { ok: true, json: async () => ({ ok: true, save: remoteSave }) };
    }
    if (String(url).includes('action=leaderboard')) {
      return {
        ok: true,
        json: async () => ({
          ok: true,
          source: 'cloud',
          period: 'today',
          nextResetMs: Date.now() + 86400000,
          topDamage: mockLbRows.slice().sort((a, b) => b.bossDamage - a.bossDamage),
          topTime: mockLbRows.slice().sort((a, b) => b.playTime - a.playTime),
        }),
      };
    }
    return { ok: false, json: async () => ({ ok: false }) };
  };

  await sb.MCS.Auth.init();
  assert.equal(sb.MCS.Auth.getStatus().mode, 'gas');
  assert.equal(sb.MCS.Auth.isAuthenticated(), false);

  const loginRes = await sb.MCS.Auth.loginWithCredentials('50101', '0000');
  assert.equal(loginRes.ok, true);
  assert.equal(sb.MCS.Storage.get().coins, 777, '登入後應自動拉取雲端存檔');
  assert.equal(sb.MCS.Auth.getStatus().syncState, 'saved');
  assert.equal(sb.MCS.Auth.isCloudSyncActive(), true);

  // 上傳存檔
  sb.MCS.Storage.get().coins = 950;
  sb.MCS.Storage.save({ immediate: true });
  await sb.MCS.Auth.flushCloudSave();
  assert.equal(remoteSave.coins, 950, '存檔應同步寫入 GAS');

  // 上傳成績並讀取跨裝置排行
  const subRes = await sb.MCS.Auth.submitLeaderboard({ insectId: 'cicada', finalBossDamage: 51000, time: 690 });
  assert.equal(subRes.source, 'cloud');
  const lbCloud = await sb.MCS.Auth.fetchLeaderboard('today');
  assert.equal(lbCloud.source, 'cloud');
  assert.equal(lbCloud.topDamage[0].account, '50101');
  assert.equal(lbCloud.topDamage[1].account, '50102');

  // 網路異常時自動退回本機排行榜
  failNetwork = true;
  const lbFallback = await sb.MCS.Auth.fetchLeaderboard('week');
  assert.equal(lbFallback.source, 'local');
  assert.equal(lbFallback.topDamage[0].account, '50101');

  // 登出應清除 lastAccount
  await sb.MCS.Auth.logout();
  assert.equal(sb.MCS.Auth.isAuthenticated(), false);
  assert.equal(store.get('mingchong_survivor_last_account'), undefined);
});

await testAsync('雙裝置同帳號即時同步、序列化寫入佇列與避免空白雲端檔覆蓋本機進度', async () => {
  const cloudSaves = new Map();
  let postCount = 0;
  let releaseFirstPost = null;
  let delayFirstPost = false;

  function makeDevice() {
    const store = new Map();
    const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/cloud-config.js', 'js/auth.js']);
    sb.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    };
    sb.location = { protocol: 'https:', hostname: 'j336699885.github.io' };
    sb.MCS.CLOUD_API_URL = 'https://script.google.com/macros/s/TEST_ID/exec';
    sb.fetch = async (url, opts = {}) => {
      if (opts.method === 'POST') {
        assert.notEqual(opts.keepalive, true);
        assert.equal(opts.redirect, 'follow');
        const body = JSON.parse(opts.body);
        if (body.action === 'save_account') {
          postCount += 1;
          if (delayFirstPost && postCount === 1) {
            await new Promise((resolve) => { releaseFirstPost = resolve; });
          }
          cloudSaves.set(body.account, JSON.parse(JSON.stringify(body.save)));
          return { ok: true, json: async () => ({ ok: true, account: body.account }) };
        }
      }
      if (String(url).includes('action=load_save')) {
        const m = String(url).match(/account=([^&]+)/);
        const acc = m ? decodeURIComponent(m[1]) : '';
        return { ok: true, json: async () => ({ ok: true, save: cloudSaves.get(acc) || null }) };
      }
      return { ok: false, json: async () => ({ ok: false }) };
    };
    return sb;
  }

  const devA = makeDevice();
  const devB = makeDevice();

  await devA.MCS.Auth.init();
  await devB.MCS.Auth.init();

  // 裝置 A 登入 50101，賺到 450 金音幣並解鎖新夥伴
  await devA.MCS.Auth.loginWithCredentials('50101', '0000');
  devA.MCS.Storage.get().coins = 450;
  devA.MCS.Storage.get().unlockedInsects.push('black_kong');
  devA.MCS.Storage.save({ immediate: true });
  await devA.MCS.Auth.flushCloudSave();
  assert.equal(cloudSaves.get('50101').coins, 450);

  // 裝置 B 登入同一帳號 50101，應立刻拿到相同進度
  await devB.MCS.Auth.loginWithCredentials('50101', '0000');
  assert.equal(devB.MCS.Storage.get().coins, 450);
  assert.ok(devB.MCS.Storage.get().unlockedInsects.includes('black_kong'));

  // 裝置 B 購買永久強化並上傳
  const upg = devB.MCS.Storage.buyMetaUpgrade('m_might');
  assert.equal(upg.ok, true);
  await devB.MCS.Auth.flushCloudSave();
  const coinsAfterUpg = devB.MCS.Storage.get().coins;
  assert.equal(devB.MCS.Storage.get().metaUpgrades.m_might, 1);

  // 裝置 A（未重開分頁）主動同步，應更新成裝置 B 的最新進度
  const synced = await devA.MCS.Auth.syncFromCloud(true);
  assert.equal(synced, true);
  assert.equal(devA.MCS.Storage.get().coins, coinsAfterUpg);
  assert.equal(devA.MCS.Storage.get().metaUpgrades.m_might, 1);

  // 序列化寫入測試：第一筆慢速寫入尚未完成時送出第二筆，最終雲端必須保留最新一筆
  postCount = 0;
  delayFirstPost = true;
  devA.MCS.Storage.get().coins = 600;
  devA.MCS.Storage.save({ immediate: true });
  devA.MCS.Storage.get().coins = 777;
  devA.MCS.Storage.save({ immediate: true });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(postCount, 1, '前一個寫入進行中時不可同時發出第二個 POST');
  releaseFirstPost();
  await devA.MCS.Auth.flushCloudSave();
  assert.equal(cloudSaves.get('50101').coins, 777, '排隊的第二筆最新存檔必須覆蓋第一筆');
  delayFirstPost = false;

  // 防止空白雲端存檔覆蓋既有本機進度
  cloudSaves.set('50102', { coins: 120, runsPlayed: 0, unlockedInsects: ['cicada', 'cricket', 'katydid', 'bellcricket', 'molecricket'], updatedAt: 100 });
  const devC = makeDevice();
  await devC.MCS.Auth.init();
  devC.MCS.Storage.setAccountKey('stu_50102');
  devC.MCS.Storage.get().coins = 520;
  devC.MCS.Storage.save({ skipCloud: true });
  await devC.MCS.Auth.loginWithCredentials('50102', '0000');
  assert.equal(devC.MCS.Storage.get().coins, 520, '不可被尚未遊玩的空白雲端存檔覆蓋');
  assert.equal(cloudSaves.get('50102').coins, 520, '既有本機進度應主動補上傳至雲端');
});

test('已移除極限衝榜並改名熾焰交響曲：開局高壓、滿強化＋全傳說裝遠超無強化角色', () => {
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/engine.js']);
  const D = sb.MCS.Data;
  const S = sb.MCS.Storage;
  assert.equal(D.MODE_MAP.endless, undefined, '應已取消極限衝榜 (endless) 模式');
  assert.equal(D.GAME_MODES.length, 3, '應保留 3 個難度模式');
  const hell = D.MODE_MAP.hell;
  assert.ok(hell && hell.hellMode && hell.name.includes('熾焰交響曲'), '應包含改名後的熾焰交響曲模式');
  assert.ok(hell.hpMult >= 3 && hell.dmgMult >= 2.5 && hell.speedMult > 1.2 && hell.coinMult >= 2);

  // 無強化角色
  S.reset();
  const engRaw = sb.MCS.Engine.createEngine({});
  engRaw.startRun('cicada', 'hell');
  const stRaw = engRaw.getState();

  // 滿強化角色 + 7 部位 +10 UR 專屬裝備
  S.reset();
  const save = S.get();
  for (const u of D.META_UPGRADES) {
    save.metaUpgrades[u.id] = u.maxLevel;
  }
  save.equipmentInventory = D.EQUIP_SLOTS.map((sl, i) => ({
    uid: 'eq_test_' + (i + 1),
    insectId: 'cicada',
    slot: sl.id,
    rarity: 'UR',
    level: 10,
    obtainedAt: 1000 + i,
  }));
  save.equippedGear = {
    cicada: Object.fromEntries(D.EQUIP_SLOTS.map((sl, i) => [sl.id, 'eq_test_' + (i + 1)])),
  };
  S.save();

  const maxedEvents = [];
  const engMax = sb.MCS.Engine.createEngine({
    onLevelUp: (choices) => engMax.applyChoice(choices.find((c) => c.type === 'evolve') || choices[0]),
    onChest: () => engMax.resume(),
    onBossWarn: (title) => maxedEvents.push(title),
  });
  engMax.startRun('cicada', 'hell');
  const stMax = engMax.getState();

  assert.ok(stMax.player.maxHp > stRaw.player.maxHp * 2.5, `滿裝 HP 應遠高於無強化 (${stMax.player.maxHp} vs ${stRaw.player.maxHp})`);
  assert.ok(stMax.stats.might > stRaw.stats.might * 2, '滿裝傷害倍率應大幅高於無強化');
  assert.ok(stMax.stats.armor > stRaw.stats.armor + 10, '滿裝減傷應遠高於無強化');
  assert.ok(stMax.stats.regen > stRaw.stats.regen + 2, '滿裝回血應遠高於無強化');

  // 跑 120 秒地獄衝榜模擬（搭配拉打閃避走位），滿裝角色應存活且觸發地獄突襲事件
  const dt = 0.05;
  for (let i = 0; i < Math.ceil(120 / dt); i++) {
    let rx = 0;
    let ry = 0;
    for (const e of stMax.enemies) {
      const dx = stMax.player.x - e.x;
      const dy = stMax.player.y - e.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 0.1 && d2 < 240 * 240) {
        const w = 1 / Math.max(20, d2);
        rx += dx * w;
        ry += dy * w;
      }
    }
    engMax.setKey('KeyD', rx > 0.0001);
    engMax.setKey('KeyA', rx < -0.0001);
    engMax.setKey('KeyS', ry > 0.0001);
    engMax.setKey('KeyW', ry < -0.0001);
    engMax.step(dt);
    if (stMax.ended) break;
  }
  assert.equal(stMax.ended, false, '滿強化＋全 +10 UR 專屬裝備角色應能挺過熾焰交響曲前兩分鐘');
  assert.ok(stMax.elapsed >= 119.5, `應推進至 120 秒，目前 ${stMax.elapsed}`);
  assert.ok(maxedEvents.some((t) => t.includes('熾焰突襲')), '應觸發熾焰突襲事件');
});

test('7 部位專屬冠名裝備、5 稀有度、+10 10倍數強化與收藏庫排序', () => {
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/sprites.js']);
  const D = sb.MCS.Data;
  const S = sb.MCS.Storage;
  const SP = sb.MCS.Sprites;
  S.reset();

  assert.equal(D.EQUIP_SLOTS.length, 7, '應有 7 個裝備部位');
  assert.equal(D.EQUIP_RARITIES.length, 5, '應有 5 個稀有度級別');

  // 全部 7 部位 × 5 稀有度 + EMPTY 皆能產生合法內嵌 SVG 圖示
  for (const sl of D.EQUIP_SLOTS) {
    for (const rId of [...D.EQUIP_RARITIES.map((r) => r.id), 'EMPTY']) {
      const svg = SP.getEquipmentSvg(sl.id, rId, { size: 48 });
      assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'), `${sl.id}/${rId} SVG 格式無效`);
    }
  }

  // 強化費用為 100, 200, 300, ..., 1000，+10 後為 0
  const expectedCosts = Array.from({ length: 10 }, (_, i) => (i + 1) * 100);
  for (let lv = 0; lv < 10; lv++) {
    assert.equal(D.getEquipEnhanceCost(lv), expectedCosts[lv], `+${lv}→+${lv + 1} 費用應為 ${expectedCosts[lv]}`);
  }
  assert.equal(D.getEquipEnhanceCost(10), 0);

  // 稀有度越高基礎數值越高，且 +10 為 +0 的 2.5 倍
  for (const sl of D.EQUIP_SLOTS) {
    let prevMight = -1;
    let prevScore = -1;
    for (const r of D.EQUIP_RARITIES) {
      const it0 = { insectId: 'cicada', slot: sl.id, rarity: r.id, level: 0 };
      const it10 = { insectId: 'cicada', slot: sl.id, rarity: r.id, level: 10 };
      const st0 = D.getEquipStats(it0);
      const st10 = D.getEquipStats(it10);
      const firstKey = Object.keys(sl.baseStats)[0];
      const mag0 = Math.abs(st0[firstKey]);
      const mag10 = Math.abs(st10[firstKey]);
      assert.ok(mag0 > prevMight, `${sl.id} 的 ${r.id} 應高於前一稀有度`);
      assert.ok(mag10 > mag0 * 2.1, `${sl.id} 的 +10 應大幅高於 +0`);
      assert.ok(D.getEquipPowerScore(it0) > prevScore);
      prevMight = mag0;
      prevScore = D.getEquipPowerScore(it0);
    }
  }

  // 扭蛋五連抽：冠名、保底 SR+、存檔保留
  S.get().coins = 2000;
  const pullRes = S.rollEquipGacha(5, () => 0.0); // 全滾最小權重測試保底觸發
  assert.equal(pullRes.ok, true);
  assert.equal(pullRes.results.length, 5);
  assert.ok(pullRes.results.some((r) => D.EQUIP_RARITY_MAP[r.rarity].rank >= 3), '5 連抽保底至少 1 件 SR 以上');
  assert.ok(pullRes.results[0].label.includes('・'), '裝備必須冠名角色名稱');
  assert.equal(S.get().equipmentInventory.length, 5);

  // 測試角色專屬不共用、+0→+10 總耗費 550 金音幣、滿級拒絕、已裝備拒絕分解
  S.get().equipmentInventory = [
    { uid: 'eq_1', insectId: 'cicada', slot: 'weapon', rarity: 'UR', level: 0, obtainedAt: 100 },
    { uid: 'eq_2', insectId: 'cricket', slot: 'chest', rarity: 'N', level: 0, obtainedAt: 300 },
    { uid: 'eq_3', insectId: 'cicada', slot: 'legs', rarity: 'SR', level: 3, obtainedAt: 200 },
  ];
  S.get().equippedGear = {};
  S.get().coins = 10000;
  S.save();

  assert.equal(S.equipItem('eq_1').ok, true);
  assert.equal(S.getCharacterGearBonuses('cicada').equippedCount, 1);
  assert.equal(S.getCharacterGearBonuses('cricket').equippedCount, 0, '其他角色不可共用裝備');
  assert.ok(S.getCharacterGearBonuses('cicada').might > 0);
  assert.equal(S.getCharacterGearBonuses('cricket').might, 0);

  // 已裝備不可分解
  assert.equal(S.dismantleEquip('eq_1').ok, false);
  assert.equal(S.dismantleEquip('eq_1').reason, 'equipped');

  // 強化 eq_1 從 +0 到 +10（總花費 100 + 200 + ... + 1000 = 5,500）
  for (let i = 0; i < 10; i++) {
    const r = S.enhanceEquip('eq_1');
    assert.equal(r.ok, true);
    assert.equal(r.level, i + 1);
    assert.equal(r.cost, (i + 1) * 100);
  }
  assert.equal(S.get().coins, 10000 - 5500);
  assert.equal(S.enhanceEquip('eq_1').ok, false);
  assert.equal(S.enhanceEquip('eq_1').reason, 'max_level');

  // 排序驗證
  assert.deepEqual(S.getSortedEquipment({ sortBy: 'obtained_desc' }).map((x) => x.uid), ['eq_2', 'eq_3', 'eq_1']);
  assert.deepEqual(S.getSortedEquipment({ sortBy: 'obtained_asc' }).map((x) => x.uid), ['eq_1', 'eq_3', 'eq_2']);
  assert.deepEqual(S.getSortedEquipment({ sortBy: 'rarity_desc' }).map((x) => x.uid), ['eq_1', 'eq_3', 'eq_2']);
  assert.deepEqual(S.getSortedEquipment({ sortBy: 'rarity_asc' }).map((x) => x.uid), ['eq_2', 'eq_3', 'eq_1']);
  assert.deepEqual(S.getSortedEquipment({ sortBy: 'character' }).map((x) => x.uid), ['eq_1', 'eq_3', 'eq_2']);
  assert.deepEqual(S.getSortedEquipment({ sortBy: 'level_desc' }).map((x) => x.uid), ['eq_1', 'eq_3', 'eq_2']);
  assert.deepEqual(S.getSortedEquipment({ sortBy: 'slot' }).map((x) => x.uid), ['eq_1', 'eq_3', 'eq_2']);

  // 分解確認門檻：僅 SSR 以上（SSR / UR）需要再次確認
  assert.equal(D.needsDismantleConfirm({ rarity: 'N' }), false);
  assert.equal(D.needsDismantleConfirm({ rarity: 'R' }), false);
  assert.equal(D.needsDismantleConfirm({ rarity: 'SR' }), false);
  assert.equal(D.needsDismantleConfirm({ rarity: 'SSR' }), true);
  assert.equal(D.needsDismantleConfirm({ rarity: 'UR' }), true);

  // 分解未裝備物品返還金音幣
  const coinsBeforeDis = S.get().coins;
  const disRes = S.dismantleEquip('eq_2');
  assert.equal(disRes.ok, true);
  assert.equal(S.get().coins, coinsBeforeDis + disRes.refund);
  assert.equal(S.get().equipmentInventory.length, 2);

  // 重載存檔驗證裝備與強化皆保留，且已穿戴裝備不可脫下（防破壞保護）
  S.load();
  const persisted = S.get().equipmentInventory.find((x) => x.uid === 'eq_1');
  assert.ok(persisted && persisted.level === 10);
  const autoRes = S.autoEquipCharacter('cicada');
  assert.equal(autoRes.equippedCount, 2);
  assert.equal(S.getCharacterGearBonuses('cicada').equippedCount, 2);
  const unequipAllRes = S.unequipAllCharacter('cicada');
  assert.equal(unequipAllRes.ok, false);
  assert.equal(unequipAllRes.reason, 'cannot_unequip');
  assert.equal(S.unequipSlot('cicada', 'weapon').ok, false);
  assert.equal(S.getCharacterGearBonuses('cicada').equippedCount, 2, '已穿戴裝備不可脫下');
});

test('BOSS 所在方向提示（畫面外邊緣夾取、距離、方向角與渲染無例外）', () => {
  const mockCtx = {
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
    setTransform() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, fillRect() {},
    strokeRect() {}, clearRect() {}, fillText() {}, strokeText() {},
    quadraticCurveTo() {}, arcTo() {},
    createRadialGradient() { return { addColorStop() {} }; },
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1,
    lineCap: 'round', lineJoin: 'round', font: '', textAlign: 'center', textBaseline: 'middle',
  };
  const mockCanvas = { width: 960, height: 600, style: {}, getContext: () => mockCtx, addEventListener() {} };
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/sprites.js', 'js/engine.js']);
  sb.innerWidth = 960;
  sb.innerHeight = 600;
  sb.devicePixelRatio = 1;

  const engine = sb.MCS.Engine.createEngine({ canvas: mockCanvas });
  engine.resize();
  engine.startRun('cicada', 'normal');

  const b1 = engine.spawnEnemy('hornet_boss', false, { x: 1200, y: 0 });
  const b2 = engine.spawnEnemy('eternal_boss', false, { x: 0, y: -1000 });

  const inds = engine.getBossIndicators();
  assert.equal(inds.length, 2, '應回傳 2 個存活 BOSS 的方向提示');

  const ind1 = inds.find((x) => x.uid === b1.uid);
  const ind2 = inds.find((x) => x.uid === b2.uid);
  assert.equal(ind1.offscreen, true);
  assert.equal(ind1.unbeatable, false);
  assert.ok(Math.abs(ind1.angle - 0) < 0.01, '右側 BOSS 方向角應約為 0');
  assert.equal(ind1.distMeters, 120);
  assert.ok(ind1.x >= 46 && ind1.x <= 914 && ind1.y >= 118 && ind1.y <= 524, '邊緣提示座標必須位於安全框內');

  assert.equal(ind2.offscreen, true);
  assert.equal(ind2.unbeatable, true);
  assert.ok(Math.abs(ind2.angle - (-Math.PI / 2)) < 0.01, '上方 BOSS 方向角應約為 -π/2');
  assert.equal(ind2.distMeters, 100);
  assert.ok(ind2.x >= 46 && ind2.x <= 914 && ind2.y >= 118 && ind2.y <= 524, '邊緣提示座標必須位於安全框內');

  // 渲染畫面外箭頭無例外
  engine.render();

  // 移進畫面內後 offscreen 應為 false
  b1.x = 120;
  b1.y = 40;
  const ind1In = engine.getBossIndicators().find((x) => x.uid === b1.uid);
  assert.equal(ind1In.offscreen, false);
  engine.render();
});

await testAsync('風險修復回歸測試：試算表存檔上限、多 Boss 血條接手、切帳號防污染與 Beacon 保護', async () => {
  // 1. 收藏庫上限提升至 1000 件，經精簡編碼序列化後必須小於 Google 試算表單格 48,000 字元上限
  const sb1 = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/engine.js']);
  const D = sb1.MCS.Data;
  assert.equal(D.EQUIP_MAX_INVENTORY, 1000);
  sb1.MCS.Storage.reset();
  const fullSave = sb1.MCS.Storage.get();
  fullSave.equipmentInventory = Array.from({ length: 1000 }, (_, i) => ({
    uid: 'eq_' + (i + 1),
    insectId: D.INSECTS[i % D.INSECTS.length].id,
    slot: D.EQUIP_SLOTS[i % D.EQUIP_SLOTS.length].id,
    rarity: 'UR',
    level: 10,
    obtainedAt: 1798380000000 + i,
  }));
  const packedJsonLen = JSON.stringify(sb1.MCS.Storage.serializeState(fullSave)).length;
  assert.ok(packedJsonLen < 48000, `滿 1000 件裝備精簡編碼 JSON 應 < 48000 字元，目前 ${packedJsonLen}`);

  // 2. 多隻 Boss 同時存活時，擊殺其中一隻應自動接手血條並優先最終 BOSS
  let lastHud = null;
  const eng = sb1.MCS.Engine.createEngine({ onHud: (h) => { lastHud = h; } });
  eng.startRun('cicada', 'normal');
  const st = eng.getState();
  const beetle = eng.spawnEnemy('beetle_boss', false, { x: 200, y: 0 });
  const mantis = eng.spawnEnemy('mantis_boss', false, { x: -200, y: 0 });
  beetle.dead = true;
  eng.step(0.15);
  assert.ok(lastHud && lastHud.boss && lastHud.boss.name.includes('螳螂'), '擊殺獨角仙王後血條應接手顯示螳螂');
  const eternal = eng.spawnEnemy('eternal_boss', false, { x: 0, y: 200 });
  mantis.dead = true;
  eng.step(0.15);
  assert.ok(lastHud && lastHud.boss && lastHud.boss.unbeatable === true, '最終 BOSS 存活時血條應優先顯示寂靜夜神');
  assert.equal(eternal.dead, false);

  // 3. 未登出直接切換帳號時，舊帳號延遲存檔不得污染新帳號；4. Beacon 後 5 秒內不自動重拉舊檔
  const cloud = new Map();
  let loadCalls = 0;
  let beaconCalls = 0;
  const store = new Map();
  const sb2 = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/cloud-config.js', 'js/auth.js']);
  sb2.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  sb2.navigator = {
    sendBeacon: () => {
      beaconCalls += 1;
      return true;
    },
  };
  sb2.Blob = class MockBlob { constructor(parts, opts) { this.parts = parts; this.opts = opts; } };
  sb2.location = { protocol: 'https:', hostname: 'j336699885.github.io' };
  sb2.MCS.CLOUD_API_URL = 'https://script.google.com/macros/s/TEST_ID/exec';
  sb2.fetch = async (url, opts = {}) => {
    if (opts.method === 'POST') {
      const body = JSON.parse(opts.body);
      if (body.action === 'save_account') {
        cloud.set(body.account, JSON.parse(JSON.stringify(body.save)));
        return { ok: true, json: async () => ({ ok: true }) };
      }
    }
    if (String(url).includes('action=load_save')) {
      loadCalls += 1;
      const m = String(url).match(/account=([^&]+)/);
      const acc = m ? decodeURIComponent(m[1]) : '';
      return { ok: true, json: async () => ({ ok: true, save: cloud.get(acc) || null }) };
    }
    return { ok: false, json: async () => ({ ok: false }) };
  };

  await sb2.MCS.Auth.init();
  await sb2.MCS.Auth.loginWithCredentials('50101', '0000');
  sb2.MCS.Storage.get().coins = 777;
  sb2.MCS.Storage.save(); // 觸發延遲 400ms 排程寫入（尚未立即送出）

  // 不經登出直接切到 50102
  await sb2.MCS.Auth.loginWithCredentials('50102', '0000');
  assert.equal(cloud.get('50101').coins, 777, '切換帳號前應先將 50101 的待送存檔補寫完成');
  assert.equal(sb2.MCS.Storage.get().coins, 120, '50102 不應被 50101 延遲存檔污染');

  // Beacon 送出後 5 秒內，非強制 syncFromCloud(false) 不應觸發 load_save；強制 syncFromCloud(true) 仍會拉取
  sb2.MCS.Storage.get().coins = 555;
  sb2.MCS.Storage.save();
  await sb2.MCS.Auth.flushCloudSave({ beacon: true });
  assert.equal(beaconCalls, 1);
  const loadsBefore = loadCalls;
  await sb2.MCS.Auth.syncFromCloud(false);
  assert.equal(loadCalls, loadsBefore, 'Beacon 後 5 秒內非強制同步不應覆蓋回舊雲端檔');
  await sb2.MCS.Auth.syncFromCloud(true);
  assert.equal(loadCalls, loadsBefore + 1, '手動強制同步應正常拉取雲端檔');
});

await testAsync('後續營運追查修復：超限裝備優先保留穿戴/高稀有、寶箱升級不重疊、Beacon 失敗改走一般存檔', async () => {
  // 1. 超過上限的舊存檔，應優先保留已穿戴（即使在陣列尾端）與 UR/SSR，不得盲目截斷
  const sb1 = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/engine.js']);
  const D = sb1.MCS.Data;
  const totalOver = D.EQUIP_MAX_INVENTORY + 50;
  const inv = [];
  for (let i = 1; i <= totalOver; i++) {
    inv.push({
      uid: 'eq_' + i,
      insectId: 'cicada',
      slot: D.EQUIP_SLOTS[i % D.EQUIP_SLOTS.length].id,
      rarity: i === totalOver ? 'N' : i >= totalOver - 10 ? 'UR' : 'N',
      level: 0,
      obtainedAt: 1000 + i,
    });
  }
  const tailItem = inv[totalOver - 1];
  const urItem = inv[totalOver - 6];
  const legacySave = {
    coins: 500,
    equipmentInventory: inv,
    equippedGear: { cicada: { [tailItem.slot]: tailItem.uid } },
  };
  sb1.MCS.Storage.hydrateFromRemote(legacySave);
  const afterSanitize = sb1.MCS.Storage.get();
  assert.equal(afterSanitize.equipmentInventory.length, D.EQUIP_MAX_INVENTORY);
  assert.ok(afterSanitize.equipmentInventory.some((x) => x.uid === tailItem.uid), '陣列尾端的已穿戴裝備必須保留');
  assert.ok(afterSanitize.equipmentInventory.some((x) => x.uid === urItem.uid && x.rarity === 'UR'), '高稀有 UR 裝備應優先於普通 N 裝備保留');
  assert.equal(afterSanitize.equippedGear.cicada[tailItem.slot], tailItem.uid);

  // 2. 同幀重疊拾取寶箱＋足夠升級的經驗寶石，不得同時彈出兩個彈窗；且單顆超高經驗寶石應能依序連升
  let chestOpens = 0;
  let levelUps = 0;
  const eng = sb1.MCS.Engine.createEngine({
    onChest: () => { chestOpens += 1; },
    onLevelUp: () => { levelUps += 1; },
  });
  eng.startRun('cicada', 'normal');
  const st = eng.getState();
  // 注意 props 是從尾端往前掃描：先放 xp 再放 chest，模擬 killEnemy 同時掉落兩者
  st.props.push({ kind: 'xp', x: st.player.x, y: st.player.y, value: 80, tier: 3, phase: 0 });
  st.props.push({ kind: 'chest', x: st.player.x, y: st.player.y, phase: 0 });
  eng.step(0.05);
  assert.equal(chestOpens, 1, '同幀只應開啟寶箱');
  assert.equal(levelUps, 0, '開啟寶箱暫停期間不得同幀疊開升級選卡');
  assert.equal(st.paused, true);

  // 關閉寶箱繼續遊戲，下一幀拾取經驗寶石並觸發連升
  eng.resume();
  eng.step(0.05);
  assert.equal(levelUps, 1, '領完寶箱後再拾取經驗應正常觸發第 1 次升級');
  assert.equal(st.paused, true);
  // 選完卡後因剩餘 XP 仍足夠升級，應自動接續第 2 次升級選卡
  eng.applyChoice(st.pendingChoices[0]);
  assert.equal(levelUps, 2, '剩餘經驗足夠時應依序觸發下一次升級');
  eng.applyChoice(st.pendingChoices[0]);

  // 3. sendBeacon 回傳 false 時，待送存檔不得遺失，必須退回一般 POST 寫入
  const cloud = new Map();
  const store = new Map();
  const sb2 = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/cloud-config.js', 'js/auth.js']);
  sb2.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  sb2.navigator = { sendBeacon: () => false };
  sb2.Blob = class MockBlob { constructor(parts, opts) { this.parts = parts; this.opts = opts; } };
  sb2.location = { protocol: 'https:', hostname: 'j336699885.github.io' };
  sb2.MCS.CLOUD_API_URL = 'https://script.google.com/macros/s/TEST_ID/exec';
  sb2.fetch = async (url, opts = {}) => {
    if (opts.method === 'POST') {
      const body = JSON.parse(opts.body);
      if (body.action === 'save_account') {
        cloud.set(body.account, JSON.parse(JSON.stringify(body.save)));
        return { ok: true, json: async () => ({ ok: true }) };
      }
    }
    if (String(url).includes('action=load_save')) {
      return { ok: true, json: async () => ({ ok: true, save: null }) };
    }
    return { ok: false, json: async () => ({ ok: false }) };
  };
  await sb2.MCS.Auth.init();
  await sb2.MCS.Auth.loginWithCredentials('50103', '0000');
  sb2.MCS.Storage.get().coins = 888;
  sb2.MCS.Storage.save();
  await sb2.MCS.Auth.flushCloudSave({ beacon: true });
  assert.equal(cloud.get('50103').coins, 888, 'sendBeacon 失敗時必須 fallback 送出待存檔');
});

await testAsync('裝備擴容三方案：精簡編碼無損還原、批次分解、GAS 試算表多分片存取', async () => {
  // 方案 A：精簡編碼來回無損還原（含一般 eq_N 與自訂 uid）
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js']);
  const D = sb.MCS.Data;
  const S = sb.MCS.Storage;
  S.reset();
  const sampleItems = [
    { uid: 'eq_1', insectId: 'cicada', slot: 'weapon', rarity: 'UR', level: 10, obtainedAt: 1798380000123 },
    { uid: 'eq_42', insectId: 'pinghe_gold', slot: 'accessory', rarity: 'SSR', level: 5, obtainedAt: 1798380000999 },
    { uid: 'custom_vip', insectId: 'cricket', slot: 'chest', rarity: 'N', level: 0, obtainedAt: 1798380001111 },
    { uid: 'eq_99', insectId: 'bellcricket', slot: 'legs', rarity: 'R', level: 2, obtainedAt: 1798380002222 },
  ];
  S.get().equipmentInventory = sampleItems.map((x) => Object.assign({}, x));
  S.get().equippedGear = { cicada: { weapon: 'eq_1' } };
  const packed = S.serializeState(S.get());
  assert.ok(typeof packed.equipmentInventory[0] === 'string' && packed.equipmentInventory[0].includes('|'));
  S.hydrateFromRemote(packed);
  assert.deepEqual(JSON.parse(JSON.stringify(S.get().equipmentInventory)), sampleItems, '精簡編碼解碼後必須與原裝備完全一致');

  // 方案 B：批次分解跳過已穿戴裝備，並一次加總返還金音幣
  const coinsBefore = S.get().coins;
  const expectedRefund = D.getEquipDismantleValue(sampleItems[2]) + D.getEquipDismantleValue(sampleItems[3]);
  const bulkRes = S.dismantleEquipBulk(['eq_1', 'custom_vip', 'eq_99']);
  assert.equal(bulkRes.ok, true);
  assert.equal(bulkRes.count, 2, '已穿戴 eq_1 不可被批次分解');
  assert.equal(bulkRes.refund, expectedRefund);
  assert.equal(S.get().coins, coinsBefore + expectedRefund);
  assert.equal(S.get().equipmentInventory.length, 2);

  // 方案 C：Google Apps Script 超過 45,000 字元自動橫向分片儲存與讀取還原
  const gasCode = fs.readFileSync(path.join(ROOT, 'cloud', 'google-apps-script.gs'), 'utf8');
  const sheets = new Map();
  function makeMockSheet(name) {
    const grid = []; // 0-indexed rows of arrays
    return {
      _grid: grid,
      getLastRow: () => grid.length,
      getLastColumn: () => grid.reduce((m, r) => Math.max(m, r.length), 0),
      appendRow(arr) { grid.push(arr.slice()); },
      setFrozenRows() {},
      getRange(row, col, numRows, numCols) {
        return {
          setFontWeight() { return this; },
          setNumberFormat() { return this; },
          clearContent() {
            for (let r = 0; r < numRows; r++) {
              const rowArr = grid[row - 1 + r];
              if (!rowArr) continue;
              for (let c = 0; c < numCols; c++) rowArr[col - 1 + c] = '';
            }
          },
          getValues() {
            const out = [];
            for (let r = 0; r < numRows; r++) {
              const src = grid[row - 1 + r] || [];
              const line = [];
              for (let c = 0; c < numCols; c++) {
                line.push(src[col - 1 + c] !== undefined ? src[col - 1 + c] : '');
              }
              out.push(line);
            }
            return out;
          },
          setValues(vals) {
            for (let r = 0; r < vals.length; r++) {
              while (grid.length < row - 1 + r + 1) grid.push([]);
              const dst = grid[row - 1 + r];
              for (let c = 0; c < vals[r].length; c++) {
                dst[col - 1 + c] = vals[r][c];
              }
            }
          },
        };
      },
    };
  }
  const gasSb = vm.createContext({
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (n) => sheets.get(n) || null,
        insertSheet: (n) => { const sh = makeMockSheet(n); sheets.set(n, sh); return sh; },
      }),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({ setMimeType: () => txt }),
    },
    Utilities: {
      formatDate: () => '2026-12-28 09:35:00',
    },
    LockService: {
      getScriptLock: () => ({ waitLock() {}, releaseLock() {} }),
    },
  });
  vm.runInContext(gasCode, gasSb);

  // 建立超過 110,000 字元（3 個分片）的大型存檔
  const hugeSave = {
    coins: 9999,
    equipmentInventory: Array.from({ length: 4500 }, (_, i) => `${(i + 1).toString(36)}|0|0|4|a|mx1abc2`),
  };
  const saveResp = JSON.parse(gasSb.handleSaveAccount({
    account: '50101',
    password: '0000',
    displayName: '五年 1 班 1 號',
    save: hugeSave,
  }));
  assert.equal(saveResp.ok, true);
  assert.ok(saveResp.chunks >= 3, `超過 100KB 存檔應切分為 3 片以上，目前 ${saveResp.chunks}`);

  const loadResp = JSON.parse(gasSb.handleLoadSave({ account: '50101', password: '0000' }));
  assert.equal(loadResp.ok, true);
  assert.equal(loadResp.save.coins, 9999);
  assert.equal(loadResp.save.equipmentInventory.length, 4500, '跨多欄分片存檔讀取後必須完整還原');

  // 再存回小存檔時，舊的分片欄必須被清空，不可殘留導致 JSON 解析失敗
  const smallResp = JSON.parse(gasSb.handleSaveAccount({
    account: '50101',
    password: '0000',
    save: { coins: 123, equipmentInventory: [] },
  }));
  assert.equal(smallResp.ok, true);
  assert.equal(smallResp.chunks, 1);
  const loadSmall = JSON.parse(gasSb.handleLoadSave({ account: '50101', password: '0000' }));
  assert.equal(loadSmall.ok, true);
  assert.equal(loadSmall.save.coins, 123);
  assert.deepEqual(loadSmall.save.equipmentInventory, []);

  // GAS 排行榜裝備快照寫入、讀取與舊版 8 欄相容驗證
  const lbSubmitRes = JSON.parse(gasSb.handleSubmitScore({
    account: '50101',
    displayName: '五年 1 班 1 號',
    insectId: 'cicada',
    bossDamage: 42000,
    playTime: 650,
    gear: [{ slot: 'weapon', rarity: 'UR', level: 10 }],
  }));
  assert.equal(lbSubmitRes.ok, true);
  assert.equal(lbSubmitRes.topDamage[0].insectId, 'cicada');
  assert.deepEqual(lbSubmitRes.topDamage[0].gear, [{ slot: 'weapon', rarity: 'UR', level: 10 }]);
});

test('敵人放大20%、地圖道具與紅燈籠圖示繪製、扭蛋雙池100連抽', () => {
  const calls = [];
  const mockCtx = {
    save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
    setTransform() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, fillRect() {},
    strokeRect() {}, clearRect() {}, fillText() {}, strokeText() {},
    quadraticCurveTo() {}, arcTo() {},
    createRadialGradient() { return { addColorStop() {} }; },
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1,
    lineCap: 'round', lineJoin: 'round', font: '', textAlign: 'center', textBaseline: 'middle',
  };
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/sprites.js', 'js/engine.js']);
  const D = sb.MCS.Data;
  const S = sb.MCS.Storage;
  const SP = sb.MCS.Sprites;

  // 全部 7 種地圖道具（含改版紅燈籠）渲染無例外
  for (const kind of ['xp', 'coin', 'heal', 'magnet', 'bomb', 'chest', 'lantern']) {
    SP.drawProp(mockCtx, { kind, tier: 3, phase: 0 }, 100, 100, 1.5);
  }

  // 驗證 engine 繪製敵人比例放大 20%
  const origDrawEnemy = SP.drawEnemy;
  const seenScales = [];
  SP.drawEnemy = (ctx, id, x, y, sc, t, opts) => {
    seenScales.push({ id, sc });
    return origDrawEnemy(ctx, id, x, y, sc, t, opts);
  };
  const mockCanvas = { width: 960, height: 600, style: {}, getContext: () => mockCtx, addEventListener() {} };
  sb.innerWidth = 960;
  sb.innerHeight = 600;
  sb.devicePixelRatio = 1;
  const eng = sb.MCS.Engine.createEngine({ canvas: mockCanvas });
  eng.resize();
  eng.startRun('cicada', 'normal');
  eng.spawnEnemy('ant', false, { x: 40, y: 0 });
  eng.spawnEnemy('hornet_boss', false, { x: -40, y: 0 });
  eng.render();
  const antScale = seenScales.find((x) => x.id === 'ant')?.sc;
  const bossScale = seenScales.find((x) => x.id === 'hornet_boss')?.sc;
  assert.ok(Math.abs(antScale - 1.2) < 0.001, `一般敵人渲染縮放應為 1.2，目前 ${antScale}`);
  assert.ok(Math.abs(bossScale - 1.45 * 1.2) < 0.001, `Boss 渲染縮放應為 1.74，目前 ${bossScale}`);

  // 雙池 100 連抽邏輯
  S.reset();
  assert.equal(D.GACHA_MEGA_COST, 7200);
  assert.equal(D.EQUIP_GACHA_MEGA_COST, 5400);
  S.get().coins = 20000;
  const insMega = S.rollGacha(100);
  assert.equal(insMega.ok, true);
  assert.equal(insMega.cost, 7200);
  assert.equal(insMega.results.length, 100);

  const eqMega = S.rollEquipGacha(100);
  assert.equal(eqMega.ok, true);
  assert.equal(eqMega.cost, 5400);
  assert.equal(eqMega.results.length, 100);
  assert.equal(S.get().equipmentInventory.length, 100);
});

test('集齊五種金色之招式後觸發大合奏特殊動畫（升級與寶箱路徑皆不重疊且僅播一次）', () => {
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/sprites.js', 'js/engine.js']);
  const D = sb.MCS.Data;
  sb.MCS.Storage.reset();

  // 路徑 A：升級選卡完成第 5 種進化時立即觸發
  const fiveEventsA = [];
  const engA = sb.MCS.Engine.createEngine({
    onFiveEvo: (ids) => fiveEventsA.push(ids),
  });
  engA.startRun('cicada', 'normal');
  const stA = engA.getState();
  const pick5 = D.WEAPONS.slice(0, 5);
  stA.weapons = pick5.map((w, idx) => ({ id: w.id, level: 5, evolved: idx < 4, timer: 0.1 }));
  stA.passives = pick5.map((w) => ({ id: w.pairPassive, level: 1 }));
  engA.applyChoice({ type: 'evolve', id: pick5[4].id });
  assert.equal(fiveEventsA.length, 1, '第 5 招進化後應觸發一次 onFiveEvo');
  assert.equal(fiveEventsA[0].length, 5, 'onFiveEvo 應傳入 5 種金色進化招式 ID');
  assert.equal(stA.paused, true, '彈出五金合奏動畫時應暫停遊戲');
  engA.resume();
  assert.equal(stA.paused, false, '關閉動畫呼叫 resume 後應恢復遊戲');

  // 路徑 B：寶箱完成第 5 種進化時，應先等寶箱確認再於 resume() 接續播動畫
  const fiveEventsB = [];
  const engB = sb.MCS.Engine.createEngine({
    onFiveEvo: (ids) => fiveEventsB.push(ids),
  });
  engB.startRun('cicada', 'normal');
  const stB = engB.getState();
  stB.weapons = pick5.map((w, idx) => ({ id: w.id, level: 5, evolved: idx < 4, timer: 0.1 }));
  stB.passives = pick5.map((w) => ({ id: w.pairPassive, level: 1 }));
  const chestRes = engB.openChest();
  assert.equal(chestRes.rewards[0].type, 'evolve');
  assert.equal(fiveEventsB.length, 0, '寶箱視窗關閉前不應先重疊彈出動畫');
  engB.resume();
  assert.equal(fiveEventsB.length, 1, '關閉寶箱呼叫 resume 後應緊接著播放五金合奏動畫');
  assert.equal(stB.paused, true, '播放動畫期間遊戲應保持暫停');
  engB.resume();
  assert.equal(stB.paused, false, '動畫關閉後才恢復戰鬥');

  // 同一場次不應重複觸發
  engB.applyChoice({ type: 'bonus', id: 'coins' });
  assert.equal(fiveEventsB.length, 1, '同一局內集齊 5 金後不應重複彈出動畫');
});

test('簡報式遊玩介紹導覽（首次自動彈出、主選單與暫停頁皆有按鈕且可正常關閉返回）', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('id="scr-guide"'), '應存在導覽彈窗 #scr-guide');
  assert.ok(html.includes('id="btn-open-guide"'), '主選單應有遊玩介紹按鈕 #btn-open-guide');
  assert.ok(html.includes('id="btn-pause-guide"'), '暫停畫面應有簡易玩法介紹按鈕 #btn-pause-guide');

  const uiJs = fs.readFileSync(path.join(ROOT, 'js/ui.js'), 'utf8');
  const mainJs = fs.readFileSync(path.join(ROOT, 'js/main.js'), 'utf8');
  assert.ok(uiJs.includes('shouldShowFirstVisitGuide'), 'ui.js 應具備首次造訪偵測函式');
  assert.ok(uiJs.includes('mcs_guide_seen_v1'), 'ui.js 應以 localStorage 記錄已看過導覽');
  assert.ok(mainJs.includes('shouldShowFirstVisitGuide'), 'main.js 應於初次進入時顯示導覽');
});

test('Nano Banana 戰鬥招式特效貼圖與全武器進化渲染無例外', () => {
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/sprites.js', 'js/engine.js']);
  const D = sb.MCS.Data;
  const SP = sb.MCS.Sprites;
  const vfxKeys = [
    'slash_crescent', 'sonic_wave', 'earth_quake', 'cyclone_tornado',
    'fire_zone', 'frost_zone', 'meteor_star', 'whirlwind_arc',
    'note_projectile', 'leaf_blade', 'fist_blast', 'kunai_streak',
    'firefly_orb', 'firefly_orb_evo', 'lightning_burst',
  ];
  for (const k of vfxKeys) {
    const rel = SP.getVfxUrl(k);
    assert.ok(rel && fs.existsSync(path.join(ROOT, rel)), '缺少特效圖檔：' + rel);
  }

  const noop = () => {};
  const mockCtx = new Proxy(
    {
      createRadialGradient: () => ({ addColorStop: noop }),
      createLinearGradient: () => ({ addColorStop: noop }),
      measureText: () => ({ width: 20 }),
    },
    { get: (t, p) => (p in t ? t[p] : noop), set: () => true }
  );
  const mockCanvas = { width: 960, height: 600, style: {}, getContext: () => mockCtx, addEventListener() {} };
  sb.innerWidth = 960;
  sb.innerHeight = 600;
  sb.devicePixelRatio = 1;
  const eng = sb.MCS.Engine.createEngine({ canvas: mockCanvas });
  eng.startRun('cicada', 'normal');
  const st = eng.getState();
  st.weapons = D.WEAPONS.map((w) => ({ id: w.id, level: 5, evolved: true, timer: 0.01 }));
  st.enemies.push({
    uid: 999, id: 'ant', x: 60, y: 20, radius: 14, hp: 5000, maxHp: 5000,
    speed: 40, dmg: 10, facing: 1, phase: 0, hitFlash: 0, slowTimer: 0, knockResist: 0,
  });
  eng.step(0.05);
  eng.render();
  assert.ok(st.projectiles.length + st.rings.length + st.slashes.length + st.zones.length + st.lightnings.length + st.kicks.length + st.meteors.length + st.tornadoes.length > 0, '應產生多種進化招式特效物件');
});

test('角色置頂不被招式遮蓋、全 14 武器可擊破燈籠、磁鐵與補血吸取不吸磁鐵', () => {
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/sprites.js', 'js/engine.js']);
  const D = sb.MCS.Data;
  const SP = sb.MCS.Sprites;

  // 1. 驗證主角繪製順序晚於地面陣法/聲波/旋風踢/揮砍/投射物
  const drawSeq = [];
  const origDrawInsect = SP.drawInsect;
  SP.drawInsect = (ctx, id, x, y, sc, t, opts) => {
    drawSeq.push('player');
    return origDrawInsect(ctx, id, x, y, sc, t, opts);
  };
  SP.drawVfxSprite = (ctx, key) => {
    drawSeq.push('vfx:' + key);
    return true;
  };
  const noop = () => {};
  const mockCtx = new Proxy(
    {
      createRadialGradient: () => ({ addColorStop: noop }),
      createLinearGradient: () => ({ addColorStop: noop }),
      measureText: () => ({ width: 20 }),
    },
    { get: (t, p) => (p in t ? t[p] : noop), set: () => true }
  );
  const mockCanvas = { width: 960, height: 600, style: {}, getContext: () => mockCtx, addEventListener() {} };
  sb.innerWidth = 960;
  sb.innerHeight = 600;
  sb.devicePixelRatio = 1;
  const eng = sb.MCS.Engine.createEngine({ canvas: mockCanvas });
  eng.startRun('cicada', 'normal');
  const st = eng.getState();
  st.zones.push({ kind: 'fire', weaponId: 'chili_flame', x: 0, y: 0, r: 80, dmg: 10, life: 1, maxLife: 1, tick: 0.5, tickTimer: 0.5, color: '#f00' });
  st.rings.push({ weaponId: 'earth_drum', x: 0, y: 0, r: 40, maxR: 120, dmg: 10, knock: 0, slow: 0, color: '#fc0', thick: 10, delay: 0, hitIds: new Set() });
  st.kicks.push({ weaponId: 'whirlwind_kick', r: 90, dmg: 10, knock: 0, life: 1, maxLife: 1, tick: 0.2, tickTimer: 0.2, rot: 0, color: '#0af' });
  st.slashes.push({ weaponId: 'jaw_slash', x: 0, y: 0, ang: 0, arc: 1.5, range: 90, life: 0.2, maxLife: 0.2, color: '#fff' });
  st.projectiles.push({ kind: 'note', weaponId: 'note_shot', x: 10, y: 0, vx: 100, vy: 0, ang: 0, r: 10, dmg: 10, pierce: 1, life: 1, color: '#fc0', hitIds: new Set() });
  drawSeq.length = 0;
  eng.render();
  const playerIdx = drawSeq.indexOf('player');
  assert.ok(playerIdx >= 0, '主角應被繪製');
  assert.ok(drawSeq.indexOf('vfx:fire_zone') >= 0 && playerIdx > drawSeq.indexOf('vfx:fire_zone'), '主角應繪於地形火海之上');
  assert.ok(drawSeq.indexOf('vfx:earth_quake') >= 0 && playerIdx > drawSeq.indexOf('vfx:earth_quake'), '主角應繪於震波之上');
  assert.ok(drawSeq.indexOf('vfx:whirlwind_arc') >= 0 && playerIdx > drawSeq.indexOf('vfx:whirlwind_arc'), '主角應繪於旋風腿氣勁之上');
  assert.ok(drawSeq.indexOf('vfx:slash_crescent') >= 0 && playerIdx > drawSeq.indexOf('vfx:slash_crescent'), '主角應繪於揮砍月牙之上');
  assert.ok(drawSeq.indexOf('vfx:note_projectile') >= 0 && playerIdx > drawSeq.indexOf('vfx:note_projectile'), '主角應繪於投射物之上');

  // 2. 驗證先前無法破燈籠的招式（音波圈、地鼓、揮砍、紫電、火海、冰霧、旋風、腿法、螢火）皆可擊破燈籠
  for (const wId of ['sonic_ring', 'earth_drum', 'jaw_slash', 'purple_lightning', 'chili_flame', 'ice_shave', 'bamboo_cicada', 'whirlwind_kick', 'firefly_orbit']) {
    eng.startRun('cicada', 'normal');
    const s2 = eng.getState();
    s2.weapons = [{ id: wId, level: 5, evolved: true, timer: 0.001 }];
    const lx = wId === 'firefly_orbit'
      ? s2.player.x + D.WEAPON_MAP.firefly_orbit.evolution.stats.radius * s2.stats.area
      : s2.player.x + 28;
    s2.props = [{ kind: 'lantern', x: lx, y: s2.player.y, hp: 5, phase: 0 }];
    s2.zones = wId === 'chili_flame' || wId === 'ice_shave'
      ? [{ kind: wId === 'chili_flame' ? 'fire' : 'frost', weaponId: wId, x: lx, y: s2.player.y, r: 90, dmg: 30, life: 2, maxLife: 2, tick: 0.05, tickTimer: 0.001, color: '#f00' }]
      : [];
    s2.tornadoes = wId === 'bamboo_cicada'
      ? [{ weaponId: wId, x: lx, y: s2.player.y, vx: 0, vy: 0, r: 90, dmg: 30, pull: 0, life: 2, tickTimer: 0.001, color: '#0f0' }]
      : [];
    for (let stepIdx = 0; stepIdx < 16; stepIdx++) {
      eng.step(0.05);
    }
    const stillLantern = s2.props.some((pr) => pr.kind === 'lantern');
    assert.equal(stillLantern, false, `${wId} 應能打爆射程內的紅燈籠`);
  }

  // 3. 驗證磁鐵、補血可被玩家磁吸範圍吸引；吃到磁鐵道具時會吸引補血/炸彈/經驗/金幣，但不吸引另一顆磁鐵
  eng.startRun('cicada', 'normal');
  const s3 = eng.getState();
  s3.stats.magnet = 80;
  s3.weapons = [];
  const nearHeal = { kind: 'heal', x: 50, y: 0, phase: 0 };
  const nearMag = { kind: 'magnet', x: 0, y: 50, phase: 0 };
  s3.props = [nearHeal, nearMag];
  eng.step(0.016);
  assert.equal(nearHeal.pulled, true, '玩家拾取範圍內應可吸引補血道具');
  assert.equal(nearMag.pulled, true, '玩家拾取範圍內應可吸引磁鐵道具');

  s3.stats.magnet = 40;
  const pickMag = { kind: 'magnet', x: 5, y: 0, phase: 0 };
  const farHeal = { kind: 'heal', x: 600, y: 0, phase: 0 };
  const farBomb = { kind: 'bomb', x: -600, y: 0, phase: 0 };
  const farXp = { kind: 'xp', x: 0, y: 600, value: 5, tier: 1, phase: 0 };
  const farOtherMag = { kind: 'magnet', x: 0, y: -600, phase: 0 };
  s3.props = [pickMag, farHeal, farBomb, farXp, farOtherMag];
  eng.step(0.016);
  assert.equal(farHeal.pulled, true, '吃到磁鐵應吸引遠處補血道具');
  assert.equal(farBomb.pulled, true, '吃到磁鐵應吸引遠處炸彈道具');
  assert.equal(farXp.pulled, true, '吃到磁鐵應吸引遠處經驗寶石');
  assert.ok(!farOtherMag.pulled, '吃到磁鐵時不應吸引地面上的另一顆磁鐵');
});

test('Nano Banana 17 種生態敵人/Boss 與無縫森林地圖地景圖檔存在且繪製無例外', () => {
  const sb = loadIntoSandbox(['js/data.js', 'js/sprites.js']);
  const D = sb.MCS.Data;
  const SP = sb.MCS.Sprites;

  for (const id of Object.keys(D.ENEMIES)) {
    const rel = SP.getEnemyUrl(id);
    assert.ok(rel && fs.existsSync(path.join(ROOT, rel)), '缺少敵人美術圖檔：' + id + ' -> ' + rel);
  }
  for (const k of ['forest_ground', 'tree_stump', 'glow_mushroom', 'stone_lantern']) {
    const rel = SP.getBgUrl(k);
    assert.ok(rel && fs.existsSync(path.join(ROOT, rel)), '缺少地圖美術圖檔：' + k + ' -> ' + rel);
  }

  const noop = () => {};
  const mockCtx = new Proxy(
    {
      createRadialGradient: () => ({ addColorStop: noop }),
      createLinearGradient: () => ({ addColorStop: noop }),
      createPattern: () => ({}),
      measureText: () => ({ width: 20 }),
    },
    { get: (t, p) => (p in t ? t[p] : noop), set: () => true }
  );
  SP.drawBackground(mockCtx, 250, -180, 960, 600, 1.5);
  for (const id of Object.keys(D.ENEMIES)) {
    SP.drawEnemy(mockCtx, id, 120, 120, 1.2, 0.8, { flip: true, hitFlash: true, isElite: true, slowed: true });
  }
});

test('搜尋引擎檢索就緒：robots.txt、sitemap.xml 與廣達鳴蟲關鍵字 SEO 結構化標記', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const robots = fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8');
  const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  assert.ok(html.includes('rel="canonical"'), '應包含 canonical 連結');
  assert.ok(html.includes('application/ld+json'), '應包含 Schema.org JSON-LD 結構化資料');
  assert.ok(html.includes('<details class="seo-about-card" open>'), 'SEO 介紹區塊應預設展開以利搜尋引擎重視正文');
  assert.ok(html.includes('廣達') && html.includes('鳴蟲') && html.includes('平和國小設計製作'), '標題與靜態內文應包含廣達、鳴蟲與平和國小設計製作關鍵字');
  assert.ok(html.includes('彰化縣平和國民小學') && html.includes('邱瓊賢'), '頁尾應顯示彰化縣平和國民小學與製作人邱瓊賢');
  assert.ok(html.includes('彰安國中') && html.includes('7 年級') && html.includes('8 年級') && html.includes('9 年級'), '登入頁面應顯示彰安國中 7/8/9 年級對應提示');
  assert.ok(robots.includes('Allow: /') && robots.includes('sitemap.xml'), 'robots.txt 應允許搜尋檢索並指向 sitemap');
  assert.ok(sitemap.includes('https://j336699885.github.io/mingchong-survivor/'), 'sitemap.xml 應宣告網站主網址');
});

test('每日任務系統：依日期穩定抽題、進度累計、領取獎勵、全勤大禮包與跨日自動重置', () => {
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js']);
  const D = sb.MCS.Data;
  const ST = sb.MCS.Storage;
  ST.reset();

  const day1 = new Date('2026-12-30T10:00:00');
  const day2 = new Date('2026-12-31T08:00:00');
  const m1a = D.getDailyMissions('2026-12-30');
  const m1b = D.getDailyMissions('2026-12-30');
  assert.equal(m1a.length, 4, '每日任務應有 4 項');
  assert.deepEqual(m1a.map((m) => m.id), m1b.map((m) => m.id), '同一天應產生相同的 4 項任務');

  // 模擬完成當天所有可能任務類型：試聽 2 隻、答題 2 題、抽卡 1 次、實戰 1 場（含 350 擊敗、Boss、進化、存活 200 秒、金音幣 80）
  ST.markListened('cicada', day1);
  ST.markListened('cricket', day1);
  ST.answerQuiz('q1', D.QUIZZES[0].answer, { nowDate: day1 });
  ST.answerQuiz('q2', D.QUIZZES[1].answer, { nowDate: day1 });
  ST.get().coins = 500;
  ST.rollGacha(1, () => 0.99, day1);
  ST.recordRunResult({
    coins: 80,
    kills: 350,
    bossesDefeated: 1,
    evolutions: 1,
    time: 200,
    victory: false,
  }, day1);

  const status1 = ST.getDailyMissionStatus(day1);
  assert.equal(status1.dayKey, '2026-12-30');
  assert.equal(status1.allDone, true, '今日 4 項任務應全數達成');
  assert.equal(status1.bonusReady, true, '應解鎖今日全勤大禮包');

  const invBefore = ST.get().equipmentInventory.length;
  const coinsBefore = ST.get().coins;
  const claimAllRes = ST.claimAllDailyMissions(day1, () => 0.5);
  assert.equal(claimAllRes.claimedMissions.length, 4, '應一次領取 4 項每日任務');
  assert.ok(claimAllRes.bonusResult && claimAllRes.bonusResult.ok, '應一併領取全勤大禮包');
  assert.ok(claimAllRes.bonusResult.equipItem, '全勤大禮包應贈送 R 以上專屬裝備');
  assert.equal(ST.get().equipmentInventory.length, invBefore + 1);
  assert.ok(ST.get().coins > coinsBefore + 100);

  // 同一天不可重複領取
  const claimAgain = ST.claimAllDailyMissions(day1);
  assert.equal(claimAgain.totalCoins, 0, '同一天已領取的每日任務不可重複給幣');

  // 跨日應自動重置
  const status2 = ST.getDailyMissionStatus(day2);
  assert.equal(status2.dayKey, '2026-12-31');
  assert.equal(status2.completedCount, 0, '跨日後每日任務進度應歸零');
  assert.equal(status2.bonusClaimed, false, '跨日後全勤大禮包應重置');
});

test('圖鑑問答闖關獎勵：累計答題里程碑、初階與大師連戰闖關與防重複領取', () => {
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js']);
  const D = sb.MCS.Data;
  const ST = sb.MCS.Storage;
  ST.reset();

  const day1 = new Date('2026-12-30T14:00:00');
  // 答對前 3 題，驗證第一階里程碑
  for (let i = 0; i < 3; i++) {
    ST.answerQuiz(D.QUIZZES[i].id, D.QUIZZES[i].answer, { nowDate: day1, skipDailyCount: true });
  }
  const ms1 = ST.getQuizMilestoneStatus();
  assert.equal(ms1.answeredCount, 3);
  assert.equal(ms1.claimableCount, 1);
  const c1 = ST.claimQuizMilestone('qm_3');
  assert.equal(c1.ok, true);
  assert.equal(c1.coinsAdded, 40);
  assert.equal(ST.claimQuizMilestone('qm_3').ok, false, '同一里程碑不可重複領取');

  // 答滿 10 題，驗證全制霸里程碑贈送 SR 以上裝備
  for (let i = 3; i < D.QUIZZES.length; i++) {
    ST.answerQuiz(D.QUIZZES[i].id, D.QUIZZES[i].answer, { nowDate: day1, skipDailyCount: true });
  }
  const invBefore = ST.get().equipmentInventory.length;
  const c10 = ST.claimQuizMilestone('qm_10', () => 0.5);
  assert.equal(c10.ok, true);
  assert.equal(c10.coinsAdded, 150);
  assert.ok(c10.equipItem, '全制霸里程碑應贈送 SR 以上專屬裝備');
  assert.ok(D.EQUIP_RARITY_MAP[c10.equipItem.rarity].rank >= 3, '裝備稀有度至少應為 SR');
  assert.equal(ST.get().equipmentInventory.length, invBefore + 1);

  // 未達標闖關不給過關獎勵
  const failRes = ST.completeQuizChallenge('junior', 3, 5, { nowDate: day1 });
  assert.equal(failRes.passed, false);
  assert.equal(failRes.coinsAdded, 0);

  // 初階闖關首次過關（首通 + 今日獎勵）
  const juniorPass1 = ST.completeQuizChallenge('junior', 5, 5, { nowDate: day1 });
  assert.equal(juniorPass1.passed, true);
  assert.equal(juniorPass1.firstClear, true);
  assert.equal(juniorPass1.dailyClear, true);
  assert.equal(juniorPass1.coinsAdded, 80 + 60);

  // 同日再過一次初階不再重複發首通與今日獎勵
  const juniorPass2 = ST.completeQuizChallenge('junior', 5, 5, { nowDate: day1 });
  assert.equal(juniorPass2.passed, true);
  assert.equal(juniorPass2.coinsAdded, 0, '同日重複通關同一難度不應重複發幣');

  // 大師闖關滿分 S 級（首通 + SSR以上裝備 + 今日獎勵 + 滿分加碼）
  const invBeforeMaster = ST.get().equipmentInventory.length;
  const masterPass = ST.completeQuizChallenge('master', 10, 10, { nowDate: day1, rngFn: () => 0.5 });
  assert.equal(masterPass.passed, true);
  assert.equal(masterPass.rank, 'S');
  assert.equal(masterPass.firstClear, true);
  assert.equal(masterPass.dailyClear, true);
  assert.equal(masterPass.perfectBonus, true);
  assert.equal(masterPass.coinsAdded, 120 + 120 + 60);
  assert.ok(masterPass.equipItem && D.EQUIP_RARITY_MAP[masterPass.equipItem.rarity].rank >= 4, '大師首通應贈送 SSR 以上專屬裝備');
  assert.equal(ST.get().equipmentInventory.length, invBeforeMaster + 1);
});

await testAsync('管理員帳號 chiu / yihang 與 70199 / 90909 排行榜排除驗證', async () => {
  const ls = {};
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/auth.js']);
  sb.localStorage = {
    getItem: (k) => (k in ls ? ls[k] : null),
    setItem: (k, v) => { ls[k] = String(v); },
    removeItem: (k) => { delete ls[k]; },
  };
  sb.MCS.CLOUD_API_URL = 'https://script.google.com/macros/s/fake/exec';
  sb.fetch = async (url) => {
    if (String(url).includes('action=leaderboard')) {
      return {
        ok: true,
        json: async () => ({
          ok: true,
          period: 'today',
          grade: 'all',
          topDamage: [
            { account: '70199', displayName: '七年 1 班 99 號', insectId: 'cicada', bossDamage: 99999, playTime: 600 },
            { account: '90909', displayName: '九年 9 班 9 號', insectId: 'cricket', bossDamage: 88888, playTime: 600 },
            { account: 'chiu', displayName: '管理員 chiu', insectId: 'pinghe_gold', bossDamage: 77777, playTime: 600 },
            { account: '50101', displayName: '五年 1 班 1 號', insectId: 'cicada', bossDamage: 12000, playTime: 300 },
          ],
          topTime: [
            { account: 'yihang', displayName: '管理員 yihang', insectId: 'katydid', bossDamage: 5000, playTime: 999 },
            { account: '50101', displayName: '五年 1 班 1 號', insectId: 'cicada', bossDamage: 12000, playTime: 300 },
          ],
        }),
      };
    }
    return { ok: true, json: async () => ({ ok: true, save: null }) };
  };

  await sb.MCS.Auth.init();
  assert.equal(sb.MCS.Auth.validateAccount('chiu'), 'chiu');
  assert.equal(sb.MCS.Auth.validateAccount('YIHANG'), 'yihang');
  assert.equal(sb.MCS.Auth.isAdminAccount('chiu'), true);
  assert.equal(sb.MCS.Auth.isAdminAccount('yihang'), true);
  assert.equal(sb.MCS.Auth.formatDisplayName('chiu'), '管理員 chiu');
  assert.equal(sb.MCS.Auth.formatDisplayName('yihang'), '管理員 yihang');

  const loginRes = await sb.MCS.Auth.loginWithCredentials('chiu', '0000');
  assert.equal(loginRes.ok, true);
  const subRes = await sb.MCS.Auth.submitLeaderboard({ insectId: 'cicada', finalBossDamage: 99999, time: 600 });
  assert.equal(subRes.skippedAdmin, true, '管理員帳號遊玩不應提交排行榜');

  const lbRes = await sb.MCS.Auth.fetchLeaderboard('today', 'all');
  assert.deepEqual(lbRes.topDamage.map((r) => r.account), ['50101'], '排行榜應排除 70199、90909 與管理員帳號');
  assert.deepEqual(lbRes.topTime.map((r) => r.account), ['50101'], '時間排行應排除管理員帳號');

  // 模擬 70199 在雲端已被強制重置為初始狀態，即使本機尚有舊進度也應被重置回 120 金音幣
  const resetTs = Date.now() + 5000;
  sb.MCS.Storage.setAccountKey('stu_70199');
  sb.MCS.Storage.reset();
  sb.MCS.Storage.get().coins = 9999;
  sb.MCS.Storage.get().runsPlayed = 20;
  sb.MCS.Storage.get().updatedAt = resetTs - 2000;
  sb.MCS.Storage.save({ skipCloud: true });

  sb.fetch = async (url) => {
    if (String(url).includes('action=load_save')) {
      return {
        ok: true,
        json: async () => ({
          ok: true,
          account: '70199',
          save: {
            version: 1,
            coins: 120,
            selectedInsect: 'cicada',
            selectedMode: 'normal',
            updatedAt: resetTs,
            forceResetAt: resetTs,
          },
        }),
      };
    }
    return { ok: true, json: async () => ({ ok: true }) };
  };
  await sb.MCS.Auth.loginWithCredentials('70199', '0000');
  assert.equal(sb.MCS.Storage.get().coins, 120, '被重置的 70199 登入後應回到初始 120 金音幣');
  assert.equal(sb.MCS.Storage.get().runsPlayed, 0, '被重置的 70199 登入後場次應歸零');
});

test('裝備自動升階穿戴（同級不替換、高級自動穿上）與已裝備不可脫下／降級保護', () => {
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js']);
  const D = sb.MCS.Data;
  const S = sb.MCS.Storage;
  S.reset();
  S.get().coins = 50000;

  // 先手動替 cicada weapon 裝上 R +0，並放入同級 R +0 與低級 N +0 作為對照
  S.get().equipmentInventory = [
    { uid: 'eq_1', insectId: 'cicada', slot: 'weapon', rarity: 'R', level: 0, obtainedAt: 100 },
    { uid: 'eq_2', insectId: 'cicada', slot: 'weapon', rarity: 'R', level: 0, obtainedAt: 200 },
    { uid: 'eq_3', insectId: 'cicada', slot: 'weapon', rarity: 'N', level: 0, obtainedAt: 300 },
  ];
  S.get().nextEquipSeq = 4;
  assert.equal(S.equipItem('eq_1').ok, true);

  // 同等級與較低等級不可替換覆蓋
  const sameSwap = S.equipItem('eq_2');
  assert.equal(sameSwap.ok, false);
  assert.equal(sameSwap.reason, 'cannot_downgrade');
  const lowSwap = S.equipItem('eq_3');
  assert.equal(lowSwap.ok, false);
  assert.equal(lowSwap.reason, 'cannot_downgrade');
  assert.equal(S.getEquippedItem('cicada', 'weapon').uid, 'eq_1');

  // 模擬透過裝備扭蛋取得同等級 R（對 cicada weapon）：不應自動替換 eq_1
  // 權重：N(40), R(30), SR(18), SSR(9), UR(3)，總 100；roll=0.5 落在 R
  // pool: unlockedInsects[0] = 'cicada' (0.0), slot[0] = 'weapon' (0.0)
  let seq = [0.5, 0.0, 0.0, 0.0];
  let idx = 0;
  const sameDraw = S.rollEquipGacha(1, () => seq[idx++ % seq.length]);
  assert.equal(sameDraw.ok, true);
  assert.equal(sameDraw.results[0].item.rarity, 'R');
  assert.equal(sameDraw.results[0].autoEquipped, false, '取得同等級裝備不應自動替換');
  assert.equal(S.getEquippedItem('cicada', 'weapon').uid, 'eq_1');

  // 模擬取得更高級裝備 UR（roll=0.99 -> UR）：應自動穿上並取代 eq_1
  seq = [0.99, 0.0, 0.0, 0.0];
  idx = 0;
  const upDraw = S.rollEquipGacha(1, () => seq[idx++ % seq.length]);
  assert.equal(upDraw.ok, true);
  assert.equal(upDraw.results[0].item.rarity, 'UR');
  assert.equal(upDraw.results[0].autoEquipped, true, '取得更高級裝備應自動穿上');
  assert.equal(S.getEquippedItem('cicada', 'weapon').uid, upDraw.results[0].item.uid);

  // 已穿上的 UR 裝備不可脫下、不可降級、也不可分解
  assert.equal(S.unequipSlot('cicada', 'weapon').ok, false);
  assert.equal(S.unequipAllCharacter('cicada').ok, false);
  assert.equal(S.equipItem('eq_1').ok, false);
  assert.equal(S.dismantleEquip(upDraw.results[0].item.uid).ok, false);
  assert.equal(S.getEquippedItem('cicada', 'weapon').uid, upDraw.results[0].item.uid);
});

await testAsync('排行榜紀錄通關角色與裝備快照（本機＋雲端提交）', async () => {
  const ls = {};
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/auth.js']);
  sb.localStorage = {
    getItem: (k) => (k in ls ? ls[k] : null),
    setItem: (k, v) => { ls[k] = String(v); },
    removeItem: (k) => { delete ls[k]; },
  };
  const S = sb.MCS.Storage;
  const A = sb.MCS.Auth;
  await A.init();
  await A.loginWithCredentials('50101', '0000');

  S.get().equipmentInventory = [
    { uid: 'eq_1', insectId: 'cicada', slot: 'weapon', rarity: 'UR', level: 8, obtainedAt: 100 },
    { uid: 'eq_2', insectId: 'cicada', slot: 'chest', rarity: 'SSR', level: 5, obtainedAt: 200 },
  ];
  assert.equal(S.equipItem('eq_1').ok, true);
  assert.equal(S.equipItem('eq_2').ok, true);

  const res = await A.submitLeaderboard({ insectId: 'cicada', finalBossDamage: 65000, time: 710 });
  assert.equal(res.topDamage[0].insectId, 'cicada');
  assert.deepEqual(res.topDamage[0].gear, [
    { slot: 'weapon', rarity: 'UR', level: 8 },
    { slot: 'chest', rarity: 'SSR', level: 5 },
  ]);

  // 舊版未附帶 gear 的紀錄應回傳 gear: null（不誤判成 0 件）
  S.recordLeaderboardRun({
    account: '50102',
    displayName: '五年 1 班 2 號',
    insectId: 'cricket',
    bossDamage: 12000,
    playTime: 320,
  });
  const lb = S.getLeaderboard('week');
  const row50102 = lb.topDamage.find((r) => r.account === '50102');
  assert.equal(row50102.gear, null);
});

test('普通敵人生成數量提升且普通敵人有機率掉落寶箱（並受地面上限保護）', () => {
  const sb = loadIntoSandbox(['js/data.js', 'js/storage.js', 'js/audio.js', 'js/sprites.js', 'js/engine.js']);
  const D = sb.MCS.Data;
  assert.ok(D.WAVES[0].batch >= 4 && D.WAVES[0].interval <= 0.6, '第 1 樂章應提升普通敵人生成密度');

  const eng = sb.MCS.Engine.createEngine({
    onLevelUp: () => {
      const c = eng.generateLevelUpChoices();
      eng.applyChoice(c[0]);
    },
    onChest: () => eng.resume(),
  });
  const st = eng.startRun('cicada', 'normal');
  // 跑 5 秒不殺敵，驗證生成量明顯高於舊版
  st.weapons.length = 0;
  for (let i = 0; i < 150; i++) eng.step(1 / 30);
  assert.ok(st.enemies.length >= 24, `前 5 秒至少應累積 24 隻普通敵人（實測 ${st.enemies.length}）`);

  // 模擬擊殺普通敵人觸發幸運寶箱掉落，並驗證場上未拾取寶箱上限為 6 個
  sb.Math.random = () => 0.0001;
  st.props.length = 0;
  for (let i = 0; i < 12; i++) {
    const e = eng.spawnEnemy('ant', false, { x: 400 + i * 20, y: 400 });
    e.hp = 1;
    // 用音符擊殺普通敵人（距離玩家夠遠以免被立刻拾取）
    st.projectiles.push({
      kind: 'note', weaponId: 'note_shot', x: e.x, y: e.y, vx: 0, vy: 0,
      ang: 0, r: 16, dmg: 999, pierce: 0, life: 1, color: '#fff', hitIds: new Set(),
    });
  }
  eng.step(1 / 60);
  const droppedChests = st.props.filter((pr) => pr.kind === 'chest').length;
  assert.equal(droppedChests, 4, '普通敵人應能掉落寶箱且場上普通掉落寶箱上限應控管為 4 個');

  // 驗證場上達 MAX_GEMS / MAX_COINS 上限時，擊殺附近怪物仍會在該處掉落經驗與金幣（回收畫面外舊掉落）
  st.enemies.length = 0;
  st.projectiles.length = 0;
  st.props.length = 0;
  for (let i = 0; i < 180; i++) {
    st.props.push({ kind: 'xp', x: -3000 - i * 10, y: 0, value: 1, tier: 1, phase: 0 });
  }
  for (let i = 0; i < 80; i++) {
    st.props.push({ kind: 'coin', x: -3000 - i * 10, y: 50, value: 1, phase: 0 });
  }
  sb.Math.random = () => 0.1; // 觸發掉幣 (< 0.28) 但不掉寶箱 (>= 0.0018)
  const nearEnemy = eng.spawnEnemy('ant', false, { x: st.player.x + 250, y: st.player.y });
  nearEnemy.hp = 1;
  st.projectiles.push({
    kind: 'note', weaponId: 'note_shot', x: nearEnemy.x, y: nearEnemy.y, vx: 0, vy: 0,
    ang: 0, r: 16, dmg: 999, pierce: 5, life: 1, color: '#fff', hitIds: new Set(),
  });
  eng.step(1 / 60);
  const nearXp = st.props.find((pr) => pr.kind === 'xp' && Math.abs(pr.x - nearEnemy.x) < 30);
  const nearCoin = st.props.find((pr) => pr.kind === 'coin' && Math.abs(pr.x - nearEnemy.x) < 30);
  assert.ok(nearXp && nearXp.value >= 2, '達經驗寶石上限時，擊殺眼前怪物仍應於現場掉落（合併遠處舊寶石）');
  assert.ok(nearCoin && nearCoin.value >= 2, '達金幣上限時，擊殺眼前怪物仍應於現場掉落（合併遠處舊金幣）');
});

const failed = results.filter((r) => !r.ok);
console.log(`\n結果：${results.length - failed.length}/${results.length} 通過`);
if (failed.length > 0) process.exit(1);
