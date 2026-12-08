// 12/08 衝刺沒成立（規則 dash_miss）→ 上飾帶輕暗一下：畫面端的模擬測試
// 從 index.html 抽出 sigMissStep 與 SIG.MISS，模擬各種連按節奏，檢查不閃（光敏上限）與事件接法。
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const pick = re => { const m = html.match(re); assert.ok(m, 'index.html 裡找得到 ' + re); return m[0]; };
const api = new Function(pick(/function sigMissHit\([\s\S]*?\n\}/) + '\n' + pick(/function sigMissTick\([\s\S]*?\n\}/) + '; return { sigMissHit, sigMissTick };')();
const M = new Function('return ' + html.match(/MISS: (\{[^}]*\})/)[1])();
const DWELL = +html.match(/const SIG = \{[\s\S]*?DWELL: ([\d.]+)/)[1];
const fresh = () => ({ missT: 0, missV: 0, missCool: 0, MISS: M, DWELL, stats: { misses: 0 } });

// 依 a3Bars 的做法模擬：事件先進（drain 在算圖前），每幀再 tick；presses＝事件時間（秒）
function simulate(presses, dur, dt = 1 / 60) {
  const st = fresh(); let t = 0, k = 0; const out = [];
  while (t < dur) {
    while (k < presses.length && presses[k] <= t) { api.sigMissHit(st); k++; }
    api.sigMissTick(st, dt);
    out.push({ t, v: st.missV }); t += dt;
  }
  return out;
}
// WCAG 式閃爍：亮度（暗度）往相反方向變、幅度超過 thr 的轉折；一次閃＝一對轉折
function reversals(series, thr = 0.1) {
  const rv = []; let dir = 0, ext = series[0].v, extT = series[0].t;
  for (const { t, v } of series) {
    if (dir >= 0 && v > ext) { ext = v; extT = t; if (dir === 0 && v - series[0].v > thr) dir = 1; }
    else if (dir <= 0 && v < ext) { ext = v; extT = t; if (dir === 0 && series[0].v - v > thr) dir = -1; }
    if (dir === 1 && ext - v > thr) { rv.push(extT); dir = -1; ext = v; extT = t; }
    else if (dir === -1 && v - ext > thr) { rv.push(extT); dir = 1; ext = v; extT = t; }
  }
  return rv;
}
function maxFlashesPerSec(rv) {
  let best = 0;
  for (const a of rv) best = Math.max(best, rv.filter(b => b >= a && b < a + 1).length / 2);
  return best;
}

test('單按一次：暗下去、停一下、回亮，不跳變', () => {
  const s = simulate([0.1], 2);
  const peak = Math.max(...s.map(p => p.v));
  assert.ok(peak > 0.99, '會暗到底（最暗＝黑層 ' + M.A + '）');
  assert.ok(s[s.length - 1].v === 0, '2 秒內回亮');
  for (let i = 1; i < s.length; i++) assert.ok(Math.abs(s[i].v - s[i - 1].v) <= Math.max(M.UP, M.DOWN) / 60 + 1e-9, '每幀變化有上限');
  assert.ok(M.A > 0 && M.A <= 0.5, '輕暗：黑層不透明度不超過一半');
});

test('任何連按節奏都不超過每秒 3 次閃、變暗間隔不短於 DWELL', () => {
  for (let iv = 0.03; iv <= 1.5; iv += 0.01) {
    const presses = []; for (let t = 0.1; t < 6; t += iv) presses.push(t);
    const rv = reversals(simulate(presses, 8));
    const f = maxFlashesPerSec(rv);
    assert.ok(f <= 3, `間隔 ${iv.toFixed(2)} 秒連按：每秒 ${f} 次閃`);
    for (let i = 2; i < rv.length; i += 2) assert.ok(rv[i] - rv[i - 2] >= 2 * DWELL - 1e-9, `間隔 ${iv.toFixed(2)} 秒：兩次變暗相隔 ${(rv[i] - rv[i - 2]).toFixed(2)} 秒`);
  }
});

test('狂按時一直維持暗，不會一明一暗', () => {
  const presses = []; for (let t = 0.1; t < 3; t += 0.1) presses.push(t);
  const s = simulate(presses, 3).filter(p => p.t > 0.3 && p.t < 3);
  assert.ok(s.every(p => p.v > 0.99));
});

test('畫面接 dash_miss 事件、只畫在上飾帶、舊燈號不畫', () => {
  assert.match(html, /e\.type === 'sfx' && e\.a === 'dash_miss'\) sigMissHit\(SIG\);/);
  assert.match(html, /sigMissTick\(SIG, dtB\);/);
  assert.match(html, /if \(SIG\.on && !flip && SIG\.missV > \.001\)/);
  const line = html.match(/if \(e\.type === 'sfx' && e\.a === 'dash_miss'\)[^;]*;/)[0];
  const st = fresh(), run = new Function('e', 'SIG', 'sigMissHit', line);
  run({ type: 'sfx', a: 'dash', x: 0, z: 0 }, st, api.sigMissHit); assert.strictEqual(st.missT, 0, '成功的衝刺不暗');
  run({ type: 'sfx', a: 'dash_miss', x: 0, z: 0 }, st, api.sigMissHit); assert.strictEqual(st.missT, M.HOLD); assert.strictEqual(st.stats.misses, 1);
});
