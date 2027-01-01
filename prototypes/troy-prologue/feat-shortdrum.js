// 新功能檔：鼓聲短音新舊對照（12/23，修鼓聲造成的畫面停頓；原因見 docs/process/perf-2026-12-23.md）。約定：docs/process/architecture.md 第 6 節。
//   只在網址帶 ?shortdrum=1 時開：一進去就是新做法（鼓聲先錄成短音再播），遊戲中按 G 切換新舊；畫面上方中間小字寫著現在是哪一種。
//   ?shortdrum=on＝只換新做法，不顯示小字、G 沒作用（12/24 全部融合版用，修聲音跟不上時的雜音）。
//   沒帶或 ?shortdrum=0＝什麼都不做，照 audio.js 的預設（DRUM_BANK 0，每聲現場合成）。
//   例外：聲音沒有事件可以換，所以這裡直接改聲音常數 DRUM_BANK 一個值（重來、換局都留著）。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  TF.shortdrum = {
    init(host) {
      const q = host.query && host.query.get('shortdrum'), C = window.RissetAudio && window.RissetAudio.CONST;
      if ((q !== '1' && q !== 'on') || !C) return {};
      C.DRUM_BANK = 1;
      if (q === 'on' || typeof document === 'undefined') return {};
      const css = document.createElement('style');
      css.textContent = `
.feat-shortdrum .sd-chip { position: absolute; left: 50%; transform: translateX(-50%); white-space: nowrap; top: calc(36px + var(--st, 0px)); color: #e6dcc4; font: 700 max(14px, 1.7vh)/1.5 var(--text, sans-serif);
  background: rgba(12, 6, 4, .72); border-radius: 4px; padding: 6px 12px; }
.feat-shortdrum .sd-chip span { opacity: .55; margin-left: .7em; }
.feat-shortdrum .sd-chip span.on { opacity: 1; color: #ffd23f; }
`;
      document.head.appendChild(css);
      const chip = document.createElement('div'); chip.className = 'sd-chip'; chip.hidden = true; host.layer.appendChild(chip);
      const draw = () => { chip.innerHTML = '鼓聲 按 G 切換' + ['舊', '新'].map((t, i) => '<span' + (i === C.DRUM_BANK ? ' class="on"' : '') + '>' + t + '</span>').join(''); };
      draw();
      window.addEventListener('keydown', e => {
        const t = e.target;
        if (e.code !== 'KeyG' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        C.DRUM_BANK = C.DRUM_BANK ? 0 : 1; draw();
      });
      return { frame({ playing }) { chip.hidden = !playing; }, menu() { chip.hidden = true; } };
    },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = TF.shortdrum;
})();
