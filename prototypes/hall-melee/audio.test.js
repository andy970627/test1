// 近戰段「門檻三攻位」聲音模組測試：假的 AudioContext 記錄每個聲源的開始時間，不會出聲。
// 規則模組用這裡的小型假 Rules（只有規格 5.1 的 beatTime、beatInfo）。
const test = require('node:test');
const assert = require('node:assert');
const A = require('./audio.js');

class Param {
  constructor(v) { this.value = v; }
  setValueAtTime(v) { this.value = v; }
  linearRampToValueAtTime(v) { this.value = v; }
  exponentialRampToValueAtTime(v) { assert.ok(v > 0, '指數漸變的目標要大於 0'); this.value = v; }
  cancelScheduledValues() {}
}
class FakeCtx {
  constructor() {
    this.currentTime = 0; this.sampleRate = 8000; this.state = 'running';
    this.destination = { kind: 'destination' }; this.starts = []; this.nodes = [];
  }
  node(kind, params) {
    const n = { kind, connect(d) { n.to = d; } };
    for (const k in params) n[k] = new Param(params[k]);
    this.nodes.push(n);
    return n;
  }
  source(kind, params) {
    const n = this.node(kind, params);
    n.start = (t) => { n.t = t; this.starts.push(n); };
    n.stop = (t) => { n.end = t; };
    return n;
  }
  createGain() { return this.node('gain', { gain: 1 }); }
  createBiquadFilter() { return this.node('filter', { frequency: 350, Q: 1 }); }
  createStereoPanner() { return this.node('panner', { pan: 0 }); }
  createDynamicsCompressor() { return this.node('comp', { threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 }); }
  createOscillator() { return this.source('osc', { frequency: 440 }); }
  createBufferSource() { return this.source('buffer', { playbackRate: 1 }); }
  createBuffer(ch, len, sr) { const d = new Float32Array(len); return { duration: len / sr, getChannelData: () => d }; }
}
const master = (ctx) => ctx.nodes.find((n) => n.kind === 'gain' && n.to === ctx.destination);
function pathOf(n) { const p = []; while (n) { p.push(n); n = n.to; } return p; }
const panOfNode = (n) => pathOf(n).find((x) => x.kind === 'panner')?.pan.value;

const Rules = {
  beatTime(g, k) { let t = g.t0 + 1; for (let i = 0; i < k; i++) t += Math.max(0.38, 0.54 * 0.997 ** i); return t; },
  beatInfo(g, t) {
    let k = 0;
    while (Math.abs(Rules.beatTime(g, k + 1) - t) < Math.abs(Rules.beatTime(g, k) - t)) k++;
    return { k, offset: t - Rules.beatTime(g, k), accent: k % 8 === 0 };
  }
};
const newGame = (t0 = 0) => ({ t0, over: null, T: { BAR_BEATS: 8 } });

// 用不同的外部音檔當記號，就能從聲源看出是哪個聲部
function marked(names, opts) {
  const ctx = new FakeCtx(), audio = A.create({ ctx, ...opts }), buf = {};
  for (const n of names) { buf[n] = { mark: n, duration: 0.1 }; audio.setSample(n, buf[n]); }
  const of = (n) => ctx.starts.filter((s) => s.buffer === buf[n]);
  return { ctx, audio, of };
}
function advance(t, ctx, sec) {
  for (let i = 0; i < Math.round(sec / 0.05); i++) { ctx.currentTime += 0.05; t.mock.timers.tick(50); }
}

test('(a)(b) 每拍剛好排一次、時刻等於 beatTime、提前排；重擊拍用 accent 聲部', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { ctx, audio, of } = marked(['beat', 'accent']);
  const g = newGame(), leads = [];
  const orig = ctx.source.bind(ctx);
  ctx.source = (k, p) => { const n = orig(k, p), st = n.start; n.start = (at) => { leads.push(at - ctx.currentTime); st(at); }; return n; };
  audio.start(g, Rules);
  advance(t, ctx, 30);
  const all = [...of('beat'), ...of('accent')].map((s) => s.t).sort((a, b) => a - b);
  assert.ok(all.length > 50);
  assert.deepStrictEqual(all, all.map((_, k) => Rules.beatTime(g, k)));
  assert.ok(Rules.beatTime(g, all.length) > ctx.currentTime + 0.2, '該排的都排了');
  assert.ok(leads.every((l) => l > 0.15 && l <= 0.25 + 1e-9), '每拍提前 0.15～0.25 秒排');
  assert.ok(of('accent').every((s) => Rules.beatInfo(g, s.t).accent));
  assert.ok(of('beat').every((s) => !Rules.beatInfo(g, s.t).accent));
  assert.strictEqual(of('accent')[0].t, Rules.beatTime(g, 0), '暖身第一拍就有大鼓');
});

test('沒有 T.BAR_BEATS 時當 8 拍一輪', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { ctx, audio, of } = marked(['accent']);
  const g = { t0: 0 };
  audio.start(g, Rules); advance(t, ctx, 10.5);
  assert.deepStrictEqual(of('accent').map((s) => s.t), [0, 8, 16].map((k) => Rules.beatTime(g, k)));
});

test('計時器卡住：錯過的拍跳過，不擠成一串補敲', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { ctx, audio, of } = marked(['beat', 'accent']);
  audio.start(newGame(), Rules); advance(t, ctx, 1);
  const n = of('beat').length + of('accent').length;
  ctx.currentTime += 5; t.mock.timers.tick(50);
  assert.ok(of('beat').length + of('accent').length - n <= 1);
});

test('(c) 靜音：總音量 0 但照樣排程；可以切回來', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const ctx = new FakeCtx(), audio = A.create({ mute: true, ctx });
  audio.start(newGame(), Rules); advance(t, ctx, 3);
  assert.strictEqual(master(ctx).gain.value, 0);
  assert.ok(ctx.starts.length > 0);
  audio.setMute(false); assert.strictEqual(master(ctx).gain.value, A.CONST.MASTER);
  audio.setMute(true); assert.strictEqual(master(ctx).gain.value, 0);
  const n = ctx.starts.length; advance(t, ctx, 2);
  assert.ok(ctx.starts.length > n, '靜音後時鐘照跑');
});

test('所有聲音都經過壓縮器和總音量', () => {
  const ctx = new FakeCtx(), audio = A.create({ ctx });
  audio.calibClicks(1, 0.5);
  audio.onEvents([{ type: 'attack_warn', id: 1, slot: 2, impactAt: 1 }, { type: 'deflect', id: 1 }]);
  for (const s of ctx.starts) assert.deepStrictEqual(pathOf(s).slice(-3).map((n) => n.kind), ['comp', 'gain', 'destination']);
});

test('(d) setSample 後改播外部音檔、時刻不變；給 null 換回合成；名稱打錯會報錯', () => {
  const ctx = new FakeCtx(), audio = A.create({ ctx }), buf = { duration: 0.3 };
  audio.calibClicks(1, 0.5);
  const synthT = ctx.starts[0].t;
  assert.ok(ctx.starts.some((s) => s.kind === 'osc'));
  audio.setSample('beat', buf);
  ctx.starts.length = 0; audio.calibClicks(1, 0.5);
  assert.deepStrictEqual(ctx.starts.map((s) => [s.kind, s.buffer, s.t]), [['buffer', buf, synthT]]);
  audio.setSample('beat', null);
  ctx.starts.length = 0; audio.calibClicks(1, 0.5);
  assert.ok(ctx.starts.some((s) => s.kind === 'osc'));
  assert.throws(() => audio.setSample('drum', buf));
});

test('(e) calibClicks：從現在＋0.6 秒起等距，回傳的時刻就是敲擊的時刻', () => {
  const { ctx, audio, of } = marked(['beat']);
  ctx.currentTime = 2;
  const ts = audio.calibClicks(8, 0.6);
  assert.strictEqual(ts.length, 8);
  ts.forEach((x, i) => assert.ok(Math.abs(x - (2.6 + i * 0.6)) < 1e-9));
  assert.deepStrictEqual(of('beat').map((s) => s.t), ts);
});

test('事件對應到聲部，每個事件只響一次；不出聲的事件忽略', () => {
  const map = [
    [{ type: 'thrust', kind: 'on', streak: 1 }, 'thrust_on'], [{ type: 'thrust', kind: 'bash', streak: 1 }, 'bash'],
    [{ type: 'guard_hit', id: 1, guard: 1 }, 'guard'], [{ type: 'deflect', id: 1 }, 'deflect'], [{ type: 'whiff' }, 'whiff'],
    [{ type: 'stagger', id: 1 }, 'stagger'], [{ type: 'down', id: 1, slot: 0 }, 'down'], [{ type: 'parry_ok', id: 1 }, 'parry'],
    [{ type: 'parry_wrong', id: 1 }, 'parry_wrong'], [{ type: 'hurt', id: 1 }, 'hurt'], [{ type: 'enter', id: 1, slot: 0 }, 'enter'],
    [{ type: 'win' }, 'win'], [{ type: 'fall' }, 'fall']
  ];
  const { ctx, audio, of } = marked(A.VOICES);
  ctx.currentTime = 1;
  for (const [e, voice] of map) {
    ctx.starts.length = 0; audio.onEvents([e]);
    assert.strictEqual(ctx.starts.length, 1, voice);
    assert.strictEqual(of(voice)[0].t, 1, voice);
  }
  ctx.starts.length = 0;
  audio.onEvents([{ type: 'beat' }, { type: 'thrust', kind: 'off' }, { type: 'bash', ids: [1, 2] }, { type: 'busy' }, { type: 'parry_miss' }, { type: 'attack_cancel', id: 99 }]);
  audio.onEvents(undefined);
  assert.strictEqual(ctx.starts.length, 0);
});

test('每個聲部的合成音都排得出來；反擊的 down 和一般的不同', () => {
  const ctx = new FakeCtx(), audio = A.create({ ctx });
  const count = (e) => { ctx.starts.length = 0; audio.onEvents([e]); return ctx.starts.length; };
  for (const type of ['guard_hit', 'deflect', 'whiff', 'stagger', 'attack_warn', 'parry_ok', 'parry_wrong', 'hurt', 'down', 'enter', 'win', 'fall']) {
    assert.ok(count({ type, id: 1, slot: 0, impactAt: 1 }) > 0, type);
  }
  for (const kind of ['on', 'bash']) assert.ok(count({ type: 'thrust', kind, streak: 3 }) > 0, kind);
  assert.ok(count({ type: 'down', counter: true }) > count({ type: 'down', counter: false }));
});

test('盾撞同時讓三個人踉蹌，提示音只響一次', () => {
  const { audio, of } = marked(['stagger', 'bash']);
  audio.onEvents([{ type: 'thrust', kind: 'bash' }, { type: 'bash', ids: [1, 2, 3] }, ...[1, 2, 3].map((id) => ({ type: 'stagger', id }))]);
  assert.strictEqual(of('stagger').length, 1);
  assert.strictEqual(of('bash').length, 1);
});

test('踩拍刺的音高隨連珠一格一格升高，到頂就停', () => {
  const { audio, of } = marked(['thrust_on']);
  for (let s = 1; s <= 11; s++) audio.onEvents([{ type: 'thrust', kind: 'on', streak: s }]);
  const r = of('thrust_on').map((n) => n.playbackRate.value);
  assert.strictEqual(r[0], 1);
  for (let i = 1; i < r.length; i++) assert.ok(r[i] > r[i - 1]);
  assert.strictEqual(A.streakRatio(99), r[10]);
  assert.strictEqual(A.streakRatio(undefined), 1);
});

test('(f)(g) 預備：當下 warn、impactAt 排 impact，左右聲道跟著 slot', () => {
  const { ctx, audio, of } = marked(['warn', 'impact', 'enter']);
  ctx.currentTime = 3;
  audio.onEvents([0, 1, 2].map((slot) => ({ type: 'attack_warn', id: 10 + slot, slot, impactAt: 4 + slot * 0.5 })));
  audio.onEvents([0, 1, 2].map((slot) => ({ type: 'enter', id: slot, slot })));
  assert.deepStrictEqual(of('warn').map((s) => s.t), [3, 3, 3]);
  assert.deepStrictEqual(of('impact').map((s) => s.t), [4, 4.5, 5]);
  for (const v of ['warn', 'impact', 'enter']) assert.deepStrictEqual(of(v).map(panOfNode), [-0.8, 0, 0.8], v);
});

for (const type of ['attack_cancel', 'parry_ok']) {
  test(`(f) ${type} 只停掉那一次的 impact（合成音與外部音檔都一樣），之後 stop 也不會讓它復活`, () => {
    for (const sample of [false, true]) {
      const ctx = new FakeCtx(), audio = A.create({ ctx });
      if (sample) audio.setSample('impact', { duration: 0.3 });
      const warn = (id, slot, impactAt) => audio.onEvents([{ type: 'attack_warn', id, slot, impactAt }]);
      warn(0, 0, 1); warn(1, 2, 1.5);             // 編號 0 也要能取消
      const at = (t) => ctx.starts.filter((s) => s.t === t), keepEnd = at(1.5).map((s) => s.end);
      assert.ok(at(1).length > 0 && at(1.5).length > 0);
      ctx.currentTime = 0.8;
      audio.onEvents([{ type, id: 0 }]);
      assert.ok(at(1).every((s) => s.end < s.t), '開始前就停掉，完全不出聲');
      assert.deepStrictEqual(at(1.5).map((s) => s.end), keepEnd, '別人的 impact 不受影響');
      ctx.currentTime = 0.95; audio.stop();
      assert.ok(at(1).every((s) => s.end < s.t));
    }
  });
}

test('命中後才招架成功：正在響的 impact 很快淡掉', () => {
  const ctx = new FakeCtx(), audio = A.create({ ctx });
  audio.onEvents([{ type: 'attack_warn', id: 7, slot: 1, impactAt: 1 }]);
  const imp = ctx.starts.filter((s) => s.t === 1);
  ctx.currentTime = 1.05; audio.onEvents([{ type: 'parry_ok', id: 7 }]);
  assert.ok(imp.every((s) => s.end > 1.05 && s.end <= 1.05 + A.CONST.CANCEL_FADE + 1e-9));
});

test('分出勝負：還沒到的 impact 停掉，已經在響的留著', () => {
  const { ctx, audio, of } = marked(['impact']);
  audio.onEvents([{ type: 'attack_warn', id: 1, slot: 0, impactAt: 1 }, { type: 'attack_warn', id: 2, slot: 2, impactAt: 2 }]);
  const end0 = of('impact')[0].end;
  ctx.currentTime = 1.02; audio.onEvents([{ type: 'fall' }]);
  assert.strictEqual(of('impact')[0].end, end0);
  assert.ok(of('impact')[1].end < 2);
});

test('沒有 window、AudioContext 的環境 require 不丟錯，create 才報錯', () => {
  assert.strictEqual(typeof window, 'undefined');
  assert.strictEqual(typeof A.create, 'function');
  assert.throws(() => A.create({}), /Web Audio/);
});

test('inputTime 扣掉輸出延遲，拿不到就當 0', () => {
  const ctx = new FakeCtx(), audio = A.create({ ctx });
  ctx.currentTime = 5;
  assert.strictEqual(audio.now(), 5);
  assert.strictEqual(audio.inputTime(), 5);
  ctx.baseLatency = 0.01; assert.strictEqual(audio.inputTime(), 4.99);
  ctx.outputLatency = 0.04; assert.strictEqual(audio.inputTime(), 4.96);
});

test('stop：不再排新拍，已排的聲音在淡出後停掉；重新 start 從新一局的第 0 拍排起', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { ctx, audio, of } = marked(['beat', 'accent', 'impact']);
  audio.start(newGame(), Rules); advance(t, ctx, 3);
  audio.onEvents([{ type: 'attack_warn', id: 1, slot: 1, impactAt: ctx.currentTime + 1 }]);
  audio.stop();
  assert.ok(of('impact')[0].end <= ctx.currentTime + A.CONST.FADE_OUT + 1e-9);
  const n = ctx.starts.length; advance(t, ctx, 3);
  assert.strictEqual(ctx.starts.length, n);
  const g = newGame(ctx.currentTime); audio.start(g, Rules); advance(t, ctx, 1);
  assert.strictEqual(of('accent').at(-1).t, Rules.beatTime(g, 0));
});

test('分出勝負後鼓停', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { ctx, audio, of } = marked(['beat', 'accent']);
  audio.start(newGame(), Rules); advance(t, ctx, 3);
  audio.onEvents([{ type: 'win' }]);
  const n = of('beat').length + of('accent').length; advance(t, ctx, 3);
  assert.strictEqual(of('beat').length + of('accent').length, n);
});
