// 大廳復仇近戰段：規則＋聲音整合測試。node --test prototypes/hall-melee/integration.test.js
// 真的 rules.js 跑程式玩家，每一幀的 game.events 整批餵給真的 audio.js；AudioContext 是假的，不會出聲。
// 獨立檢查找到的兩個聲音問題（重擊拍讀錯常數名、卡住後過去的命中聲全部補響）12/25 已修，對應的測試留在最後兩項。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./rules.js');
const A = require('./audio.js');

// 每種規則事件該響哪個聲部；空陣列＝刻意不出聲。規則新增事件時這裡要跟著補，否則測試失敗。
const SOUND = {
  beat: () => [],                       // 鼓由計時器提前排，不靠事件
  thrust: (e) => (e.kind === 'on' ? ['thrust_on'] : e.kind === 'bash' ? ['bash'] : []),  // off 由 deflect 或 whiff 出聲
  bash: () => [],                       // thrust 已經響過
  busy: () => [], parry_miss: () => [], // 不出聲
  guard_hit: () => ['guard'], deflect: () => ['deflect'], whiff: () => ['whiff'],
  stagger: () => ['stagger'],           // 同一批只響一次，另外處理
  down: () => ['down'], enter: () => ['enter'],
  attack_warn: () => ['warn', 'impact'], attack_cancel: () => [],
  parry_ok: () => ['parry'], parry_wrong: () => ['parry_wrong'], hurt: () => ['hurt'],
  win: () => ['win'], fall: () => ['fall']
};
// 規格 5.1 的事件欄位（type、t 以外）
const RESULT = ['time', 'thrusts', 'onRate', 'bestStreak', 'parries', 'counters', 'bashes', 'hurts'];
const FIELDS = {
  beat: ['k', 'bar', 'beatInBar', 'accent', 'interval'], thrust: ['kind', 'offset', 'streak', 'slot'],
  guard_hit: ['id', 'guard'], down: ['id', 'slot', 'counter'], deflect: ['id'], whiff: [], busy: [], parry_miss: [],
  bash: ['ids'], stagger: ['id', 'until'], attack_warn: ['id', 'by', 'slot', 'from', 'impactAt', 'impactBeat'],
  attack_cancel: ['id', 'by'], parry_ok: ['id', 'by', 'slot'], parry_wrong: ['id', 'by', 'slot'],
  hurt: ['id', 'by', 'slot', 'hp'], enter: ['id', 'slot'], win: RESULT, fall: RESULT
};
const OUTCOMES = ['parry_ok', 'attack_cancel', 'hurt'];
const DUR = 0.4;                        // 假音檔長度：夠長，才看得出有沒有被提早停掉

// ---------- 假的 AudioContext（寫法同 audio.test.js） ----------
class Param {
  constructor(v) { this.value = v; }
  setValueAtTime(v) { this.value = v; }
  linearRampToValueAtTime(v) { this.value = v; }
  exponentialRampToValueAtTime(v) { assert.ok(v > 0); this.value = v; }
  cancelScheduledValues() {}
}
class FakeCtx {
  constructor() { this.currentTime = 0; this.sampleRate = 8000; this.state = 'running'; this.destination = {}; this.starts = []; }
  node(params) {
    const n = { connect() {} };
    for (const k in params) n[k] = new Param(params[k]);
    return n;
  }
  source(params) {
    const n = this.node(params);
    n.start = (t) => { assert.ok(Number.isFinite(t)); n.t = t; n.madeAt = this.currentTime; this.starts.push(n); };
    n.stop = (t) => { assert.ok(Number.isFinite(t)); n.end = t; };
    return n;
  }
  createGain() { return this.node({ gain: 1 }); }
  createBiquadFilter() { return this.node({ frequency: 350, Q: 1 }); }
  createStereoPanner() { return this.node({ pan: 0 }); }
  createDynamicsCompressor() { return this.node({ threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 }); }
  createOscillator() { return this.source({ frequency: 440 }); }
  createBufferSource() { return this.source({ playbackRate: 1 }); }
  createBuffer(ch, len, sr) { const d = new Float32Array(len); return { duration: len / sr, getChannelData: () => d }; }
}

/** 接好規則和聲音。marked：每個聲部換成有記號的假音檔，才認得出誰在響。 */
function session(t, { seed = 1, tune, t0 = 3, marked = true } = {}) {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const ctx = new FakeCtx(), audio = A.create({ ctx });
  if (marked) for (const name of A.VOICES) audio.setSample(name, { name, duration: DUR });
  ctx.currentTime = t0;
  const g = R.createGame({ t0, seed, tune }), S = { ctx, audio, g, log: [], impacts: new Map(), frames: [] };
  let ms = 0;
  audio.start(g, R);
  S.frame = (now, input) => {
    ctx.currentTime = now;
    for (; ms + A.CONST.TICK_MS <= (now - t0) * 1000; ms += A.CONST.TICK_MS) t.mock.timers.tick(A.CONST.TICK_MS);
    R.step(g, now, input);
    const from = ctx.starts.length;
    audio.onEvents(g.events);
    const made = ctx.starts.slice(from).map((n) => ({ name: n.buffer && n.buffer.name, n }));
    const imp = made.filter((x) => x.name === 'impact');
    if (marked) g.events.filter((e) => e.type === 'attack_warn').forEach((e, i) => S.impacts.set(e.id, imp[i] && imp[i].n));
    S.frames.push({ now, events: g.events, sounds: made.map((x) => x.name) });
    S.log.push(...g.events);
  };
  S.of = (...names) => ctx.starts.filter((n) => n.buffer && names.includes(n.buffer.name));
  S.close = () => { audio.stop(); t.mock.timers.reset(); };
  return S;
}
function playBot(t, style, seed, opts = {}) {
  const S = session(t, Object.assign({ seed }, opts)), st = {}, t0 = S.g.t0;
  let i = 1;
  for (; !S.g.over && i < 300 * 60; i++) { const now = t0 + i / 60; S.frame(now, R.botInput(S.g, now, st, { style })); }
  assert.ok(S.g.over, '五分鐘內要分出勝負');
  S.overAt = S.ctx.currentTime;
  S.startsAtOver = S.ctx.starts.length;
  for (const end = i + 180; i < end; i++) S.frame(t0 + i / 60, {});       // 結束後再跑 3 秒
  return S;
}
const only = (log, type) => log.filter((e) => e.type === type);
const cut = (n) => n.end < n.t + DUR;

const CASES = [];
for (const style of ['active', 'counter', 'mash', 'idle']) for (const seed of [1, 2, 5, 11, 23]) CASES.push([style, seed]);
/** 每種程式玩家、每個種子各跑一局，再跑一次有 INPUT_LAG 的。 */
function each(t, check) {
  for (const [style, seed] of CASES) for (const tune of [undefined, { INPUT_LAG: 0.15 }]) {
    const S = playBot(t, style, seed, { tune });
    check(S, `${style} 種子 ${seed}${tune ? '（INPUT_LAG）' : ''}：`);
    S.close();
  }
}

test('合成音（不換音檔）整局不丟例外', (t) => {
  for (const [style, seed] of CASES) {
    const S = playBot(t, style, seed, { marked: false });
    assert.ok(S.ctx.starts.length > 50);
    S.close();
  }
});

test('事件名稱和欄位照規格 5.1；每一批事件響的聲部和清單一致', (t) => {
  const seen = new Set();
  each(t, (S, who) => {
    for (const f of S.frames) {
      let want = [];
      for (const e of f.events) {
        seen.add(e.type);
        assert.ok(SOUND[e.type], `${who}沒列在清單的事件 ${e.type}`);
        assert.deepEqual(Object.keys(e).sort(), ['type', 't', ...FIELDS[e.type]].sort(), who + e.type);
        const s = SOUND[e.type](e);
        if (e.type !== 'stagger' || !want.includes('stagger')) want = want.concat(s);
      }
      assert.deepEqual(f.sounds.slice().sort(), want.sort(), who);
    }
  });
  // 程式玩家不會按錯招架，所以 parry_miss、parry_wrong 不會出現在這批對局裡；這兩種在 rules.test.js 另外測
  const never = ['parry_miss', 'parry_wrong'];
  assert.deepEqual([...seen].sort(), Object.keys(SOUND).filter((k) => !never.includes(k)).sort(), '這批對局其餘每種事件都要出現過');
});

test('每次出手剛好一個下落，編號和出手的人對得上', (t) => {
  each(t, (S, who) => {
    const warns = new Map(only(S.log, 'attack_warn').map((e) => [e.id, e])), ends = new Map();
    assert.equal(warns.size, only(S.log, 'attack_warn').length, who + '編號重複');
    for (const e of S.log) if (OUTCOMES.includes(e.type)) {
      assert.ok(warns.has(e.id), `${who}${e.type} ${e.id} 沒有預備過`);
      assert.equal(e.by, warns.get(e.id).by);
      assert.ok(!ends.has(e.id), `${who}出手 ${e.id} 有兩個下落`);
      ends.set(e.id, e);
    }
    const over = S.log.find((e) => e.type === S.g.over);
    for (const [id, w] of warns) {
      assert.ok(ends.has(id) || w.impactAt + S.g.T.PARRY_LATE + S.g.T.INPUT_LAG >= over.t - 1e-9, `${who}出手 ${id} 沒有下落`);
    }
  });
});

test('命中聲：取消或招架掉的有停掉，打中的沒停；結束時還沒到的也停掉', (t) => {
  const n = { parry_ok: 0, attack_cancel: 0, hurt: 0, left: 0 };
  each(t, (S, who) => {
    const ends = new Map(S.log.filter((e) => OUTCOMES.includes(e.type)).map((e) => [e.id, e.type]));
    for (const w of only(S.log, 'attack_warn')) {
      const src = S.impacts.get(w.id), how = ends.get(w.id);
      assert.ok(src, `${who}出手 ${w.id} 沒排命中聲`);
      assert.equal(src.t, w.impactAt);
      if (how) assert.equal(cut(src), how !== 'hurt', `${who}出手 ${w.id} ${how}`);
      else assert.equal(cut(src), w.impactAt > S.overAt, `${who}結束時的出手 ${w.id}`);
      n[how || 'left']++;
    }
  });
  t.diagnostic(`檢查到的下落：${JSON.stringify(n)}`);
  for (const k in n) assert.ok(n[k] > 0, `沒檢查到 ${k}`);
});

test('鼓：每個 beat 事件剛好一聲、時刻相同、重擊用 accent；分出勝負後不再排', (t) => {
  each(t, (S, who) => {
    const drums = S.of('beat', 'accent'), beats = only(S.log, 'beat');
    // 鼓提前 0.25 秒排，結束那一刻最多有一聲已經排出去、但規則不會再發那一拍
    assert.ok(drums.length - beats.length >= 0 && drums.length - beats.length <= 1, `${who}鼓 ${drums.length}、拍 ${beats.length}`);
    beats.forEach((e, i) => assert.deepEqual([drums[i].t, drums[i].buffer.name], [e.t, e.accent ? 'accent' : 'beat'], who));
    assert.ok(drums.every((n) => n.madeAt <= S.overAt && n.t <= S.overAt + A.CONST.LOOKAHEAD));
    assert.equal(S.ctx.starts.length, S.startsAtOver, who + '結束後還有新的聲音');
  });
});

test('結束事件只有一次，而且是最後一個事件；重來時沒有上一局的殘留', (t) => {
  each(t, (S, who) => {
    assert.equal(S.log.filter((e) => e.type === 'win' || e.type === 'fall').length, 1, who);
    assert.equal(S.log[S.log.length - 1].type, S.g.over, who);
    // 同一個聲音模組接著開新的一局：鼓照樣從第 0 拍開始
    const g2 = R.createGame({ t0: S.ctx.currentTime, seed: 1 }), n = S.ctx.starts.length;
    S.audio.start(g2, R);
    S.ctx.currentTime += R.T.LEAD_IN - 0.1; t.mock.timers.tick(A.CONST.TICK_MS);
    assert.deepEqual(S.ctx.starts.slice(n).map((x) => [x.buffer.name, x.t]), [['accent', R.beatTime(g2, 0)]], who);
    assert.ok(!(g2.parryLockUntil > g2.t0), '新的一局沒有被鎖招架');
  });
});

test('盾撞一次撞倒最後三個踉蹌的人：三個 down、一個 win，之後沒有事件', (t) => {
  const S = session(t, { tune: { ENEMIES: 3, OPEN_ALL_AFTER: 0, BOARD_ORDER: [] } }), g = S.g, b16 = R.beatTime(g, 16);
  while (S.ctx.currentTime < b16 - 0.1) S.frame(Math.min(b16 - 0.1, S.ctx.currentTime + 1 / 60), {});
  assert.ok(g.slots.every((id) => id && g.enemies.find((e) => e.id === id).arrived));
  for (const e of g.enemies) e.staggerUntil = b16 + 1;                  // 直接擺成三個都在踉蹌
  S.log.length = 0;
  S.frame(b16, { yaw: 0, thrust: true, thrustAt: b16 });
  const list = S.log.map((e) => e.type).filter((x) => x !== 'attack_cancel' && x !== 'beat');
  assert.deepEqual(list, ['thrust', 'bash', 'down', 'down', 'down', 'win']);
  S.frame(b16 + 2, {}); assert.equal(g.events.length, 0);
  assert.deepEqual(g.slots, [null, null, null]);
  S.close();
});

test('命中後才按：0.09 秒內刺倒只取消、不受傷，有沒有 INPUT_LAG 都一樣', (t) => {
  for (const lag of [0, 0.15]) for (const off of [0.02, 0.089]) {
    const S = session(t, { tune: { ENEMIES: 1, GUARD: 0, BOARD_ORDER: [], INPUT_LAG: lag } }), g = S.g;
    const hit = R.beatTime(g, R.T.FIRST_BEAT + R.T.WALK_BEATS + R.T.STRIKE_FIRST);
    while (S.ctx.currentTime < hit - 0.01) S.frame(Math.min(hit - 0.01, S.ctx.currentTime + 1 / 60), {});
    // 按鍵事件晚 lag 秒才送到規則，但帶著真正的按鍵時刻
    S.frame(hit + off + lag, { yaw: 0, thrust: true, thrustAt: hit + off });
    S.frame(hit + 1, {});
    assert.equal(only(S.log, 'attack_cancel').length, 1); assert.equal(only(S.log, 'hurt').length, 0);
    assert.equal(g.over, 'win'); assert.ok(cut(S.impacts.get(1)));
    S.close();
  }
});

test('幀間隔不規則（最長卡 0.5 秒）：同樣的按鍵時刻，事件和小步走一模一樣', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const rng = R.makeRng(seed * 101), yaw = (rng() * 2 - 1) * 0.9, inputs = [];
    const plan = R.createGame({ seed });
    for (let k = 1; k < 90; k++) {
      if (rng() < 0.8) inputs.push({ at: R.beatTime(plan, k) + (rng() - 0.5) * 0.3, key: 'thrust' });
      if (rng() < 0.4) inputs.push({ at: R.beatTime(plan, k) + (rng() - 0.5) * 0.4, key: 'parry' });
    }
    inputs.sort((a, b) => a.at - b.at);
    const run = (dt) => {
      const g = R.createGame({ seed }), log = [];
      let i = 0;
      while (!g.over && g.time < 50) {
        let t = g.time + dt(), inp = { yaw };
        // 一幀最多帶一次刺、一次招架；第二次同樣的鍵留給下一幀
        while (i < inputs.length && inputs[i].at <= t) {
          const { at, key } = inputs[i];
          if (inp[key]) { t = Math.max(g.time, (inputs[i - 1].at + at) / 2); break; }
          inp[key] = true; inp[key + 'At'] = at; i++;
        }
        R.step(g, t, inp); log.push(...g.events);
      }
      return log.filter((e) => e.t <= 45);
    };
    const jitter = R.makeRng(seed);
    assert.deepEqual(run(() => (jitter() < 0.1 ? 0.5 : 0.002 + jitter() * 0.05)), run(() => 1 / 240), `種子 ${seed}`);
  }
});

test('亂刺：有人是 deflect、沒面向任何人是 whiff，兩種都有聲音', (t) => {
  const S = session(t, { tune: { LAB: true } }), g = S.g, at = (k) => R.beatTime(g, k) + 0.2;
  S.frame(at(2), { yaw: 0, thrust: true, thrustAt: at(2) });
  assert.ok(S.frames.at(-1).sounds.includes('whiff'));
  S.frame(at(6), { yaw: 0, thrust: true, thrustAt: at(6) });
  assert.ok(S.frames.at(-1).sounds.includes('deflect'));
  S.close();
});

// ---------- 已知問題 ----------
test('重擊拍跟著規則的 BAR 走', (t) => {
  const S = session(t, { tune: { BAR: 4 } });
  try {
    while (S.ctx.currentTime < 10) S.frame(S.ctx.currentTime + 1 / 60, {});
    const want = only(S.log, 'beat').filter((e) => e.accent).map((e) => e.t);
    assert.deepEqual(S.of('accent').map((n) => n.t).filter((x) => x <= S.ctx.currentTime), want);
  } finally { S.close(); }
});

test('卡住好幾秒再回來：早就過去的命中聲不補響', (t) => {
  const S = session(t, { tune: { HP: 99 } });
  try {
    while (S.ctx.currentTime < 8) S.frame(S.ctx.currentTime + 1 / 60, {});
    const n = S.of('impact').length, now = S.ctx.currentTime + 8;
    S.frame(now, {});
    const past = only(S.g.events, 'attack_warn').filter((e) => e.impactAt < now - 0.1).length;
    assert.ok(past >= 2, '這段時間裡要有整次出手都過去的');
    assert.equal(S.of('impact').slice(n).filter((x) => x.t === now).length, 0, `${past} 次過去的命中同時響`);
  } finally { S.close(); }
});
