// 底層試玩 L3：追兵與玩家的速度比表（12/11 量測角色）。只讀規則、不改數值。
// 在 Node 直接跑規則（risset.js）的追殺試驗場（lab=hunt：一名追兵從 6 公尺外開始追），玩家用四種走法逃，量實際速度與距離變化。
// 情境：直線逃（往遠離追兵的方向一直走，會撞到地圖邊牆）、繞圈逃（在廣場空地繞半徑 4 公尺的圈，不撞牆）。
// 用法：node tools/playtest-scan/speed-table.mjs [--md 輸出.md]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const R = require(path.join(repo, 'prototypes/troy-prologue/risset.js'));
const args = Object.fromEntries(process.argv.slice(2).reduce((a, s, i, all) => (s.startsWith('--') && a.push([s.slice(2), all[i + 1]]), a), []));
const MODES = [['still', '站著不動'], ['crouch', '蹲走（Alt）'], ['walk', '潛行'], ['run', '跑（Shift）']];

function sim(mode, how) {
  const g = R.createLevel({ t0: 0, lab: 'hunt', T: { MOVES_MODE: true } });
  const P = g.player, G = (g.guards || []).find(q => q.state !== 'down');
  const cx = P.x - 4, cz = P.z + 2, RAD = 4;                      // 繞圈中心：玩家西南方（追兵在北邊），半徑 4 公尺，避開廣場的牆與台座
  let t = 0; const dt = 1 / 60, tr = []; let wallT = null;
  for (let i = 0; i < 60 * 15; i++) {
    t += dt;
    let mx = 0, mz = 0;
    if (mode !== 'still') {
      if (how === 'line') { const dx = P.x - G.x, dz = P.z - G.z, d = Math.hypot(dx, dz) || 1; mx = dx / d; mz = dz / d; }
      else { const rx = P.x - cx, rz = P.z - cz, d = Math.hypot(rx, rz) || 1, pull = (d - RAD) * .5; mx = -rz / d - rx / d * pull; mz = rx / d - rz / d * pull; const n = Math.hypot(mx, mz) || 1; mx /= n; mz /= n; }
    }
    const px = P.x, pz = P.z, gx = G.x, gz = G.z;
    g.step(t, { yaw: 0, mx, mz, run: mode === 'run', crouch: mode === 'crouch' });
    const pv = Math.hypot(P.x - px, P.z - pz) / dt;
    if (mode !== 'still' && wallT == null && t > .3 && pv < .2) wallT = t;
    tr.push({ t, pv, gv: Math.hypot(G.x - gx, G.z - gz) / dt, gap: Math.hypot(P.x - G.x, P.z - G.z), phase: g.phase, hunted: !!g.hunted });
    if (g.phase !== 'play') break;
  }
  const med = a => { a = a.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };
  const last = tr[tr.length - 1];
  return {
    pv: +med(tr.filter(r => r.t < 2 && r.pv > .05).map(r => r.pv)).toFixed(2),
    gv: +med(tr.filter(r => r.t > 1.2 && r.gv > .05).map(r => r.gv)).toFixed(2),
    maxGap: +Math.max(...tr.map(r => r.gap)).toFixed(1),
    gap: [1, 2, 3, 4, 5, 6, 8, 10].map(s => { const r = tr.find(q => q.t >= s); return r ? +r.gap.toFixed(1) : null; }),
    caught: last.phase === 'fail' ? +last.t.toFixed(1) : null, wallT: wallT == null ? null : +wallT.toFixed(1), huntedEnd: last.hunted,
  };
}

const K = R.T, rows = [];
for (const how of ['line', 'circle']) for (const [m, name] of MODES) { if (how === 'circle' && m === 'still') continue; rows.push({ how, m, name, ...sim(m, how) }); }
const ratio = v => (v / K.HUNT_SPEED * 100).toFixed(0) + '%';
let md = `# 追兵與玩家速度比表（${new Date().toISOString().slice(0, 10)}，規則 risset.js 預設值，lab=hunt）\n\n`;
md += `## 常數\n\n| 項目 | 值 | 跟追兵比 |\n|---|---|---|\n`;
md += `| 潛行 WALK | ${K.WALK} m/秒 | ${ratio(K.WALK)} |\n| 跑 ＝ WALK × RUN_SPEED_MUL ${K.RUN_SPEED_MUL} | ${K.WALK * K.RUN_SPEED_MUL} m/秒 | ${ratio(K.WALK * K.RUN_SPEED_MUL)} |\n| 蹲走 ＝ WALK × CROUCH_SPEED_MUL ${K.CROUCH_SPEED_MUL} | ${K.WALK * K.CROUCH_SPEED_MUL} m/秒 | ${ratio(K.WALK * K.CROUCH_SPEED_MUL)} |\n`;
md += `| 追兵 HUNT_SPEED | ${K.HUNT_SPEED} m/秒 | 100% |\n| 追兵減速後（連踩 ${K.HUNT_STEP_ESCAPE} 拍，持續 ${K.HUNT_SLOW_DUR} 秒） | ${(K.HUNT_SPEED * K.HUNT_SLOW_MUL).toFixed(1)} m/秒 | — |\n`;
md += `| 被抓距離 CATCH_R | ${K.CATCH_R} m | — |\n| 盲區衝刺（平常／被追） | ${K.DASH}／${K.DASH_HUNT} m | — |\n| 躲影子不動多久甩掉 ESCAPE_STILL | ${K.ESCAPE_STILL} 秒 | — |\n\n`;
md += `## 實測（每 1/60 秒走一步，起點距離 6 公尺）\n\n| 逃法 | 走法 | 玩家速度 | 追兵速度 | 最遠拉開 | 第 1/2/3/4/5/6/8/10 秒的距離 | 撞牆停下 | 被抓 |\n|---|---|---|---|---|---|---|---|\n`;
for (const r of rows) md += `| ${r.how === 'line' ? '直線' : '繞圈'} | ${r.name} | ${r.pv} | ${r.gv} | ${r.maxGap} m | ${r.gap.map(v => v == null ? '—' : v).join(' / ')} | ${r.wallT == null ? '—' : r.wallT + ' 秒'} | ${r.caught == null ? '沒有（15 秒內）' : r.caught + ' 秒'} |\n`;
md += `\n讀法：直線跑（5.2）比追兵（3.0）快 73%，只要前面沒有牆就一直拉開，這就是「追不上」；被抓的情況是直線逃撞到牆停下，或繞圈時追兵從內圈抄近路。潛行（2.6）只比追兵慢 13%，6 公尺的距離要約 6 秒才被追上。\n`;
if (args.md) fs.writeFileSync(path.resolve(args.md), md);
console.log(md);
