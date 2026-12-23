// 新功能檔：自動玩（12/23，量測串；使用者要「加一個開關讓程式自動玩，直接看各個設計的效果、比較新舊，還能半路接手」）。約定：docs/process/architecture.md 第 6 節。
//   只在網址帶 ?auto=1（一開就自動玩）或 ?auto=0（先自己玩，按 T 才換程式）時開；沒帶＝什麼都不做。
//   程式玩家不是新寫的：規則角色的 bot.js＋量測的 feet-player.js（難度量測、整關流程檢查用的同一位），開了才下載。
//   這裡多做的事：把它的左右腳換成兩指／一鍵換檔的按法、演特定情況（被追、撞人、屏息…）、平滑轉頭、畫出它現在按哪個鍵。
//   接手：按任何一個遊戲按鍵或點一下畫面就換你；按 T 交還給程式。
//   面板：[ ] 換同一題的版本，− ＝ 換題目。換版會重新載入，但起點和程式玩家的亂數都一樣，才比得準。題目清單在 autoplay-designs.js。
(function () {
  'use strict';
  const W = typeof window !== 'undefined' ? window : globalThis, TF = W.TroyFeatures = W.TroyFeatures || {};
  const SEED = 7, SIGMA = 0.03, RETRY_S = 3;   // 程式玩家的亂數、踩拍誤差秒數、失敗畫面停幾秒再重來
  const TURN = 6, TURN_MAX = 3.5, DEAD = 0.14, HOLD = 0.35, HOLD_BACK = 1.4;   // 轉頭：反應快慢、每秒最多轉幾弧度（約 200 度）、差多少以內不轉（約 8 度）、想轉多久才轉、剛轉完要回頭等多久（秒）
  const PLAY_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyJ', 'KeyK', 'KeyE', 'KeyQ', 'KeyV', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight']);
  const KEYMAP = {   // 每一套按法：左腳、右腳、衝刺、屏息要亮哪個鍵
    left: ['D', 'F', 'D＋F', '空白鍵'], hit: ['D', 'F', '左鍵', '空白鍵'], mouse: ['左鍵', '右鍵', '左鍵＋右鍵', '空白鍵'], kbd: ['F', 'J', 'F＋J', '空白鍵'], fj: ['F', 'J', 'F＋J', '空白鍵'],
    duo: ['F', '左鍵', 'F＋左鍵', '右鍵'], thumb: ['空白鍵', 'F', '空白鍵＋F', '右鍵'], gear: ['空白鍵', 'W', '空白鍵', '右鍵'], layer: ['空白鍵', 'W', '空白鍵＋W', '右鍵'],
  };
  const KIND = { pick: '要你選', apply: '建議直接套用', done: '已在遊戲裡' };

  /** 依序載入給 Node 寫的檔案（module.exports），不改檔案本身：暫時放一個 module 和 require 給它。 */
  function loadNode(files, R) {
    return files.reduce((p, f) => p.then((out) => new Promise((ok, bad) => {
      const s = document.createElement('script'), m0 = window.module, r0 = window.require, mod = { exports: {} };
      const back = () => { window.module = m0; window.require = r0; if (m0 === undefined) delete window.module; if (r0 === undefined) delete window.require; };
      window.module = mod; window.require = () => R;
      s.onload = () => { back(); Object.assign(out, mod.exports); ok(out); };
      s.onerror = () => { back(); bad(new Error('載不到 ' + f)); };
      s.src = f; document.head.appendChild(s);
    })), Promise.resolve({}));
  }

  const wrap = (d) => Math.atan2(Math.sin(d), Math.cos(d));
  /** 決定要看哪裡：差一點點不轉（真人不會一直微調）；想往那邊要持續一下才轉，剛轉過去又要轉回來的等更久——閃一下、退一步用側移，不甩頭。 */
  function headTo(s, want, t) {
    if (s.yaw == null) { s.yaw = want; return; }
    const d = wrap(want - s.yaw);
    if (Math.abs(d) < DEAD) { s.wish = null; return; }
    if (s.wish == null || Math.abs(wrap(want - s.wish)) > 0.5) { s.wish = want; s.wishT = t; }
    const back = s.turned && Math.sign(d) !== Math.sign(s.turned) && Math.abs(d) > 0.4 && t - s.turnedT < 3;
    if (t - s.wishT >= (back ? HOLD_BACK : HOLD)) { s.yaw = want; s.wish = null; s.turned = d; s.turnedT = t; }
  }
  /** 轉頭的動作：慢慢起、慢慢停、不超過頭（臨界阻尼彈簧），最快每秒 TURN_MAX。 */
  function turnHead(yaw, v, to, dt) {
    const n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n;
    for (let i = 0; i < n; i++) { v += (TURN * TURN * wrap(to - yaw) - 2 * TURN * v) * h; v = Math.max(-TURN_MAX, Math.min(TURN_MAX, v)); yaw += v * h; }
    return { yaw, v };
  }

  /** 把左右腳玩家的輸出換成兩指（layer）或一鍵換檔（gear）的輸入：方向照原本，按的時間改成那條鼓的拍點。 */
  function makeLayerPlayer(R, base, one) {
    let dir = null, until = -9, next = null, nextF = null, last = -9;
    const beat = (g, t, k, from) => { const q = k == null ? [] : R.layerBeatsIn(Math.max(t, from), t + 3, g, k); return q.length ? q[0].t : null; };
    return (g) => {
      const a = base(g), t = g.time, K = g.T, out = { mx: 0, mz: 0, breath: !!a.breath, breathNow: !!a.breath, takedown: a.takedown, calm: a.calm, look: a.look };
      if (a.mx || a.mz) { dir = { mx: a.mx, mz: a.mz }; if (a.foot || a.dash || g.hunted) until = t + (g.hunted ? 1 : 1.6); }
      if (!dir || t > until) { next = nextF = null; return out; }
      out.mx = dir.mx; out.mz = dir.mz;
      const kS = R.fingerLayer(g, 'slow'), kF = one ? (g.hunted ? null : K.TWO_LAYER.fast) : R.fingerLayer(g, 'fast');
      if (R.huntWalking(g)) { if (next == null || next > t + 3) { const G = R.beatGrid(t, g, K.HOP_DIV); next = G.next > last + 0.3 ? G.next : G.next + G.period; } }   // 被追、走路不看拍：空白鍵只跟低鼓小衝
      else if (next == null || next > t + 0.06) next = beat(g, t, kS, last + 0.15);
      if (next != null && t >= next) { out.slow = true; out.slowAt = next; last = next; next = null; if (!a.hold) out.breath = out.breathNow = false; }
      // 鼓會越來越急：還沒到的拍每一幀重算
      // 快的那條：附近沒有衛兵才補拍（和人一樣，危險時放慢）
      const near = Math.min(99, ...g.guards.filter((q) => q.active && q.state !== 'down').map((q) => Math.hypot(q.x - g.player.x, q.z - g.player.z)));
      if (kF != null && (near > 6 || g.hunted)) {
        if (nextF == null || nextF < t - 0.1 || nextF > t + 0.06) nextF = beat(g, t, kF, last + 0.12);
        if (one && nextF != null && next != null && Math.abs(nextF - next) < 0.05) nextF = null;   // 和慢的那條同一下：交給上面按，不要一拍按兩次
        if (nextF != null && t >= nextF && !out.slow) { if (one) { out.slow = true; out.slowAt = nextF; } else { out.fast = { mx: dir.mx, mz: dir.mz }; out.fastAt = nextF; } last = nextF; nextF = null; }
      } else nextF = null;
      return out;
    };
  }

  /** 屏息像真人：想屏息持續一小段才按，按了至少撐一下，不會一直點放（踏步、衝刺、下手時照樣放開）。 */
  function holdBreath(s, a, t) {
    const free = a.foot || a.dash || a.takedown || (a.slow && !a.hold);
    if (free) { s.brOn = null; s.brWant = null; return !!a.breath && !a.foot; }
    if (a.breath) { if (s.brWant == null) s.brWant = t; if (s.brOn == null && t - s.brWant >= 0.2) s.brOn = t; } else { s.brWant = null; if (s.brOn != null && t - s.brOn >= 0.7) s.brOn = null; }
    return s.brOn != null;
  }

  /** 演特定情況。每個 act：(g, base, s) → 這一幀的輸入；s 是這一命自己的記事本。回傳的 look 是要看的方向。 */
  function makeActs(R, level) {
    const act = (g) => g.guards.filter((q) => q.active && q.state !== 'down');
    const nearest = (g) => act(g).map((q) => ({ q, d: Math.hypot(q.x - g.player.x, q.z - g.player.z) })).sort((a, b) => a.d - b.d)[0] || null;
    /** 往 (ux, uz) 一步一步走：平常對準鼓點，被追時左右腳連著踩 */
    function stride(g, s, ux, uz, gap) {
      const t = g.time, out = { mx: ux, mz: uz };
      if (t - (s.step || -9) > gap && (g.hunted || g.cycle.blind || R.stepMasked(t, g))) { s.step = t; s.foot = s.foot === 'L' ? 'R' : 'L'; out.foot = s.foot; out.footAt = t; }
      return out;
    }
    const walkTo = (g, s, x, z) => { const dx = x - g.player.x, dz = z - g.player.z, d = Math.hypot(dx, dz) || 1; return stride(g, s, dx / d, dz / d, 0.42); };
    const solids = (level.walls || []).flatMap((w) => w.walkCore || [w]);
    const open = (ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25) || 1; for (let i = 1; i <= n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; if (solids.some((w) => x > w.x0 - 0.32 && x < w.x1 + 0.32 && z > w.z0 - 0.32 && z < w.z1 + 0.32)) return false; } return true; };
    /** 被追時逃跑：挑一個離追兵遠、前面走得通的方向，跑一段再重新決定（真人不會每一瞬間換方向）。 */
    function flee(g, s) {
      const pl = g.player, t = g.time, hs = act(g).filter((q) => q.state === 'hunted'), far = (x, z) => Math.min(99, ...hs.map((q) => Math.hypot(q.x - x, q.z - z)));
      const free = (x, z, a) => { let k = 0; while (k < 5 && open(x + Math.sin(a) * k, z + Math.cos(a) * k, x + Math.sin(a) * (k + 0.8), z + Math.cos(a) * (k + 0.8))) k += 0.8; return k; };
      if (s.dir == null || t > s.redo || free(pl.x, pl.z, s.dir) < 0.8) {
        let best = s.dir || 0, bs = -1e9;
        for (let i = 0; i < 16; i++) {   // 多想一步：跑到那裡以後還有沒有路，才不會躲進死角
          const a = i * Math.PI / 8, f = free(pl.x, pl.z, a); if (f < 0.8) continue;
          const x = pl.x + Math.sin(a) * f, z = pl.z + Math.cos(a) * f; let on = 0;
          for (let j = 0; j < 16; j++) { const c = j * Math.PI / 8, k = free(x, z, c); if (k >= 0.8 && Math.cos(c - a) > -0.8) on = Math.max(on, far(x + Math.sin(c) * k, z + Math.cos(c) * k)); }
          const v = Math.min(far(pl.x + Math.sin(a) * 0.8, pl.z + Math.cos(a) * 0.8), 2.5) * 2 + far(x, z) + on * 1.5 + (s.dir == null ? 0 : Math.cos(a - s.dir) * 1.5);
          if (v > bs) { bs = v; best = a; }
        }
        s.dir = best; s.redo = t + 1.6;
      }
      return stride(g, s, Math.sin(s.dir), Math.cos(s.dir), 0.32);
    }
    const ACTS = {
      walk: (g, base) => base(g),
      kill: (g, base) => base(g),
      chase(g, base, s) {
        // 2 秒後最近的衛兵來追；示範時他追 8 秒不跟丟（平常躲開就甩掉了，看不到幾秒），休息 5 秒再一輪
        if (s.t0 == null) s.t0 = g.time + 2;
        const u = g.time - s.t0;
        if (u < 0) return {};
        if (u % 13 < 8 && !g.hunted) { const n = nearest(g); if (n && typeof g.forceHunt === 'function') g.forceHunt(n.q.id); }
        return g.hunted && g.huntPhase !== 'search' ? flee(g, s) : base(g);   // 每一套按法都用同一種逃法，才比得準
      },
      /** 躲在一堆貨後面看他怎麼追過來：會繞路的版本他會走過來，不會繞的會頂在貨堆上。 */
      cart(g, base, s) {
        const pl = g.player, q = g.guards.find((o) => o.id === 'g5a'), P = { x: 53.1, z: 26.3 };
        if (!q || g.zone !== 5) return base(g);
        if (!s.there) { if (Math.hypot(P.x - pl.x, P.z - pl.z) > 0.6) return walkTo(g, s, P.x, P.z); s.there = g.time; }
        const look = { mx: q.x - pl.x, mz: q.z - pl.z };
        if (!s.done && g.time - s.there > 1) { s.done = g.time; g.forceHunt(q.id); }
        if (!s.done || (g.hunted && g.time - s.done < 9 && Math.hypot(look.mx, look.mz) > 2)) return { look };
        return g.hunted && g.huntPhase !== 'search' ? flee(g, s) : base(g);
      },
      /** 故意踩歪給衛兵聽：面向最近的衛兵，每 1.5 秒前後踩一下不在鼓點上的步；被看見就跑。 */
      noisy(g, base, s) {
        const n = nearest(g), pl = g.player;
        if (g.hunted) return g.huntPhase !== 'search' ? flee(g, s) : base(g);
        if (!s.on && n && n.d < 5.5 && open(pl.x, pl.z, n.q.x, n.q.z)) { s.on = n.q; s.until = g.time + 16; s.step = g.time; }   // 盯住這一個，站 16 秒
        if (!s.on || g.time > s.until) return base(g);
        const dx = s.on.x - pl.x, dz = s.on.z - pl.z, d = Math.hypot(dx, dz) || 1, look = { mx: dx, mz: dz, pitch: -0.22 };   // 頭低一點，看得到地上
        if (g.time - s.step < 1.5 || g.cycle.blind || R.stepMasked(g.time, g)) return { look };
        s.back = !s.back; s.step = g.time; s.foot = s.foot === 'L' ? 'R' : 'L';
        const k = (s.back ? -1 : 1) / d;
        return { mx: dx * k, mz: dz * k, foot: s.foot, footAt: g.time, look };
      },
      bump(g, base, s) {
        const n = nearest(g); if (!n) return base(g);
        if (g.hunted) return base(g);
        // 直線走得到就直直撞過去；中間有東西擋著先照平常路線靠近
        return open(g.player.x, g.player.z, n.q.x, n.q.z) && n.d < 12 ? walkTo(g, s, n.q.x, n.q.z) : base(g);
      },
      breath(g, base, s) {
        const n = nearest(g), t = g.time, b = base(g);
        if (g.hunted || !n) return b;
        if (s.end == null || t > s.end + 5) { if (n.d < 9) s.end = t + 4; }   // 9 公尺內有衛兵：背對他屏息 4 秒，再走 5 秒
        if (s.end != null && t < s.end) return { breath: true, look: { mx: g.player.x - n.q.x, mz: g.player.z - n.q.z } };
        return b;
      },
      breathwalk(g, base, s) {
        const b = base(g); if (s.t0 == null) s.t0 = g.time;
        if (!g.hunted && (g.time - s.t0) % 7 > 3.5) { b.breath = b.breathNow = b.hold = true; }   // 走 3.5 秒、屏息著走 3.5 秒
        return b;
      },
      post(g, base, s) {
        const posts = (level.shadows || []).filter((q) => /拱廊|柱廊/.test(q.name || '') === false && /屋簷|廊下|角|後|旁/.test(q.name || '')).flatMap((q) => [[q.x0, q.z0], [q.x1, q.z0], [q.x0, q.z1], [q.x1, q.z1]]);
        for (const z of level.zones || []) for (const f of z.fires || []) if (!f.torch && !f.small) posts.push([f.x, f.z]);
        s.seen = s.seen || new Set();
        if (g.hunted) return base(g);
        if (!s.to) {
          const c = posts.map((q, i) => ({ i, q, d: Math.hypot(q[0] - g.player.x, q[1] - g.player.z) })).filter((o) => !s.seen.has(o.i) && o.d > 1.6 && o.d < 6 && open(g.player.x, g.player.z, o.q[0] - (o.q[0] - g.player.x) * 1.1 / o.d, o.q[1] - (o.q[1] - g.player.z) * 1.1 / o.d)).sort((a, b) => a.d - b.d)[0];   // 只看柱子前面那段：柱子本身會不會擋正是要看的
          if (c) { s.seen.add(c.i); const k = (c.d + 1.6) / c.d; s.to = { x: g.player.x + (c.q[0] - g.player.x) * k, z: g.player.z + (c.q[1] - g.player.z) * k, end: g.time + c.d / 1.5 + 3 }; }
        }
        if (s.to) { if (g.time > s.to.end || Math.hypot(s.to.x - g.player.x, s.to.z - g.player.z) < 0.5) s.to = null; else return walkTo(g, s, s.to.x, s.to.z); }
        return base(g);
      },
    };
    return ACTS;
  }

  TF.autoplay = {
    init(host) {
      const Q = host.query, R = host.rules, D = window.TroyAutoDesigns;
      if (!Q || !Q.has('auto') || !R || !D || typeof document === 'undefined') return {};
      const C = window.RissetAudio && window.RissetAudio.CONST;
      if (Q.get('caughtsnd') && C && 'CAUGHT_MODE' in C) C.CAUGHT_MODE = Q.get('caughtsnd');   // 被抓的聲音：試聽版直接在遊戲裡聽
      const list = D.DESIGNS.filter((d) => D.has(d, { feats: TF, solid: window.TroySolid, T: R.T, C: C || {}, level: window.TroyLevelFinal || {} }));
      const dn = Math.max(0, list.findIndex((d) => d.id === Q.get('d'))), design = list[dn], vn = Math.min(design.vers.length - 1, Math.max(0, Q.get('v') | 0));
      const KEYS = ['gear', 'layer'].includes(Q.get('keys')) && !TF.layer ? 'left' : KEYMAP[Q.get('keys')] ? Q.get('keys') : 'left', KM = KEYMAP[KEYS], LAYER = KEYS === 'gear' || KEYS === 'layer';
      const lacks = Q.get('d') && list[dn].id !== Q.get('d');   // 網址指定的題，這份程式沒有那個功能（還在別的分支）
      let on = Q.get('auto') !== '0', ready = null, err = '', lib = null, level = null, player = null, note = {}, life = null, failT = null, winT = null, lookHold = 0, lastYaw = null, yawV = 0, lastT = 0;
      const lit = {};   // 鍵名 → 亮到什麼時候（performance.now）

      // ---------- 面板 ----------
      const css = document.createElement('style');
      css.textContent = `
.feat-autoplay .ap { position: absolute; right: calc(12px + var(--sr, 0px)); top: calc(48px + var(--st, 0px)); width: min(288px, calc(100vw - 24px)); box-sizing: border-box; padding: 12px 14px; pointer-events: auto; color: #f2ecdd; background: rgba(12, 6, 4, .84); border-radius: 6px; font: 400 14px/1.5 var(--text, sans-serif); }
.feat-autoplay .ap b { font-weight: 700; }
.feat-autoplay .ap .st { display: flex; align-items: center; gap: 10px; }
.feat-autoplay .ap .st b { font-size: 17px; }
.feat-autoplay .ap.on .st b { color: #ffd23f; }
.feat-autoplay .ap button { font: inherit; color: inherit; background: transparent; border: 1px solid rgba(242, 236, 221, .38); border-radius: 4px; padding: 4px 9px; cursor: pointer; }
.feat-autoplay .ap button:hover { border-color: #f2ecdd; }
.feat-autoplay .ap button:focus-visible { outline: 2px solid #ffd23f; outline-offset: 2px; }
.feat-autoplay .ap button.cur { color: #0c0604; background: #ffd23f; border-color: #ffd23f; font-weight: 700; }
.feat-autoplay .ap .st button { margin-left: auto; white-space: nowrap; }
.feat-autoplay .ap .caps { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0; min-height: 30px; }
.feat-autoplay .ap .caps i { font: 700 14px/1 var(--text, sans-serif); padding: 7px 9px; border: 1px solid rgba(242, 236, 221, .3); border-radius: 4px; opacity: .55; }
.feat-autoplay .ap .caps i.hit { opacity: 1; color: #0c0604; background: #f2ecdd; }
.feat-autoplay .ap .nav { display: flex; align-items: center; gap: 8px; }
.feat-autoplay .ap .nav b { flex: 1; text-align: center; }
.feat-autoplay .ap .see { margin: 6px 0 8px; opacity: .88; }
.feat-autoplay .ap .vers { display: flex; flex-wrap: wrap; gap: 6px; }
.feat-autoplay .ap .hint { margin-top: 10px; font-size: 13px; opacity: .72; }
.feat-autoplay .ap .back { margin-top: 8px; }
.feat-autoplay .ap.min > :not(.st) { display: none; }
body.autoOn #lockHint { display: none !important; }
`;
      document.head.appendChild(css);
      const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
      const box = el('div', 'ap'), st = el('div', 'st'), stB = el('b'), stBtn = el('button'), caps = el('div', 'caps'), nav = el('div', 'nav'), prev = el('button', '', '‹'), next = el('button', '', '›'), vers = el('div', 'vers');
      prev.title = '上一題（−）'; next.title = '下一題（＝）'; prev.setAttribute('aria-label', '上一題'); next.setAttribute('aria-label', '下一題');
      st.append(stB, stBtn); nav.append(prev, el('b', '', design.name), next);
      box.append(st, caps, nav, el('div', 'see', KIND[design.kind] + '。' + design.see), vers, el('div', 'hint', (lacks ? '網址指定的那一題，這份程式還沒有，先看這一題。' : '') + 'T 換手・[ ] 換版本・− ＝ 換題目・H 收起'));
      const back = el('button', 'back', '回題目清單'); back.onclick = () => { location.href = 'autoplay.html'; }; box.append(back);
      const capNames = LAYER ? [KM[0], KM[1], 'E', KM[3]] : [KM[0], KM[1], 'E', KM[3]], capEl = {};
      for (const n of new Set(capNames)) { capEl[n] = el('i', '', n); caps.append(capEl[n]); }
      design.vers.forEach((v, i) => { const b = el('button', i === vn ? 'cur' : '', v.k + (v.base ? '（現在）' : v.rec ? ' ★' : '')); b.onclick = () => go(dn, i); vers.append(b); });
      host.layer.appendChild(box);

      function go(d, v) {
        const n = (d + list.length) % list.length, x = list[n], i = (v + x.vers.length) % x.vers.length;
        const q = x.vers[i].q + '&go=1&from=test&auto=' + (on ? 1 : 0) + '&d=' + x.id + '&v=' + i;
        location.href = location.pathname + '?' + q + (window.ODY_BUNDLE ? '#q=' + encodeURIComponent(q) : '');
      }
      prev.onclick = () => go(dn - 1, 0); next.onclick = () => go(dn + 1, 0);
      function draw() {
        document.body.classList.toggle('autoOn', on); box.classList.toggle('on', on);
        stB.textContent = err ? '自動玩開不起來' : on ? (lib ? '程式在玩' : '準備中') : '你在玩'; stBtn.textContent = on ? '我來玩' : '交給程式';
        if (err) st.title = err;
      }
      function set(v) {
        if (on === v) return;
        on = v; player = null; lastYaw = null; failT = null; for (const k in lit) lit[k] = 0;
        draw(); if (on) { if (host.unlock) host.unlock(); } else lock();
      }
      stBtn.onclick = () => { set(!on); stBtn.blur(); };

      // ---------- 接手 ----------
      // 程式在玩時不鎖滑鼠（才點得到面板）；接手的那一下再鎖
      const cv = host.view().renderer.domElement, realLock = cv.requestPointerLock;
      if (realLock) cv.requestPointerLock = function (...a) { return on ? Promise.resolve() : realLock.apply(cv, a); };
      function lock() { try { const p = realLock && realLock.call(cv); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
      const typing = (e) => { const t = e.target; return !!(t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); };
      window.addEventListener('keydown', (e) => {
        if (!e.isTrusted) return;            // 程式自己送的鍵不算接手
        if (typing(e) || e.repeat || e.ctrlKey || e.metaKey) return;
        const c = e.code;
        if (c === 'KeyT') { set(!on); e.stopImmediatePropagation(); }
        else if (c === 'BracketLeft') go(dn, vn - 1); else if (c === 'BracketRight') go(dn, vn + 1);
        else if (c === 'Minus') go(dn - 1, 0); else if (c === 'Equal') go(dn + 1, 0);
        else if (c === 'KeyH') box.classList.toggle('min');
        else if (on && PLAY_KEYS.has(c) && playable()) set(false);   // 這一下照樣交給遊戲，不會白按
      }, true);
      const running = () => { const a = window.TroyDebug && window.TroyDebug.actx; return !!a && a.state === 'running'; };
      let wasRunning = false;   // 第一次點是開聲音，不算接手
      window.addEventListener('pointerdown', () => { wasRunning = running(); }, true);
      cv.addEventListener('mousedown', () => { if (on && wasRunning && playable()) set(false); }, true);
      window.addEventListener('mousemove', (e) => { if (on) e.stopImmediatePropagation(); }, true);   // 滑鼠去點面板時，鏡頭不要跟著甩
      const playable = () => { const g = host.game(); return !!g && g.phase === 'play' && !g.story; };

      // ---------- 程式玩家 ----------
      function start() {
        if (ready) return ready;
        ready = loadNode(['bot.js', 'feet-player.js'], R).then((m) => { lib = m; draw(); }, (e) => { err = String(e && e.message || e); on = false; draw(); });
        return ready;
      }
      function newPlayer(g) {
        level = g.level; note = {}; life = g;
        const make = lib.makeFeetWorld(R, lib.makeBot, level, lib.forBotLevel(level));
        const base = make(SEED, { sigma: SIGMA, avoid: true, kill: true, waitP: 0.6 });
        const act = makeActs(R, level)[design.act], me = (o) => act(o, base, note) || {};
        player = LAYER && g.T.TWO_LAYER_MODE ? makeLayerPlayer(R, me, !!g.T.TWO_LAYER_ONE) : me;
      }
      const blink = (name) => { if (capEl[name]) lit[name] = performance.now() + 170; };
      const tap = (code) => { for (const t of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(t, { code, key: code, bubbles: true, cancelable: true })); };
      let nudge = 0;

      const api = { get on() { return on; }, set, get design() { return design.id; }, get err() { return err; }, get note() { return note; }, get lib() { return !!lib; } };
      window.TroyAuto = api;
      draw(); start();

      return {
        start() { player = null; failT = winT = null; },
        /** 規則這一幀要吃的輸入：程式在玩時整份換掉。主檔 readInput 的最後呼叫。 */
        input(I) {
          const g = host.game(), V = window.TroyDebug && window.TroyDebug.V;
          if (!on || !lib || !g || g.phase !== 'play') return;
          if (!player || life !== g) newPlayer(g);
          const t = g.time, dt = Math.min(0.1, Math.max(0, t - lastT)); lastT = t;
          const a = player(g); a.breath = a.breathNow = holdBreath(note, a, t);
          for (const k of ['breath', 'breathNow', 'dash', 'takedown', 'calm', 'beatTap', 'beatUp', 'interact', 'run', 'crouch', 'slow']) I[k] = !!a[k];
          I.foot = a.foot || null; I.footAt = a.footAt; I.fast = a.fast || null; I.slowAt = a.slowAt; I.fastAt = a.fastAt; I.actAt = I.calmAt = I.moveAt = undefined;
          I.mx = a.mx || 0; I.mz = a.mz || 0;
          // 轉頭：像真人那樣，先看定一個方向再穩穩轉過去（規則的移動用世界方向，不受鏡頭慢半拍影響）
          const L = a.look || (I.mx || I.mz ? I : null);
          if (L) headTo(note, Math.atan2(-L.mx, -L.mz), t);
          if (V && note.yaw != null) {
            if (lastYaw == null) { lastYaw = V.yaw; yawV = 0; }
            const h = turnHead(lastYaw, yawV, note.yaw, dt); lastYaw = h.yaw; yawV = h.v; V.yaw = lastYaw; V.pitch += (((L && L.pitch) || 0) - V.pitch) * Math.min(1, dt * 3);
          }
          if (V) I.yaw = V.yaw;
          if (a.foot) blink(KM[a.foot === 'L' ? 0 : 1]);
          if (a.dash) for (const n of KM[2].split('＋')) blink(n);
          if (a.slow) blink(KM[0]);
          if (a.fast || (LAYER && (I.mx || I.mz))) blink(KM[1]);
          if (a.takedown) blink('E');
          if (a.breath) blink(KM[3]);
        },
        frame({ nowMs }) {
          const g = host.game(), D2 = window.TroyDebug;
          for (const n in capEl) capEl[n].classList.toggle('hit', (lit[n] || 0) > nowMs);
          if (!on || !lib || !g || !D2) return;
          // 字卡、校準：停一下讓人看到，再替他按過去
          if (D2.story.kind || D2.calib.open) { if (!nudge) nudge = nowMs; if (nowMs - nudge > 3500) { nudge = nowMs; tap(D2.story.kind ? 'Space' : 'Escape'); } return; }
          nudge = 0;
          if (g.phase === 'fail') { if (failT == null) failT = nowMs; else if (nowMs - failT > RETRY_S * 1000) { failT = null; player = null; tap('KeyR'); } } else failT = null;
        },
      };
    },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = { makeLayerPlayer, makeActs, headTo, turnHead, holdBreath, KEYMAP };
})();
