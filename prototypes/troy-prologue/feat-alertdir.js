// 新功能檔：追殺脫身的畫面提示（12/15，規則串；參考《潛龍諜影 V》四點，只借機制）。約定：docs/process/architecture.md 第 6 節。
//   只讀規則狀態，不改規則、不叫聲音：
//   1 方向提示：燈亮（起疑、查看、高度警覺、追殺）的衛兵在你哪一側，畫面那一側淡淡變紅；在背後就兩側一起紅。起疑淡、追殺濃；不閃，強度慢慢變。
//     12/22 改（使用者 12/18 選甲；12/17 課堂回饋：原本的方向弧太像別的潛行遊戲，會蓋掉靠聽聲音的特色）。只給左右，細方向還是要聽。讀 hintSignals(game).alertDirs。
//     原型與比較：docs/design/2026-12-17-方向提示改兩側漸層.md。舊的方向弧：網址加 ?alertdir=arc。
//   2 補救拍：被發現後等的那一下低鼓（game.reflex.at），一圈往中間收，收到最小那一刻踩一步或點空白鍵。
//   3 警報倒數：game.huntCount（失去你的位置後過了幾圈），上方一排小陶片：暗紅＝還要撐的追殺圈、黃＝搜索圈，撐過一圈熄一片。
//   4 走法：game.manual.on（燈亮自己踩）時下方一行小字。
//   關掉對照：網址加 ?alertdir=0。整關的新規則本身用 ?hunt=old／?walk=old 退回。
(function () {
  'use strict';
  const TF = (typeof window !== 'undefined' ? window : globalThis).TroyFeatures = (typeof window !== 'undefined' ? window : globalThis).TroyFeatures || {};
  const COL = { 1: '232,196,64', 2: '170,40,28' };   // 舊方向弧與倒數陶片用：起疑亮黃（12/15 火把亮黃定案）、追殺暗紅
  // 兩側漸層的常數。色號固定（12/17 老師：主色寫成色號）：血紅 #B02A1E＝設計系統 --blood；墨色 #0E0806。
  const EDGE = {
    BLOOD: '176,42,30', INK: '14,8,6',
    WIDTH: 0.17,                 // 漸層帶寬＝畫面寬的 17%
    A: { 1: 0.42, 2: 0.82 },     // 最邊緣的不透明度：起疑、追殺
    INK_MUL: 0.8,                // 先墊一層墨色（亮牆前紅色才顯得出來），不透明度＝紅的 0.8 倍
    FLOOR: 0.18,                 // 另一側保留的最低強度（衛兵在正前方也看得到一點）
    SLEW: 0.45,                  // 秒：強度從 0 到滿最快要這麼久。出現、消失、換邊都受限，快速甩滑鼠也不會左右交替閃（光敏）
  };
  // dirs：[{ang（右正左負，±π 正後）, level 1 起疑／2 追殺}]；回傳左右兩側要到的不透明度 {L, R}
  function edgeTargets(dirs) {
    const out = { L: 0, R: 0 };
    for (const d of dirs || []) {
      const A = EDGE.A[d.level] || 0, s = Math.sin(d.ang), back = Math.max(0, -Math.cos(d.ang));
      const wR = Math.min(1, Math.max(EDGE.FLOOR, Math.max(0, s) + back * back));
      const wL = Math.min(1, Math.max(EDGE.FLOOR, Math.max(0, -s) + back * back));
      out.L = Math.max(out.L, A * wL); out.R = Math.max(out.R, A * wR);
    }
    return out;
  }
  // 目前強度 cur 往目標 tgt 走一步，一秒最多變 1／SLEW
  function edgeStep(cur, tgt, dt) {
    const m = Math.max(0, dt) / EDGE.SLEW;
    for (const k of ['L', 'R']) cur[k] += Math.max(-m, Math.min(m, tgt[k] - cur[k]));
    return cur;
  }
  function drawEdge(ctx, W, H, cur) {
    const w = W * EDGE.WIDTH;
    for (const side of ['L', 'R']) {
      const a = cur[side]; if (a < 0.01) continue;
      const x0 = side === 'L' ? 0 : W, x1 = side === 'L' ? w : W - w, x = Math.min(x0, x1);
      const k = ctx.createLinearGradient(x0, 0, x1, 0), ka = Math.min(0.75, a * EDGE.INK_MUL);
      k.addColorStop(0, 'rgba(' + EDGE.INK + ',' + ka.toFixed(3) + ')'); k.addColorStop(0.6, 'rgba(' + EDGE.INK + ',' + (ka * 0.35).toFixed(3) + ')'); k.addColorStop(1, 'rgba(' + EDGE.INK + ',0)');
      ctx.fillStyle = k; ctx.fillRect(x, 0, w, H);
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, 'rgba(' + EDGE.BLOOD + ',' + a.toFixed(3) + ')'); g.addColorStop(0.35, 'rgba(' + EDGE.BLOOD + ',' + (a * 0.5).toFixed(3) + ')');
      g.addColorStop(0.7, 'rgba(' + EDGE.BLOOD + ',' + (a * 0.14).toFixed(3) + ')'); g.addColorStop(1, 'rgba(' + EDGE.BLOOD + ',0)');
      ctx.fillStyle = g; ctx.fillRect(x, 0, w, H);
    }
  }
  TF.alertdir = {
    _t: { EDGE, edgeTargets, edgeStep },   // 純函式（Node 測試用）
    init(host) {
      const ARC = host.query && host.query.get('alertdir') === 'arc';   // 舊的方向弧
      let cv = null, ctx = null, label = null, ecv = null, ectx = null;
      const cur = { L: 0, R: 0 };
      const ensure = () => {
        if (cv) return;
        cv = document.createElement('canvas');
        cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
        host.layer.appendChild(cv); ctx = cv.getContext('2d');
        label = document.createElement('div');
        label.style.cssText = 'position:absolute;left:50%;bottom:max(17%,124px);transform:translateX(-50%);font:600 22px "Noto Serif TC",serif;color:#e6dcc4;text-shadow:0 0 6px #000,0 0 2px #000;display:none';
        label.textContent = '一步一步踩';
        host.layer.appendChild(label);
        // 兩側漸層另一張畫布，插在遊戲畫面（#stage）後面、介面文字前面，才不會蓋到區名和屏息條（接點登記在 architecture.md 6.5）
        const stage = host.$('stage');
        if (!ARC && stage && stage.after) {
          ecv = document.createElement('canvas');
          ecv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none';
          stage.after(ecv); ectx = ecv.getContext('2d');
        }
      };
      const edgeFrame = (dirs, live, dt) => {   // dt：這一幀的秒數（主檔給的，錄影固定時間步時也對）
        if (!ectx) return;
        if (!live) { cur.L = 0; cur.R = 0; } else edgeStep(cur, edgeTargets(dirs), Math.min(0.1, Number.isFinite(dt) ? dt : 0.016));
        const W = ecv.clientWidth, H = ecv.clientHeight;
        if (ecv.width !== W || ecv.height !== H) { ecv.width = W; ecv.height = H; }
        ectx.clearRect(0, 0, W, H); drawEdge(ectx, W, H, cur);
      };
      return {
        frame({ playing, dt }) {
          const g = host.game();
          ensure();
          const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
          if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
          const on = !!(g && playing && g.phase === 'play' && g.T && g.T.HUNT_MODE === 'mgs');
          label.style.display = g && playing && g.phase === 'play' && g.manual && g.manual.on ? 'block' : 'none';
          if (!on) { edgeFrame(null, false, dt); return; }
          const cx = W / 2, cy = H / 2, rx = W * 0.44, ry = H * 0.40;
          // 1 方向提示：兩側漸層（?alertdir=arc 是舊的方向弧）
          const S = host.rules.hintSignals(g);
          edgeFrame(S.alertDirs, true, dt);
          for (const a of ARC ? S.alertDirs || [] : []) {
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
          const R0 = g.reflex, now = host.heard().t;   // 1/1 照玩家聽到的時間縮（以前用程式時間，會比鼓早到底）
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
        menu() { if (ctx) ctx.clearRect(0, 0, cv.width, cv.height); if (label) label.style.display = 'none'; cur.L = 0; cur.R = 0; if (ectx) ectx.clearRect(0, 0, ecv.width, ecv.height); },
      };
    },
  };
  if (typeof module === 'object' && module.exports) module.exports = TF.alertdir;
})();
