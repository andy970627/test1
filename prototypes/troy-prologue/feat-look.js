// 新功能檔：選單面板「暫選」試做（2026-12-25，使用者還沒選，先照建議做出來給他在遊戲裡比）。約定：docs/process/architecture.md 第 6 節。
//   ?look=1 開（一進去是新的）、?look=old 也開但先看舊的；遊戲、暫停、大廳裡按 O 切換新舊。沒帶＝什麼都不做。
//   B1：黑褐石板面板、直角、米白細框、上下回紋帶。樣式只在 html 有 lookNew 這個 class 時生效。
//   方案、怎麼決定續做或刪掉：docs/design/2026-12-25-選單暫選版.md。同一份試做裡的石柱已經選定，搬到 feat-stone.js。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const CSS = `
#lookBtn { position: fixed; right: 14px; bottom: 22px; z-index: 7990; font: 500 14px/1.4 "Noto Sans TC", sans-serif; padding: 5px 12px; border: 1px solid #C9A55C; border-radius: 0; background: rgba(12, 6, 4, .8); color: #E6DCC4; cursor: pointer; white-space: nowrap; }
#lookBtn span { opacity: .5; margin-left: .7em; }
#lookBtn span.on { opacity: 1; color: #E0865A; }
html.lookNew body :is(#pause .dkBox, #fail .dkBox, .feat-lobby .lbPanel, #calib:not(.inBelly) .storyCard) { background: #0C0604 !important; border: solid transparent !important; border-width: 16px 2px !important; border-image: url("data:image/svg+xml,%3Csvg%20xmlns%3D%27http%3A//www.w3.org/2000/svg%27%20width%3D%2736%27%20height%3D%2748%27%3E%3Crect%20width%3D%2736%27%20height%3D%2748%27%20fill%3D%27%23E6DCC4%27/%3E%3Cg%20transform%3D%27translate%282%200%29%27%3E%3Crect%20width%3D%2732%27%20height%3D%2716%27%20fill%3D%27%230C0604%27/%3E%3Cpath%20d%3D%27M0%2013H27V3H7V10H20V6.5H12M27%2013H32%27%20fill%3D%27none%27%20stroke%3D%27%23B94F1F%27%20stroke-width%3D%272%27/%3E%3C/g%3E%3Cg%20transform%3D%27translate%282%2032%29%27%3E%3Crect%20width%3D%2732%27%20height%3D%2716%27%20fill%3D%27%230C0604%27/%3E%3Cpath%20d%3D%27M0%2013H27V3H7V10H20V6.5H12M27%2013H32%27%20fill%3D%27none%27%20stroke%3D%27%23B94F1F%27%20stroke-width%3D%272%27/%3E%3C/g%3E%3C/svg%3E") 16 2 / 16px 2px / 0 round !important; outline: 2px solid #E6DCC4; outline-offset: 0; border-radius: 0 !important; box-shadow: none !important; padding-top: 7px !important; padding-bottom: 7px !important; color: #F2ECDD; }
html.lookNew body :is(#pause, #fail) { background: rgba(12,6,4,.62) !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
html.lookNew body :is(#pause .dkBox, #fail .dkBox, .feat-lobby .lbPanel, #calib:not(.inBelly) .storyCard) :is(h2, dt, summary, .q > span, #failHint, .where.why span) { color: #F2ECDD !important; text-shadow: none !important; }
html.lookNew body :is(#pause .dkBox, #fail .dkBox, .feat-lobby .lbPanel, #calib:not(.inBelly) .storyCard) :is(.where, .sub, dd, .note, .keysLine, .keysLine span, .scale small, .svHd span, .svNext) { color: rgba(242,236,221,.78) !important; }
html.lookNew body :is(#pause .dkBox, #fail .dkBox, .feat-lobby .lbPanel, #calib:not(.inBelly) .storyCard) .where b, html.lookNew body #pauseSet label, html.lookNew body .lbSet > label, html.lookNew body .lbSet .mlabel { color: #E0865A !important; }
html.lookNew body :is(#pause .dkBox, #fail .dkBox, .feat-lobby .lbPanel, #calib:not(.inBelly) .storyCard) .lbSet .mrow label { color: #F2ECDD !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) :is(.btns button, .scale label, .lbClose, .storyFoot button, .row button) { border-radius: 0 !important; box-shadow: none !important; background: transparent !important; border: 1px solid rgba(230,220,196,.55) !important; color: #F2ECDD !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) :is(.btns button.primary, .lbClose, .storyFoot button.primary, .row button.primary) { background: #B9542A !important; color: #F2ECDD !important; border-color: #B9542A !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) :is(.btns button, .scale label, .lbClose):hover { background: #E6DCC4 !important; color: #120804 !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) :is(.dkFold, #survey) { border-radius: 0 !important; background: none !important; border: 1px solid rgba(230,220,196,.28) !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) .dkFold > summary::after { color: #E0865A !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) .keysLine, html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) :is(#pauseSet label, .lbSet > label, .lbSet > .mrow) { border-color: rgba(230,220,196,.28) !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) kbd { background: #0C0604 !important; color: #F2ECDD !important; border: 1px solid #C9A55C !important; border-radius: 0 !important; box-shadow: none !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) select { background: #0C0604 !important; color: #F2ECDD !important; border: 1px solid #C9A55C !important; border-radius: 0 !important; }
html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) input[type=range], html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) input[type=radio] { accent-color: #E0865A; } html.lookNew body :is(#pause, #fail, #win, #calib, #story, .feat-lobby) input[type=range] { background: none !important; border: 0 !important; }
html.lookNew :is(#pause .dkBox, #fail .dkBox, .feat-lobby .lbPanel, #calib:not(.inBelly) .storyCard) #failHint { background: none !important; }
html.lookNew body .feat-lobby .lbPanel dl{gap:5px 14px} html.lookNew body .feat-lobby .lbPanel .sub{margin-bottom:8px} html.lookNew body .feat-lobby .lbClose{margin-top:10px}
`;

  TF.look = {
    init(host) {
      const q = host.query.get('look');
      if (q !== '1' && q !== 'old') return {};
      let isNew = q === '1';
      const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      const b = document.createElement('button'); b.type = 'button'; b.id = 'lookBtn';
      const set = (v) => {
        isNew = v; document.documentElement.classList.toggle('lookNew', v);
        b.innerHTML = '選單面板 按 O 切換<span class="' + (v ? '' : 'on') + '">舊</span><span class="' + (v ? 'on' : '') + '">新</span>';
      };
      for (const t of ['mousedown', 'pointerdown', 'keydown']) b.addEventListener(t, (e) => e.stopPropagation());   // 不要被當成「點畫面繼續」
      b.addEventListener('click', (e) => { e.stopPropagation(); b.blur(); set(!isNew); });
      if (host.query.get('clean') !== '1') document.body.appendChild(b);
      window.addEventListener('keydown', (e) => {          // capture：暫停、大廳、字卡開著也能切
        const t = e.target;
        if (e.code !== 'KeyO' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
        e.stopImmediatePropagation(); set(!isNew);
      }, true);
      set(isNew);
      return {};
    },
  };
})();
