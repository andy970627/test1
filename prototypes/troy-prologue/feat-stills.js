// 新功能檔：開場六定格（畫面角色）。約定：docs/process/architecture.md 第 6 節「新功能檔怎麼接主檔」。
// 設計：docs/process/design-ideation-2026-12-03-ui-scene.md 第 2.3 節方向乙；決定 docs/decisions/2026-12-07-開場改六定格.md、…開場六定格用遊戲內截圖.md
//   開場鏡頭動畫（?intro=cam）改成六個固定鏡位硬切：木馬 → 城門，順著玩家要走的方向，每格只教一件事，合計約 20 秒。
//   預設不開（不影響現行開場）：網址加 ?stills=1 才換掉沿街飛；?stills=0 或沒帶＝照舊。要搭配 ?intro=cam 才會演。
//   鏡位全從關卡資料算（木馬、衛兵、城門門閂），衛兵是真的在巡邏：每格切進去的那一刻對準那名衛兵當下的位置，之後鏡頭只慢慢往前推。
//   上下黑邊（電影感）＋上邊一行旁白；按 Esc、空白鍵或「略過」照舊跳過。不碰規則、不改玩法數值、不加新聲音。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  // 六格：秒數、旁白（第三人稱、只描述；故事元素：木馬、城門、慶宴【經典】，格的順序與鏡位【改編】）
  const SHOTS = [
    { id: 'horse', sec: 3, text: '木馬立在城裡。' },
    { id: 'torch', sec: 3, text: '一支火把在它腳下來回。' },
    { id: 'feast', sec: 3, text: '酒還沒喝完的街，火還亮著。' },
    { id: 'back', sec: 3.5, text: '窄巷裡，有人背對著來路。' },
    { id: 'dark', sec: 3.5, text: '再過去，沒有火。' },
    { id: 'gate', sec: 4, text: '城門關著。門外，有人在等。' },
  ];
  const PUSH = .07;          // 每格鏡頭往看的方向推進的比例（減少動態時不推）
  const BAND_T = 64 / 1080, BAND_B = 84 / 1080;   // 黑邊高度（畫面高度的比例），和回紋帶（feat-frieze）同一組

  TF.stills = {
    init(host) {
      const q = host.query;
      if (q.get('stills') !== '1') return {};       // 預設關：不換開場
      const { THREE, camera } = host.view();
      const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
      const num = (v, d) => (Number.isFinite(+v) ? +v : d);

      // ---- 畫面上的黑邊與旁白 ----
      const css = document.createElement('style');
      css.textContent = `
.feat-stills { position: absolute; inset: 0; display: none; }
.feat-stills.on { display: block; }
.feat-stills .fs-band { position: absolute; left: 0; right: 0; background: #0a0604; }
.feat-stills .fs-top { top: 0; height: max(36px, ${(BAND_T * 100).toFixed(3)}vh); border-bottom: 1px solid rgba(184, 100, 58, .55); display: flex; align-items: center; justify-content: center; }
.feat-stills .fs-bot { bottom: 0; height: max(47px, ${(BAND_B * 100).toFixed(3)}vh); border-top: 1px solid rgba(184, 100, 58, .55); }
.feat-stills .fs-cap { color: #e6dcc4; font-family: var(--font-story, "LXGW WenKai TC", serif); font-weight: 700; font-size: max(15px, ${(24 / 1080 * 100).toFixed(3)}vh); letter-spacing: .06em; white-space: nowrap; }
.feat-stills .fs-no { position: absolute; left: max(18px, 1.7vw); top: 50%; transform: translateY(-50%); color: rgba(230, 220, 196, .55); font-family: var(--font-title, serif); font-size: max(11px, ${(16 / 1080 * 100).toFixed(3)}vh); letter-spacing: .2em; }
`;
      document.head.appendChild(css);
      const L = host.layer;
      L.innerHTML = '<div class="fs-band fs-top"><span class="fs-no"></span><span class="fs-cap"></span></div><div class="fs-band fs-bot"></div>';
      const cap = L.querySelector('.fs-cap'), no = L.querySelector('.fs-no');
      const NUM = ['一', '二', '三', '四', '五', '六'];

      // ---- 鏡位：從關卡資料與衛兵當下位置算 ----
      const guardsOf = (g, zone) => (Array.isArray(g && g.guards) ? g.guards : []).filter(G => G && G.zone === zone && G.active !== false);
      const guardById = (g, id) => (Array.isArray(g && g.guards) ? g.guards : []).find(G => G && G.id === id);
      const levelGuard = (Lv, id) => (Array.isArray(Lv.guards) ? Lv.guards : []).find(G => G && G.id === id);
      function shotPose(id, g) {
        const Lv = g.level || {}, H = Lv.horse || {}, gate = Lv.gate || {};
        const hc = { x: (num(H.x0, 4.5) + num(H.x1, 12.5)) / 2, z: (num(H.z0, 13) + num(H.z1, 17)) / 2 };
        if (id === 'horse') {                    // ① 木馬前，低角度仰看（從玩家爬下來那一側）
          const d = H.camSide || H.drop || { x: hc.x + 4, z: hc.z + 3 }, dx = d.x - hc.x, dz = d.z - hc.z, n = Math.hypot(dx, dz) || 1;
          return { pos: V3(hc.x + dx / n * 8.5, .7, hc.z + dz / n * 8.5), look: V3(hc.x, 3.2, hc.z) };
        }
        if (id === 'torch') {                    // ② 木馬下，人眼高度的側面，看著拿火把來回走的那名衛兵
          const G = guardById(g, 'g2') || guardsOf(g, 2)[0];
          const t = G ? { x: G.x, z: G.z } : { x: 8, z: 11 };
          return { pos: V3(t.x + 6.5, 1.7, t.z - 4.5), look: V3(t.x, 1.3, t.z) };
        }
        if (id === 'feast') {                    // ③ 廣場上空斜看，帶到慶宴的街（火盆最多、人最多）
          return { pos: V3(21, 12.5, 27), look: V3(39, 0, 11) };
        }
        if (id === 'back') {                     // ④ 窄巷：從站崗衛兵的背後看（站崗＝巡邏點只有一點，朝 yaw）
          const LG = levelGuard(Lv, 'g5a') || (Array.isArray(Lv.guards) ? Lv.guards : []).find(G => G.zone === 5 && G.route && G.route.length === 1);
          const G = (LG && guardById(g, LG.id)) || null;
          const p = G ? { x: G.x, z: G.z } : (LG ? LG.route[0] : { x: 58, z: 23 });
          const yaw = num(G && G.yaw, num(LG && LG.yaw, -Math.PI / 2)), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
          return { pos: V3(p.x - fx * 4.2 + fz * .9, 1.75, p.z - fz * 4.2 - fx * .9), look: V3(p.x + fx * 2, 1.35, p.z + fz * 2) };
        }
        if (id === 'dark') {                     // ⑤ 後街入口，人眼高度：幾乎全黑，只有巡邏的火在動
          const Z = (Lv.zones || [])[6], s = (Z && Z.start) || { x: 67.5, z: 26 };
          return { pos: V3(num(s.x, 67.5), 1.7, num(s.z, 26)), look: V3(73.5, 1.2, 17) };
        }
        // ⑥ 城門內，正對門閂
        const la = gate.latch || { x: 88.6, z: 15 }, gx = (num(gate.x0, 89.8) + num(gate.x1, 90)) / 2;
        const s = gx >= la.x ? -1 : 1;            // 城內在門閂那一側
        return { pos: V3(la.x + s * 4.6, 1.9, la.z + .5), look: V3(gx, 3.4, la.z) };   // 4.6 公尺：站在城門前的石墩後面，石墩不擋畫面
      }

      // ---- 演出狀態 ----
      const ST = { on: false, i: -1, t0: 0, pose: null, total: SHOTS.reduce((a, s) => a + s.sec, 0), cuts: [], tmp: V3(0, 0, 0) };
      window.TroyStills = ST;                     // 自動驗證讀（目前第幾格、切換紀錄）；不是給別的功能用的介面
      const startAt = [];
      SHOTS.reduce((a, s) => { startAt.push(a); return a + s.sec; }, 0);
      function stop() { ST.on = false; ST.i = -1; L.classList.remove('on'); }

      return {
        view() {
          const g = host.game();
          if (!host.cam.active() || !g || !g.level) { if (ST.on) stop(); return; }
          if (!ST.on) { ST.on = true; ST.i = -1; ST.cuts = []; L.classList.add('on'); }
          const t = Math.min(host.cam.elapsed(), ST.total);
          let i = 0; while (i + 1 < SHOTS.length && t >= startAt[i + 1]) i++;
          if (i !== ST.i) {                       // 硬切：換鏡位、換旁白
            ST.i = i; ST.pose = shotPose(SHOTS[i].id, g);
            cap.textContent = SHOTS[i].text; no.textContent = NUM[i] + '／六';
            ST.cuts.push({ i, id: SHOTS[i].id, t: +t.toFixed(2) });
          }
          const P = ST.pose, k = host.reduced() ? 0 : Math.min(1, (t - startAt[i]) / SHOTS[i].sec) * PUSH;
          ST.tmp.copy(P.look).sub(P.pos).multiplyScalar(k).add(P.pos);
          camera.position.copy(ST.tmp);
          camera.lookAt(P.look);
          // 演完：這一幀仍用最後一格的鏡位算圖（不然會閃一幀沿街飛的高處畫面），收掉之後主檔下一幀換回腹中
          if (host.cam.elapsed() >= ST.total) { host.cam.end(); stop(); }
        },
        menu() { stop(); },
      };
    },
  };
})();
