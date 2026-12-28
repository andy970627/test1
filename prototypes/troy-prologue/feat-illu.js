// 新功能檔：無限錯覺試驗場的拍點條（12/28，docs/design/2026-12-27-無限加速能不能當玩法.md 第 10 節）。約定：docs/process/architecture.md 第 6 節。
//   只在 ?lab=illu 開，其他網址什麼都不做。只讀規則的 g.illuInfo、maskBeats、beatsBetween；切換按鍵在 index.html 的試驗場段落。
//   上排＝踩得到的拍，下排＝加速的那組鼓，都從右往左滑，碰到直線就是現在；下面一條＝現在多急，旁邊寫為什麼。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const NAMES = ['1 現況', '2 動靜推動', '3 只踩穩鼓', '4 穩鼓＋動靜'], W = 560, H = 74, X0 = 128, FUT = 2.6, PAST = .3;

  TF.illu = {
    init(host) {
      if (!host.query || host.query.get('lab') !== 'illu') return {};
      const css = document.createElement('style');
      css.textContent = `
.feat-illu .il-box { position: absolute; left: 50%; transform: translateX(-50%); top: calc(62px + var(--st, 0px)); width: ${W}px; max-width: 94vw; color: #e6dcc4;
  background: rgba(12, 6, 4, .78); border-radius: 4px; padding: 8px 12px; box-sizing: border-box; font: 700 15px/1.4 var(--text); }
.feat-illu .il-tabs { display: flex; justify-content: space-between; gap: 8px; white-space: nowrap; }
.feat-illu .il-tabs span { opacity: .5; } .feat-illu .il-tabs span.on { opacity: 1; color: #ffd23f; }
.feat-illu canvas { display: block; width: 100%; margin: 4px 0; }
.feat-illu .il-why { min-height: 1.4em; }
`;
      document.head.appendChild(css);
      const box = document.createElement('div'); box.className = 'il-box'; box.hidden = true;
      const tabs = document.createElement('div'); tabs.className = 'il-tabs';
      tabs.innerHTML = NAMES.map(n => '<span>' + n + '</span>').join('');
      const cv = document.createElement('canvas'), why = document.createElement('div'); why.className = 'il-why';
      const dpr = Math.min(window.devicePixelRatio || 1, 2); cv.width = W * dpr; cv.height = H * dpr;
      box.append(tabs, cv, why); host.layer.appendChild(box);
      const R = host.rules, x = cv.getContext('2d'), font = '700 14px ' + getComputedStyle(box).fontFamily;

      function draw(g, I, t) {
        x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
        x.font = font; x.textBaseline = 'middle'; x.fillStyle = '#e6dcc4';
        x.fillText('踩得到的拍', 0, 16); x.fillText('加速的鼓', 0, 42); x.fillText('多急', 0, 65);
        const px = b => X0 + 30 + (b - t) / FUT * (W - X0 - 30);
        const row = (list, y, r, col) => { for (const b of list) { const X = px(b.t); if (X < X0 || X > W) continue; x.globalAlpha = Math.min(1, .35 + .65 * b.gain); x.fillStyle = col; x.beginPath(); x.arc(X, y, (b.strong ? 1.35 : 1) * r * (.5 + .5 * b.gain), 0, 7); x.fill(); } x.globalAlpha = 1; };
        row(R.beatsBetween(t - PAST, t + FUT, g), 42, 5, '#b8643a');
        row(R.maskBeats(t - PAST, t + FUT, g), 16, 7, '#6FB3A6');
        x.fillStyle = '#e6dcc4'; x.fillRect(px(t) - 1, 4, 2, 48);
        const k = Math.max(0, Math.min(1, ((I.drive == null ? .3 : I.drive) - .3) / .7));
        x.fillStyle = 'rgba(230,220,196,.2)'; x.fillRect(X0, 60, W - X0, 10); x.fillStyle = '#b8643a'; x.fillRect(X0, 60, (W - X0) * k, 10);
      }
      return {
        frame({ playing }) {
          const g = host.game(), I = g && g.illuInfo;
          box.hidden = !playing || !I; if (box.hidden) return;
          const i = (I.steady ? 2 : 0) + (I.push === 'stir' ? 1 : 0);
          for (let j = 0; j < 4; j++) tabs.children[j].classList.toggle('on', i === j);
          const t = host.now(); draw(g, I, t == null ? g.time : t);
          const s = g.hunted ? '被追：最急，躲進影子甩掉他' : I.push === 'stir'
            ? '你的動靜 ' + Math.round(I.stir * 100) + '%' + (I.why ? '　最近：' + I.why : '')
            : I.guard ? '跟著衛兵：離你 ' + I.dist.toFixed(0) + ' 公尺（走動時才變）' : '跟著衛兵：衛兵走開了';
          if (why.textContent !== s) why.textContent = s;
        },
        menu() { box.hidden = true; },
      };
    },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = TF.illu;
})();
