// 12/28 無限錯覺試驗場（?lab=illu）：腳步認全部層／只認穩鼓 × 加速跟衛兵距離／跟動靜。預設關、四種組合真的不一樣、聲音與畫面都從規則拿拍。
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const R = require('./risset.js'), S = require('../../tools/telemetry/illu-sim.js');
const LV = require('./level-troy-final.js');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const [NOW, STIR, STEADY, BOTH] = S.SETS;
const run = (g, t, secs, inp) => { for (let i = 0, n = Math.round(secs * 60); i < n; i++) { t += 1 / 60; g.step(t, inp || {}); } return t; };

test('預設關：整關照舊，動靜不會動，蓋腳步的拍和原本一樣', () => {
  assert.equal(R.T.STEADY_MODE, false); assert.equal(R.T.PACE_BY, 'dist');
  const g = R.createLevel({ seed: 3, level: R.resolveLevel(LV), startZone: 4 }); g.step(0, {});
  const t = run(g, 0, 6, { mx: 1, mz: 0 });
  assert.equal(g.stir.v, 0); assert.equal(g.illuInfo, undefined); assert.equal(g.labIllu, undefined);
  assert.deepEqual(R.maskBeats(t, t + 5, g), R.beatsBetween(t, t + 5, g, { minGain: g.T.MASK_GAIN }));
});

test('穩鼓：間隔固定，一圈變短也不變；重拍落在低鼓上', () => {
  const g = S.make(STEADY, 1); g.labIllu({ guard: false });
  for (const T of [12, 6, 3]) {
    g.cycle.T = T;
    const b = R.steadyBeats(20, 40, g);
    assert.ok(b.length >= 33);
    for (let i = 1; i < b.length; i++) assert.ok(Math.abs(b[i].t - b[i - 1].t - 0.6) < 1e-9);
    for (const x of b.filter((y) => y.strong)) assert.ok(Math.abs((x.t - g.cycle.t0) / g.T.BASS_PERIOD - Math.round((x.t - g.cycle.t0) / g.T.BASS_PERIOD)) < 1e-9);
    assert.ok(R.stepMasked(b[3].t + 0.07, g)); assert.ok(!R.stepMasked(b[3].t + 0.3, g));
  }
  g.labIllu({ div: 3 }); const c = R.steadyBeats(20, 30, g); assert.ok(Math.abs(c[1].t - c[0].t - 0.8) < 1e-9);
});

test('動靜：亂按會升、踩準會降；躲影子與屏息會降；站著不動停在原值', () => {
  assert.ok(S.play(STIR, { sigma: 0.03 }, { secs: 25 }).stir < 0.1);
  const noisy = S.play(STIR, { rate: 3 }, { secs: 25 }); assert.ok(noisy.stir > 0.4); assert.ok(noisy.T < 9.5, '鼓跟著變急');
  const g = S.make(STIR, 1); g.labIllu({ guard: false });
  let t = run(g, 0, 1); g.stir.v = 0.8;
  t = run(g, t, 3); assert.equal(g.stir.v, 0.8, '不動也沒躲：停在原值');
  t = run(g, t, 1, { breath: true }); assert.ok(g.stir.v < 0.65, '屏息：' + g.stir.v);
  g.stir.v = 0.8; g.player.x = 21; g.player.z = 26; t = run(g, t, 1);
  assert.ok(g.player.hidden, '南側拱廊的影子躲得進去'); assert.ok(g.stir.v < 0.5, '躲影子：' + g.stir.v);
});

test('兩個都換：亂按多半踩不準、鼓一直很急；照鼓踩的照樣穩', () => {
  const mash = S.play(BOTH, { rate: 6 }, { secs: 30 }), good = S.play(BOTH, { sigma: 0.03 }, { secs: 30 });
  assert.ok(mash.hit < 0.4, '亂按踩準 ' + mash.hit); assert.ok(good.hit > 0.9); assert.ok(mash.stir > 0.8 && good.stir < 0.1);
  assert.ok(S.play(STIR, { rate: 6 }, { secs: 30 }).hit > mash.hit + 0.1, '所有鼓都能踩時，亂按比較容易矇到');
});

test('加速跟衛兵距離時，動靜不動；四種組合即時切得過去；重來歸零', () => {
  assert.equal(S.play(NOW, { rate: 3 }, { secs: 12 }).stir, 0);
  const g = S.make(NOW, 1); let t = 0;
  for (const s of S.SETS) { g.labIllu({ steady: s[1], push: s[2] }); t = run(g, t, 0.2); assert.equal(g.illuInfo.steady, s[1]); assert.equal(g.illuInfo.push, s[2]); }
  assert.equal(g.illuInfo.guard, false, '跟動靜的組合預設沒有衛兵');
  g.labIllu({ guard: true }); t = run(g, t, 0.1); assert.equal(g.illuInfo.guard, true);
  g.stir.v = 0.7; g.labIllu({ guard: false }); assert.equal(g.stir.v, 0); t = run(g, t, 0.1);
  assert.equal(g.illuInfo.dist, Infinity); assert.equal(g.illuInfo.guard, false);
});

test('聲音與畫面都從規則拿拍；新畫面只在 ?lab=illu 開', () => {
  assert.match(read('audio.js'), /Rr\.steadyBeats\(now/); assert.match(read('index.html'), /Rules\.maskBeats\(t - win/);
  assert.ok(read('index.html').includes('<script src="feat-illu.js"></script>'));
  globalThis.window = globalThis.window || {};
  const F = require('./feat-illu.js');
  for (const q of ['', '?lab=beat']) assert.deepEqual(F.init({ query: new URLSearchParams(q) }), {});
});

test('失敗卡上按 1～5、, . 不切組合：只有正在玩時才收鍵（12/29 自動找錯）', () => {
  const src = read('index.html'), i = src.indexOf("if (LAB !== 'illu' || e.repeat"), key = src.slice(src.lastIndexOf('window.addEventListener', i), src.indexOf('\n});', i) + 4);
  const run = (phase) => { let n = 0, on = null; const game = { phase, illuInfo: { guard: true }, labIllu: () => n++ };
    new Function('window', 'LAB', 'paused', 'game', 'ILLU', 'ILLU_SETS', 'clamp', key)({ addEventListener: (_, f) => { on = f; } }, 'illu', false, game, { div: 4 }, [[0, 0], [0, 1], [1, 0], [1, 1]], (v, a, b) => Math.max(a, Math.min(b, v)));
    for (const code of ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Comma', 'Period']) on({ code }); return n; };
  assert.equal(run('play'), 7); assert.equal(run('fail'), 0); assert.equal(run('win'), 0);
});
