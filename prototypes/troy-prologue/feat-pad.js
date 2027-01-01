// 新功能檔：手把快速試玩版（12/24，設計串；docs/design/2026-12-23-PS5手把展覽版.md）。約定：docs/process/architecture.md 第 6 節。
//   只在網址帶 ?pad=1 時開，沒帶就什麼都不做。滑鼠和鍵盤照常可用。
//   做法：每一格讀一次手把，把按鈕換成遊戲原本就認得的鍵盤事件，所以規則、判定、提示都不用改，也能疊在其他試玩版上。
//   轉頭直接改鏡頭的角度（讀 window.TroyDebug.V，和滑鼠改的是同一個）。
//   按鈕對照（PS5 手把的標準排列；Xbox 手把位置相同）：
//     L1 左腳、R1 右腳，兩顆一起按＝大衝；L2 按住＝屏息；R2 按住＝蹲
//     右搖桿轉頭；左搖桿或十字鍵＝按住再踩的方向（往前、後退、往左、往右）
//     叉＝互動（暗門、門閂、背後放倒、聽同伴說）；在大廳、字卡、校準＝確定；失敗畫面＝重來
//     Options＝暫停、繼續；三角＝Enter（略過引導）；方塊＝Q；圈＝Esc（只在字卡、校準、鏡頭動畫、選單裡，遊戲中不作用）
//   選單（暫停、失敗、過關、大廳的面板；12/25）：十字鍵或左搖桿上下移到哪一項、左右調整、叉＝選、圈＝返回。
//     換畫面時還按著的鈕要先放開才算，免得一路按進下一個畫面。
//   聲音：瀏覽器不把手把按鍵當成「使用者點過」，所以每次開頁面要先點一下滑鼠或按一下鍵盤；沒點過時大廳會擋住並提示。
//   遊戲中手把斷線：自動暫停並說明，接回來或改用鍵盤都能繼續。畫面上的鍵名換成手把在 feat-padhint.js。
//   震動：這一步被聽到、大衝、被追、推門閂、放倒各震一下（手把和瀏覽器有支援才會動）。扳機變硬、燈條沒有做。
//     ?padbeat=1（預設關，12/25 試做）：最響一擊落下時，低頻的大馬達也震一下，用手感覺得到什麼時候能踏出去。
//   腳用哪兩個鍵跟著 ?keys= 走：沒帶、left、hit、fit＝D F；fj、kbd＝F J。滑鼠當腳的配置（mouse、duo）和 gear、layer 這版不支援。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const DEAD = .22;                 // 搖桿死區：推不到這麼多不算
  const TURN = 2.6, PITCH = 1.5;    // 右搖桿推到底每秒轉幾弧度（左右、上下）
  const DIR_ON = .5;                // 左搖桿推過這麼多才算按住那個方向
  const HOLD_MS = 120000, SWAP_MS = 800;   // 壓著不動多久就不算有人；目前這支多久沒動，別支按了才換過去
  const TRIG_ON = .3;               // 扳機按到三成就算按住
  const B = { CROSS: 0, CIRCLE: 1, SQUARE: 2, TRIANGLE: 3, L1: 4, R1: 5, L2: 6, R2: 7, OPTIONS: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
  const RUMBLE = {                  // 事件名稱 → [弱馬達, 強馬達, 毫秒]
    step_loud: [.5, 0, 90], dash: [.3, .8, 140], hunt: [1, 1, 350], latch_hit: [.2, .6, 110], takedown: [.4, .7, 130],
  };

  /** 腳的兩個鍵（左、右），跟主檔 FEET_KEYS 同一張對照 */
  function feetCodes(keysQ) {
    return keysQ === 'fj' || keysQ === 'kbd' ? ['KeyF', 'KeyJ'] : ['KeyD', 'KeyF'];
  }
  /** 搖桿一個軸：扣掉死區後重新拉回 -1～1，再平方（小幅度比較細） */
  function axis(v) {
    const a = Math.abs(v || 0);
    if (a < DEAD) return 0;
    const k = (a - DEAD) / (1 - DEAD);
    return Math.sign(v) * k * k;
  }
  /** 叉現在該當哪個鍵：ctx＝{ lobby, calib, story, cam, fail } */
  function crossCode(ctx) {
    if (ctx.lobby || ctx.story) return 'Enter';
    if (ctx.calib || ctx.cam) return 'Space';
    if (ctx.fail) return 'KeyR';
    return 'KeyE';
  }
  /** 手把目前的狀態 → 現在該按住哪些鍵（Set）。純計算，測試直接呼叫。pad：{ buttons:[{pressed,value}], axes:[] } */
  function wanted(pad, ctx, feet) {
    const on = new Set(), b = i => { const q = pad.buttons[i]; return !!q && (q.pressed || q.value > TRIG_ON); };
    const lx = pad.axes[0] || 0, ly = pad.axes[1] || 0;
    if (ctx.story) { if (b(B.CROSS) || b(B.TRIANGLE)) on.add('Enter'); if (b(B.CIRCLE)) on.add('Escape'); return on; }   // 字卡只收叉、三角、圈：推搖桿不會翻頁
    if (ctx.calib) { if (b(B.L1) || b(B.R1) || b(B.CROSS)) on.add('Space'); if (b(B.CIRCLE)) on.add('Escape'); return on; }   // 校準：踩拍的鍵都當空白鍵
    if (b(B.L1)) on.add(feet[0]);
    if (b(B.R1)) on.add(feet[1]);
    if (ctx.cam || ctx.listen) { if (b(B.CIRCLE)) on.add('Escape'); }   // 遊戲中按圈不作用，免得誤觸暫停
    if (b(B.TRIANGLE)) on.add('Enter');
    if (b(B.SQUARE)) on.add('KeyQ');
    if (b(B.L2)) on.add('Space');
    if (b(B.R2)) on.add('AltLeft');
    if (b(B.CROSS)) on.add(crossCode(ctx));
    if (b(B.OPTIONS)) on.add('KeyP');
    if (b(B.UP) || ly < -DIR_ON) on.add('ArrowUp');
    if (b(B.DOWN) || ly > DIR_ON) on.add('ArrowDown');
    if (b(B.LEFT) || lx < -DIR_ON) on.add('ArrowLeft');
    if (b(B.RIGHT) || lx > DIR_ON) on.add('ArrowRight');
    return on;
  }
  /** 選單裡手把現在按著哪些動作（Set）：up down left right ok back */
  function navWanted(pad) {
    const on = new Set(), b = i => { const q = pad.buttons[i]; return !!q && (q.pressed || q.value > TRIG_ON); };
    const lx = pad.axes[0] || 0, ly = pad.axes[1] || 0, v = Math.abs(ly) >= Math.abs(lx);   // 斜推只算比較大的那一邊
    if (b(B.UP) || (v && ly < -DIR_ON)) on.add('up');
    if (b(B.DOWN) || (v && ly > DIR_ON)) on.add('down');
    if (b(B.LEFT) || (!v && lx < -DIR_ON)) on.add('left');
    if (b(B.RIGHT) || (!v && lx > DIR_ON)) on.add('right');
    if (b(B.CROSS)) on.add('ok');
    if (b(B.CIRCLE)) on.add('back');
    if (b(B.OPTIONS)) on.add('menu');
    return on;
  }
  /** 手把有沒有人在動：和上一格比，按鈕換了、或搖桿移了一段才算（壓著不放、搖桿飄不算） */
  function changed(pad, snap) {
    let hit = false;
    pad.buttons.forEach((q, i) => { const v = !!q && (q.pressed || q.value > TRIG_ON); if (v !== !!snap.b[i]) { snap.b[i] = v; hit = true; } });
    for (let i = 0; i < 4; i++) { const v = pad.axes[i] || 0; if (Math.abs(v - (snap.a[i] || 0)) > .3) { snap.a[i] = v; if (Math.abs(v) > DIR_ON) hit = true; } }
    return hit;
  }
  /** 有沒有人握著：按著鈕、或搖桿推著。蹲著等、慢慢轉頭也算（feat-booth.js 判斷有沒有人在玩） */
  const engaged = pad => pad.buttons.some(q => q && (q.pressed || q.value > TRIG_ON)) || [0, 1, 2, 3].some(i => Math.abs(pad.axes[i] || 0) > .35);
  /** 瀏覽器沒有整理過的 PS 手把（mapping 是空的）：鈕和軸的順序不同，換成標準排列。其他牌子認不出來，只把右搖桿停掉，免得扳機被當成搖桿、鏡頭自己抬起來。 */
  function normalize(p) {
    if (!p || p.mapping === 'standard') return p;
    const off = { pressed: false, value: 0 }, b = i => p.buttons[i] || off, ax = i => p.axes[i] || 0;
    const base = { index: p.index, id: p.id, connected: p.connected, vibrationActuator: p.vibrationActuator };
    if (!/054c|dualsense|dualshock|wireless controller/i.test(p.id || '') || /xbox|045e/i.test(p.id) || p.axes.length < 6) return { ...base, mapping: '', buttons: p.buttons, axes: [ax(0), ax(1), 0, 0] };
    const h = p.axes[9], k = h ? Math.round((h + 1) * 3.5) : -1, hat = (...n) => { const v = n.includes(k); return { pressed: v, value: v ? 1 : 0 }; };   // 十字鍵是一個軸：-1 上，順時針每格 2/7；沒按＝超過 1，還沒動過＝0
    return { ...base, mapping: 'ps-raw', buttons: [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(b).concat([hat(7, 0, 1), hat(3, 4, 5), hat(5, 6, 7), hat(1, 2, 3), b(12)]), axes: [ax(0), ax(1), ax(2), ax(5)] };
  }
  const KEY_OF = { Escape: 'Escape', Enter: 'Enter', Space: ' ', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight' };

  TF.pad = {
    feetCodes, axis, crossCode, wanted, navWanted, changed, engaged, normalize, B,
    usedAt: -1e9,                       // 最後一次有人動手把的時間（performance.now）：feat-padhint.js 讀
    activeAt: -1e9,                     // 最後一次有人握著手把的時間：feat-booth.js 讀；同一個姿勢壓著超過 HOLD_MS 不算，免得手把被東西壓住就永遠不回大廳
    init(host) {
      if (host.query.get('pad') !== '1') return {};
      const feet = feetCodes(host.query.get('keys'));
      const held = new Set();
      let seen = false, last = 0, padIndex = -1, lastMode = '';
      const stuck = new Set();
      const TD = () => window.TroyDebug || null;
      const send = (type, code) => {
        const key = KEY_OF[code] || (code.startsWith('Key') ? code.slice(3).toLowerCase() : code);
        (document.body || window).dispatchEvent(new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true }));
      };
      const release = () => { for (const c of held) send('keyup', c); held.clear(); };
      const pads = () => [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(p => p && p.connected && p.buttons.length >= 10);
      const pick = () => {
        const list = pads(), p = list.find(x => x.index === padIndex) || list.find(x => x.mapping === 'standard') || list[0];
        padIndex = p ? p.index : -1; return normalize(p) || null;
      };
      const others = new Map();                        // 沒在用的手把：上一格按著哪些鈕
      /** 接了兩支以上：目前這支沒在動、別支有人按下去，就換成那一支。還按著（屏息、蹲著等）也算在動 */
      const swap = nowMs => {
        const list = pads(); if (list.length < 2) { others.clear(); return; }
        for (const x of list) {
          const now = x.buttons.map(q => !!q && (q.pressed || q.value > TRIG_ON)), was = others.get(x.index); others.set(x.index, now);
          if (x.index !== padIndex && was && now.some((v, i) => v && !was[i]) && nowMs - Math.max(TF.pad.usedAt, TF.pad.activeAt) > SWAP_MS) { release(); padIndex = x.index; snap.b = []; snap.a = []; return; }
        }
      };
      const context = () => {
        const d = TD(), g = host.game(), intro = host.$('intro');
        return {
          lobby: !g || (!!intro && !intro.hidden),
          calib: !!(d && d.calib && d.calib.open), story: !!(d && d.story && d.story.kind), cam: !!(d && d.cam && d.cam.active), listen: !!(d && d.intro && d.intro.step === 1),
          fail: !!(g && g.phase === 'fail'),
        };
      };
      const rumble = (weak, strong, ms) => {
        const p = pads().find(x => x.index === padIndex), v = p && p.vibrationActuator;
        if (!v || typeof v.playEffect !== 'function') return;
        try { const r = v.playEffect('dual-rumble', { startDelay: 0, duration: ms, weakMagnitude: weak, strongMagnitude: strong }); if (r && r.catch) r.catch(() => {}); } catch (e) {}
      };
      // 選單：哪一個畫面開著、裡面能選的東西
      const css = document.createElement('style');
      css.textContent = '.padFocus{outline:3px solid #ffd23f !important;outline-offset:3px}'
        + '#padNote{position:fixed;left:50%;top:1.5vh;transform:translateX(-50%);z-index:9000;max-width:92vw;padding:12px 24px;border:2px solid #c9a55c;border-radius:4px;background:rgba(14,19,34,.95);color:#f2ecdd;font:700 max(20px,2.8vh)/1.5 "Noto Sans TC",sans-serif;text-align:center}#padNote[hidden]{display:none}';
      document.head.appendChild(css);
      const note = document.createElement('div'); note.id = 'padNote'; note.hidden = true; note.setAttribute('role', 'status'); document.body.appendChild(note);
      const say = t => { note.textContent = t || ''; note.hidden = !t; };
      const menuBox = () => {
        const lb = document.querySelector('.feat-lobby .lbPanel:not([hidden])');
        if (lb && lb.getClientRects().length) return lb;
        for (const id of ['pause', 'fail', 'win']) { const el = host.$(id); if (el && !el.hidden && el.getClientRects().length) return el; }
        return null;
      };
      const items = box => [...box.querySelectorAll('button, select, input:not([type=file]), summary')].filter(el => !el.disabled && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
      let box = null, at = null, navHeld = new Set(), repeatAt = 0, blocked = new Set();
      const focus = el => {
        if (at) at.classList.remove('padFocus');
        at = el || null; if (!at) return;
        at.classList.add('padFocus'); try { at.focus({ preventScroll: true }); at.scrollIntoView({ block: 'nearest' }); } catch (e) {}
      };
      const adjust = d => {
        if (at.tagName === 'SELECT') { const n = at.options.length; at.selectedIndex = (at.selectedIndex + d + n) % n; at.dispatchEvent(new Event('change', { bubbles: true })); }
        else if (at.type === 'range') { const step = (at.max - at.min) / 10; at.value = Math.min(+at.max, Math.max(+at.min, +at.value + d * step)); at.dispatchEvent(new Event('input', { bubbles: true })); at.dispatchEvent(new Event('change', { bubbles: true })); }
        else return false;
        return true;
      };
      const navigate = act => {
        const list = items(box); if (!list.length) return;
        let i = list.indexOf(at); if (i < 0) i = 0;
        if ((act === 'left' || act === 'right') && at && adjust(act === 'left' ? -1 : 1)) return;
        if (act === 'up' || act === 'left') focus(list[(i - 1 + list.length) % list.length]);
        else if (act === 'down' || act === 'right') focus(list[(i + 1) % list.length]);
        else if (act === 'ok') { if (!at || !list.includes(at)) focus(list[0]); else if (!adjust(1)) at.click(); }
        else if (act === 'back' || (act === 'menu' && box.id === 'pause')) { const el = box.id === 'pause' ? host.$('btnResume') : box.querySelector('.lbClose'); if (el) el.click(); }
      };
      const menuTick = (p, now, used) => {
        const el = menuBox();
        if (el !== box) {
          focus(null); box = el;
          if (box) { release(); blocked = navWanted(p); navHeld = new Set(); if (padUsed) focus(box.querySelector('button.primary') || items(box)[0]); }
          else for (const c of wanted(p, context(), feet)) blocked.add(c);   // 選單剛關：還按著的鈕放開才算
        }
        if (!box) return false;
        if (used && !at) focus(box.querySelector('button.primary') || items(box)[0]);
        const want = navWanted(p);
        for (const a of [...blocked]) if (!want.has(a)) blocked.delete(a);
        for (const a of want) {
          if (blocked.has(a)) continue;
          const dir = a === 'up' || a === 'down' || a === 'left' || a === 'right';
          if (!navHeld.has(a)) { navigate(a); repeatAt = now + 420; } else if (dir && now > repeatAt) { navigate(a); repeatAt = now + 160; }
          if (menuBox() !== box) break;
        }
        navHeld = want;
        return true;
      };
      let padUsed = false;                             // 最後用的是不是手把：滑鼠鍵盤玩的人不要看到手把的黃框
      for (const t of ['keydown', 'keyup', 'mousedown']) window.addEventListener(t, e => { if (e.isTrusted) { padUsed = false; if (at) focus(null); } }, true);
      const snap = { b: [], a: [] };
      const soundLocked = () => !!(navigator.userActivation && !navigator.userActivation.hasBeenActive);
      let lost = false;
      window.addEventListener('gamepaddisconnected', e => {
        if (e.gamepad && padIndex >= 0 && e.gamepad.index !== padIndex) return;
        dropped();
      });
      const dropped = () => {
        release(); padIndex = -1;
        if (!padUsed) return;                          // 正在用鍵盤玩：閒置的手把自己關機，不打斷
        const d = TD(), g = host.game(), c = context();
        if (g && g.phase === 'play' && !c.lobby && !c.calib && !c.story && !c.cam && d && d.lockState && !d.lockState().paused) { send('keydown', 'KeyP'); send('keyup', 'KeyP'); }
        { lost = true; say('手把斷線了：接回來按任一顆鈕，或直接用鍵盤滑鼠玩'); }
      };
      for (const t of ['keydown', 'keyup', 'mousedown']) window.addEventListener(t, e => { if (e.isTrusted && lost) { lost = false; say(''); } }, true);   // 大廳、字卡、校準會攔走 keydown，所以也聽 keyup
      window.addEventListener('blur', () => held.clear());   // 主檔在失焦時已把按住的鍵全放掉，這裡跟著忘記

      // 自己跑一個每格迴圈：大廳、暫停、失敗畫面主檔的 frame 鉤子不一定在跑，按鈕還是要收
      const tick = nowMs => {
        requestAnimationFrame(tick);
        const dt = Math.min(.05, last ? (nowMs - last) / 1000 : 0); last = nowMs;
        if (padIndex >= 0 && !pads().some(x => x.index === padIndex)) dropped();   // 清單先更新、斷線事件後到
        swap(nowMs);
        const p = pick();
        if (!p) { if (held.size) release(); if (!lost && !note.hidden) say(''); return; }
        if (!seen) {
          seen = true;
          host.msg(p.mapping ? '手把接上了：L1 R1 輪流踩' + (host.query.get('tips') === 'all' ? '，右搖桿轉頭' : '') : '手把接上了，但按鈕排列不是標準的，位置可能不對');
        }
        const used = changed(p, snap);
        if (used) { TF.pad.usedAt = nowMs; padUsed = true; if (lost) { lost = false; say(''); } }
        if (used || (engaged(p) && nowMs - TF.pad.usedAt < HOLD_MS)) TF.pad.activeAt = nowMs;
        const ctx = context(), noSound = ctx.lobby && soundLocked();
        if (!lost) { if (noSound && padUsed) say('先點一下滑鼠，或按一下鍵盤，聲音才會打開'); else if (!note.hidden) say(''); }
        if (menuTick(p, nowMs, used)) return;
        const want = noSound ? new Set() : wanted(p, ctx, feet);
        const mode = ctx.lobby ? 'lobby' : ctx.calib ? 'calib' : ctx.story ? 'story' : ctx.cam ? 'cam' : 'play';
        if (mode !== lastMode) { lastMode = mode; for (const c of [B.CROSS, B.CIRCLE]) if (p.buttons[c] && p.buttons[c].pressed) stuck.add(c); }
        for (const c of [...stuck]) if (!p.buttons[c].pressed) stuck.delete(c);
        if (stuck.size) for (const c of ['Enter', 'Space', 'KeyE', 'KeyR', 'Escape']) if (!held.has(c) && !(c === 'Space' && p.buttons[B.L2].pressed)) want.delete(c);   // 換畫面時叉、圈還按著：放開才算下一下
        for (const c of [...blocked]) if (!want.has(c)) blocked.delete(c);
        for (const c of blocked) want.delete(c);
        for (const c of [...held]) if (!want.has(c)) { held.delete(c); send('keyup', c); }
        for (const c of want) if (!held.has(c)) { held.add(c); send('keydown', c); }
        const d = TD(), g = host.game();
        if (d && d.V && g && g.phase === 'play' && !ctx.lobby && !ctx.calib && !ctx.story && !ctx.cam && !(d.lockState && d.lockState().paused)) {
          const rx = axis(p.axes[2]), ry = axis(p.axes[3]);
          if (rx) d.V.yaw -= rx * TURN * dt;
          if (ry) d.V.pitch = Math.min(1.2, Math.max(-1.45, (Number.isFinite(d.V.pitch) ? d.V.pitch : 0) - ry * PITCH * dt));
        }
      };
      requestAnimationFrame(tick);

      const beat = host.query.get('padbeat') === '1'; let wasBlind = false;
      return {
        frame({ playing }) {
          if (!beat) return;
          const g = host.game(), blind = !!(playing && g) && (host.heard ? host.heard().blind : !!(g.cycle && g.cycle.blind));
          if (blind && !wasBlind && padUsed) rumble(0, .8, 160);
          wasBlind = blind;
        },
        event(e) {
          if (!e || e.type !== 'sfx') return;
          const n = e.a && e.a.name ? e.a.name : e.a, r = RUMBLE[n];
          if (r) rumble(r[0], r[1], r[2]);
        },
      };
    },
  };
})();
