// 12/15 地形甲（TERRAIN_MODE 'open'）、走法看燈號（MANUAL_TRIGGER 'light'）、追殺脫身四點（HUNT_MODE 'mgs'）的規則測試。
// 規則預設照舊（'zones'、'circle'、'old'），整關由頁面打開；這裡逐項開來測。
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('./risset.js');
const { makeBot, forBotLevel } = require('./bot.js');
const LV = () => R.resolveLevel(require('./level-troy-final.js'));
const NEW = { TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs' };
function mk(T, zone = 3) { const g = R.createLevel({ level: LV(), startZone: zone, T }); g.step(0, {}); return g; }
function run(g, t0, secs, inp) { let t = t0; const n = Math.round(secs * 60); for (let i = 0; i < n; i++) { t += 1 / 60; g.step(t, typeof inp === 'function' ? inp(t) : inp); } return t; }
const names = (g) => g.drain().filter((e) => e.type === 'sfx').map((e) => e.a);
const down = (g, zone) => { for (const q of g.guards) if (q.zone === zone) { q.state = 'down'; q.active = false; } };

test('地形甲：缺口不擺人、可以走回上一區，存檔點不倒退', () => {
  const g = mk({ TERRAIN_MODE: 'open' }, 2); down(g, 2); down(g, 3);
  g.player.x = 14; g.player.z = 3.75;
  let t = run(g, 0, 3, { mx: 1, mz: 0 });
  assert.strictEqual(g.zone, 3); assert.strictEqual(g.checkpoint, 3);
  assert.ok(g.player.x > 19 && g.player.x < 24, '一路走過去，沒有被擺到起點：x ' + g.player.x);
  run(g, t, 3, { mx: -1, mz: 0 });
  assert.strictEqual(g.zone, 2, '走回木馬下'); assert.strictEqual(g.checkpoint, 3, '存檔點不倒退');
});

test('地形甲關著（zones）：照舊碰到缺口就擺到下一區起點', () => {
  const g = mk({}, 2); down(g, 2);
  g.player.x = 14; g.player.z = 3.75;
  run(g, 0, 1.2, { mx: 1, mz: 0 });
  assert.strictEqual(g.zone, 3);
  const s = g.level.zones[3].start;
  assert.ok(Math.abs(g.player.x - s.x) < 1.5, '擺到起點附近');
});

test('地形甲：被追時缺口不上鎖，追兵跨區追過來', () => {
  const g = mk({ TERRAIN_MODE: 'open' }, 3);
  g.player.x = 31; g.player.z = 23.75;
  g.forceHunt('g3b');
  const q = g.guards.find((o) => o.id === 'g3b'); q.x = 27; q.z = 23.75;
  run(g, 0, 4, { mx: 1, mz: 0 });
  assert.strictEqual(g.zone, 4, '跑進慶宴的街');
  assert.strictEqual(g.checkpoint, 3, '被追時存檔點不往前');
  assert.ok(q.active && q.state === 'hunted' && q.x > 35, '追兵穿過缺口：x ' + q.x.toFixed(1));
});

test('地形甲：神殿台階能走、鏡頭抬高；關著時照舊撞牆', () => {
  for (const [T, ok] of [[{ TERRAIN_MODE: 'open' }, true], [{}, false]]) {
    const g = mk(T, 3); down(g, 3);
    g.player.x = 22; g.player.z = 5;
    run(g, 0, 1, { mx: 1, mz: 0 });
    if (ok) { assert.ok(g.player.x > 23.2, '走上台階 x ' + g.player.x); assert.ok(g.player.floorY > 0.2); }
    else assert.ok(g.player.x < 22.8, '撞到台階邊 x ' + g.player.x);
  }
});

test('地形甲：高牆擋視線——隔壁區查看中的衛兵看不到牆後的你', () => {
  const g = mk({ TERRAIN_MODE: 'open', HUNT_MODE: 'mgs' }, 4);
  // g4a 在 (38, 6) 往東巡，玩家放在廣場東牆另一側（區 3）、他的正前方延長線上
  const q = g.guards.find((o) => o.id === 'g4a'); q.x = 37; q.z = 10; q.yaw = Math.PI / 2;   // 面朝西（forward = (-1, 0)）
  g.player.x = 32; g.player.z = 10;
  g.zone = 3;
  q.state = 'hunted'; q.active = true; q.lastKnown = { x: 37, z: 10 }; g.hunted = true;
  run(g, 0, 0.5, {});
  assert.ok(!q.lastKnown || q.lastKnown.x > 35, '隔著牆沒更新你的位置');
});

test('走法看燈號：燈亮自己踩，燈熄等到第 2 下低鼓才切回', () => {
  const g = mk({ STEP_MODE: 'manual', MANUAL_TRIGGER: 'light' }, 3);
  const q = g.guards.find((o) => o.id === 'g3b');
  g.player.x = 19; g.player.z = 28;
  q.state = 'checking'; q.check = { target: { x: q.x, z: q.z }, walkTo: { x: q.x, z: q.z }, home: { x: q.x, z: q.z }, phase: 'listen', from: 0, until: 0.5, baseYaw: q.yaw, stuckT: 0, susp: 0.3 };
  let t = run(g, 0, 0.2, {});
  assert.ok(g.manual.on && g.manual.why === 'light');
  t = run(g, t, 2, {});   // 聽完、走回家（原地）→ 巡邏
  assert.strictEqual(q.state, 'patrol');
  assert.ok(g.manual.on, '燈熄了還沒切回');
  const off = g.manual.offAt;
  assert.ok(off - t > 0 && off - t <= 2 * g.T.BASS_PERIOD + 1e-6);
  run(g, t, off - t + 0.1, {});
  assert.ok(!g.manual.on, '第 2 下低鼓後切回自動走');
});

test('走法看燈號：衛兵背後 3.2 公尺內強制自己踩', () => {
  const g = mk({ STEP_MODE: 'manual', MANUAL_TRIGGER: 'light' }, 5);
  const q = g.guards.find((o) => o.id === 'g5a');   // 背對巷口站崗，面朝東
  g.player.x = q.x - 2.5; g.player.z = q.z;
  run(g, 0, 0.1, {});
  assert.ok(g.manual.on && g.manual.why === 'backstab');
});

test('補救拍：下一下低鼓踩準就壓下騷動；沒踩照常追殺；一次重來只給一次', () => {
  const g = mk({ HUNT_MODE: 'mgs' }, 3);
  g.player.x = 20; g.player.z = 20;
  g.forceHunt('g3a');
  assert.ok(g.reflex && g.hunted);
  assert.ok(names(g).includes('reflex_open'));
  const at = g.reflex.at;
  let t = run(g, 0, at - 0.05, {});
  g.step(at, { mx: 1, mz: 0, moveAt: at + 0.05 });
  assert.ok(!g.hunted && !g.reflex, '踩準：不追');
  assert.ok(names(g).includes('reflex_ok'));
  t = at;
  g.forceHunt('g3a');
  assert.ok(g.hunted && !g.reflex, '第二次沒有補救拍');
  const g2 = mk({ HUNT_MODE: 'mgs' }, 3); g2.player.x = 20; g2.player.z = 20; g2.forceHunt('g3a');
  run(g2, 0, g2.reflex.at + 0.3, {});
  assert.ok(g2.hunted && !g2.reflex);
  const n2 = names(g2); assert.ok(n2.includes('reflex_miss') && n2.includes('hunt'));
});

test('補救拍：太早或太晚按不算', () => {
  const g = mk({ HUNT_MODE: 'mgs' }, 3); g.player.x = 20; g.player.z = 20; g.forceHunt('g3a');
  const at = g.reflex.at;
  run(g, 0, at - 0.4, {});
  g.step(at - 0.3, { mx: 1, mz: 0, moveAt: at - 0.3 });
  assert.ok(g.hunted && !g.reflex, '早 0.3 秒：失敗');
});

test('追最後位置：追殺中不在影子、但追兵看不到也聽不到時，不更新位置（舊版會）', () => {
  for (const [mode, upd] of [['mgs', false], ['old', true]]) {
    const g = mk({ HUNT_MODE: mode, REFLEX_MAX: 0 }, 3);
    g.player.x = 20; g.player.z = 28;
    g.forceHunt('g3a');
    const q = g.guards.find((o) => o.id === 'g3a');
    q.x = 32; q.z = 12; q.yaw = 0;   // 面朝北（forward = (0, -1)），玩家在他南方 19 公尺
    q.lastKnown = { x: 30, z: 12 };
    g.player.x = 26; g.player.z = 26;   // 不在任何影子裡
    run(g, 0, 1.2, {});   // 跨過一段掩護窗以外的時間（掩護窗裡感知整段跳過）
    const moved = q.lastKnown && Math.hypot(q.lastKnown.x - 26, q.lastKnown.z - 26) < 0.5;
    assert.strictEqual(!!moved, upd, mode);
  }
});

test('警報倒數：跟丟後 3 圈轉搜索、再 3 圈回平常', () => {
  const g = mk({ HUNT_MODE: 'mgs', REFLEX_MAX: 0 }, 3);
  g.player.x = 20; g.player.z = 20; g.forceHunt('g3a');
  g.player.x = 33; g.player.z = 26;   // 廣場東南角的影子
  const i0 = g.cycle.index; let t = 0, sawSearch = false;
  while (g.hunted && t < 120) { t = run(g, t, 0.1, {}); if (g.huntPhase === 'search') sawSearch = true; if (g.phase !== 'play') break; }
  assert.strictEqual(g.phase, 'play'); assert.ok(!g.hunted); assert.ok(sawSearch);
  const n = g.cycle.index - i0;
  assert.ok(n >= 6 && n <= 7, '撐了 ' + n + ' 圈');
});

test('方向提示：hintSignals().alertDirs 給燈亮衛兵的相對方向（右正左負）', () => {
  const g = mk({ HUNT_MODE: 'mgs', REFLEX_MAX: 0 }, 3);
  g.player.x = 25; g.player.z = 20; g.player.yaw = 0;   // 面朝北（forward = (0, -1)），右方 = +x
  const q = g.guards.find((o) => o.id === 'g3b'); q.x = 30; q.z = 20; q.state = 'hunted';
  const d = R.hintSignals(g).alertDirs.find((a) => a.id === 'g3b');
  assert.ok(d && Math.abs(d.ang - Math.PI / 2) < 0.01 && d.level === 2);
});

// 12/23 擋路衛兵（使用者選乙：第 3、4、6 區各一名衛兵改到必經的路上）：這位舊程式玩家不太會避視線，40 局從 38 降到 32，
//   多的失敗都在第 3 區被 g3b 看見；門檻跟著從 34 降到 30。會避人的左右腳程式玩家各區仍在 94% 以上（docs/design/2026-12-23-踩拍直衝.md）。
test('程式玩家：新規則三件全開，完美 40 局至少過 30 局', () => {
  const level = LV(), bo = forBotLevel(level);
  let wins = 0;
  for (let s = 1; s <= 40; s++) {
    const g = R.createLevel({ t0: (s * 1.37) % 10, seed: s, level, T: Object.assign({ COVER_MODE: true }, NEW) });
    const bot = makeBot(Object.assign({ cover: true }, bo));
    let t = 2; g.step(t, {}); g.step(t, { start: true });
    while (g.phase === 'play' && t < 400) { t += 1 / 60; g.step(t, bot(g)); g.drain(); }
    if (g.phase === 'win') wins++;
  }
  assert.ok(wins >= 30, '過了 ' + wins + ' 局');
});

test('小衝只在被追時（HOP_HUNT_ONLY）：沒被追點空白鍵不衝；被追時踩在低鼓上點一下滑出去', () => {
  for (const hunted of [false, true]) {
    const g = mk({ HOP_MODE: true, HOP_HUNT_ONLY: true, HUNT_MODE: 'mgs', REFLEX_MAX: 0, MOVES_MODE: true }, 3);
    g.player.x = 20; g.player.z = 21; g.player.yaw = -Math.PI / 2;
    if (hunted) g.forceHunt('g3b');
    const b = g.bass.anchor, P = g.T.BASS_PERIOD;
    let beat = b; while (beat < 2) beat += P;
    let t = run(g, 0, beat - 0.02, { mx: 1, mz: 0 });
    g.drain();
    const x0 = g.player.x;
    g.step(beat, { mx: 1, mz: 0, beatTap: true, beatTapAt: beat });
    t = run(g, beat, 0.1, { mx: 1, mz: 0, beatUp: true });
    const hops = g.drain().filter((e) => e.a === 'hop');
    if (hunted) { assert.strictEqual(hops.length, 1, '被追時有小衝'); assert.ok(hops[0].ok && hops[0].to); }
    else assert.strictEqual(hops.length, 0, '沒被追不衝');
  }
});

test('地形甲：倒塌的屋子瓦礫能走、越往西北越高；殘牆照樣擋；關著時整塊擋', () => {
  for (const [T, ok] of [[{ TERRAIN_MODE: 'open' }, true], [{}, false]]) {
    const g = mk(T, 6); down(g, 6);
    g.player.x = 75; g.player.z = 12.4;
    let t = run(g, 0, 2.5, { mx: -1, mz: 0 });
    if (!ok) { assert.ok(g.player.x > 73.5, '舊地形撞到屋子東牆 x ' + g.player.x); continue; }
    assert.ok(g.player.x < 72.4, '從東邊走上瓦礫 x ' + g.player.x);
    assert.ok(g.player.floorY >= 0.6 - 1e-9, '第二層 floorY ' + g.player.floorY);
    t = run(g, t, 2.5, { mx: -0.7, mz: -0.7 });
    assert.ok(Math.abs(g.player.floorY - 0.9) < 1e-9, '西北角最高 0.9 公尺');
    assert.ok(g.player.x > 68.6 - 1e-6 && g.player.z > 9.6 - 1e-6, '被西、北殘牆擋住 ' + g.player.x.toFixed(2) + ',' + g.player.z.toFixed(2));
  }
});

// 12/18 手感提案「踩拍最安靜、亂按最吵」：燈亮自己踩時，比 0.27 秒更密的亂按會變慢（步長減半）又變吵（6 公尺內都聽得到）。
function mashRun(mash, hz) {
  const g = mk({ STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', MANUAL_MASH: mash }, 3);
  const q = g.guards.find((o) => o.id === 'g3b');
  g.player.x = 19; g.player.z = 28;
  q.state = 'checking'; q.check = { target: { x: q.x, z: q.z }, walkTo: { x: q.x, z: q.z }, home: { x: q.x, z: q.z }, phase: 'listen', from: 0, until: 99, baseYaw: q.yaw, stuckT: 0, susp: 0 };
  let t = run(g, 0, 0.2, {});
  const x0 = g.player.x, z0 = g.player.z, ev = [];
  const per = 1 / hz;
  for (let i = 0; i < 120; i++) { t += 1 / 60; g.step(t, { mx: 0, mz: (t % per) / per < 0.5 ? -1 : 0 }); ev.push(...g.drain()); }
  return { g, d: Math.hypot(g.player.x - x0, g.player.z - z0), mashEv: ev.filter((e) => e.mash).length };
}

test('亂按：規則預設關，開了以後連按 4 下／秒變慢、慢踩不受影響', () => {
  assert.strictEqual(R.T.MANUAL_MASH, false, '規則預設照舊，整關由頁面打開');
  const off4 = mashRun(false, 4), on4 = mashRun(true, 4), off2 = mashRun(false, 2), on2 = mashRun(true, 2);
  assert.ok(on4.g.manual.on && off4.g.manual.on);
  assert.ok(on4.d < off4.d * 0.75, `亂按要變慢：${on4.d.toFixed(2)} vs ${off4.d.toFixed(2)}`);
  assert.ok(on4.d <= 2.6 * 2, '亂按 2 秒不超過 5.2 公尺');
  assert.ok(Math.abs(on2.d - off2.d) < 1e-6, '一拍一下的慢踩完全不變');
  assert.ok(on4.mashEv > 0 && off4.mashEv === 0 && on2.mashEv === 0, '只有亂按的腳步帶 mash 記號（給聲音放大）');
});
