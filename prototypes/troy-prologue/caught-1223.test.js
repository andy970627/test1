// 12/23 被抓那一聲四版（CAUGHT_MODE）：預設維持現行；三版試聽都走同一個限制器匯流排，照樣停掉警覺嗡鳴
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { CONST: C } = require('./audio.js'), src = fs.readFileSync(path.join(__dirname, 'audio.js'), 'utf8');

test('預設是現行的重擊加警鐘', () => { assert.equal(C.CAUGHT_MODE, 'bell'); });
test('選到的那版接手，其他情況走現行；進來一律先停嗡鳴', () => {
  const body = /caught: (function \(t\) \{[\s\S]*?\n      \}),/.exec(src)[1];
  const run = (mode) => { const L = [], f = (n) => () => L.push(n), fn = new Function('C', 'CAUGHT', 'CUES', 'stopAlertedDrone', 'failCueBus', 'tone', 'noise', 'return ' + body)({ CAUGHT_MODE: mode }, { grab: f('grab') }, { bell: f('bell') }, f('stop'), () => ({}), f('tone'), f('noise')); fn(1); return L; };
  assert.deepEqual(run('grab'), ['stop', 'grab']);
  assert.deepEqual(run('bell'), ['stop', 'tone', 'noise', 'bell']);
  assert.deepEqual(run('打錯'), ['stop', 'tone', 'noise', 'bell']);
});
test('三版都只接被抓的匯流排（不繞過限制器），音效時長在 3.5 秒內', () => {
  const body = src.slice(src.indexOf('    var CAUGHT = {'), src.indexOf('    var CUES = {'));
  assert.ok(!/cueBus|master|comp\b|destination/.test(body));
  const ends = {}; let k, out = {};
  const filter = { frequency: {}, Q: {}, connect(o) { assert.equal(o, out); } };
  const add = (o, e) => { assert.ok(o === out || o === filter); ends[k] = Math.max(ends[k] || 0, e); };
  const CAUGHT = new Function('ctx', 'tone', 'noise', 'playHit', body + 'return CAUGHT;')({ createBiquadFilter: () => filter },
    (o, t, ty, a, b, gl, p, at, d) => add(o, t + at + d), (o, t, ty, f, q, p, at, d) => add(o, t + at + d), (o, x, t) => add(o, t + 0.7));
  assert.deepEqual(Object.keys(CAUGHT), ['grab', 'drumstop', 'horn']);
  for (k of Object.keys(CAUGHT)) { CAUGHT[k](0, out); assert.ok(ends[k] > 0.3 && ends[k] < 3.5, k + ' ' + ends[k]); }
});
