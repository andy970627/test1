// 新功能檔：教「正面較容易被發現」（12/24 發表課老師：引導沒告訴玩家正面較容易被發現）。約定：docs/process/architecture.md 第 6 節。
//   離開木馬後第一次看到衛兵：右側出一張俯視小圖，畫他看得見的扇形、你現在站在哪一邊，走動時你的點跟著動。
//   之後第一次在他正面被他起疑，再出一次。一局最多兩次。預設關，?read=1 或 ?front=1 開。
//   和規則一致的地方（risset.js 感知段）：看見＝在他面向的左右各 T.FOV（60 度）內、在感知半徑內、你不在影子裡、中間沒有牆；
//   聽見不分方向，所以背後不寫「安全」。扇形角度直接讀 T.FOV，之後規則改了圖會跟著改。
//   只讀規則狀態，不改玩法數值、不加聲音。
(function () {
  'use strict';
  const NEAR = 14, FAR = 20;                         // 幾公尺內看到他就出；離這麼遠就收（只管這張圖，不是玩法數值）
  const MIN_S = 10, MAX_S = 18, SHOWS = 2;           // 至少停 10 秒、最多 18 秒；一局最多幾次
  const MAP_M = 10;                                  // 離他幾公尺時點走到最外側；最外側停在字的內側，不蓋字（圖要教的是方向，不是距離）

  /** 玩家在衛兵的哪一邊。ang：從他正前方量起的角度（右正左負，弧度）；front：在他看得到的角度裡 */
  function relate(q, pl, T, R) {
    const f = R.forward(q.yaw || 0), dx = pl.x - q.x, dz = pl.z - q.z, d = Math.hypot(dx, dz);
    const ang = Math.atan2(-dx * f.z + dz * f.x, dx * f.x + dz * f.z);
    return { d, ang, front: Math.abs(ang) <= T.FOV };
  }
  const SAY = {
    title: '正面容易被發現',
    front: '正面：看得見', back: '背後：只聽得見',
    you: { front: '你在他正面，靠近就會被看見', dark: '你在暗處，他看不見你', back: '你在他視線外，腳步要踩準' },
  };
  /** 小圖下面那一句：現在的位置會怎樣 */
  function status(rel, hidden) { return !rel.front ? 'back' : hidden ? 'dark' : 'front'; }

  /** 線段有沒有穿過高牆（矮掩體、細柱不算），寫法照規則的 wallBlocksSight */
  function blocked(walls, a, b) {
    const hit = r => {
      let u0 = 0, u1 = 1;
      for (const [s, d, lo, hi] of [[a.x, b.x - a.x, r.x0, r.x1], [a.z, b.z - a.z, r.z0, r.z1]]) {
        if (Math.abs(d) < 1e-9) { if (s < lo || s > hi) return false; continue; }
        const p = (lo - s) / d, q = (hi - s) / d;
        u0 = Math.max(u0, Math.min(p, q)); u1 = Math.min(u1, Math.max(p, q));
        if (u0 > u1) return false;
      }
      return true;
    };
    return walls.some(w => !w.low && !w.slim && (w.walkCore || [w]).some(hit));
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { relate, status, blocked, SAY }; return; }

  const TF = window.TroyFeatures = window.TroyFeatures || {};
  TF.front = {
    init(host) {
      if (!window.TroyRead || !window.TroyRead.front) return {};
      const css = document.createElement('style');
      css.textContent = `
.feat-front .fr { position: absolute; right: calc(24px + var(--sr, 0px)); top: 17%; width: max(230px, 38vh); padding: 1.5vh 1.6vh 1.7vh; box-sizing: border-box; text-align: center; color: #e6dcc4;
  background: rgba(12, 6, 4, .9); border: 1px solid rgba(230, 220, 196, .4); border-radius: 4px; font: 700 max(15px, 2.6vh)/1.4 var(--text, sans-serif); opacity: 0; transition: opacity .4s; }
.feat-front .fr.on { opacity: 1; }
.feat-front .fr h4 { margin: 0; font-size: max(18px, 3.2vh); line-height: 1.35; }
.feat-front .fr svg { display: block; width: 100%; }
.feat-front .fr text { font: 700 17px var(--text, sans-serif); text-anchor: middle; }
.feat-front .fr p { margin: .4vh 0 0; text-wrap: balance; }
.feat-front .fr[data-at=front] p { color: #f08a5c; }
@media (prefers-reduced-motion: reduce) { .feat-front .fr { transition: none; } }
`;
      document.head.appendChild(css);
      const fov = host.rules.T.FOV, RAD = 96, X = Math.sin(fov) * RAD, Y = -Math.cos(fov) * RAD;
      const box = document.createElement('div'); box.className = 'fr';
      box.innerHTML = `<h4>${SAY.title}</h4>
<svg viewBox="-112 -104 224 208" aria-hidden="true">
<circle r="${RAD}" fill="#2a1a12" stroke="#e6dcc4" stroke-opacity=".45" stroke-dasharray="5 6"/>
<path d="M0 0L${-X} ${Y}A${RAD} ${RAD} 0 0 1 ${X} ${Y}Z" fill="#b4512c"/>
<text y="-62" fill="#fff4dc">${SAY.front}</text><text y="66" fill="#e6dcc4">${SAY.back}</text>
<path d="M0 -21L9 -8H-9Z" fill="#e6dcc4"/><circle r="12" fill="#e6dcc4" stroke="#0c0604" stroke-width="2"/>
<g class="me"><circle r="9" fill="#ffd45e" stroke="#0c0604" stroke-width="3"/></g>
</svg><p></p>`;
      host.layer.appendChild(box);
      const me = box.querySelector('.me'), line = box.querySelector('p');
      const ST = { n: 0, id: null, t: 0, at: null, spotted: false };
      window.TroyFront = ST;                         // 自動驗證讀
      const hide = () => { ST.id = null; ST.at = null; box.classList.remove('on'); };
      const onScreen = q => {                        // 真的看得到他：在鏡頭前、畫面裡
        const v = host.view(), p = new v.THREE.Vector3(q.x, 1.4, q.z).project(v.camera);
        return p.z < 1 && Math.abs(p.x) < .9 && Math.abs(p.y) < .9;
      };
      const show = q => { ST.n++; ST.id = q.id; ST.t = 0; };
      return {
        start: hide,
        menu() { hide(); ST.n = 0; ST.spotted = false; },
        frame({ playing, dt }) {
          const g = host.game();
          box.style.visibility = playing ? '' : 'hidden';
          if (!g || !playing) return;
          if (g.phase !== 'play' || g.player.inBelly || g.hunted) { hide(); return; }
          const pl = g.player, live = g.guards.filter(q => q.active && q.state !== 'down');
          if (ST.id === null && ST.n < SHOWS) {
            const seen = live.filter(q => { const r = relate(q, pl, g.T, host.rules); return r.d <= NEAR && !blocked(g.level.walls, q, pl) && onScreen(q); })
              .sort((a, b) => Math.hypot(a.x - pl.x, a.z - pl.z) - Math.hypot(b.x - pl.x, b.z - pl.z));
            const caught = live.find(q => (q.state === 'suspicious' || q.state === 'checking') && relate(q, pl, g.T, host.rules).front && !blocked(g.level.walls, q, pl));
            if (ST.n === 0 && seen.length) show(seen[0]);
            else if (ST.n > 0 && !ST.spotted && caught) { ST.spotted = true; show(caught); }
          }
          const q = ST.id !== null && live.find(x => x.id === ST.id);
          if (!q) { hide(); return; }
          const r = relate(q, pl, g.T, host.rules);
          ST.t += dt;
          if (ST.t > MAX_S || (ST.t > MIN_S && (r.d > FAR || blocked(g.level.walls, q, pl)))) { hide(); return; }
          const k = (.25 + .18 * Math.min(1, r.d / MAP_M)) * RAD;
          me.setAttribute('transform', `translate(${(Math.sin(r.ang) * k).toFixed(1)} ${(-Math.cos(r.ang) * k).toFixed(1)})`);
          const at = status(r, !!pl.hidden);
          if (at !== ST.at) { ST.at = at; box.dataset.at = at; line.textContent = SAY.you[at]; }
          box.classList.add('on');
        },
      };
    },
  };
})();
