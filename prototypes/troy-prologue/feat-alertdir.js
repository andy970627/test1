// 新功能檔：追殺脫身的畫面提示（12/15，規則串；參考《潛龍諜影 V》四點，只借機制）。約定：docs/process/architecture.md 第 6 節。
//   只讀規則狀態，不改規則、不叫聲音：
//   1 方向提示：燈亮（起疑、查看、高度警覺、追殺）的衛兵在你哪個方向，畫面邊緣一段弧（起疑亮黃、追殺暗紅；穩定不閃）。讀 hintSignals(game).alertDirs。
//   2 補救拍：被發現後等的那一下低鼓（game.reflex.at），一圈往中間收，收到最小那一刻踩一步或點空白鍵。
//   3 警報倒數：game.huntCount（失去你的位置後過了幾圈），上方一排小陶片：暗紅＝還要撐的追殺圈、黃＝搜索圈，撐過一圈熄一片。
//   4 走法：game.manual.on（燈亮自己踩）時下方一行小字。
//   關掉對照：網址加 ?alertdir=0。整關的新規則本身用 ?hunt=old／?walk=old 退回。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const COL = { 1: '232,196,64', 2: '170,40,28' };   // 起疑亮黃（12/15 火把亮黃定案）、追殺暗紅
  TF.alertdir = {
    init(host) {
      let cv = null, ctx = null, label = null;
      const ensure = () => {
        if (cv) return;
        cv = document.createElement('canvas');
        cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
        host.layer.appendChild(cv); ctx = cv.getContext('2d');
        label = document.createElement('div');
        label.style.cssText = 'position:absolute;left:50%;bottom:9%;transform:translateX(-50%);font:600 22px "Noto Serif TC",serif;color:#e6dcc4;text-shadow:0 0 6px #000,0 0 2px #000;display:none';
        label.textContent = '一步一步踩';
        host.layer.appendChild(label);
      };
      return {
        frame({ playing }) {
          const g = host.game();
          ensure();
          const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
          if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
          const on = !!(g && playing && g.phase === 'play' && g.T && g.T.HUNT_MODE === 'mgs');
          label.style.display = g && playing && g.phase === 'play' && g.manual && g.manual.on ? 'block' : 'none';
          if (!on) return;
          const cx = W / 2, cy = H / 2, rx = W * 0.44, ry = H * 0.40;
          // 1 方向弧
          const S = host.rules.hintSignals(g);
          for (const a of S.alertDirs || []) {
            const k = a.level === 2 ? 1 : 0.55 + 0.45 * Math.min(1, a.susp || 0);
            ctx.strokeStyle = 'rgba(' + COL[a.level] + ',' + (0.35 + 0.5 * k).toFixed(2) + ')';
            ctx.lineWidth = a.level === 2 ? 12 : 9; ctx.lineCap = 'round';
            ctx.beginPath();
            const span = 0.32;
            for (let i = 0; i <= 12; i++) {
              const u = a.ang - span / 2 + span * i / 12;   // 0＝正前方（畫面上方），右正
              const x = cx + Math.sin(u) * rx, y = cy - Math.cos(u) * ry;
              if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
            }
            ctx.stroke();
          }
          // 2 補救拍
          const R0 = g.reflex, now = host.now();
          if (R0 && now != null) {
            const span = Math.max(0.3, R0.at - R0.from), u = Math.max(0, (R0.at - now) / span);
            const r = 26 + 150 * u;
            ctx.strokeStyle = 'rgba(230,220,196,0.9)'; ctx.lineWidth = 4;
            ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
            ctx.strokeStyle = 'rgba(232,196,64,0.9)'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(cx, cy, 26, 0, Math.PI * 2); ctx.stroke();
          }
          // 3 警報倒數
          const C = g.huntCount;
          if (C && g.hunted && !R0) {
            const tot = C.lose + C.search, w = 22, gap = 8, x0 = cx - (tot * w + (tot - 1) * gap) / 2, y0 = H * 0.11;
            for (let i = 0; i < tot; i++) {
              const lit = i >= C.n, col = i < C.lose ? COL[2] : COL[1];
              ctx.fillStyle = 'rgba(' + col + ',' + (lit ? 0.9 : 0.18) + ')';
              ctx.strokeStyle = 'rgba(10,7,5,0.8)'; ctx.lineWidth = 2;
              ctx.beginPath(); ctx.ellipse(x0 + i * (w + gap) + w / 2, y0, w / 2, w / 3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            }
          }
        },
        menu() { if (ctx) ctx.clearRect(0, 0, cv.width, cv.height); if (label) label.style.display = 'none'; },
      };
    },
  };
})();
