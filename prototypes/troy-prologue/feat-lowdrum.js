// 新功能檔：低沉鼓聲與撥弦替代的試聽（12/25，老師 12/24 說鼓像日本小鼓、撥弦像昭和）。約定：docs/process/architecture.md 第 6 節。
//   網址帶 ?drum=0～4 或 ?lyre=0～2 才開；沒帶＝什麼都不做，聲音和以前完全一樣。
//   鼓：0 現在的鼓、1 大皮鼓、2 遠處祭鼓、3 木身鼓、4 放大的框鼓，遊戲中按 G 輪流換。
//   撥弦：0 現在、1 短而低的里拉、2 雙管，遊戲中按 L 輪流換。撥弦只在木馬腹中、推門閂、每圈的短旋律出現。
//   ?shortdrum=1（鼓聲新做法對照）也用 G；兩個一起帶時 G 留給它，鼓照網址固定。
//   例外：聲音沒有事件可以換，所以直接改聲音常數 DRUM_VOICE、LYRE_VOICE（重來、換局都留著）。拍點與判定不動。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const DRUMS = ['現在的鼓', '大皮鼓', '遠處祭鼓', '木身鼓', '放大的框鼓'], LYRES = ['現在的撥弦', '短而低的里拉', '雙管'];
  const pick = (v, n) => (/^\d$/.test(v || '') && +v < n ? +v : null);
  TF.lowdrum = {
    DRUMS, LYRES,
    init(host) {
      const q = host.query, C = window.RissetAudio && window.RissetAudio.CONST;
      if (!q || !C) return {};
      const d = pick(q.get('drum'), DRUMS.length), l = pick(q.get('lyre'), LYRES.length);
      if (d == null && l == null) return {};
      C.DRUM_VOICE = d || 0; C.LYRE_VOICE = l || 0;
      if (typeof document === 'undefined' || /^1$|\bkeys\b/.test(q.get('booth') || '')) return {};   // 展場：聲音固定，不出換鼓的按鍵和小字
      const keyG = q.get('shortdrum') !== '1';
      const css = document.createElement('style');
      css.textContent = `
.feat-lowdrum .ld-chip { position: absolute; left: 50%; transform: translateX(-50%); white-space: nowrap; top: calc(${keyG ? 36 : 76}px + var(--st, 0px)); color: #e6dcc4; font: 700 max(14px, 1.7vh)/1.5 var(--text, sans-serif);
  background: rgba(12, 6, 4, .72); padding: 6px 12px; }
.feat-lowdrum .ld-chip b { color: #ffd23f; margin: 0 1em 0 .4em; }
`;
      document.head.appendChild(css);
      const chip = document.createElement('div'); chip.className = 'ld-chip'; chip.hidden = true; host.layer.appendChild(chip);
      const draw = () => { chip.innerHTML = (keyG ? '按 G 換鼓' : '鼓') + '<b>' + DRUMS[C.DRUM_VOICE] + '</b>按 L 換撥弦<b>' + LYRES[C.LYRE_VOICE] + '</b>'; };
      draw();
      window.addEventListener('keydown', e => {
        const t = e.target;
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        if (e.code === 'KeyG' && keyG) C.DRUM_VOICE = (C.DRUM_VOICE + 1) % DRUMS.length;
        else if (e.code === 'KeyL') C.LYRE_VOICE = (C.LYRE_VOICE + 1) % LYRES.length;
        else return;
        draw();
      });
      return { frame({ playing }) { chip.hidden = !playing; }, menu() { chip.hidden = true; } };
    },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = TF.lowdrum;
})();
