// 新功能檔：互動鍵貼在物件旁，句子留在底部（12/23，畫面角色；docs/decisions/2026-12-23-互動提示鍵貼物件句子留底部.md）。約定：docs/process/architecture.md 第 6 節。
//   按 E 的五個互動（暗門、爬回木馬、聽同伴說、門閂、背後放倒）：現在按得下去的那一個，旁邊貼一個 E 鍵。
//   句子只在底部提示列出現，會了就不再出，鍵照樣在。門閂、放倒的句子是規則原本的教學句；暗門、木馬、同伴的句子由這裡排進同一列。
//   出現條件沿用規則（nearTrapdoor、canReturnHorse、hintSignals 的 latch.near 與 inZone），不加新的距離數字。
//   物件在畫面外：鍵滑到畫面邊緣，箭頭指向它。準星周圍不放。
//   對照：?etip=old 切回原本的固定位置。背後放倒的鍵平常半透明、最響一擊時變亮（使用者 12/23 選）；?etipkill=on 一直亮著、beat 只在最響一擊時出現。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const EDGE = { l: .04, r: .96, t: .14, b: .8 };   // 鍵能放的範圍（畫面比例）：避開上下回紋條與底部提示列
  if (typeof window !== 'undefined' && window.TroyRead && window.TroyRead.big) EDGE.b = .68;   // 12/24 字放大時左下角的腳步說明比較高，鍵停在它上面
  const AIM_R = .085;                                // 準星周圍這麼大（畫面高的比例）不放鍵
  const SLIDE = 14;                                  // 鍵追目標位置的快慢（每秒）；越大越貼
  const HOLD_S = .2;                                 // 條件剛斷掉時鍵多留這麼久：站在距離邊緣、衛兵轉身時才不會一閃一閃
  const FITK = (typeof location !== 'undefined' && /[?&]keys=fit(&|$)/.test(location.search || ''));   // 12/24 ?keys=fit：互動改滑鼠左鍵，鍵貼跟著換
  const SAY = { door: '按 E 打開暗門，爬下去', horse: '按 E 爬回木馬，再練一次', talk: 'E 聽同伴說' };
  const SAY_MAX = 2, SAY_SEEN_MS = 2500;             // 句子最多出幾次；看滿這麼久就算看過，不再出

  /** 物件在鏡頭座標的位置（鏡頭朝 −z）→ 鍵放在畫面哪裡（0～1，左上為原點）。純計算，測試直接呼叫。
   *  v：{x, y, z}；tanY：垂直視角一半的正切；aspect：寬／高。回傳 {x, y, off（在畫面外）, ang（箭頭角度，弧度，0＝右、順時針）} */
  function place(v, tanY, aspect) {
    const front = v.z < -.05, d = Math.max(.05, Math.abs(v.z));
    let x = .5 + v.x / (d * tanY * aspect) / 2, y = .5 - v.y / (d * tanY) / 2;
    let off = !front || x < 0 || x > 1 || y < 0 || y > 1;
    if (off) {
      const flat = Math.hypot(v.x, v.z);
      if (flat < .5 || (front && x >= 0 && x <= 1)) {            // 就在腳下，或只是太低、太高：貼下緣或上緣
        x = flat < .5 ? .5 : x; y = v.y < 0 ? 1 : 0;
      } else {                                                    // 在左右或背後：貼左右邊，高度約在中間偏下
        x = v.x < 0 ? 0 : 1; y = front ? y : .6;
      }
    }
    const cx = Math.min(EDGE.r, Math.max(EDGE.l, x)), cy = Math.min(EDGE.b, Math.max(EDGE.t, y));
    const ang = x <= 0 ? Math.PI : x >= 1 ? 0 : y >= 1 ? Math.PI / 2 : -Math.PI / 2;
    if (off) return { x: cx, y: cy, off, ang };
    const dx = (cx - .5) * aspect, dy = cy - .5, r = Math.hypot(dx, dy);   // 太靠近準星就往外推；正中間往下推
    if (r >= AIM_R) return { x: cx, y: cy, off, ang: 0 };
    const k = r < .01 ? null : AIM_R / r;
    return k ? { x: .5 + dx * k / aspect, y: .5 + dy * k, off, ang: 0 } : { x: .5, y: .5 + AIM_R, off, ang: 0 };
  }

  /** 現在按 E 會做什麼：{kind, id}，沒有＝null。先後順序照規則：木馬、門閂、放倒（腹中另外算）。talk＝同伴那三句現在能不能聽 */
  function target(g, rules, talk) {
    if (!g || g.phase !== 'play' || !g.player) return null;
    const pl = g.player;
    if (pl.inBelly) return typeof g.nearTrapdoor === 'function' && g.nearTrapdoor() ? { kind: 'door' } : talk ? { kind: 'talk' } : null;
    if (typeof g.canReturnHorse === 'function' && g.canReturnHorse()) return { kind: 'horse' };
    if (pl.crouching) return null;                                // 蹲著推不了門閂，也不能放倒
    const s = rules.hintSignals(g);
    if (s.latch && s.latch.near) return g.hunted ? null : { kind: 'latch' };   // 在門閂旁 E 只算推門閂；被追時推不動
    let best = null;                                              // 規則只看最近的那一名
    for (const q of s.guards) if (!best || q.d2 < best.d2) best = q;
    return best && best.inZone ? { kind: 'kill', id: best.id } : null;
  }

  TF.etip = {
    place, target,
    init(host) {
      if (host.query.get('etip') === 'old') return {};
      const KILL = ['on', 'beat'].includes(host.query.get('etipkill')) ? host.query.get('etipkill') : 'glow';
      const css = document.createElement('style');
      css.textContent = `
#doorTip, #horseTip, .feat-bellytalk .bt-tip { display: none !important; }
.feat-etip .et { position: absolute; left: 0; top: 0; opacity: 0; transition: opacity .15s; will-change: transform; }
.feat-etip .et.on { opacity: 1; }
.feat-etip .et.dim { opacity: .5; }
.feat-etip .et kbd { position: absolute; transform: translate(-50%, -50%); margin: 0; min-width: 2em; padding: .4em .55em; box-sizing: border-box; text-align: center;
  font: 700 max(16px, 2vh)/1 var(--text, sans-serif); color: #e6dcc4; background: rgba(12, 6, 4, .88); border: 1px solid rgba(230, 220, 196, .65); border-radius: 4px; box-shadow: none; }
.feat-etip .et i { position: absolute; width: 0; height: 0; margin: -6px 0 0 -5px; border: 6px solid transparent; border-left: 10px solid #e6dcc4; border-right: 0; filter: drop-shadow(0 0 2px #000); }
.feat-etip .et:not(.off) i { display: none; }
`;
      document.head.appendChild(css);
      const el = document.createElement('div'); el.className = 'et';
      el.innerHTML = '<kbd>' + (FITK ? '左鍵' : 'E') + '</kbd><i></i>';
      host.layer.appendChild(el);
      const arrow = el.lastChild, cap = el.firstChild, KEY = cap.textContent, CAP = host.query.get('keycap') === '1';
      const newbie = () => (TF.newbie && TF.newbie.api) || null;   // 12/25 ?newbie=1：爬回木馬的鍵寫出動作，剛落地幾秒先不出
      const ST = { kind: null, id: null, x: 0, y: 0, off: false, mate: 0, said: {}, lost: 0 };
      window.TroyEtip = ST;                          // 自動驗證讀；不是給別的功能用的介面
      const closed = id => { const e = host.$(id); return !e || e.hidden; };
      const hide = () => { ST.kind = null; el.className = 'et'; };

      let tmp = null;
      const toCam = p => { const v = host.view(); tmp = tmp || new v.THREE.Vector3(); return tmp.set(p.x, p.y, p.z).applyMatrix4(v.camera.matrixWorldInverse); };
      function spotOf(t) {
        const S = host.spots();
        if (t.kind === 'kill') return S.guard(t.id);
        if (t.kind !== 'talk') return S[t.kind];
        // 同伴：貼最近的那一位；換人要近過半公尺，免得站在兩人中間時跳來跳去
        const P = host.game().player, d = m => Math.hypot(m.x - P.x, m.z - P.z);
        if (!S.mates.length) return null;
        let cur = S.mates[ST.mate] || S.mates[0];
        S.mates.forEach((m, i) => { if (d(m) < d(cur) - .5) { cur = m; ST.mate = i; } });
        return cur;
      }
      // 底部句子：同一件事最多出 SAY_MAX 次，看滿 SAY_SEEN_MS 就不再出；走開就收
      function say(kind, fresh) {
        const text = SAY[kind], Q = ST.said[kind] = ST.said[kind] || { n: 0, done: false }, h = host.hint;
        if (!text) return;
        if (h.state().cur === text && h.state().shownMs >= SAY_SEEN_MS) Q.done = true;
        if (!fresh || Q.done || Q.n >= SAY_MAX || (kind === 'horse' && h.taughtReturn())) return;   // 爬下木馬的教學自己會說「按 E 爬回去」，不重複
        Q.n++;
        h.say(text, () => ST.kind === kind, kind === 'door');      // 站到暗門旁：前面「走到暗門」那類句子已經過時，直接換掉
      }

      return {
        start() { hide(); ST.mate = 0; },
        view(a) { try { frame(a); } catch (e) { css.remove(); el.remove(); throw e; } },   // 出錯就停用，並讓原本固定位置的提示回來
        menu() { hide(); ST.said = {}; },
      };
      function frame({ dt, playing }) {
        const g = host.game(), bt = window.TroyBellyTalk;
        const can = playing && g && g.phase === 'play' && closed('story') && closed('calib') && !host.cam.active();
        let t = can ? target(g, host.rules, !!(bt && bt.shown && !bt.used)) : null;
        if (t && t.kind === 'horse' && newbie() && newbie().landed()) t = null;
        if (t) ST.lost = 0;
        else if (can && (ST.kind === 'latch' ? !g.gate.open : ST.kind === 'kill' && g.guards.some(q => q.id === ST.id && q.state !== 'down')) && (ST.lost += dt) < HOLD_S) t = { kind: ST.kind, id: ST.id };
        const p = t && spotOf(t);
        if (!p) { hide(); return; }
        const fresh = ST.kind !== t.kind, jump = fresh || ST.id !== t.id;
        ST.kind = t.kind; ST.id = t.id;
        const more = t.kind === 'horse' && newbie() ? newbie().horseText : '', label = more && !CAP ? KEY + ' ' + more : KEY;
        if (ST.label !== label) { ST.label = label; cap.textContent = label; cap.style.whiteSpace = 'nowrap'; }
        if (CAP) cap.classList.toggle('flip', ST.x > .8);
        if (CAP && (cap.dataset.say || '') !== more) { if (more) cap.dataset.say = more; else delete cap.dataset.say; }   // 12/26 鍵帽裡只放鍵名，要說的字放旁邊
        const cam = host.view().camera; cam.updateMatrixWorld();
        const at = place(toCam(p), Math.tan(cam.fov * Math.PI / 360), cam.aspect);
        if (at.off && at.x < .3) at.y = Math.min(at.y, CAP ? .52 : .62);   // 左下角是屏息條和腳步說明，指向畫面外的鍵不壓上去
        if (at.off && at.x < .3) at.y = Math.max(at.y, .24);   // 左上角是區名和這一區的目標，同樣讓開（12/25 班展版大字＋新手教學才會碰到）
        const k = jump ? 1 : 1 - Math.exp(-SLIDE * dt);
        ST.x += (at.x - ST.x) * k; ST.y += (at.y - ST.y) * k; ST.off = at.off;
        el.style.transform = 'translate(' + (ST.x * innerWidth).toFixed(1) + 'px,' + (ST.y * innerHeight).toFixed(1) + 'px)';
        if (at.off) arrow.style.transform = 'rotate(' + at.ang.toFixed(3) + 'rad) translateX(' + (Math.max(16, innerHeight * .02) * 1.55).toFixed(0) + 'px)';
        const hit = (host.heard ? host.heard().blind : !!(g.cycle && g.cycle.blind)), wait = t.kind === 'kill' && KILL !== 'on' && !hit;
        el.className = 'et' + (at.off ? ' off' : '') + (!wait ? ' on' : KILL === 'glow' ? ' dim' : '');
        say(t.kind, fresh);
      }
    },
  };
})();
