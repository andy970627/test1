// 執行：node --test prototypes/troy-prologue/patrol-blockers.test.js
// 檢查三個關卡（level-troy.js、level-troy-demo.js、level-troy-final.js）所有衛兵的巡邏路線：
// 每個路點與每段相鄰路點之間的線段（多點路線含最後一點回到第一點，照 risset.js 的 (wp + 1) % route.length 迴圈），
// 沿線段每 0.1 公尺取樣，確認半徑 R.T.BODY_R（0.3）的圓不會碰到任何擋路物（level.walls；open 模式含 walkCore）。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./risset.js');

const BODY_R = R.T.BODY_R;
const SAMPLE_STEP = 0.1;

const LEVELS = [
  { file: 'level-troy.js', data: require('./level-troy.js') },
  { file: 'level-troy-demo.js', data: require('./level-troy-demo.js') },
  { file: 'level-troy-final.js', data: require('./level-troy-final.js') }
];

// 同 risset.js 的 circleHitsRect（第 707 行）
function circleHitsRect(x, z, rad, r) {
  const cx = Math.max(r.x0, Math.min(x, r.x1));
  const cz = Math.max(r.z0, Math.min(z, r.z1));
  return (x - cx) * (x - cx) + (z - cz) * (z - cz) < rad * rad;
}

// 同 risset.js 的 blocked()（第 1512 行）：
// 擋路物固定讀 level.walls；在 TERRAIN_MODE 'open' 且牆有 walkCore 時改用 walkCore 內的矩形。
function hitWalls(level, x, z, rad, open) {
  const hits = [];
  for (const w of level.walls) {
    const rects = open && Array.isArray(w.walkCore) ? w.walkCore : [w];
    if (rects.some((r) => circleHitsRect(x, z, rad, r))) hits.push(w);
  }
  return hits;
}

function fmtPt(p) {
  const f = (v) => (Number.isInteger(v) ? String(v) : String(+v.toFixed(2)));
  return `(${f(p.x)}, ${f(p.z)})`;
}

function patrolSegments(route) {
  if (route.length <= 1) return [];
  if (route.length === 2) return [[route[0], route[1]]];
  const segs = [];
  for (let i = 0; i < route.length; i++) {
    segs.push([route[i], route[(i + 1) % route.length]]);
  }
  return segs;
}

function sampleSegment(a, b, step = SAMPLE_STEP) {
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(1, Math.ceil(dist / step));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    pts.push({ x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u });
  }
  return pts;
}

function checkGuardPatrol(level, guard) {
  const hasArea = Array.isArray(level.zones) && level.zones.some((z) => z && z.area);
  const hasWalkCore = level.walls.some((w) => Array.isArray(w.walkCore));
  const modes = hasArea && hasWalkCore ? [false, true] : [false];
  const issues = [];
  const seen = new Set();
  const record = (key, msg) => {
    if (!seen.has(key)) {
      seen.add(key);
      issues.push(msg);
    }
  };

  for (const open of modes) {
    // 1. 檢查每個路點
    guard.route.forEach((pt, idx) => {
      for (const w of hitWalls(level, pt.x, pt.z, BODY_R, open)) {
        const name = w.name || '(未命名)';
        const key = `wp:${idx}:${name}`;
        record(key, `路點 #${idx} ${fmtPt(pt)} 碰到「${name}」`);
      }
    });

    // 2. 檢查每段相鄰路點線段（3 點以上含最後一點回到第一點）
    for (const [a, b] of patrolSegments(guard.route)) {
      const segLabel = `${fmtPt(a)}→${fmtPt(b)}`;
      for (const pt of sampleSegment(a, b)) {
        for (const w of hitWalls(level, pt.x, pt.z, BODY_R, open)) {
          const name = w.name || '(未命名)';
          const key = `seg:${segLabel}:${name}`;
          record(key, `線段 ${segLabel} 在 ${fmtPt(pt)} 碰到「${name}」`);
        }
      }
    }
  }

  return issues;
}

for (const { file, data } of LEVELS) {
  const level = R.resolveLevel(data);
  for (const guard of level.guards) {
    test(`${file}｜衛兵 ${guard.id} 巡邏路線不碰擋路物（半徑 ${BODY_R}）`, () => {
      const issues = checkGuardPatrol(level, guard);
      assert.equal(
        issues.length,
        0,
        `${file} 衛兵 ${guard.id} 巡邏路線碰到擋路物：\n  - ${issues.join('\n  - ')}`
      );
    });
  }
}
