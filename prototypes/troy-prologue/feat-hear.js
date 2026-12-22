// 新功能檔：衛兵腳步聲強弱試聽（使用者 12/22 選「甲 先補聲音」，PR 108 的設計文件）。約定：docs/process/architecture.md 第 6 節。
//   只在網址帶 ?hear=1～3 時開（數字＝一開始用哪一檔）；沒帶或 ?hear=0＝什麼都不做，聲音就是預設（中）。
//   遊戲中按 0、1、2、3 馬上換檔，不必重開；畫面上方中間小字寫著現在是哪一檔。
//   例外：聲音沒有事件可以換檔，所以這裡直接改聲音常數 GUARD_HEAR 一個值（重來、換局都留著）。使用者 12/23 選定「中」，已是 audio.js 的預設；這個檔留著給人按 0 對照以前的聲音。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const NAMES = ['以前', '小', '中', '大'];

  TF.hear = {
    init(host) {
      const q = host.query && host.query.get('hear'), C = window.RissetAudio && window.RissetAudio.CONST;
      if (!/^[1-3]$/.test(String(q)) || !C || typeof document === 'undefined') return {};
      const css = document.createElement('style');
      css.textContent = `
.feat-hear .hr-chip { position: absolute; left: 50%; transform: translateX(-50%); white-space: nowrap; top: calc(36px + var(--st, 0px)); color: #e6dcc4; font: 700 max(14px, 1.7vh)/1.5 var(--text, sans-serif);
  background: rgba(12, 6, 4, .72); border-radius: 4px; padding: 6px 12px; }
.feat-hear .hr-chip span { opacity: .55; margin-left: .7em; }
.feat-hear .hr-chip span.on { opacity: 1; color: #ffd23f; }
`;
      document.head.appendChild(css);
      const chip = document.createElement('div'); chip.className = 'hr-chip'; chip.hidden = true; host.layer.appendChild(chip);
      function set(n) {
        C.GUARD_HEAR = n;
        chip.innerHTML = '衛兵腳步聲' + NAMES.map((t, i) => '<span' + (i === n ? ' class="on"' : '') + '>' + i + ' ' + t + '</span>').join('');
      }
      set(+q);
      window.addEventListener('keydown', e => {
        const m = /^(?:Digit|Numpad)([0-3])$/.exec(e.code), t = e.target;
        if (!m || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        set(+m[1]);
      });
      return { frame({ playing }) { chip.hidden = !playing; }, menu() { chip.hidden = true; } };
    },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = TF.hear;
})();
