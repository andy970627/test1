// 各原型共用的導覽：「回測試入口／回總首頁」，以及試驗場與試聽頁旁邊的「說明」側欄。
// 用法：頁面用相對路徑載入本檔（例如 ../nav.js），再呼叫 OdysseyNav.goHub()／OdysseyNav.mount({...})。
// 返回去哪由 entry() 決定（從哪個入口進來就回哪個入口），全部頁面共用；總首頁＝和本檔同一層的 index.html，測試入口＝同一層的 switch.html。
// 在 claude.ai 試玩頁（沙盒裡沒有相鄰檔案）時，總首頁改去 HUB_ARTIFACT；測試入口只有打包進去（window.ODY_BUNDLE，12/11 起）才顯示。
// 說明側欄只用到本檔，不需要其他檔案；顏色與字體照設計系統「Odyssey 音樂系列」的 tokens。
(function (g) {
  'use strict';
  // 總首頁發布成 claude.ai 試玩頁後填入網址；空字串＝沒有，按鈕會隱藏
  var HUB_ARTIFACT = '';

  var me = document.currentScript;
  var base = me && me.src ? me.src : '';

  function sandboxed() {
    var h = location.hostname || '';
    return /claude\.ai$|claudeusercontent\.com$/.test(h) || location.protocol === 'about:' || location.protocol === 'blob:';
  }

  // ---------- 12/23 從哪個入口進來就回哪個入口（使用者 12/23：返回鍵指到錯的地方） ----------
  // 入口頁載入本檔時寫 data-entry="名稱"，nav.js 就把「這個分頁是從這裡進來的」記在 sessionStorage；其他頁的返回鈕與 \ 鍵照它回去。
  //   data-up="switch"：這頁自己也是入口（例如試玩清單），但它的返回鈕往上一層回測試入口。
  // 沒有紀錄（直接開網址、開新分頁）：木馬之夜的頁回測試入口 switch.html，其他原型回總首頁 index.html；
  //   還沒合併的分支預覽回固定的測試入口 HOME，不留在那條分支上。
  var HOME = 'https://trojan-horse-night-git-claude-gracious-bardeen-vwo4rr-andy-30c0.vercel.app/switch.html';
  var ENTRY_KEY = 'ody.entry', NAME = { 'switch.html': '測試入口', 'index.html': '總首頁' };
  var ENTRY = me && me.getAttribute ? me.getAttribute('data-entry') : null, UP = me && me.getAttribute ? me.getAttribute('data-up') : null;

  function rel(f, from) { try { return new URL(f, from || base || location.href).href; } catch (e) { return ''; } }
  function branchPreview() { return /^trojan-horse-night-.+-andy-30c0\.vercel\.app$/.test(location.hostname || '') && location.hostname !== new URL(HOME).hostname; }
  function came() {   // 這個分頁記著的入口；只認同一個站台（和本檔同一層以下）的頁
    try { var e = JSON.parse(sessionStorage.getItem(ENTRY_KEY) || 'null'); return e && e.url && e.name && String(e.url).indexOf(rel('.')) === 0 ? e : null; } catch (x) { return null; }
  }
  function markEntry() { try { sessionStorage.setItem(ENTRY_KEY, JSON.stringify({ url: location.href.split('#')[0], name: ENTRY })); } catch (e) {} }

  function switchUrl() {
    if (g.ODY_SHOW) return '';                      // 展示路線：頁面自己設（木馬之夜 index.html 開頭），一條測試連結都不給
    // 12/11：claude.ai 試玩頁也打包了測試入口（build-troy.mjs 設 window.ODY_BUNDLE），和遊戲同一層
    if (sandboxed()) return g.ODY_BUNDLE ? rel('switch.html', location.href) : '';
    var c = came(); if (c && /\/switch\.html(\?|$)/.test(c.url)) return c.url;
    return branchPreview() ? HOME : rel('switch.html');
  }
  function entry() {   // 這一頁的返回鈕要去哪：{ url, name }，沒有就 null
    if (g.ODY_SHOW) return null;
    if (UP === 'switch') { var u = switchUrl(); return u ? { url: u, name: NAME['switch.html'] } : null; }
    // 12/21：打包進試玩總入口時，postprocess 會設 window.ODY_HUB（例如 '../index.html'，同一個 Artifact 裡的總入口頁）
    if (g.ODY_HUB) { try { return { url: new URL(g.ODY_HUB, location.href).href, name: '總入口' }; } catch (e) {} }
    if (ENTRY) return null;                        // 入口自己沒有上一層
    var c = came(); if (c) return c;
    var troy = !!g.ODY_BUNDLE || /\/(troy-prologue|layer-ride)\//.test(location.pathname) || branchPreview(), s = troy ? switchUrl() : '';
    if (s) return { url: s, name: NAME['switch.html'] };
    var h = sandboxed() ? HUB_ARTIFACT : rel('index.html');
    return h ? { url: h, name: NAME['index.html'] } : null;
  }
  function hubUrl() { var e = entry(); return e ? e.url : ''; }
  function hubName() { var e = entry(); return e ? e.name : ''; }

  function go(url) {
    if (!url) return false;
    if (sandboxed() && g.ODY_BUNDLE && url.indexOf(new URL('.', location.href).href) === 0) { location.href = url; return true; }   // 打包在一起的頁：同一個框架裡換頁
    if (g.ODY_HUB && url === hubUrl()) { location.href = url; return true; }   // 試玩總入口在同一個 Artifact 裡：同一個框架換頁
    if (sandboxed()) {
      // 試玩頁在框架裡：先試著換掉整個分頁，不行就開新分頁
      try { g.top.location.href = url; return true; } catch (e) {}
      g.open(url, '_blank', 'noopener');
      return true;
    }
    location.href = url;
    return true;
  }

  // ---------- 設計代號（方向 A「夜城訊號」，和 ui-tokens.css 同值；本檔要能單獨載入，所以另抄一份） ----------
  // fire＝青銅（只給可以按的）、ash＝羊皮紙、dim＝次要字、moon＝海青、warn＝火把橘、blood＝血紅
  var TOKENS = {
    night: '#0E1322', panel: 'rgba(35, 40, 56, .92)', scrim: 'rgba(14, 19, 34, .96)', control: 'rgba(242, 236, 221, .05)', line: 'rgba(242, 236, 221, .14)',
    ash: '#F2ECDD', dim: 'rgba(242, 236, 221, .68)', fire: '#C9A55C', onFire: '#0E1322', moon: '#6FB3A6', warn: '#E8893B', blood: '#B02A1E',
    fontText: '"Noto Sans TC", "PingFang TC", system-ui, sans-serif', fontDisplay: '"Noto Serif TC", "Songti TC", serif', fontMono: 'ui-monospace, monospace'
  };

  var CSS = [
    '.odnav, .odnav * { box-sizing: border-box; }',
    '.odnav { font: 13px/1.6 ' + TOKENS.fontText + '; color: ' + TOKENS.ash + '; }',
    '.odnav a { color: ' + TOKENS.fire + '; }',
    '.odnav-switch { position: fixed; z-index: 9000; top: calc(10px + env(safe-area-inset-top, 0px)); right: calc(12px + env(safe-area-inset-right, 0px));',
    '  background: ' + TOKENS.panel + '; border: 1px solid ' + TOKENS.line + '; border-radius: 2px; padding: 4px 10px; text-decoration: none; font-size: 12px; }',
    '.odnav-switch:hover, .odnav-switch:focus-visible { border-color: ' + TOKENS.fire + '; }',
    '.odnav-hub { position: fixed; z-index: 9003; left: calc(10px + env(safe-area-inset-left, 0px)); bottom: calc(10px + env(safe-area-inset-bottom, 0px)); cursor: pointer; opacity: .72;',
    '  background: ' + TOKENS.panel + '; color: ' + TOKENS.fire + '; border: 1px solid ' + TOKENS.line + '; border-radius: 2px; padding: 4px 10px; font: 12px/1.6 ' + TOKENS.fontText + '; }',
    '.odnav-hub:hover, .odnav-hub:focus-visible { opacity: 1; border-color: ' + TOKENS.fire + '; }',
    '.odnav-switch-inline { display: inline-block; align-self: flex-start; justify-self: start; border-radius: 2px; margin: 0 0 8px; font-size: 12px; text-decoration: none; border: 1px solid ' + TOKENS.line + '; padding: 3px 10px; background: ' + TOKENS.panel + '; }',
    '.odnav-switch-inline:hover, .odnav-switch-inline:focus-visible { border-color: ' + TOKENS.fire + '; }',
    '.odnav-tab { position: fixed; z-index: 9001; right: 0; top: 50%; transform: translateY(-50%); writing-mode: vertical-rl; letter-spacing: .2em;',
    '  background: ' + TOKENS.panel + '; color: ' + TOKENS.fire + '; border: 1px solid ' + TOKENS.fire + '; border-right: 0; border-radius: 2px 0 0 2px; padding: 12px 6px; cursor: pointer; font: 600 13px/1 ' + TOKENS.fontText + '; }',
    '.odnav-tab:hover, .odnav-tab:focus-visible { border-color: ' + TOKENS.fire + '; }',
    '.odnav-side { position: fixed; z-index: 9002; top: 0; right: 0; bottom: 0; width: min(340px, 92vw); overflow-y: auto; overscroll-behavior: contain;',
    '  background: ' + TOKENS.scrim + '; border-left: 1px solid ' + TOKENS.line + '; padding: calc(14px + env(safe-area-inset-top, 0px)) 16px 24px 16px; }',
    '.odnav-side[hidden], .odnav-tab[hidden] { display: none; }',
    '.odnav-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }',
    '.odnav-head h2 { margin: 0; font: 900 20px/1.3 ' + TOKENS.fontDisplay + '; letter-spacing: .04em; color: ' + TOKENS.ash + '; }',
    '.odnav-close { background: transparent; color: ' + TOKENS.fire + '; border: 1px solid ' + TOKENS.fire + '; border-radius: 2px; padding: 2px 8px; cursor: pointer; font: inherit; }',
    '.odnav-close:hover { background: rgba(201, 165, 92, .14); }',
    '.odnav-links { display: flex; flex-wrap: wrap; gap: 6px 12px; margin: 0 0 10px; font-size: 12px; }',
    '.odnav-side h3 { margin: 14px 0 4px; font: 900 15px/1.4 ' + TOKENS.fontDisplay + '; letter-spacing: .04em; color: ' + TOKENS.ash + '; }',
    '.odnav-side ul, .odnav-side ol { margin: 0; padding-left: 18px; }',
    '.odnav-side li { margin: 2px 0; }',
    '.odnav-side dl { margin: 0; }',
    '.odnav-side dt { color: ' + TOKENS.ash + '; font: 500 12px/1.5 ' + TOKENS.fontText + '; margin-top: 6px; }',
    '.odnav :focus-visible { outline: 2px solid ' + TOKENS.ash + '; outline-offset: 2px; }',
    '.odnav-side dd { margin: 0 0 0 10px; }',
    '.odnav-side .odnav-src { margin-top: 14px; color: ' + TOKENS.dim + '; font-size: 11px; }',
    '.odnav-side .odnav-key { color: ' + TOKENS.dim + '; font-size: 11px; }',
    // 手機：底部可展開的抽屜
    '@media (max-width: 700px) {',
    '  .odnav-tab { top: auto; bottom: calc(10px + var(--odnav-bottom, 0px) + env(safe-area-inset-bottom, 0px)); right: auto; left: calc(10px + env(safe-area-inset-left, 0px)); transform: none; writing-mode: horizontal-tb;',
    '    border: 1px solid ' + TOKENS.line + '; padding: 8px 12px; letter-spacing: .1em; }',
    '  .odnav-side { top: auto; left: 0; bottom: var(--odnav-bottom, 0px); width: auto; max-height: 62vh; border-left: 0; border-top: 1px solid ' + TOKENS.line + '; padding-bottom: calc(24px + env(safe-area-inset-bottom, 0px)); }',
        '}'
  ].join('\n');

  var styled = false;
  function style() {
    if (styled) return; styled = true;
    var s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } return null; }

  /**
   * 在頁面上掛導覽：
   *   opts.switchLink：右上角固定一個返回入口的小連結（預設 true；遊戲頁畫面上已有按鈕的傳 false）
   *   opts.help：說明側欄內容 { title, brief: [[標籤, 內容]], what: [], watch: [], panel: [[字, 意思]], questions: [], src: [] }；沒有就不掛側欄
   *     brief 是開頭三行（測什麼／怎麼操作／看哪個數字，操作那行按鍵寫最前面），放在側欄最上面
   *   opts.open：側欄一開始打開（預設收起；使用者開關過就記住這一頁的選擇）
   *   opts.key：切換側欄的按鍵 code（例如 'KeyH'），在輸入框裡打字時不理
   *   opts.switchInto：把返回入口的連結放進這個元素的最前面（不浮在畫面上）；有它就不放右上角那個
   *   opts.mobileBottom：手機版（寬 700 以下）說明鈕與抽屜往上讓開幾像素（例如底部有觸控按鈕列）
   *   opts.id：記住開關狀態用的名字（預設用網址路徑＋?lab）
   * 回傳 { open(), close(), toggle(), isOpen() }。
   */
  function mount(opts) {
    opts = opts || {};
    style();
    var api = { open: function () {}, close: function () {}, toggle: function () {}, isOpen: function () { return false; } };
    var en = entry(), sw = en ? en.url : '', back = en ? '← 回' + en.name : '';
    if (opts.mobileBottom) document.documentElement.style.setProperty('--odnav-bottom', (+opts.mobileBottom || 0) + 'px');
    if (opts.switchInto && sw) {
      var ai = el('a', 'odnav odnav-switch-inline', back); ai.href = sw;
      opts.switchInto.insertBefore(ai, opts.switchInto.firstChild);
    } else if (opts.switchLink !== false && sw) {
      var a = el('a', 'odnav odnav-switch', back); a.href = sw;
      document.body.appendChild(a);
    }
    var H = opts.help;
    if (!H) return api;
    var key = 'odnav.open.' + (opts.id || (location.pathname + (new URLSearchParams(location.search).get('lab') || '')));
    var tab = el('button', 'odnav odnav-tab', '說明'); tab.type = 'button'; tab.setAttribute('aria-expanded', 'false');
    var side = el('aside', 'odnav odnav-side'); side.hidden = true; side.setAttribute('aria-label', '說明');
    var head = el('div', 'odnav-head');
    head.appendChild(el('h2', null, H.title || '說明'));
    var close = el('button', 'odnav-close', '收起'); close.type = 'button'; head.appendChild(close);
    side.appendChild(head);
    var links = el('div', 'odnav-links');
    if (sw) { var l1 = el('a', null, back); l1.href = sw; links.appendChild(l1); }
    var tu = switchUrl(); if (sw && tu && !samePage(tu, sw)) { var l2 = el('a', null, NAME['switch.html']); l2.href = tu; links.appendChild(l2); }   // 從別的入口進來的，也留一條到測試入口
    if (opts.key) links.appendChild(el('span', 'odnav-key', '按 ' + opts.key.replace(/^Key/, '') + ' 開關這一欄'));
    if (links.childNodes.length) side.appendChild(links);
    function list(title, arr, ordered) {
      if (!arr || !arr.length) return;
      side.appendChild(el('h3', null, title));
      var ul = el(ordered ? 'ol' : 'ul');
      arr.forEach(function (t) { ul.appendChild(el('li', null, t)); });
      side.appendChild(ul);
    }
    if (H.brief && H.brief.length) {               // 開頭三行：測什麼、怎麼操作、看哪個數字
      side.appendChild(el('h3', null, '先看這三行'));
      var bd = el('dl', 'odnav-brief');
      H.brief.forEach(function (r) { bd.appendChild(el('dt', null, r[0])); bd.appendChild(el('dd', null, r[1])); });
      side.appendChild(bd);
    }
    list('這頁在試什麼', H.what);
    list('注意聽、注意看', H.watch);
    if (H.panel && H.panel.length) {
      side.appendChild(el('h3', null, '面板上的數字'));
      var dl = el('dl');
      H.panel.forEach(function (r) { dl.appendChild(el('dt', null, r[0])); dl.appendChild(el('dd', null, r[1])); });
      side.appendChild(dl);
    }
    list('試玩題目', H.questions, true);
    if (H.src && H.src.length) side.appendChild(el('div', 'odnav-src', '出處：' + H.src.join('；')));
    document.body.appendChild(tab); document.body.appendChild(side);
    function set(on, remember) {
      side.hidden = !on; tab.hidden = on; tab.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (remember) store(key, on ? '1' : '0');
      if (typeof opts.onToggle === 'function') { try { opts.onToggle(on); } catch (e) {} }
    }
    tab.addEventListener('click', function () { set(true, true); });
    close.addEventListener('click', function () { set(false, true); });
    // 點側欄、按側欄的按鈕時，不要讓遊戲收到（例如鎖滑鼠、開火）
    ['mousedown', 'pointerdown', 'click', 'wheel'].forEach(function (t) { side.addEventListener(t, function (e) { e.stopPropagation(); }); tab.addEventListener(t, function (e) { e.stopPropagation(); }); });
    if (opts.key) g.addEventListener('keydown', function (e) {
      if (e.code !== opts.key || e.repeat) return;
      var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      set(side.hidden, true);
    });
    var saved = store(key);
    set(saved === '1' || (saved == null && !!opts.open), false);
    api.open = function () { set(true, true); }; api.close = function () { set(false, true); };
    api.toggle = function () { set(side.hidden, true); }; api.isOpen = function () { return !side.hidden; };
    return api;
  }

  // ---------- 12/21 隨時回總入口（Andy：任何時候都要能回去，按鍵和按鈕都要有） ----------
  // 有入口可去的頁面（不是入口自己）自動加：左下角小按鈕「回測試入口」等＋反斜線鍵（\）。按鍵在事件最前面先收，遊戲、字卡、校準、暫停都擋不到。
  // 頁面可設 window.ODY_NO_QUICKHUB = 1 不要這兩樣。
  var QUICK_KEY = 'Backslash';
  function samePage(a, b) { try { var x = new URL(a), y = new URL(b); return x.origin + x.pathname === y.origin + y.pathname; } catch (e) { return false; } }
  function quickHub() {
    if (g.ODY_NO_QUICKHUB || g.ODY_QUICKHUB_ON) return;
    var hub = hubUrl();
    if (!hub || samePage(hub, location.href)) return;
    g.ODY_QUICKHUB_ON = 1;
    style();
    var b = el('button', 'odnav odnav-hub', '回' + hubName() + '（\\）'); b.type = 'button'; b.title = '回到你進來的入口（任何時候按反斜線鍵 \\ 也可以）';
    ['mousedown', 'pointerdown', 'click'].forEach(function (t) { b.addEventListener(t, function (e) { e.stopPropagation(); if (t === 'click') go(hubUrl()); }); });
    document.body.appendChild(b);
  }
  // 載入本檔時就掛上（比頁面自己的程式早）：序的字卡等會先收按鍵的畫面才擋不住
  if (g.addEventListener) g.addEventListener('keydown', function (e) {
    if (e.code !== QUICK_KEY || e.repeat || g.ODY_NO_QUICKHUB) return;
    var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    var hub = hubUrl(); if (!hub || samePage(hub, location.href)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (x) {}
    go(hub);
  }, true);
  // 各頁自己畫的返回鈕（文字寫死「回總首頁」）換成實際要去的入口名稱，字和去處才對得上
  function relabel() {
    var n = hubName(); if (!n) return;
    document.querySelectorAll('.btnHub, .hubBtn, .hubLink, #btnHub').forEach(function (b) { b.textContent = '回' + n; });
  }
  if (ENTRY) { markEntry(); g.addEventListener('pageshow', markEntry); }   // pageshow：按上一頁回到入口時也重新記
  // 測試清單頁（data-up）裡手寫的遊戲連結：點下去時補 from=test，玩完才會回測試入口（troy-links.js 產生的連結已經帶了）
  if (UP) document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null; if (!a) return;
    try { var u = new URL(a.href); if (u.origin === location.origin && /\/troy-prologue\/(index\.html)?$/.test(u.pathname) && !u.searchParams.has('from')) { u.searchParams.set('from', 'test'); a.href = u.href; } } catch (x) {}
  }, true);
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { relabel(); quickHub(); }); else setTimeout(function () { relabel(); quickHub(); }, 0);
  }

  g.OdysseyNav = {
    quickHub: quickHub,
    hubUrl: hubUrl,
    hubName: hubName,
    hasHub: function () { return !!hubUrl(); },
    goHub: function () { return go(hubUrl()); },
    switchUrl: switchUrl,
    hasSwitch: function () { return !!switchUrl(); },
    goSwitch: function () { return go(switchUrl()); },
    mount: mount,
    TOKENS: TOKENS
  };
})(typeof window !== 'undefined' ? window : this);
