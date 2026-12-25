// 新功能檔：手把快速試玩版（12/24，設計串；docs/design/2026-12-23-PS5手把展覽版.md）。約定：docs/process/architecture.md 第 6 節。
//   只在網址帶 ?pad=1 時開，沒帶就什麼都不做。滑鼠和鍵盤照常可用。
//   做法：每一格讀一次手把，把按鈕換成遊戲原本就認得的鍵盤事件，所以規則、判定、提示都不用改，也能疊在其他試玩版上。
//   轉頭直接改鏡頭的角度（讀 window.TroyDebug.V，和滑鼠改的是同一個）。
//   按鈕對照（PS5 手把的標準排列；Xbox 手把位置相同）：
//     L1 左腳、R1 右腳，兩顆一起按＝大衝；L2 按住＝屏息；R2 按住＝蹲
//     右搖桿轉頭；左搖桿或十字鍵＝按住再踩的方向（往前、後退、往左、往右）
//     叉＝互動（暗門、門閂、背後放倒、聽同伴說）；在大廳、字卡、校準＝確定；失敗畫面＝重來
//     Options＝暫停、繼續
//   震動：這一步被聽到、大衝、被追、推門閂、放倒各震一下（手把和瀏覽器有支援才會動）。扳機變硬、燈條沒有做。
//   腳用哪兩個鍵跟著 ?keys= 走：沒帶、left、hit、fit＝D F；fj、kbd＝F J。滑鼠當腳的配置（mouse、duo）和 gear、layer 這版不支援。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const DEAD = .22;                 // 搖桿死區：推不到這麼多不算
  const TURN = 2.6, PITCH = 1.5;    // 右搖桿推到底每秒轉幾弧度（左右、上下）
  const DIR_ON = .5;                // 左搖桿推過這麼多才算按住那個方向
  const TRIG_ON = .3;               // 扳機按到三成就算按住
  const B = { CROSS: 0, L1: 4, R1: 5, L2: 6, R2: 7, OPTIONS: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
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
    if (ctx.calib) { if (b(B.L1) || b(B.R1) || b(B.CROSS)) on.add('Space'); return on; }   // 校準：踩拍的鍵都當空白鍵
    if (b(B.L1)) on.add(feet[0]);
    if (b(B.R1)) on.add(feet[1]);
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
  const KEY_OF = { Enter: 'Enter', Space: ' ', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight' };

  TF.pad = {
    feetCodes, axis, crossCode, wanted, B,
    init(host) {
      if (host.query.get('pad') !== '1') return {};
      const feet = feetCodes(host.query.get('keys'));
      const held = new Set();
      let seen = false, last = 0, padIndex = -1;
      const TD = () => window.TroyDebug || null;
      const send = (type, code) => {
        const key = KEY_OF[code] || (code.startsWith('Key') ? code.slice(3).toLowerCase() : code);
        (document.body || window).dispatchEvent(new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true }));
      };
      const release = () => { for (const c of held) send('keyup', c); held.clear(); };
      const pick = () => {
        const list = navigator.getGamepads ? navigator.getGamepads() : [];
        if (padIndex >= 0 && list[padIndex] && list[padIndex].connected) return list[padIndex];
        for (const p of list) if (p && p.connected && p.buttons.length >= 10) { padIndex = p.index; return p; }
        padIndex = -1; return null;
      };
      const context = () => {
        const d = TD(), g = host.game(), intro = host.$('intro');
        return {
          lobby: !g || (!!intro && !intro.hidden),
          calib: !!(d && d.calib && d.calib.open), story: !!(d && d.story && d.story.kind), cam: !!(d && d.cam && d.cam.active),
          fail: !!(g && g.phase === 'fail'),
        };
      };
      const rumble = (weak, strong, ms) => {
        const p = pick(), v = p && p.vibrationActuator;
        if (!v || typeof v.playEffect !== 'function') return;
        try { const r = v.playEffect('dual-rumble', { startDelay: 0, duration: ms, weakMagnitude: weak, strongMagnitude: strong }); if (r && r.catch) r.catch(() => {}); } catch (e) {}
      };
      window.addEventListener('gamepaddisconnected', release);
      window.addEventListener('blur', () => held.clear());   // 主檔在失焦時已把按住的鍵全放掉，這裡跟著忘記

      // 自己跑一個每格迴圈：大廳、暫停、失敗畫面主檔的 frame 鉤子不一定在跑，按鈕還是要收
      const tick = nowMs => {
        requestAnimationFrame(tick);
        const dt = Math.min(.05, last ? (nowMs - last) / 1000 : 0); last = nowMs;
        const p = pick();
        if (!p) { if (held.size) release(); return; }
        if (!seen) {
          seen = true;
          host.msg(p.mapping === 'standard' ? '手把接上了：L1 R1 輪流踩，右搖桿轉頭' : '手把接上了，但按鈕排列不是標準的，位置可能不對');
        }
        const ctx = context(), want = wanted(p, ctx, feet);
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

      return {
        event(e) {
          if (!e || e.type !== 'sfx') return;
          const n = e.a && e.a.name ? e.a.name : e.a, r = RUMBLE[n];
          if (r) rumble(r[0], r[1], r[2]);
        },
      };
    },
  };
})();
