// 新功能檔：介面飾帶（畫面角色）。約定：docs/process/architecture.md 第 6 節「新功能檔怎麼接主檔」。
// 設計：docs/process/design-ideation-2026-12-03-ui-scene.md 第 3.3 節方案甲「上下飾帶」（使用者 12/07 選甲、12/10 決定先實作）
//   畫面上的字收進上下兩條黑帶（1080 高時上帶 64、下帶 84，等比縮放），中間不放字，像陶瓶的頸帶和足帶、故事畫在中間。
//     上帶：左＝段號與區名、中＝旁白（只留最新一則）、右＝門閂進度。
//     下帶：左＝屏息與「身在暗處」、中＝提示、右＝同伴低語。
//     陶瓶畫的回紋節拍條移到兩條帶子靠畫面的那一緣（只改位置，畫法不變）。
//   預設不開（現行介面照舊）：網址加 ?frieze=1 才換；?frieze=0 或沒帶＝照舊。只改樣式與位置，不改文字內容、不改玩法數值、不加閃爍。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const BAND_T = 64 / 1080, BAND_B = 84 / 1080;   // 帶子高度（畫面高度的比例），開場六定格（feat-stills）的黑邊用同一組
  const MIN_T = 36, MIN_B = 47;                   // 窄螢幕（844×390）下限，設計 3.3「手機寬度」
  const vh = px => (px / 1080 * 100).toFixed(3) + 'vh';

  TF.frieze = {
    init(host) {
      if (host.query.get('frieze') !== '1') return {};   // 預設關
      const root = document.documentElement;
      const css = document.createElement('style');
      // 選擇器一律以 .feat-frieze 開頭（約定 6.2）：開著時 <html> 上掛 feat-frieze-on
      css.textContent = `
:root { --fzT: max(${MIN_T}px, ${vh(64)}); --fzB: max(${MIN_B}px, ${vh(84)}); --fzBeat: 16px; --fzPad: max(16px, 1.6vw); }
.feat-frieze { position: absolute; inset: 0; display: none; }
.feat-frieze.on { display: block; }
.feat-frieze .fz-band { position: absolute; left: 0; right: 0; background: #0a0604; }
.feat-frieze .fz-top { top: 0; height: var(--fzT); box-shadow: 0 1px 0 rgba(184, 100, 58, .55); }
.feat-frieze .fz-bot { bottom: 0; height: var(--fzB); box-shadow: 0 -1px 0 rgba(184, 100, 58, .55); }
.feat-frieze-on .hud { z-index: 6; }
/* 上帶：字的區域＝帶子扣掉靠畫面那一緣的節拍條 */
.feat-frieze-on #zone { left: calc(var(--fzPad) + var(--sl, 0px)); top: 0; height: calc(var(--fzT) - var(--fzBeat)); display: flex; align-items: center; gap: .5em;
  font-size: max(11px, ${vh(16)}); color: rgba(230, 220, 196, .6); text-shadow: none; }
.feat-frieze-on #zone b { display: inline; font-size: max(14.5px, ${vh(26)}); line-height: 1; color: #e6dcc4; text-shadow: none; }
.feat-frieze-on #msgs { top: 0; height: calc(var(--fzT) - var(--fzBeat)); display: flex; align-items: center; justify-content: center; width: min(46vw, 900px); }
.feat-frieze-on #msgs div { display: none; background: none !important; border: 0 !important; padding: 0; border-radius: 0; animation: fade 5s forwards;
  font-family: var(--font-story, "LXGW WenKai TC", serif); font-weight: 700; font-size: max(13.5px, ${vh(24)}); line-height: 1.2; color: #e6dcc4; white-space: nowrap; letter-spacing: .03em; }
.feat-frieze-on #msgs div:last-child { display: block; }
.feat-frieze-on #gateBar { left: auto; right: calc(var(--fzPad) + var(--sr, 0px)); transform: none; top: calc((var(--fzT) - var(--fzBeat)) / 2); bottom: auto; width: max(110px, 8.4vw); }
.feat-frieze-on #gateBar.hits { bottom: auto; }
/* 下帶 */
.feat-frieze-on #breath { left: calc(var(--fzPad) + var(--sl, 0px)); bottom: 0; height: calc(var(--fzB) - var(--fzBeat)); width: auto; max-width: 24vw;
  display: grid; grid-template-columns: auto max(60px, 5vw); grid-auto-rows: auto; align-content: center; align-items: center; column-gap: .7em; row-gap: 2px;
  font-size: max(11px, ${vh(18)}); color: #e6dcc4; text-shadow: none; white-space: nowrap; }
.feat-frieze-on #shade { grid-column: 1 / -1; font-size: max(10px, ${vh(15)}); line-height: 1.1; }
.feat-frieze-on #hint { bottom: 0; height: calc(var(--fzB) - var(--fzBeat)); display: flex; align-items: center; justify-content: center; width: min(52vw, 1000px) !important; max-width: none !important;
  background: none !important; border: 0 !important; padding: 0 !important; font-size: max(13.5px, ${vh(24)}); line-height: 1.2; text-shadow: none; white-space: nowrap; }
.feat-frieze-on #whisper { left: auto; right: calc(var(--fzPad) + var(--sr, 0px)); transform: none; bottom: 0 !important; height: calc(var(--fzB) - var(--fzBeat)); display: flex; align-items: center;
  font-size: max(12px, ${vh(20)}); text-shadow: none; max-width: 22vw; }
@media (max-width: 840px) { .feat-frieze-on #hint { width: 60vw !important; } .feat-frieze-on #whisper { display: none; } }
`;
      document.head.appendChild(css);
      const L = host.layer;
      L.innerHTML = '<div class="fz-band fz-top"></div><div class="fz-band fz-bot"></div>';
      const ST = { on: false, fitted: new WeakSet(), stats: { shrunk: 0 } };
      window.TroyFrieze = ST;                       // 自動驗證讀；不是給別的功能用的介面

      // 太長的一行（旁白、提示）縮字到放得下，不換行、不截斷
      function fit(el) {
        if (!el || ST.fitted.has(el)) return;
        ST.fitted.add(el);
        const box = el.parentElement && el.parentElement.id === 'msgs' ? el.parentElement : el;
        el.style.fontSize = '';
        let fs = parseFloat(getComputedStyle(el).fontSize) || 16, n = 0;
        while (el.scrollWidth > box.clientWidth + 1 && fs > 11 && n++ < 12) { fs *= .92; el.style.fontSize = fs.toFixed(1) + 'px'; }
        if (n) ST.stats.shrunk++;
      }
      let lastHint = '';

      return {
        frame({ playing }) {
          const show = playing && !document.body.classList.contains('camIntro');
          if (show !== ST.on) { ST.on = show; L.classList.toggle('on', show); root.classList.toggle('feat-frieze-on', show); }
          if (!show) return;
          const B = host.bars();
          if (B) {                                  // 回紋節拍條貼到帶子靠畫面的那一緣
            B.top.style.top = 'calc(var(--fzT) - ' + (B.top.clientHeight || 16) + 'px)';
            B.bot.style.bottom = 'calc(var(--fzB) - ' + (B.bot.clientHeight || 16) + 'px)';
            B.top.style.zIndex = B.bot.style.zIndex = '6';
          }
          const m = host.$('msgs'); if (m && m.lastElementChild) fit(m.lastElementChild);
          const h = host.$('hint');
          if (h && h.textContent !== lastHint) { lastHint = h.textContent; ST.fitted.delete(h); h.style.fontSize = ''; fit(h); }
        },
        menu() { ST.on = false; L.classList.remove('on'); root.classList.remove('feat-frieze-on'); },
      };
    },
  };
})();
