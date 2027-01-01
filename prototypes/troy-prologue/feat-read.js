// 新功能檔：提示字放大、提示停久一點（12/24 發表課老師：提示字全部太小、出現時間太短）。約定：docs/process/architecture.md 第 6 節。
//   預設關。?read=1 把這批一起打開：字放大（bigtext）、停久一點（hold）、正面易被發現的引導（front，在 feat-front.js）。
//   三項可以單獨開關，單項寫的優先，例如 ?read=1&front=0、?bigtext=1。
//   字級依據：Xbox 無障礙指引 101，遊戲機（隔著距離看）最小 26px、電腦 18px（1080p）。課堂投影比較像前者，
//   所以遊玩中的字一律 28px 以上，正在教的那一句 40px。數字都照 1920×1080 換算成 vh，小視窗跟著縮。
//   停留時間依據：遊戲無障礙指引說固定秒數不可能適合所有人；這裡照字數加長，不用按鍵才走，因為玩家手上一直在踩拍。
(function () {
  'use strict';
  /** 哪幾項開著：q 是網址參數（URLSearchParams）。 */
  function pick(q) {
    const all = q.get('read') === '1', on = k => (q.has(k) ? q.get(k) !== '0' : all);
    return { big: on('bigtext'), hold: on('hold'), front: on('front') };
  }
  const MIN_MS = 6000, BASE_MS = 2500, PER_CHAR_MS = 300, LAST_MS = 4000;   // 最少 6 秒；每個中文字多 0.3 秒；後面沒有下一則時再多留 4 秒
  const chars = text => (String(text || '').match(/[\u3400-\u9fff]/g) || []).length;
  /** 停久一點開著時，這一句最少停幾毫秒 */
  const holdMs = text => Math.max(MIN_MS, BASE_MS + PER_CHAR_MS * chars(text));
  /** 這幾種提示過幾秒就沒用了：不排在教學句後面，直接換上去 */
  const URGENT = new Set(['check', 'alerted', 'gasp', 'panic', 'calm', 'hunted']);

  const vh = px => (px / 1080 * 100).toFixed(3) + 'vh';
  const CSS = `
html.bigText body #hint { font-size: max(20px, ${vh(40)}); line-height: 1.45; font-weight: 700; width: max-content; max-width: calc(100vw - 2 * max(250px, ${vh(470)})); text-wrap: balance; }
html.bigText body #msgs { width: min(${vh(1200)}, calc(100vw - 32px)); }
html.bigText body #msgs div { font-size: max(18px, ${vh(36)}); }
html.bigText body #whisper { font-size: max(17px, ${vh(34)}); bottom: calc(${vh(125)} + var(--sb, 0px)); }
html.bigText body #whisper, html.bigText body #stepRing span:not(:empty), html.bigText body .feat-alertdir > div { background: rgba(12, 6, 4, .78); padding: .1em .6em; border-radius: 4px; }   /* 疊在米白色的衛兵身上也讀得到 */
html.bigText body #whisper i { font-size: .85em; }
html.bigText body #zone { font-size: max(14px, ${vh(28)}); }
html.bigText body #zone b { font-size: max(20px, ${vh(38)}); }
html.bigText body #breath, html.bigText body #shade, html.bigText body #feetKeys { font-size: max(14px, ${vh(28)}); }
html.bigText body #breath, html.bigText body #feetKeys { max-width: max(220px, ${vh(430)}); }
html.bigText body #feetKeys { width: max-content; white-space: normal; box-sizing: border-box; }
html.bigText body #stepRing span { font-size: max(14px, ${vh(28)}); font-weight: 700; }
html.bigText body #story.seqCard .storyCard { width: min(${vh(1100)}, 100%); }
html.bigText body #story.seqCard #storyText p { font-size: max(20px, ${vh(40)}); }
html.bigText body #story #storySkip, html.bigText body #camSkip { font-size: max(16px, ${vh(28)}); }
html.bigText body #gateBar, html.bigText body #gateBar.hits { bottom: calc(${vh(180)} + var(--sb, 0px)); }
html.bigText body #teachBox { width: max(300px, ${vh(610)}); font-size: max(15px, ${vh(30)}); top: 18%; background: rgba(20, 14, 10, .85); }
html.bigText body #teachBox h4 { font-size: max(16px, ${vh(32)}); }
html.bigText body #teachBox :is(.sub, .ft) { font-size: max(14px, ${vh(28)}); opacity: .95; }
html.bigText body #calib.inBelly .storyCard { width: min(${vh(900)}, 100%); }
html.bigText body #calib.inBelly :is(#calibText p, #calibMsg) { font-size: max(17px, ${vh(32)}); }
html.bigText body #calib:not(.inBelly) .storyCard { width: min(max(520px, ${vh(900)}), 100%); }
html.bigText body #calib:not(.inBelly) :is(#calibText p, #calibText .where, #calibMsg, .storyFoot button) { font-size: max(17px, ${vh(32)}); }
html.bigText body #lockHint { font-size: max(18px, ${vh(34)}); }
html.bigText body .feat-basics .bs-card { font-size: max(20px, ${vh(38)}); }
html.bigText body .feat-basics .bs-foot { font-size: max(14px, ${vh(28)}); opacity: .9; }
html.bigText body .feat-etip .et kbd { font-size: max(16px, ${vh(30)}); }
html.bigText body .feat-alertdir > div { font-size: max(18px, ${vh(36)}) !important; bottom: ${vh(275)} !important; }
html.bigText body #fail .dkBox { width: min(max(520px, ${vh(860)}), 100%); }
html.bigText body #fail .dkBox h2 { font-size: max(28px, ${vh(46)}); }
html.bigText body #fail .dkBox .where { font-size: max(16px, ${vh(30)}); }
html.bigText body #fail #survey { width: 100%; max-width: none; box-sizing: border-box; }
html.bigText body #failHint { font-size: max(18px, ${vh(34)}); }
/* 12/25 選單：暫停、大廳（操作、設定）、失敗後快問、過關。小字一律 28px 起，按鈕 34px，面板跟著加寬；比畫面高時面板自己捲 */
html.bigText body :is(#pause, #fail, #win) .dkBox { max-height: calc(100vh - ${vh(64)}); overflow-y: auto; }
html.bigText body #pause .dkBox { width: min(max(520px, ${vh(900)}), 100%); }
html.bigText body #pause .dkBox h2 { font-size: max(28px, ${vh(50)}); }
html.bigText body :is(#pause, #win) .dkBox :is(.where, .keysLine, .note, .dim), html.bigText body #pauseSet :is(label, select) { font-size: max(15px, ${vh(28)}); }
html.bigText body #pause .dkBox .keysLine { gap: ${vh(12)} ${vh(28)}; }
html.bigText body #pauseSet label { grid-template-columns: 8em minmax(0, 1fr); }
html.bigText body #pauseSet input[type=range] { width: min(${vh(320)}, 100%); }
html.bigText body :is(#pause, #fail, #win) .dkBox .btns button { font-size: max(17px, ${vh(32)}); min-height: ${vh(76)}; padding: ${vh(12)}; }
html.bigText body :is(#pause, #fail, #win) .dkBox .btns button.primary { font-size: max(19px, ${vh(36)}); }
html.bigText body #win.dark .dkBox :is(.btns, .dkFold) { width: min(max(420px, ${vh(760)}), 100%); }
html.bigText body .dkBox .dkFold > summary { font-size: max(16px, ${vh(30)}); }
html.bigText body .dkBox #survey .q > span { font-size: max(17px, ${vh(32)}); }
html.bigText body .dkBox #survey :is(.svHd, .scale small, .svNext, .thanks), html.bigText body #surveyThanks { font-size: max(15px, ${vh(28)}); }
html.bigText body .dkBox #survey .scale label { font-size: max(17px, ${vh(32)}); min-height: ${vh(68)}; }
html.bigText body .dkBox #survey :is(textarea, .row button) { font-size: max(16px, ${vh(28)}); }
html.bigText body .feat-lobby .lbTitle p, html.bigText body .feat-lobby .lbFoot, html.bigText body .feat-lobby .lbSkip { font-size: max(15px, ${vh(30)}); }
html.bigText body .feat-lobby .torch b { font-size: max(20px, ${vh(42)}); }
html.bigText body .feat-lobby .lbPanel { width: min(max(440px, ${vh(960)}), 92vw); max-height: calc(100vh - ${vh(64)}); }
html.bigText body .feat-lobby .lbPanel { background: rgb(18,22,36); }   /* 不透明：放大後會疊到火把，免得火把的字透上來 */
/* 面板開著時，標題讓到面板右邊置中；畫面不夠寬放不下就先收起標題 */
html.bigText body .feat-lobby:has(.lbPanel:not([hidden])) .lbTitle { left: calc(4% + min(max(440px, ${vh(960)}), 92vw)); }
@media (max-aspect-ratio: 149/100), (max-width: 900px) { html.bigText body .feat-lobby:has(.lbPanel:not([hidden])) .lbTitle { visibility: hidden; } }
html.bigText body .feat-lobby .lbPanel h2 { font-size: max(28px, ${vh(50)}); }
html.bigText body .feat-lobby .lbPanel :is(.sub, dt, dd, .note), html.bigText body .feat-lobby .lbSet > :is(label, .mrow), html.bigText body .feat-lobby .lbSet :is(label, select, .mlabel) { font-size: max(15px, ${vh(28)}); line-height: 1.45; }
html.bigText body .feat-lobby .lbPanel input[type=range] { width: min(${vh(320)}, 100%); }
html.bigText body :is(#pause, #fail, #win) kbd, html.bigText body .feat-lobby kbd { font-size: 1em; }
html.bigText body #story .storyFoot button { font-size: max(17px, ${vh(32)}); }
html.bigText body .feat-lobby .lbClose { font-size: max(17px, ${vh(32)}); }
@media (max-width: 840px), (max-aspect-ratio: 3/2) { html.bigText body #hint { max-width: calc(100vw - 32px); bottom: 24vh; } }   /* 畫面偏方：左下角擠，提示往上放 */
`;
  const api = { pick, holdMs, LAST_MS, URGENT, CSS };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  const on = pick(window.TROY_Q || new URLSearchParams(location.search));
  Object.assign(api, on);
  window.TroyRead = api;                             // 主檔的提示排隊、旁白、低語在開頁時就要讀，所以不等 init
  document.documentElement.classList.toggle('bigText', on.big);
  if (on.big) document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); });
})();
