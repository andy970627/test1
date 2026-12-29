// 新功能檔：屏息時，畫面外的衛兵在畫面邊緣標出方向與遠近（12/23 試做，設計文件 docs/design/2026-12-22-判斷敵人位置.md 的方案乙）。
//   約定：docs/process/architecture.md 第 6 節。只讀規則狀態，不改規則、不叫聲音。
//   只在網址帶 ?breathedge=1 時開；沒帶＝什麼都不做（預設關，試玩版）。
//   做法：按住屏息 0.3 秒後，視線外（左右各約 50 度以外）、20 公尺內的衛兵，在畫面邊緣那個方向出現一組米白色的聲音波紋；
//     正後方在畫面底部。越近波紋越大越亮。衛兵每走一步波紋往外盪一下，站著不動的只留很淡的一道。放開屏息就淡掉。
//   視線內的衛兵不標：屏息時他腳下本來就有淡圈（主檔 guardStepRipples）。
//   顏色用屏息條的米白 #e6dcc4（安全、聽），不用紅：紅留給「被注意到了」的兩側漸層（feat-alertdir.js）。
//   波紋盪一下最快 0.4 秒一次、面積小、不閃；減少動態開著時不盪，只留靜止的弧。
(function () {
  'use strict';
  const TF = (typeof window !== 'undefined' ? window : globalThis).TroyFeatures = (typeof window !== 'undefined' ? window : globalThis).TroyFeatures || {};
  const BE = {
    R: 20,            // 公尺：這麼遠以內的衛兵才標
    VIEW: 0.87,       // 弧度（約 50 度）：和正前方的夾角小於這個算「看得到」，不標
    DELAY: 0.3,       // 秒：屏息這麼久之後才開始出現（停下來才換得到）
    FADE_IN: 0.35, FADE_OUT: 0.25,
    STEP: 0.7,        // 公尺：衛兵每走這麼遠算一步（和聲音的步頻同一個基準）
    PULSE_MIN: 0.4,   // 秒：同一名衛兵的波紋最快多久盪一次
    PULSE_DUR: 0.55,  // 秒：盪一下多久
    COL: '230,220,196',
  };
  // 純函式：這一刻要標哪些衛兵。回傳 [{id, ang（右正左負，±π 正後）, d, k（0～1，越近越大）}]，由近到遠
  function marks(game) {
    const out = [];
    if (!game || !game.player || !Array.isArray(game.guards)) return out;
    const pl = game.player, yaw = pl.yaw || 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    for (const q of game.guards) {
      if (!q || q.active === false || q.state === 'down' || !Number.isFinite(q.x) || !Number.isFinite(q.z)) continue;
      const dx = q.x - pl.x, dz = q.z - pl.z, d = Math.hypot(dx, dz);
      if (d < 0.3 || d > BE.R) continue;
      const ang = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
      if (Math.abs(ang) < BE.VIEW) continue;
      out.push({ id: q.id, x: q.x, z: q.z, ang, d, k: Math.max(0, Math.min(1, 1 - (d - 2) / (BE.R - 2))) });
    }
    return out.sort((a, b) => a.d - b.d);
  }
  // 純函式：方向角 → 畫面上的位置（橢圓上；0＝上方正中，右正，±π＝底部正中）與朝外的單位向量
  function place(ang, W, H) {
    const s = Math.sin(ang), c = Math.cos(ang);
    return { x: W / 2 + s * W * 0.46, y: H / 2 - c * H * 0.42, nx: s, ny: -c };
  }
  function drawMark(ctx, p, k, alpha, pulse, still) {
    const base = 18 + 26 * k, rot = Math.atan2(p.ny, p.nx);
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      // 三道同心短弧，開口朝畫面中心，像聲音從外面傳進來；pulse 0→1 時整組往內盪
      const r = base + i * (11 + 7 * k) + (still ? 0 : pulse * 12);
      const a = alpha * (0.45 + 0.55 * k) * (1 - i * 0.28) * (still ? 0.75 : 0.55 + 0.45 * (1 - pulse));
      if (a < 0.02) continue;
      const cx = p.x + p.nx * (base + 26), cy = p.y + p.ny * (base + 26);
      ctx.strokeStyle = 'rgba(14,8,6,' + Math.min(0.85, a).toFixed(3) + ')'; ctx.lineWidth = 9 + 4 * k;
      ctx.beginPath(); ctx.arc(cx, cy, r + 26, rot + Math.PI - 0.62, rot + Math.PI + 0.62); ctx.stroke();
      ctx.strokeStyle = 'rgba(' + BE.COL + ',' + a.toFixed(3) + ')'; ctx.lineWidth = 3.5 + 3 * k;
      ctx.beginPath(); ctx.arc(cx, cy, r + 26, rot + Math.PI - 0.62, rot + Math.PI + 0.62); ctx.stroke();
    }
  }
  TF.breathedge = {
    _t: { BE, marks, place },   // 純函式（Node 測試用）
    init(host) {
      if (!host.query || host.query.get('breathedge') !== '1' || typeof document === 'undefined') return {};
      let cv = null, ctx = null, held = 0, alpha = 0;
      const seen = new Map();   // 衛兵 id → {x, z, acc（累積走了多遠）, pt（上次盪的時間）, p0（這次盪從何時開始）}
      const clear = () => { if (ctx) ctx.clearRect(0, 0, cv.width, cv.height); };
      return {
        frame({ playing, dt, nowMs }) {
          const g = host.game();
          if (!cv) { cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; host.layer.appendChild(cv); ctx = cv.getContext('2d'); }
          const d = Math.min(0.1, Number.isFinite(dt) ? dt : 0.016), t = (Number.isFinite(nowMs) ? nowMs : performance.now()) / 1000;
          const on = !!(g && playing && g.phase === 'play' && g.player && g.player.breathing && !g.player.inBelly);
          held = on ? held + d : 0;
          alpha = Math.max(0, Math.min(1, alpha + (on && held >= BE.DELAY ? d / BE.FADE_IN : -d / BE.FADE_OUT)));
          // 步子照樣記（沒屏息時也記），屏住那一刻波紋才不會全部同時盪
          const list = g && g.phase === 'play' ? marks(g) : [];
          for (const m of list) {
            let s = seen.get(m.id);
            if (!s) { s = { x: m.x, z: m.z, acc: 0, pt: -1e9, p0: -1e9 }; seen.set(m.id, s); }
            const mv = Math.hypot(m.x - s.x, m.z - s.z);
            if (mv < 3) s.acc += mv;   // 瞬移（重來、換區）不算
            s.x = m.x; s.z = m.z;
            if (s.acc >= BE.STEP) { s.acc = 0; if (t - s.pt >= BE.PULSE_MIN) { s.pt = t; s.p0 = t; } }
          }
          const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
          if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
          if (alpha < 0.01) return;
          const still = host.reduced();
          for (const m of list.slice(0, 4)) {   // 最多標最近的四名，畫面不亂
            const s = seen.get(m.id), u = s ? (t - s.p0) / BE.PULSE_DUR : 9;
            const moving = u >= 0 && u < 3;     // 最近有在走
            drawMark(ctx, place(m.ang, W, H), m.k, alpha * (moving ? 1 : 0.45), u >= 0 && u < 1 ? u : 1, still);
          }
        },
        menu() { clear(); held = 0; alpha = 0; seen.clear(); },
      };
    },
  };
  if (typeof module === 'object' && module.exports) module.exports = TF.breathedge;
})();
