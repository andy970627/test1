// 新功能檔：最開始的基本操作引導（使用者 12/24：「教學部分最一開始有更互動式的引導，在偏最基本的操作」）。約定：docs/process/architecture.md 第 6 節。
//   腹中練習清單（index.html 的 TEACH_ITEMS）之前，先一次教一個動作：左腳踩一下 → 右腳踩一下 → 兩腳輪流跟著鼓走四步（1/1 起轉頭看左右不教，那是各遊戲共通的操作；?tips=all 叫回來）。
//   做到了當場打勾、響一聲，才換下一個；按 Enter 全部略過。做完或略過才接原本的練習清單，走出木馬就自己收掉。
//   只在 ?basics=1 開（?pack=all 會補上），?basics=0 或沒帶＝照舊直接進練習清單。鍵名由主檔給，換按鍵配置會跟著變。
//   只讀規則狀態，不擋操作（站在暗門上按 E 照樣能走）、不改玩法數值、不加新聲音。
(function () {
  'use strict';
  const LOOK_RAD = .35, WALK_NEED = 4, KNOWS = 8, DONE_MS = typeof window !== 'undefined' && window.TroyRead && window.TroyRead.hold ? 1800 : 700, NUDGE_S = 7;   // 往左、往右各轉約 20 度；做到後停一下再換；這麼久沒動作就把提醒放大一次。KNOWS：不理引導、自己左右輪流踩了這麼多步＝本來就會走，直接收掉，不然暗門一直不開

  /** 只管進度，不碰畫面：look(弧度)、foot('L'|'R')、beat() 各自回報這一下有沒有算到。 */
  function makeFlow(look = true) {   // look＝false：不教轉頭，從左腳開始
    const F = { step: look ? 0 : 1, first: look ? 0 : 1, done: false, wait: false, left: false, right: false, n: 0, on: [], last: null, note: '', y0: null, prev: null, run: 0 };
    const pass = note => { F.wait = true; F.note = note; return true; };
    F.look = yaw => {
      if (F.done || F.wait || F.step !== 0) return false;
      if (F.y0 === null) { F.y0 = yaw; return false; }
      const d = Math.atan2(Math.sin(yaw - F.y0), Math.cos(yaw - F.y0));   // 正＝往左
      const was = F.left + F.right;
      if (d > LOOK_RAD) F.left = true;
      if (d < -LOOK_RAD) F.right = true;
      if (F.left && F.right) pass('對，看哪裡就往哪裡走。');
      return F.left + F.right > was;
    };
    F.foot = side => {
      F.run = side === F.prev ? 1 : F.run + 1; F.prev = side;
      if (F.run >= KNOWS && F.step < 3) { F.done = true; return true; }
      if (F.done || F.wait) return false;
      if (F.step === 1 || F.step === 2) {
        const want = F.step === 1 ? 'L' : 'R';
        if (side !== want) { F.note = want === 'L' ? '這是右腳，換另一個鍵。' : '這是左腳，換另一個鍵。'; return false; }
        return pass(want === 'L' ? '左腳踏出去了。' : '右腳也會了。');
      }
      if (F.step !== 3) return false;
      if (side === F.last) { F.note = '同一邊的腳了，換另一腳。'; return false; }
      F.last = side; F.n++; F.on.push(false); F.note = '';
      if (F.n >= WALK_NEED) pass('會走了。');
      return true;
    };
    F.beat = () => { if (F.done || F.step !== 3 || !F.n || F.on[F.n - 1]) return false; F.on[F.n - 1] = true; if (!F.wait) F.note = '踩在鼓上了。'; return true; };
    F.next = () => { F.wait = false; F.note = ''; F.step++; if (F.step > 3) F.done = true; };
    return F;
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { makeFlow, WALK_NEED, LOOK_RAD }; return; }

  const TF = window.TroyFeatures = window.TroyFeatures || {};
  TF.basics = {
    api: null,
    init(host) {
      if (host.query.get('basics') !== '1') return {};
      const css = document.createElement('style');
      css.textContent = `
.feat-basics .bs-card { position: absolute; left: 50%; bottom: calc(24vh + var(--sb, 0px)); transform: translateX(-50%); min-width: min(420px, 80vw); padding: 18px 26px 14px; text-align: center;
  color: #f2ecdd; background: rgba(20, 14, 10, .82); border-radius: 10px; font: 500 max(20px, 2.5vh)/1.5 var(--text, sans-serif); }
.feat-basics .bs-card[hidden] { display: none; }
body:has(.bs-card:not([hidden])) :is(#stepRing, .feat-etip .et) { visibility: hidden; }   /* 卡片蓋在準星下方，倒數字和 E 鍵先收起來，不然會疊字 */
.feat-basics .bs-row { display: flex; justify-content: center; gap: 14px; margin: 0 0 10px; }
.feat-basics .bs-key { min-width: 1.7em; padding: 4px 12px; border: 2px solid #c9a55c; border-bottom-width: 6px; border-radius: 8px; color: #c9a55c; font-weight: 700; font-size: 1.5em; line-height: 1.4; transition: transform .08s, background .15s, color .15s; }
.feat-basics .bs-key.off { opacity: .35; }
.feat-basics .bs-key.on { background: #c9a55c; color: #0e1322; }
.feat-basics .bs-key.hit { transform: translateY(4px); background: #f2ecdd; color: #0e1322; }
.feat-basics .bs-dots { display: flex; justify-content: center; gap: 10px; margin: 8px 0 0; }
.feat-basics .bs-dots i { width: 16px; height: 16px; border: 2px solid #c9a55c; border-radius: 50%; }
.feat-basics .bs-dots i.on { background: #c9a55c; }
.feat-basics .bs-dots i.beat { background: #f2ecdd; border-color: #f2ecdd; transform: scale(1.25); }
.feat-basics .bs-note { min-height: 1.5em; margin-top: 6px; color: #f0a85a; font-size: .8em; }
.feat-basics .bs-foot { margin-top: 4px; font-size: max(14px, 1.7vh); opacity: .75; }
.feat-basics .bs-card.nudge .bs-say { transform: scale(1.06); }
.feat-basics .bs-say { transition: transform .25s; }
@media (prefers-reduced-motion: reduce) { .feat-basics * { transition: none !important; } }
`;
      document.head.appendChild(css);
      const card = document.createElement('div'); card.className = 'bs-card'; card.hidden = true; host.layer.appendChild(card);
      let F = null, K = null, onDone = null, timer = 0, idle = 0, playing = false, hit = 0, dir = null;
      const el = (cls, text) => { const d = document.createElement('div'); d.className = cls; if (text != null) d.textContent = text; return d; };

      const CAP = host.query.get('keycap') === '1', keyed = (cls, text) => { if (!CAP) return el(cls, text); const d = el(cls); host.keyText(d, text); return d; };   // 12/26 句子裡的鍵名也框成鍵帽
      function draw(side) {
        card.textContent = '';
        const row = el('bs-row'), key = (t, c) => row.appendChild(el('bs-key' + c, t));
        if (F.step === 0) { key('←', F.left ? ' on' : ''); key('→', F.right ? ' on' : ''); }
        else {
          const need = F.step === 1 ? 'L' : F.step === 2 ? 'R' : F.last === 'L' ? 'R' : 'L';
          for (const s of ['L', 'R']) key(K[s], (!F.wait && s !== need ? ' off' : F.step < 3 && s !== need ? ' off' : F.wait && F.step < 3 ? ' on' : '') + (side === s ? ' hit' : ''));
        }
        const say = [`滑鼠往左、往右轉，看看四周${K.turn ? '（' + K.turn + ' 也能轉）' : ''}`, `按一下 ${K.L}：踏出左腳`, `按一下 ${K.R}：踏出右腳`, `${K.L}${CAP ? ' ' : '、'}${K.R} 輪流按，跟著鼓走 ${WALK_NEED} 步`][F.step];
        card.append(row, keyed('bs-say', (F.wait ? '✓ ' : '') + say));
        if (F.step === 3) { const d = el('bs-dots'); for (let i = 0; i < WALK_NEED; i++) { const o = document.createElement('i'); o.className = (i < F.n ? 'on' : '') + (F.on[i] ? ' beat' : ''); d.appendChild(o); } card.appendChild(d); }
        card.append(el('bs-note', F.note), keyed('bs-foot', `第 ${F.step + 1 - F.first} 個，共 ${4 - F.first} 個・按 Enter 全部略過`));
        clearTimeout(hit); if (side) hit = setTimeout(() => { if (F) draw(); }, 140);
      }
      function finish(run) {
        clearTimeout(timer); clearTimeout(hit); card.hidden = true;
        const f = onDone; F = null; onDone = null; if (run && f) f();
      }
      function got(side) {
        idle = 0; card.classList.remove('nudge'); draw(side);
        if (!F.wait || timer) return;
        host.cue('checkpoint');
        timer = setTimeout(() => { timer = 0; if (!F) return; F.next(); idle = 0; if (F.done) finish(true); else draw(); }, DONE_MS);
      }
      TF.basics.api = {
        /** keys：{ L, R, turn } 畫面上的鍵名；done：做完或略過之後要接的事 */
        start(keys, done) { clearTimeout(timer); timer = 0; F = makeFlow(host.query.get('tips') === 'all' || !!keys.turn); K = keys; onDone = done; idle = 0; card.hidden = false; draw(); },
        foot(side) { if (F && playing) { F.foot(side); if (F.done) finish(true); else got(side); } },
        active: () => !!F, step: () => (F ? F.step : -1),
      };
      window.addEventListener('keydown', e => { if (F && playing && !e.repeat && (e.code === 'Enter' || e.code === 'NumpadEnter')) finish(true); });
      return {
        start() { if (F) finish(false); },
        menu() { if (F) finish(false); },
        event(e) { if (F && e && e.type === 'sfx' && e.a === 'step_masked' && F.beat()) draw(); },
        frame(f) {
          playing = !!f.playing; if (!F) return;
          const g = host.game();
          if (!g || !g.player || !g.player.inBelly) { finish(false); return; }   // 已經爬下木馬：不再教
          card.hidden = !playing; if (!playing) return;
          const v = host.view(); dir = dir || new v.THREE.Vector3(); v.camera.getWorldDirection(dir);
          if (F.look(Math.atan2(-dir.x, -dir.z))) got();
          idle += f.dt; if (idle > NUDGE_S) { idle = 0; card.classList.add('nudge'); setTimeout(() => card.classList.remove('nudge'), 500); }
        },
      };
    },
  };
})();
