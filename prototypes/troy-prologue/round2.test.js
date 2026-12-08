// 第二輪修正（2026-12-06，FIX-REPORT-1206.md「第二輪」段）的回歸測試：
//   關卡資料檢查（validateLevel）、起步合拍判定套用校準偏差與方向鍵按下時間（moveAt，上一輪第 16 項）、
//   CSV 防公式注入、存檔滿了丟局計數（droppedRuns，上一輪第 18 項）、定期存檔只序列化目前這一局（上一輪第 17 項）、
//   拍帶顏色快取與 stop() 移除監聽。
// 執行：node --test prototypes/troy-prologue/round2.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./risset.js');
const Telemetry = require('../telemetry.js');

const K = R.T;
const DT = 1 / 60;
const OLD = { COVER_MODE: false, MOVES_MODE: false };
const lvl = (o = {}) => R.createLevel(Object.assign({}, o, { T: Object.assign({ DYNAMIC: false }, OLD, o.T || {}) }));
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---------------- 關卡資料檢查 ----------------
test('第二輪 validateLevel：預設關卡與三張地圖都通過', () => {
  assert.doesNotThrow(() => R.validateLevel(R.buildLevel()));
  for (const f of ['./level-troy.js', './level-troy-final.js', './level-troy-demo.js']) {
    assert.doesNotThrow(() => R.validateLevel(R.resolveLevel(require(f))), f);
  }
});

test('第二輪 validateLevel：衛兵 route 空陣列 → 看得懂的錯誤', () => {
  const lv = clone(R.buildLevel()); lv.guards[0].route = [];
  assert.throws(() => R.validateLevel(lv), /關卡資料錯誤：.*route 至少要一點/);
  assert.throws(() => R.createLevel({ level: lv }), /關卡資料錯誤/, 'createLevel 也擋下，不在 makeGuard 深處拋 undefined');
});

test('第二輪 validateLevel：暗門出口的區沒有 belly → 錯誤', () => {
  const lv = clone(R.buildLevel());
  const i = lv.zones.findIndex((z) => z.exit && z.exit.kind === 'trapdoor');
  assert.ok(i >= 0, '預設關卡有暗門出口');
  delete lv.zones[i].belly;
  assert.throws(() => R.validateLevel(lv), new RegExp('第 ' + i + ' 區是暗門出口，但沒有 belly'));
});

test('第二輪 validateLevel：缺 shadows／walls／zones／guards → 錯誤（12/08 #11：guards 不再可省略，省略時 createLevel 會崩潰）', () => {
  for (const k of ['shadows', 'walls', 'zones', 'guards']) {
    const lv = clone(R.buildLevel()); delete lv[k];
    assert.throws(() => R.validateLevel(lv), new RegExp(k + ' 要是陣列'), k);
  }
  const lv = clone(R.buildLevel()); lv.guards = [];
  assert.doesNotThrow(() => R.validateLevel(lv), '沒有衛兵寫 [] 可以');
  assert.throws(() => R.validateLevel(null), /不是物件/);
});

test('第二輪 validateLevel：區缺 start（或 x／z 不是數字）→ 指出第幾區', () => {
  const lv = clone(R.buildLevel()); delete lv.zones[2].start;
  assert.throws(() => R.validateLevel(lv), /關卡資料錯誤：.*第 2 區缺 start/);
  const lv2 = clone(R.buildLevel()); lv2.zones[1].start = { x: 5 };
  assert.throws(() => R.validateLevel(lv2), /第 1 區的 start 要有數字 x、z/);
});

test('第二輪 validateLevel：exit.to 指向不存在的區 → 錯誤；最後一區 gate 的 to=null 可以', () => {
  for (const bad of [99, -1, null, undefined]) {
    const lv = clone(R.buildLevel());
    const i = lv.zones.findIndex((z) => z.exit && z.exit.kind === 'rect');
    if (bad === undefined) delete lv.zones[i].exit.to; else lv.zones[i].exit.to = bad;
    assert.throws(() => R.validateLevel(lv), new RegExp('第 ' + i + ' 區的出口 to 指向不存在的區'), String(bad));
  }
  const lv = clone(R.buildLevel());
  const i = lv.zones.findIndex((z) => z.exit && z.exit.kind === 'trapdoor');
  lv.zones[i].exit.to = 50;
  assert.throws(() => R.validateLevel(lv), new RegExp('第 ' + i + ' 區的出口 to 指向不存在的區'));
  assert.doesNotThrow(() => R.validateLevel(clone(R.buildLevel())), 'gate 出口 to=null 照舊通過');
});

test('第二輪 validateLevel：矩形出口缺 exit.rect → 錯誤', () => {
  const lv = clone(R.buildLevel());
  const i = lv.zones.findIndex((z) => z.exit && z.exit.kind === 'rect');
  delete lv.zones[i].exit.rect;
  assert.throws(() => R.validateLevel(lv), new RegExp('關卡資料錯誤：.*第 ' + i + ' 區是矩形出口，但沒有 exit.rect'));
});

test('第二輪 validateLevel：城門區沒有 gate.latch → 錯誤', () => {
  const lv = clone(R.buildLevel()); delete lv.gate.latch;
  assert.throws(() => R.validateLevel(lv), /關卡資料錯誤：.*城門區.*gate\.latch/);
  const lv2 = clone(R.buildLevel()); delete lv2.gate;
  assert.throws(() => R.validateLevel(lv2), /關卡資料錯誤：.*城門區.*gate\.latch/);
  const lv3 = clone(R.buildLevel()); lv3.gate.latch = { x: 1 };
  assert.throws(() => R.validateLevel(lv3), /gate\.latch/);
});

// ---------------- 起步合拍判定：校準偏差、方向鍵按下時間 ----------------
/** 找一個「可聽拍 b」與「b 之後 d 秒（離拍）」的時間點。 */
function offBeatAfter(h, d) {
  const G0 = { T: h.T, cycle: { anchor: { t: 0, p: 0, T: 10, index: 0, start: 0 } }, hunted: false, panic: { active: false }, bass: { anchor: 0, period: 2.4 } };
  const loud = R.beatsBetween(2, 8, G0, { minGain: h.T.MASK_GAIN });
  for (const b of loud) {
    const t0 = b.t + d;
    if (R.stepMasked(b.t, G0) && !R.stepMasked(t0, G0)) return { beat: b.t, t0 };
  }
  return null;
}
function startStep(o) {
  const h = lvl({ startZone: 2 });
  for (const q of h.guards) { q.state = 'down'; q.active = false; }
  h.player.x = 14; h.player.z = 22;
  if (o.offsetMs) h.inputOffsetMs = o.offsetMs;
  const p = offBeatAfter(h, 0.12);
  assert.ok(p, '找得到拍後 0.12 秒的離拍時間點');
  h.step(p.t0 - DT, {}); h.drain();
  const inp = { mx: 1 }; if (o.moveAt === 'beat') inp.moveAt = p.beat; else if (o.moveAt === 't0') inp.moveAt = p.t0;
  h.step(p.t0, inp);
  const ev = h.drain().filter((e) => /^step_/.test(e.a));
  assert.equal(ev.length, 1, '起步那一幀落一步');
  return ev[0].a;
}

test('第二輪 起步判定：沒給 moveAt、偏差 0 → 照幀時間判（離拍出聲，和改前相同）', () => {
  assert.ok(K.STEP_WIN < 0.12, 'STEP_WIN 小於 0.12 秒，測試的離拍點才成立');
  assert.equal(startStep({}), 'step_loud');
});

test('第二輪 起步判定：校準偏差 120 毫秒 → 方向鍵按下時間往前扣，拍後 0.12 秒按也算合拍', () => {
  assert.equal(startStep({ offsetMs: 120, moveAt: 't0' }), 'step_masked');
});

test('Fable 審查後 起步判定：沒給 moveAt 時幀時間不扣校準偏差（和 actT 同一慣例）', () => {
  assert.equal(startStep({ offsetMs: 120 }), 'step_loud');
});

test('第二輪 起步判定：方向鍵在拍上按下（moveAt），晚一幀才輪到規則 → 仍算合拍', () => {
  assert.equal(startStep({ moveAt: 'beat' }), 'step_masked');
});

// ---------------- 試玩數據：CSV 防公式注入 ----------------
function fakeStorage(quota) {
  const m = new Map(); let sets = 0;
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { sets++; if (quota && String(v).length > quota) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; } m.set(k, String(v)); },
    removeItem: (k) => m.delete(k),
    get sets() { return sets; }, _m: m
  };
}

test('第二輪 CSV：文字欄開頭 = + - @ 前面加單引號；數字（含負數）照原樣', () => {
  const run = { runId: 'r1', proto: 'troy-prologue', version: 'v', device: '=cmd',
    events: [{ name: '+SUM(A1)', t: -0.5, gt: 0, ci: 0, p: 0, z: 1, data: null }, { name: '@x', t: 1, gt: 1, ci: 0, p: 0, z: 1, data: null }],
    inputs: [{ key: '-2+3', down: true, t: 2, gt: 2, ci: 0, p: 0, z: 1, actAt: -1.25, state: 'normal', off: null }],
    survey: null, result: { outcome: 'win', gt: 3 }, zones: [],
    summary: { elapsed: 3, outcome: 'win', fails: 0, activeRatio: 0, blind: { rate: 0 }, calm: { rate: 0 } }, stats: { time: { total: 0, active: 0, byState: {} }, dtHist: {}, dropped: 0 } };
  const lines = Telemetry.toCSV([run]).trim().split('\n');
  const body = lines.slice(1).join('\n');
  assert.ok(body.includes(",'=cmd,"), '裝置欄被跳脫');
  assert.ok(body.includes("'+SUM(A1)"), '事件名被跳脫');
  assert.ok(body.includes("'@x"));
  assert.ok(body.includes("'-2+3"), '按鍵欄被跳脫');
  assert.ok(body.includes(',-0.5,'), '負數的 t 不加引號');
  assert.ok(body.includes(',-1.25,'), '負數的 actAt 不加引號');
  assert.ok(!/(^|,)=/m.test(body), '沒有任何欄位以 = 開頭');
});

// ---------------- 試玩數據：存檔滿了丟局計數、定期存檔 ----------------
test('第二輪 存檔：空間不夠時丟最舊的局並累計 droppedRuns()', () => {
  let now = Date.UTC(2026, 11, 6);
  const playRuns = (T, n) => {
    for (let i = 0; i < n; i++) {
      T.start({ proto: 'troy-prologue', runId: 'run' + i, clock: () => ({ t: 10 + i, ci: 0, p: 0, z: 1 }) });
      for (let k = 0; k < 3; k++) T.event('note', { k });
      T.endRun({ outcome: 'win' });
      now += 1000;
    }
  };
  // 先量一局結束後的大小，空間設成放得下約 2.5 局
  const probe = fakeStorage(); const T0 = Telemetry.create({ storage: probe, wall: () => now }); playRuns(T0, 1);
  const one = probe.getItem(T0.STORE_KEY).length;
  assert.equal(T0.droppedRuns(), 0, '空間夠時不丟局');
  const st = fakeStorage(Math.round(one * 2.5));
  const T = Telemetry.create({ storage: st, wall: () => now });
  const warn = console.warn; console.warn = () => {};
  try { playRuns(T, 6); } finally { console.warn = warn; }
  const kept = JSON.parse(st.getItem(T.STORE_KEY) || '[]');
  assert.ok(T.droppedRuns() > 0, '有局被丟掉時計數大於 0');
  assert.equal(kept.length + T.droppedRuns(), 6, '留下的局數＋丟掉的局數＝總局數');
  assert.equal(kept[kept.length - 1].runId, 'run5', '最新一局一定留著');
});

test('第二輪 存檔：遊玩中定期存檔只序列化目前這一局，結果和完整存檔相同', () => {
  const st = fakeStorage();
  let now = Date.UTC(2026, 11, 6);
  const T = Telemetry.create({ storage: st, wall: () => now });
  T.start({ proto: 'troy-prologue', runId: 'old', clock: () => ({ t: 1, ci: 0, p: 0, z: 1 }) }); T.endRun({ outcome: 'fail' });
  T.start({ proto: 'troy-prologue', runId: 'cur', clock: () => ({ t: 2, ci: 0, p: 0, z: 1 }) });
  const realParse = JSON.parse; let parses = 0;
  JSON.parse = function (s) { if (s === st.getItem(T.STORE_KEY)) parses++; return realParse.apply(JSON, arguments); };
  try {
    for (let i = 0; i < 4; i++) { now += 6000; T.event('tick', { i }); }   // 每次都超過 SAVE_EVERY_MS
  } finally { JSON.parse = realParse; }
  assert.equal(parses, 0, '定期存檔不再把整個存檔讀出來解析');
  const saved = realParse(st.getItem(T.STORE_KEY));
  assert.deepEqual(saved.map((r) => r.runId), ['old', 'cur']);
  assert.equal(saved[1].events.filter((e) => e.name === 'tick').length, 4, '目前這一局的新事件都存進去了');
  assert.equal(saved[0].result.outcome, 'fail', '其他局原樣保留');
});

test('Fable 審查後 存檔：遊玩中存檔被別處改過，定期存檔讀回合併、不用舊快照蓋掉', () => {
  const st = fakeStorage();
  let now = Date.UTC(2026, 11, 6);
  const T = Telemetry.create({ storage: st, wall: () => now });
  T.start({ proto: 'troy-prologue', runId: 'old', clock: () => ({ t: 1, ci: 0, p: 0, z: 1 }) }); T.endRun({ outcome: 'fail' });
  T.start({ proto: 'troy-prologue', runId: 'cur', clock: () => ({ t: 2, ci: 0, p: 0, z: 1 }) });
  now += 6000; T.event('tick', { i: 0 });
  // 另一個分頁寫進一局
  const list = JSON.parse(st.getItem(T.STORE_KEY)); list.splice(1, 0, JSON.parse(JSON.stringify(list[0]))); list[1].runId = 'other';
  st.setItem(T.STORE_KEY, JSON.stringify(list));
  now += 6000; T.event('tick', { i: 1 });
  const saved = JSON.parse(st.getItem(T.STORE_KEY));
  assert.deepEqual(saved.map((r) => r.runId).sort(), ['cur', 'old', 'other'], '別處寫進的局沒有被蓋掉');
  assert.equal(saved.find((r) => r.runId === 'cur').events.filter((e) => e.name === 'tick').length, 2);
});

test('Fable 審查後 存檔：目前這一局單獨就放不下（全部寫不進去）時，不把沒丟掉的舊局算進 droppedRuns()', () => {
  const st = fakeStorage();
  let now = Date.UTC(2026, 11, 6);
  const T = Telemetry.create({ storage: st, wall: () => now });
  T.start({ proto: 'troy-prologue', runId: 'old', clock: () => ({ t: 1, ci: 0, p: 0, z: 1 }) }); T.endRun({ outcome: 'fail' });
  const before = st.getItem(T.STORE_KEY);
  const big = fakeStorage(100);   // 容量比任何一局都小：每次寫入都失敗
  big._m.set(T.STORE_KEY, before);
  const T2 = Telemetry.create({ storage: big, wall: () => now });
  const warn = console.warn; console.warn = () => {};
  try {
    T2.start({ proto: 'troy-prologue', runId: 'cur', clock: () => ({ t: 2, ci: 0, p: 0, z: 1 }) });
    for (let i = 0; i < 3; i++) { now += 6000; T2.event('tick', { i }); }
    T2.endRun({ outcome: 'fail' });
  } finally { console.warn = warn; }
  assert.equal(big.getItem(T.STORE_KEY), before, '全部寫不進去時存檔不變');
  assert.equal(T2.droppedRuns(), 0, '舊局其實還在，不算丟掉');
});

// ---------------- 拍帶：顏色快取、stop() 移除監聽 ----------------
test('第二輪 拍帶：draw 不帶顏色時 1 秒內只讀一次 CSS 變數；stop() 移除 resize 與 matchMedia 監聽', () => {
  const listeners = { resize: 0, mq: 0 };
  let styleReads = 0;
  const mq = { matches: false, addEventListener: () => { listeners.mq++; }, removeEventListener: () => { listeners.mq--; } };
  const saved = { window: global.window, document: global.document, getComputedStyle: global.getComputedStyle };
  global.window = {
    devicePixelRatio: 1, matchMedia: () => mq,
    requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
    addEventListener: (n) => { if (n === 'resize') listeners.resize++; },
    removeEventListener: (n) => { if (n === 'resize') listeners.resize--; }
  };
  const ctx2d = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  global.document = {
    documentElement: {},
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d })
  };
  global.getComputedStyle = () => { styleReads++; return { getPropertyValue: () => '' }; };
  try {
    delete require.cache[require.resolve('../beatstrip.js')];
    require('../beatstrip.js');
    const B = global.window.OdysseyBeat;
    assert.ok(B, '拍帶模組掛上 window.OdysseyBeat');
    const frame = { now: 1, beats: [{ t: 1.2, strong: true, hit: false }] };
    for (let i = 0; i < 10; i++) B.draw(ctx2d, 0, 0, 100, 20, frame, {});
    assert.equal(styleReads, 4, '10 幀只讀一輪（4 個變數）');
    const el = { classList: { add() {} }, hasAttribute: () => true, setAttribute() {}, appendChild() {}, clientWidth: 100, clientHeight: 20, isConnected: true };
    const h1 = B.mount(el, {}), h2 = B.mount(el, {});
    assert.equal(listeners.resize, 2); assert.equal(listeners.mq, 2);
    h1.stop(); h2.stop();
    assert.equal(listeners.resize, 0, 'stop 後 resize 監聽移除');
    assert.equal(listeners.mq, 0, 'stop 後 matchMedia 監聽移除');
  } finally {
    global.window = saved.window; global.document = saved.document; global.getComputedStyle = saved.getComputedStyle;
    if (saved.window === undefined) delete global.window;
    if (saved.document === undefined) delete global.document;
    if (saved.getComputedStyle === undefined) delete global.getComputedStyle;
  }
});

// ---------------- 12/08 #11：期末地圖巡邏點壓在掩體裡；validateLevel 補檢查 ----------------
test('12/08 #11 validateLevel：缺 guards → 看得懂的錯誤，createLevel 也擋下（不在 resetGuards 拋 TypeError）', () => {
  const lv = clone(R.buildLevel()); delete lv.guards;
  assert.throws(() => R.validateLevel(lv), /關卡資料錯誤：.*guards 要是陣列/);
  assert.throws(() => R.createLevel({ level: lv }), /關卡資料錯誤/);
});

test('12/08 #11 validateLevel：只有一區 → 錯誤（玩家從第 1 區開局，makePlayer 讀 zones[1]）', () => {
  const lv = clone(R.buildLevel()); lv.zones = [lv.zones[0]]; delete lv.zones[0].exit; lv.guards = [];
  assert.throws(() => R.validateLevel(lv), /關卡資料錯誤：.*至少要兩區/);
  assert.throws(() => R.createLevel({ level: lv }), /關卡資料錯誤/);
});

test('12/08 #11 validateLevel：巡邏點壓在牆或掩體上 → 指出衛兵、第幾點、哪道牆', () => {
  const lv = clone(R.buildLevel());
  const w = lv.walls.find((o) => o.low) || lv.walls[0];
  lv.guards[0].route.push({ x: (w.x0 + w.x1) / 2, z: (w.z0 + w.z1) / 2 });
  const n = lv.guards[0].route.length;
  assert.throws(() => R.validateLevel(lv), new RegExp('衛兵 ' + lv.guards[0].id + ' 的第 ' + n + ' 個巡邏點.*「' + w.name + '」'));
  // 貼著牆邊、差不到一個身體半徑也算壓到（衛兵走不到那一點，換點條件 rest < 0.05 永遠不成立）
  const lv2 = clone(R.buildLevel());
  lv2.guards[0].route.push({ x: w.x0 - R.T.BODY_R / 2, z: (w.z0 + w.z1) / 2 });
  assert.throws(() => R.validateLevel(lv2), /巡邏點/);
});

test('12/08 #11 期末地圖：每名巡邏衛兵 60 秒內走遍所有巡邏點（g5b、g6a 以前卡在木箱、倒下的車）', () => {
  const lv = R.resolveLevel(require('./level-troy-final.js'));
  for (const d of lv.guards) {
    if (d.route.length < 2) continue;
    const g = R.createLevel({ level: lv, startZone: d.zone, T: { DYNAMIC: false } });
    const q = g.guards.find((o) => o.id === d.id);
    const seen = new Set(); let t = 0;
    for (let i = 0; i < 60 * 60; i++) {
      t += DT; g.player.x = -50; g.player.z = -50;   // 玩家放到地圖外，不干擾巡邏
      g.step(t, { breath: true }); seen.add(q.wp);
    }
    assert.equal(q.state, 'patrol', d.id);
    assert.equal(seen.size, d.route.length, d.id + ' 卡在 (' + q.x.toFixed(2) + ', ' + q.z.toFixed(2) + ')');
  }
});
