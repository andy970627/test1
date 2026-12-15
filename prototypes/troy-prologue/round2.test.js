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
  // 12/08 #23 起定期存檔另寫進行中這一局（LIVE_KEY），整串存檔在結束時才更新；從新開的頁面讀回來驗證
  const saved = Telemetry.create({ storage: st, wall: () => now }).runs();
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
  T.endRun({ outcome: 'win' });   // 12/08 #23 起整串存檔在結束時才更新（定期存檔只寫進行中這一局）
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

// ---------------- 12/08 #23：定期存檔不再整串重寫；丟局（含超過 20 局的截斷）記進 droppedRuns 並跟著匯出 ----------------
const countingStorage = () => {
  const st = fakeStorage(); const writes = {};
  const set = st.setItem; st.setItem = (k, v) => { writes[k] = (writes[k] || 0) + 1; return set(k, v); };
  st.writes = writes; return st;
};

test('12/08 #23 存檔：遊玩中定期存檔不重寫整個存檔，只寫目前這一局；關掉分頁也救得回來', () => {
  const st = countingStorage();
  let now = Date.UTC(2026, 11, 8);
  const T = Telemetry.create({ storage: st, wall: () => now });
  for (let i = 0; i < 3; i++) { T.start({ proto: 'troy-prologue', runId: 'old' + i, clock: () => ({ t: 1, ci: 0, p: 0, z: 1 }) }); T.endRun({ outcome: 'fail' }); }
  T.start({ proto: 'troy-prologue', runId: 'cur', clock: () => ({ t: 2, ci: 0, p: 0, z: 1 }) });
  const before = st.writes[T.STORE_KEY];
  for (let i = 0; i < 4; i++) { now += 6000; T.event('tick', { i }); }   // 每次都超過 SAVE_EVERY_MS
  assert.equal(st.writes[T.STORE_KEY], before, '定期存檔沒有再寫整串（其他 3 局不跟著重寫）');
  // 分頁被關（沒有 endRun）：下次開頁讀得到這一局的進度
  const again = Telemetry.create({ storage: st, wall: () => now });
  const cur = again.runs().find((r) => r.runId === 'cur');
  assert.ok(cur, '進行中的那一局救得回來');
  assert.equal(cur.events.filter((e) => e.name === 'tick').length, 4, '最後一次定期存檔的事件都在');
  assert.deepEqual(again.runs().map((r) => r.runId), ['old0', 'old1', 'old2', 'cur']);
  // 結束時才併進存檔
  T.endRun({ outcome: 'win' });
  const saved = JSON.parse(st.getItem(T.STORE_KEY));
  assert.deepEqual(saved.map((r) => r.runId), ['old0', 'old1', 'old2', 'cur']);
  assert.equal(saved[3].events.filter((e) => e.name === 'tick').length, 4);
  assert.equal(Telemetry.create({ storage: st, wall: () => now }).runs().length, 4, '結束後不會重複算');
});

test('12/08 #23 存檔：沒有新東西就不寫（save() 連按、分頁切走都不重寫）', () => {
  const st = countingStorage();
  let now = Date.UTC(2026, 11, 8);
  const T = Telemetry.create({ storage: st, wall: () => now });
  T.start({ proto: 'troy-prologue', runId: 'cur', clock: () => ({ t: 2, ci: 0, p: 0, z: 1 }) });
  now += 6000; T.event('tick', { i: 0 });
  T.save();
  const total = () => Object.values(st.writes).reduce((a, b) => a + b, 0);
  const n = total();
  T.save(); T.save(); now += 6000; T.save();
  assert.equal(total(), n, '沒有新事件時 save() 不寫');
  T.event('tick', { i: 1 }); T.save();
  assert.ok(total() > n, '有新事件就寫');
});

test('12/08 #23 審查後 存檔：空間全滿、整串寫不進去時，上次沒結束那一局的定期存檔不會跟著消失', () => {
  const st = fakeStorage();
  let now = Date.UTC(2026, 11, 8);
  const T = Telemetry.create({ storage: st, wall: () => now });
  T.start({ proto: 'troy-prologue', runId: 'old', clock: () => ({ t: 1, ci: 0, p: 0, z: 1 }) }); T.endRun({ outcome: 'fail' });
  T.start({ proto: 'troy-prologue', runId: 'lost', clock: () => ({ t: 2, ci: 0, p: 0, z: 1 }) });
  now += 6000; T.event('hit', { i: 0 });   // 定期存檔寫進 live；接著分頁被關，沒跑到 endRun
  const storedBefore = st.getItem(T.STORE_KEY);
  assert.ok(st.getItem(T.STORE_KEY + '.live'), '前提：live 裡有沒結束的那一局');
  // 下一次開頁時空間全滿：整串存檔怎麼寫都丟 QuotaExceededError
  const set = st.setItem;
  st.setItem = (k, v) => { if (k === T.STORE_KEY) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; } return set(k, v); };
  const T2 = Telemetry.create({ storage: st, wall: () => now });
  const warn = console.warn; console.warn = () => {};
  try { T2.start({ proto: 'troy-prologue', runId: 'cur', clock: () => ({ t: 3, ci: 0, p: 0, z: 1 }) }); } finally { console.warn = warn; }
  assert.equal(st.getItem(T.STORE_KEY), storedBefore, '整串存檔沒寫進去（維持原樣）');
  // 開局時整串存檔已有 'lost' 的開局版本；遊玩中的進度（hit 事件）只在 live 裡
  const lost = Telemetry.create({ storage: st, wall: () => now }).runs().find((r) => r.runId === 'lost');
  assert.ok(st.getItem(T.STORE_KEY + '.live'), '寫失敗時不刪 live');
  assert.equal(lost.events.filter((e) => e.name === 'hit').length, 1, '沒結束那一局遊玩中的進度還讀得回來');
  // 空間恢復後下一次整串寫入成功，才把 live 收進存檔並刪掉
  st.setItem = set;
  T2.endRun({ outcome: 'win' });
  const saved = JSON.parse(st.getItem(T.STORE_KEY));
  assert.deepEqual(saved.map((r) => r.runId), ['old', 'lost', 'cur']);
  assert.equal(saved[1].events.filter((e) => e.name === 'hit').length, 1, 'live 的進度收進整串存檔');
  assert.equal(st.getItem(T.STORE_KEY + '.live'), null, '寫成功後才刪 live');
});

test('12/08 #23 審查後 存檔：只有畫面在跑（tick）、沒有新事件時不寫；時間統計跟著下一次有事件的存檔與結束一起寫', () => {
  const st = countingStorage();
  let now = Date.UTC(2026, 11, 8);
  const T = Telemetry.create({ storage: st, wall: () => now });
  T.start({ proto: 'troy-prologue', runId: 'cur', clock: () => ({ t: 2, ci: 0, p: 0, z: 1 }) });
  const total = () => Object.values(st.writes).reduce((a, b) => a + b, 0);
  const n = total();
  for (let i = 0; i < 600; i++) { now += 1000 / 60; T.tick(1 / 60, { active: true, state: 'normal' }); }   // 10 秒只有畫面
  T.save();
  assert.equal(total(), n, '只有 tick、沒有新事件時 save()（分頁切走）不寫');
  T.event('hit', { i: 0 });   // 距上次寫入已超過 5 秒 → 定期存檔
  assert.ok(total() > n, '有新事件就寫');
  const live = JSON.parse(st.getItem(T.STORE_KEY + '.live'));
  assert.ok(Math.abs(live.stats.time.total - 10) < 0.01, 'tick 累計的時間跟著這次存檔寫進去：' + live.stats.time.total);
  const m = total();
  for (let i = 0; i < 60; i++) T.tick(1 / 60, { active: true });
  T.save();
  assert.equal(total(), m, '寫過之後再只有 tick 也不寫');
  T.endRun({ outcome: 'win' });
  const saved = JSON.parse(st.getItem(T.STORE_KEY))[0];
  assert.ok(Math.abs(saved.stats.time.total - 11) < 0.01, '結束時時間統計完整寫進去：' + saved.stats.time.total);
});

test('12/08 #23 丟局：超過 20 局被截掉的也算進 droppedRuns()，重開頁面、匯出檔都看得到；清除後歸零', () => {
  const st = fakeStorage();
  let now = Date.UTC(2026, 11, 8);
  const T = Telemetry.create({ storage: st, wall: () => now });
  for (let i = 0; i < 23; i++) { T.start({ proto: 'troy-prologue', runId: 'r' + i, clock: () => ({ t: 1, ci: 0, p: 0, z: 1 }) }); T.endRun({ outcome: 'fail' }); now += 1000; }
  assert.equal(JSON.parse(st.getItem(T.STORE_KEY)).length, 20);
  assert.equal(T.droppedRuns(), 3, '第 21～23 局各擠掉一局最舊的');
  const again = Telemetry.create({ storage: st, wall: () => now });
  assert.equal(again.droppedRuns(), 3, '重開頁面後還記得');
  assert.equal(JSON.parse(again.exportJSON({ download: false }).text).droppedRuns, 3, '匯出檔帶著丟局數');
  again.clear();
  assert.equal(again.droppedRuns(), 0, '清除存檔後歸零');
  assert.equal(Telemetry.create({ storage: st, wall: () => now }).droppedRuns(), 0);
});

test('12/08 #23 丟局：troy-prologue、vengeance 的存檔數提示會顯示丟掉幾局', () => {
  const fs = require('node:fs'); const path = require('node:path');
  for (const rel of ['index.html', '../vengeance/index.html']) {
    const html = fs.readFileSync(path.join(__dirname, rel), 'utf8');
    const body = html.slice(html.indexOf('function telCount()'), html.indexOf('function telExport'));
    assert.match(body, /TEL\.droppedRuns\(\)/, rel + ' 的 telCount 讀 droppedRuns()');
  }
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

// ---------------- 12/08 #23 第二次審查後（review-1208-proto2 第 3、4 點） ----------------
const quota = () => { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; return e; };
test('12/08 #23 第二次審查後 存檔：整串寫不進去、live 也放不回去時要 console.warn，不靜默吞掉', () => {
  const st = fakeStorage();
  let now = Date.UTC(2026, 11, 8);
  const T = Telemetry.create({ storage: st, wall: () => now });
  T.start({ proto: 'troy-prologue', runId: 'lost', clock: () => ({ t: 2, ci: 0, p: 0, z: 1 }) });
  now += 6000; T.event('hit', { i: 0 });   // live 裡有沒結束的那一局；接著分頁被關
  assert.ok(st.getItem(T.STORE_KEY + '.live'), '前提：live 裡有東西');
  const set = st.setItem;
  st.setItem = (k, v) => { if (k === T.STORE_KEY || k === T.STORE_KEY + '.live') throw quota(); return set(k, v); };
  const warns = [], warn = console.warn; console.warn = (m) => warns.push(String(m));
  try { Telemetry.create({ storage: st, wall: () => now }).start({ proto: 'troy-prologue', runId: 'cur', clock: () => ({ t: 3, ci: 0, p: 0, z: 1 }) }); } finally { console.warn = warn; }
  assert.equal(st.getItem(T.STORE_KEY + '.live'), null, '前提：live 被移走後放不回去');
  assert.ok(warns.some((m) => m.includes('沒結束那一局')), 'live 放不回去要警告：' + JSON.stringify(warns));
});
test('12/08 #23 第二次審查後 存檔：結束後刪 live 失敗（removeItem 丟例外），舊 live 不能蓋掉整串裡已結束的版本', () => {
  const st = fakeStorage();
  let now = Date.UTC(2026, 11, 8);
  const T = Telemetry.create({ storage: st, wall: () => now });
  T.start({ proto: 'troy-prologue', runId: 'x', clock: () => ({ t: 2, ci: 0, p: 0, z: 1 }) });
  now += 6000; T.event('hit', { i: 0 });   // 定期存檔寫進 live（沒有 result）
  assert.ok(st.getItem(T.STORE_KEY + '.live'), '前提：live 裡有東西');
  const rm = st.removeItem;
  st.removeItem = (k) => { if (k === T.STORE_KEY + '.live') throw new Error('SecurityError'); return rm(k); };
  T.endRun({ outcome: 'win' });
  assert.ok(st.getItem(T.STORE_KEY + '.live'), '前提：live 沒刪掉');
  const x = Telemetry.create({ storage: st, wall: () => now }).runs().find((r) => r.runId === 'x');
  assert.equal(x.result && x.result.outcome, 'win', '重開頁面讀到的要是已結束的版本，不是舊 live');
  // 下一局開局整串寫入時合併 live，也不能把已結束的版本換回舊 live
  now += 1000;
  Telemetry.create({ storage: st, wall: () => now }).start({ proto: 'troy-prologue', runId: 'y', clock: () => ({ t: 3, ci: 0, p: 0, z: 1 }) });
  const saved = JSON.parse(st.getItem(T.STORE_KEY)).find((r) => r.runId === 'x');
  assert.equal(saved.result && saved.result.outcome, 'win', '整串存檔裡 x 仍是已結束的版本');
});
test('12/08 #23 第二次審查後 存檔：上次沒結束那一局，live 仍比整串裡的開局版本優先（不倒退）', () => {
  const st = fakeStorage();
  let now = Date.UTC(2026, 11, 8);
  const T = Telemetry.create({ storage: st, wall: () => now });
  T.start({ proto: 'troy-prologue', runId: 'z', clock: () => ({ t: 2, ci: 0, p: 0, z: 1 }) });
  now += 6000; T.event('hit', { i: 0 });
  const z = Telemetry.create({ storage: st, wall: () => now }).runs().find((r) => r.runId === 'z');
  assert.equal(z.events.filter((e) => e.name === 'hit').length, 1, 'live 的進度要讀得到');
});

// ---------------- 12/15 horse-check：HORSE_MODE 開著時，關卡要有 horse ----------------
test('12/15 horse-check：HORSE_MODE 開著、關卡缺 horse 或缺 x0／x1／z0／z1 → createLevel 開局就丟「關卡資料錯誤」', () => {
  const noHorse = clone(R.buildLevel()); delete noHorse.horse;
  assert.throws(() => R.createLevel({ level: noHorse, T: { HORSE_MODE: true } }), /關卡資料錯誤：.*horse/);
  assert.throws(() => R.createLevel({ level: noHorse, lab: 'belly' }), /關卡資料錯誤：.*horse/, '試驗場自己開 HORSE_MODE 也擋');
  for (const k of ['x0', 'x1', 'z0', 'z1']) {
    const lv = clone(R.buildLevel()); delete lv.horse[k];
    assert.throws(() => R.createLevel({ level: lv, T: { HORSE_MODE: true } }), new RegExp('關卡資料錯誤：.*horse.*' + k), k);
    const lv2 = clone(R.buildLevel()); lv2.horse[k] = 'x';
    assert.throws(() => R.createLevel({ level: lv2, T: { HORSE_MODE: true } }), /關卡資料錯誤：.*horse/, k + ' 不是數字');
  }
  // HORSE_MODE 關著時不要求 horse（照舊）
  assert.doesNotThrow(() => R.createLevel({ level: clone(noHorse), T: { HORSE_MODE: false } }));
});

test('12/15 horse-check：HORSE_MODE 開著時，三張地圖與 11 種試驗場照舊開得起來', () => {
  for (const f of ['./level-troy.js', './level-troy-final.js', './level-troy-demo.js']) {
    assert.doesNotThrow(() => R.createLevel({ level: R.resolveLevel(require(f)), T: { HORSE_MODE: true } }), f);
  }
  for (const lab of ['belly', 'horse', 'run', 'crouch', 'listen', 'hunt', 'check', 'walk', 'drive', 'backstab', 'beatkey']) {
    assert.doesNotThrow(() => R.createLevel({ lab, T: { HORSE_MODE: true } }), lab);
    assert.doesNotThrow(() => R.createLevel({ lab }), lab);
  }
});

// ---------------- 12/15 validate-level-shadows：shadows 每一塊也要有數字座標 ----------------
// isHidden／shadowAt 用 inRect 比 x0～x1、z0～z1，searchRoute 拿四個角算中心；缺一個就是 NaN，影子靜靜失效、搜查路線算出 NaN。
test('12/15 validate-level-shadows：影子缺 x0／z0／x1／z1 或不是數字 → 指出第幾塊、缺哪個', () => {
  for (const k of ['x0', 'z0', 'x1', 'z1']) {
    const lv = clone(R.buildLevel()); delete lv.shadows[2][k];
    assert.throws(() => R.validateLevel(lv), new RegExp('關卡資料錯誤：.*第 3 塊影子.*' + k), '缺 ' + k);
    assert.throws(() => R.createLevel({ level: lv }), /關卡資料錯誤/, 'createLevel 也擋下（缺 ' + k + '）');
    const lv2 = clone(R.buildLevel()); lv2.shadows[0][k] = '5';
    assert.throws(() => R.validateLevel(lv2), new RegExp('第 1 塊影子.*' + k), k + ' 是字串');
  }
});

test('12/15 validate-level-shadows：影子不是物件 → 錯誤', () => {
  const lv = clone(R.buildLevel()); lv.shadows.push(null);
  assert.throws(() => R.validateLevel(lv), new RegExp('第 ' + lv.shadows.length + ' 塊影子不是物件'));
});

test('12/15 validate-level-shadows：影子 x1 不大於 x0、或 z1 不大於 z0（站不進去）→ 錯誤', () => {
  const lv = clone(R.buildLevel()); const s = lv.shadows[1]; [s.x0, s.x1] = [s.x1, s.x0];
  assert.throws(() => R.validateLevel(lv), /第 2 塊影子.*x1 要大於 x0/);
  const lv2 = clone(R.buildLevel()); lv2.shadows[1].z1 = lv2.shadows[1].z0;
  assert.throws(() => R.validateLevel(lv2), /第 2 塊影子.*z1 要大於 z0/);
});

test('12/15 validate-level-shadows：預設與三張地圖、11 種試驗場、編輯器加區與加寬的關卡都不被誤擋', () => {
  const C = require('../level-editor/core.js');
  for (const f of ['./level-troy.js', './level-troy-final.js', './level-troy-demo.js']) {
    const lv = R.resolveLevel(require(f));
    assert.doesNotThrow(() => R.validateLevel(lv), f);
    assert.doesNotThrow(() => R.createLevel({ level: lv, T: { HORSE_MODE: true } }), f + '（加上木馬陰影）');
  }
  for (const lab of ['belly', 'horse', 'run', 'crouch', 'listen', 'hunt', 'check', 'walk', 'drive', 'backstab', 'beatkey']) {
    assert.doesNotThrow(() => R.createLevel({ lab }), lab);
  }
  const d = require('./level-troy.js');
  const wide = C.insertWidth(d, 47, 30);
  const added = C.addZone(C.insertWidth(d, 47.5, 30), 47.5, 77.5, { name: '慶宴的街', tier: 3, driveSeg: 4 }).data;
  for (const e of [wide, added]) {
    const lv = C.resolveLevel(e, R.T.BELLY_Y);
    assert.doesNotThrow(() => R.validateLevel(lv));
    assert.doesNotThrow(() => R.createLevel({ level: lv, startZone: 2 }));
  }
});
