import assert from 'node:assert/strict';
import { createAppServer, validateAccount, formatDisplayName } from '../server/index.js';

async function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve(server.address().port);
    });
  });
}

function extractCookie(setCookieHeader, name) {
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [setCookieHeader] : [];
  for (const item of list) {
    const first = item.split(';')[0];
    if (first.startsWith(`${name}=`)) return first;
  }
  return '';
}

async function runTests() {
  // 1. 帳號格式驗證
  assert.equal(validateAccount('50101'), '50101');
  assert.equal(validateAccount('10101'), '10101');
  assert.equal(validateAccount('61230'), '61230');
  assert.equal(validateAccount('90305'), '90305');
  assert.equal(validateAccount('chiu'), 'chiu');
  assert.equal(validateAccount('YIHANG'), 'yihang');
  assert.equal(formatDisplayName('50101'), '五年 1 班 1 號');
  assert.equal(formatDisplayName('61230'), '六年 12 班 30 號');
  assert.equal(formatDisplayName('chiu'), '管理員 chiu');
  assert.equal(formatDisplayName('yihang'), '管理員 yihang');
  for (const bad of ['', '5010', '501011', '00101', '50001', '50100', 'abcde']) {
    assert.equal(validateAccount(bad), null, `應拒絕非法帳號: ${bad}`);
  }
  console.log('✅ 班級座號帳號格式驗證與名稱轉換通過');

  // 2. 後端登入、密碼檢查、多帳號存檔隔離
  const app = createAppServer({ port: 0, dbPath: ':memory:' });
  const port = await listen(app.server);
  const baseUrl = `http://127.0.0.1:${port}`;

  async function login(account, password) {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account, password }),
    });
    const data = await res.json();
    const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : res.headers.get('set-cookie');
    return { status: res.status, data, cookie: extractCookie(setCookie, 'mcs_sid') };
  }

  try {
    // 非法帳號
    const badAcc = await login('50001', '0000');
    assert.equal(badAcc.status, 400);
    assert.equal(badAcc.data.ok, false);

    // 錯誤密碼
    const badPw = await login('50101', '1234');
    assert.equal(badPw.status, 401);
    assert.equal(badPw.data.ok, false);
    console.log('✅ 非法帳號 (400) 與錯誤密碼 (401) 檢查通過');

    // 未登入存取存檔必須 401
    const unauthSave = await fetch(`${baseUrl}/api/save`);
    assert.equal(unauthSave.status, 401);
    console.log('✅ 未登入存取 /api/save 回傳 401');

    // 學生 50101 登入並存檔
    const loginA = await login('50101', '0000');
    assert.equal(loginA.status, 200);
    assert.equal(loginA.data.user.account, '50101');
    assert.equal(loginA.data.user.displayName, '五年 1 班 1 號');
    assert.ok(loginA.cookie, '應核發 mcs_sid HttpOnly cookie');

    const saveA = { coins: 777, bestKills: 420, selectedInsect: 'kingcricket' };
    const putA = await fetch(`${baseUrl}/api/save`, {
      method: 'PUT',
      headers: { Cookie: loginA.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ save: saveA }),
    });
    assert.equal(putA.status, 200);
    const getA = await (await fetch(`${baseUrl}/api/save`, { headers: { Cookie: loginA.cookie } })).json();
    assert.deepEqual(getA.save, saveA);
    console.log('✅ 50101 登入與個別存檔讀寫通過');

    // 登出後舊 Cookie 失效
    await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST', headers: { Cookie: loginA.cookie } });
    const afterLogout = await fetch(`${baseUrl}/api/save`, { headers: { Cookie: loginA.cookie } });
    assert.equal(afterLogout.status, 401);
    console.log('✅ 登出後舊 Session 立即失效');

    // 學生 50102 登入確認隔離
    const loginB = await login('50102', '0000');
    assert.equal(loginB.status, 200);
    assert.equal(loginB.data.user.displayName, '五年 1 班 2 號');
    const getBInit = await (await fetch(`${baseUrl}/api/save`, { headers: { Cookie: loginB.cookie } })).json();
    assert.equal(getBInit.save, null, '50102 不應讀到 50101 的存檔');

    const saveB = { coins: 120, bestKills: 15, selectedInsect: 'bellcricket' };
    await fetch(`${baseUrl}/api/save`, {
      method: 'PUT',
      headers: { Cookie: loginB.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ save: saveB }),
    });

    // 50101 重新登入仍還原原進度
    const loginA2 = await login('50101', '0000');
    const getA2 = await (await fetch(`${baseUrl}/api/save`, { headers: { Cookie: loginA2.cookie } })).json();
    assert.deepEqual(getA2.save, saveA, '50101 重新登入必須還原專屬存檔');
    console.log('✅ 多帳號存檔完全隔離且重新登入可完整還原');

    // 靜態檔白名單
    const srvRes = await fetch(`${baseUrl}/server/db.js`);
    assert.equal(srvRes.status, 404);
    console.log('✅ 靜態檔白名單已阻擋 server/ 存取');

    // 排行榜 API（本日／本週最多傷害與單次最長遊玩時間，含角色與裝備快照）
    await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { Cookie: loginA2.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        insectId: 'cicada',
        bossDamage: 32000,
        playTime: 650,
        gear: [{ slot: 'weapon', rarity: 'UR', level: 7 }],
      }),
    });
    const loginB2 = await login('50102', '0000');
    await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { Cookie: loginB2.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ insectId: 'pinghe_gold', bossDamage: 19000, playTime: 720 }),
    });
    const loginC = await login('60101', '0000');
    await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { Cookie: loginC.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ insectId: 'katydid', bossDamage: 55000, playTime: 800 }),
    });
    const lbToday = await (await fetch(`${baseUrl}/api/leaderboard?period=today`)).json();
    assert.equal(lbToday.ok, true);
    assert.equal(lbToday.topDamage[0].account, '60101');
    assert.equal(lbToday.topTime[0].account, '60101');

    const lbGrade5 = await (await fetch(`${baseUrl}/api/leaderboard?period=today&grade=5`)).json();
    assert.equal(lbGrade5.ok, true);
    assert.equal(lbGrade5.grade, '5');
    assert.equal(lbGrade5.topDamage.length, 2);
    assert.equal(lbGrade5.topDamage[0].account, '50101');
    assert.equal(lbGrade5.topDamage[0].bossDamage, 32000);
    assert.deepEqual(lbGrade5.topDamage[0].gear, [{ slot: 'weapon', rarity: 'UR', level: 7 }]);
    assert.equal(lbGrade5.topTime[0].account, '50102');
    assert.equal(lbGrade5.topTime[0].playTime, 720);

    const lbGrade6 = await (await fetch(`${baseUrl}/api/leaderboard?period=today&grade=6`)).json();
    assert.equal(lbGrade6.grade, '6');
    assert.equal(lbGrade6.topDamage.length, 1);
    assert.equal(lbGrade6.topDamage[0].account, '60101');

    const lbWeek = await (await fetch(`${baseUrl}/api/leaderboard?period=week`)).json();
    assert.equal(lbWeek.topDamage.length, 3);
    assert.ok(lbWeek.nextResetMs > Date.now());
    const lbMonth = await (await fetch(`${baseUrl}/api/leaderboard?period=month`)).json();
    assert.equal(lbMonth.ok, true);
    assert.equal(lbMonth.period, 'month');
    assert.equal(lbMonth.topDamage.length, 3);
    assert.ok(lbMonth.nextMonthResetMs > Date.now());
    console.log('✅ 後端 /api/leaderboard 本日／本週／本月／分年級排行與重置時間驗證通過');

    // 管理員帳號 chiu / yihang 登入、複製 70199 / 90909 存檔與排除排行榜驗證
    const login70199 = await login('70199', '0000');
    const save70199 = { coins: 9999, bestKills: 888, selectedInsect: 'pinghe_gold' };
    await fetch(`${baseUrl}/api/save`, {
      method: 'PUT',
      headers: { Cookie: login70199.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ save: save70199 }),
    });
    const login90909 = await login('90909', '0000');
    const save90909 = { coins: 8888, bestKills: 777, selectedInsect: 'kingcricket' };
    await fetch(`${baseUrl}/api/save`, {
      method: 'PUT',
      headers: { Cookie: login90909.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ save: save90909 }),
    });

    const copyChiu = app.db.copyAccountSave('70199', 'chiu', '管理員 chiu');
    const copyYihang = app.db.copyAccountSave('90909', 'yihang', '管理員 yihang');
    assert.equal(copyChiu.ok, true);
    assert.equal(copyYihang.ok, true);

    const loginChiu = await login('chiu', '0000');
    assert.equal(loginChiu.status, 200);
    assert.equal(loginChiu.data.user.account, 'chiu');
    assert.equal(loginChiu.data.user.displayName, '管理員 chiu');
    const chiuSaveRes = await (await fetch(`${baseUrl}/api/save`, { headers: { Cookie: loginChiu.cookie } })).json();
    assert.deepEqual(chiuSaveRes.save, save70199);

    const loginYihang = await login('yihang', '0000');
    assert.equal(loginYihang.status, 200);
    assert.equal(loginYihang.data.user.account, 'yihang');
    assert.equal(loginYihang.data.user.displayName, '管理員 yihang');
    const yihangSaveRes = await (await fetch(`${baseUrl}/api/save`, { headers: { Cookie: loginYihang.cookie } })).json();
    assert.deepEqual(yihangSaveRes.save, save90909);

    // 70199、90909、chiu、yihang 皆不可出現在排行榜
    await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { Cookie: loginChiu.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ insectId: 'pinghe_gold', bossDamage: 999999, playTime: 9999 }),
    });
    await fetch(`${baseUrl}/api/leaderboard`, {
      method: 'POST',
      headers: { Cookie: login70199.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ insectId: 'cicada', bossDamage: 888888, playTime: 8888 }),
    });
    const lbAfterAdmin = await (await fetch(`${baseUrl}/api/leaderboard?period=today`)).json();
    const lbAccounts = new Set([
      ...lbAfterAdmin.topDamage.map((r) => r.account),
      ...lbAfterAdmin.topTime.map((r) => r.account),
    ]);
    for (const hidden of ['70199', '90909', 'chiu', 'yihang']) {
      assert.equal(lbAccounts.has(hidden), false, `排行榜不應顯示 ${hidden}`);
    }

    // 重置 70199 與 90909 回全新初始狀態後，應為 120 金音幣且具 forceResetAt
    const rst1 = app.db.resetAccountSave('70199', '七年 1 班 99 號');
    const rst2 = app.db.resetAccountSave('90909', '九年 9 班 9 號');
    assert.equal(rst1.ok, true);
    assert.equal(rst2.ok, true);
    const get70199After = await (await fetch(`${baseUrl}/api/save`, { headers: { Cookie: login70199.cookie } })).json();
    assert.equal(get70199After.save.coins, 120);
    assert.ok(get70199After.save.forceResetAt > 0);
    console.log('✅ 管理員帳號 chiu / yihang 登入、資料複製與排行榜排除驗證通過');
  } finally {
    await app.close();
  }
}

runTests()
  .then(() => {
    console.log('\n結果：班級座號登入與個別帳號存檔測試全部通過！');
  })
  .catch((err) => {
    console.error('❌ 測試失敗：', err);
    process.exit(1);
  });
