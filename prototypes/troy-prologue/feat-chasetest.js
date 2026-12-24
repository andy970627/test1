// 新功能檔：被追時連按上限的試玩輔助（12/24，規則串）。約定：docs/process/architecture.md 第 6 節。
//   規則在 risset.js 的 HUNT_MASH_CAP（index.html 讀 ?huntcap=2.5 轉給規則；沒帶＝照舊）。這裡只在試玩時多做兩件事，正式畫面什麼都不出現：
//   ?chase=1：每次開局（含重來）2 秒後，最近的衛兵直接來追，不必先想辦法被發現。
//   ?huntcap=…（0 也算）：左上方一行小字，被追時你每秒走幾公尺、追兵多快、離你多遠。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const CHASE_AT = 2, SPAN = 1.5;   // 開局幾秒後開始追；速度取最近幾秒的平均
  TF.chasetest = {
    init(host) {
      const CHASE = host.query.get('chase') === '1', SHOW = host.query.has('huntcap') && !host.query.has('pack');   // 報告候選版（?pack=）開著上限，但不出現量測小字
      if (!CHASE && !SHOW) return {};
      let el = null, seen = null, log = [];
      const nearest = (g) => {
        let best = null, bd = Infinity;
        for (const q of g.guards) {
          if (!q.active || q.state === 'down') continue;
          const d = Math.hypot(q.x - g.player.x, q.z - g.player.z);
          if (d < bd) { bd = d; best = q; }
        }
        return best && { q: best, d: bd };
      };
      return {
        start() { seen = null; log = []; },
        menu() { if (el) el.hidden = true; },
        frame({ playing }) {
          const g = host.game();
          if (el) el.hidden = true;
          if (!g || !playing || g.phase !== 'play' || g.time == null) return;
          if (CHASE && typeof g.forceHunt === 'function') {
            if (!seen || seen.g !== g || g.time < seen.t) seen = { g, t: g.time, done: false };
            if (!seen.done && g.time - seen.t >= CHASE_AT) { const n = nearest(g); if (n) g.forceHunt(n.q.id); seen.done = true; }
          }
          if (!SHOW) return;
          const P = g.player, last = log[log.length - 1];
          if (last && g.time < last.t) log = [];
          if (!log.length || g.time > log[log.length - 1].t) {
            const p = log[log.length - 1];
            log.push({ t: g.time, x: P.x, z: P.z, d: p ? p.d + Math.hypot(P.x - p.x, P.z - p.z) : 0 });
          }
          while (log.length > 2 && g.time - log[0].t > SPAN) log.shift();
          if (!g.hunted) return;
          if (!el) {
            el = document.createElement('div');
            el.style.cssText = 'position:absolute;left:24px;top:22%;font:600 18px/1.6 "Noto Sans TC",sans-serif;color:#e6dcc4;text-shadow:0 0 6px #000,0 0 2px #000;white-space:pre';
            host.layer.appendChild(el);
          }
          const a = log[0], b = log[log.length - 1], v = b.t > a.t ? (b.d - a.d) / (b.t - a.t) : 0, n = nearest(g), T = g.T;
          el.textContent = '你 ' + v.toFixed(1) + '　追兵 ' + T.HUNT_SPEED.toFixed(1) + ' 公尺／秒' + (n ? '\n離追兵 ' + n.d.toFixed(1) + ' 公尺' : '') + '\n連按上限 ' + (T.HUNT_MASH_CAP > 0 ? T.HUNT_MASH_CAP : '沒開');
          el.hidden = false;
        },
      };
    },
  };
})();
