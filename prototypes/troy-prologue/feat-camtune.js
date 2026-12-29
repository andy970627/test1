// 新功能檔：鏡頭調整面板（12/23，畫面串）。約定：docs/process/architecture.md 第 6 節。
//   只在網址帶 ?camtune=1 時開；沒帶＝什麼都不做，手感和畫面跟平常一樣。
//   兩根拉桿：轉頭跟隨（畫面追上滑鼠的時間，0 毫秒＝現行）、被追時視野（72 度＝現行，不拉寬）。
//   玩的時候滑鼠鎖著，用數字鍵調；按 P 暫停後可以用滑鼠拉、按按鈕。調的值不存檔，重新整理就回到網址上的值。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const NOW = { turnlag: 0, chasefov: 72 }, REC = { turnlag: 0, chasefov: 88 };
  const RANGE = { turnlag: { min: 0, max: 200, step: 10 }, chasefov: { min: 72, max: 90, step: 1 } };
  const KEYS = { 1: ['turnlag', -20], 2: ['turnlag', 20], 3: ['chasefov', -2], 4: ['chasefov', 2] };
  const clampTo = (k, v) => Math.min(RANGE[k].max, Math.max(RANGE[k].min, Math.round(v)));
  const text = v => 'turnlag=' + v.turnlag + '&chasefov=' + v.chasefov;

  TF.camtune = {
    init(host) {
      const L = host.lens;
      if (!L || typeof document === 'undefined') return {};
      const css = document.createElement('style');
      css.textContent = `
.feat-camtune .ct { position: absolute; right: calc(44px + var(--sr, 0px)); top: 50%; transform: translateY(-50%); box-sizing: border-box; width: min(300px, calc(100vw - 32px)); padding: 12px 14px; pointer-events: auto;
  color: #f2ecdd; background: rgba(14, 19, 34, .86); border: 1px solid rgba(242, 236, 221, .25); border-radius: 6px; font: 500 14px/1.5 var(--text, sans-serif); }
.feat-camtune .ct[hidden] { display: none; }
.feat-camtune .ct label { display: block; margin-top: 8px; }
.feat-camtune .ct label b { float: right; color: #ffd23f; font-weight: 700; }
.feat-camtune .ct input[type=range] { display: block; width: 100%; margin: 4px 0 0; accent-color: #ffd23f; }
.feat-camtune .ct small { display: block; opacity: .7; font-size: 12px; }
.feat-camtune .ct .row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.feat-camtune .ct button { padding: 5px 9px; font: inherit; font-size: 13px; color: inherit; background: transparent; border: 1px solid rgba(242, 236, 221, .35); border-radius: 4px; cursor: pointer; }
.feat-camtune .ct button.on { color: #0e1322; background: #ffd23f; }
.feat-camtune .ct output { display: block; margin-top: 8px; font: 12px/1.4 monospace; user-select: text; }
`;
      document.head.appendChild(css);
      const box = document.createElement('div'); box.className = 'ct'; box.hidden = true;
      box.innerHTML = '<strong>鏡頭調整</strong><small>按 P 暫停後可以用滑鼠拉</small>' +
        '<label>轉頭跟隨<b data-v="turnlag"></b><input type="range" data-k="turnlag"><small>按 1、2 調。0 是現行，越大轉得越慢越穩</small></label>' +
        '<label>被追時視野<b data-v="chasefov"></b><input type="range" data-k="chasefov"><small>按 3、4 調。72 是現行，不拉寬</small></label>' +
        '<div class="row"><button type="button" data-a="peek">5 先看拉寬</button><button type="button" data-a="now">0 回到現行</button><button type="button" data-a="rec">9 用推薦</button><button type="button" data-a="copy">複製數值</button></div><output></output>';
      host.layer.appendChild(box);
      const $ = s => box.querySelector(s), out = $('output');
      for (const k in RANGE) Object.assign($('[data-k=' + k + ']'), RANGE[k]);
      function draw(note) {
        const v = L.get();
        for (const k in RANGE) { $('[data-k=' + k + ']').value = v[k]; $('[data-v=' + k + ']').textContent = v[k] + (k === 'turnlag' ? ' 毫秒' : ' 度'); }
        $('[data-a=peek]').classList.toggle('on', v.peek);
        out.textContent = note || (host.reduced() ? '減少動態開著，視野不會拉寬' : text(v));
      }
      function set(o) { for (const k in RANGE) if (o[k] != null) o[k] = clampTo(k, o[k]); L.set(o); draw(); }
      async function copy() {
        const t = text(L.get());
        try { await navigator.clipboard.writeText(t); draw('已複製 ' + t); }
        catch (e) { draw(t); const r = document.createRange(); r.selectNodeContents(out); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }   // 不給寫剪貼簿時幫忙選起來，自己按複製
      }
      const ACT = { peek: () => set({ peek: !L.get().peek }), now: () => set(Object.assign({ peek: false }, NOW)), rec: () => set(Object.assign({}, REC)), copy };
      box.addEventListener('input', e => { const k = e.target.dataset.k; if (k) set({ [k]: +e.target.value }); });
      box.addEventListener('change', e => e.target.blur());                   // 拉完放掉焦點，方向鍵和空白鍵才會回到遊戲
      box.addEventListener('click', e => { const a = e.target.dataset.a; if (ACT[a]) { ACT[a](); e.target.blur(); } });
      window.addEventListener('keydown', e => {
        const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code), t = e.target;
        if (!m || box.hidden || e.ctrlKey || e.metaKey || e.altKey || (t && /^(TEXTAREA|SELECT)$/.test(t.tagName)) || (t && t.tagName === 'INPUT' && t.type !== 'range')) return;
        const g = host.game(); if (!g || g.phase === 'fail' || g.phase === 'win') return;   // 失敗、過關畫面的快問也用數字鍵
        const n = m[1], K = KEYS[n];
        if (K) set({ [K[0]]: L.get()[K[0]] + K[1] });
        else if (!e.repeat && n === '5') ACT.peek(); else if (!e.repeat && n === '0') ACT.now(); else if (!e.repeat && n === '9') ACT.rec();
      });
      draw();
      return { start() { box.hidden = false; }, menu() { box.hidden = true; } };
    },
    _t: { NOW, REC, RANGE, clampTo, text },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = TF.camtune;
})();
