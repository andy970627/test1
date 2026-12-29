// 遊戲外頁面的像素字開關（12/23 畫面角色）：網址加 ?pixelfont=1 才會載入這支，預設完全不載。
// 誰載入：總首頁、測試入口、作品集（頁首那行小程式），以及遊戲頁的火把大廳（feat-lobby.js，只換大廳那一層）。
// 遊戲裡的字、片名和作品名都不換（docs/decisions/2026-12-22-像素字體只用在遊戲外.md）。
// 字級：字畫在 12 格的網格上，要剛好是「實體像素 12 的倍數」才銳利。螢幕倍率 1 是 12、24、36；倍率 2 多出 18、30；倍率 3 多出 16、20。
//   所以這裡照螢幕倍率算出最接近原字級的銳利字級，寫成 --px-<原字級>，視窗縮放或換螢幕時重算。
(function () {
  'use strict';
  var me = document.currentScript, base = me.src.replace(/[^/]*$/, ''), root = document.documentElement;
  var SIZES = [12, 14, 16, 20, 28, 44, 64];
  function snap(px, dpr) {
    var step = 12 / dpr;
    return Math.max(1, Math.ceil(12 / step - 1e-6), Math.round(px / step - 1e-6)) * step;   // 不小於 12px
  }
  function apply() {
    var dpr = window.devicePixelRatio || 1;
    SIZES.forEach(function (s) { root.style.setProperty('--px-' + s, +snap(s, dpr).toFixed(4) + 'px'); });
  }
  var link = document.createElement('link'); link.rel = 'stylesheet'; link.href = base + 'pixel-font.css'; document.head.appendChild(link);
  root.classList.add(me.dataset.scope === 'lobby' ? 'pxf-lobby' : 'pxf-page');
  apply(); window.addEventListener('resize', apply);
  // 從一頁點到另一頁時把開關帶著走，不用每頁重打網址
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
    var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
    if (u.origin !== location.origin || !/(\/|\.html)$/.test(u.pathname) || (a.getAttribute('href') || '').charAt(0) === '#' || u.searchParams.has('pixelfont')) return;
    u.searchParams.set('pixelfont', '1'); a.href = u.href;
  }, true);
  window.TroyPixelFont = { snap: snap };
})();
