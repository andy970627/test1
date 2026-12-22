// 12/22 方向提示改兩側漸層（使用者 12/18 選甲）：純函式檢查。左右對、背後兩側、起疑淡追殺濃、強度限速（光敏：不會左右交替閃）。
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), path = require('path');
const { EDGE, edgeTargets, edgeStep } = require('./feat-alertdir.js')._t;
const src = fs.readFileSync(path.join(__dirname, 'feat-alertdir.js'), 'utf8');

test('衛兵在右邊：右側亮、左側只留最低強度；左邊相反', () => {
  const r = edgeTargets([{ ang: Math.PI / 2, level: 2 }]), l = edgeTargets([{ ang: -Math.PI / 2, level: 2 }]);
  assert.ok(Math.abs(r.R - EDGE.A[2]) < 1e-6 && Math.abs(r.L - EDGE.A[2] * EDGE.FLOOR) < 1e-6);
  assert.ok(Math.abs(l.L - EDGE.A[2]) < 1e-6 && Math.abs(l.R - EDGE.A[2] * EDGE.FLOOR) < 1e-6);
});
test('衛兵在正後方：兩側一起亮；正前方：兩側都只有最低強度', () => {
  const b = edgeTargets([{ ang: Math.PI, level: 2 }]), f = edgeTargets([{ ang: 0, level: 2 }]);
  assert.ok(b.L > EDGE.A[2] * 0.99 && b.R > EDGE.A[2] * 0.99);
  assert.ok(Math.abs(f.L - EDGE.A[2] * EDGE.FLOOR) < 1e-6 && Math.abs(f.R - f.L) < 1e-9);
});
test('起疑比追殺淡；多名衛兵取各側最強；沒有燈亮的衛兵就是 0', () => {
  assert.ok(edgeTargets([{ ang: 1, level: 1 }]).R < edgeTargets([{ ang: 1, level: 2 }]).R);
  const m = edgeTargets([{ ang: Math.PI / 2, level: 1 }, { ang: -Math.PI / 2, level: 2 }]);
  assert.ok(Math.abs(m.L - EDGE.A[2]) < 1e-6 && m.R >= EDGE.A[1] - 1e-6);
  assert.deepStrictEqual(edgeTargets([]), { L: 0, R: 0 });
});
test('光敏：強度限速，從 0 到滿至少 SLEW 秒；衛兵每幀左右互換（甩滑鼠）擺幅也被壓小', () => {
  assert.ok(EDGE.SLEW >= 0.34);                       // 一次明暗來回至少 0.68 秒，每秒不到 1.5 次（門檻是每秒 3 次）
  const cur = { L: 0, R: 0 }; let t = 0;
  while (cur.R < 0.99 && t < 5) { edgeStep(cur, { L: 0, R: 1 }, 1 / 60); t += 1 / 60; }
  assert.ok(t >= EDGE.SLEW - 1 / 60 && t <= EDGE.SLEW + 2 / 60);
  const swing = every => {                             // 衛兵每 every 幀左右互換，穩定後右側強度的擺幅
    const c = { L: 0, R: 0 }; let lo = 9, hi = -9, maxJump = 0, prev = 0;
    for (let i = 0; i < 600; i++) {
      edgeStep(c, edgeTargets([{ ang: Math.floor(i / every) % 2 ? 1.5 : -1.5, level: 2 }]), 1 / 60);
      maxJump = Math.max(maxJump, Math.abs(c.R - prev)); prev = c.R;
      if (i > 120) { lo = Math.min(lo, c.R); hi = Math.max(hi, c.R); }
    }
    assert.ok(maxJump <= (1 / 60) / EDGE.SLEW + 1e-9);
    return hi - lo;
  };
  assert.ok(swing(1) <= 0.08);                         // 每幀互換：幾乎不動
  assert.ok(swing(7) <= 0.30);                         // 每秒來回約 4 次：擺幅不到滿強度的三成（不限速會是 0.67）
});
test('色號固定血紅 #B02A1E；舊方向弧留在 ?alertdir=arc；漸層畫布插在 #stage 後面（不蓋介面文字）', () => {
  assert.strictEqual(EDGE.BLOOD, '176,42,30');
  assert.match(src, /get\('alertdir'\) === 'arc'/);
  assert.match(src, /stage\.after\(ecv\)/);
});
