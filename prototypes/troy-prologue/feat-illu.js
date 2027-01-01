// 新功能檔：無限錯覺試驗場的拍點條（12/28，docs/design/2026-12-27-無限加速能不能當玩法.md 第 10 節）。約定：docs/process/architecture.md 第 6 節。
//   拍點條只在 ?lab=illu 開；整關只在右下角寫幾秒現在是哪一種節奏。只讀規則的 g.illuInfo、maskBeats、beatsBetween；切換按鍵在 index.html 的試驗場段落。
//   上排＝踩得到的拍，下排＝加速的那組鼓，都從右往左滑，碰到直線就是現在；下面一條＝現在多急，旁邊寫為什麼。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const NAMES = ['1 現況', '2 動靜推動', '3 只踩穩鼓', '4 穩鼓＋動靜', '6 小節制', '7 回到你的速度'], W = 600, H = 74, X0 = 128, FUT = 2.6, PAST = .3;

  // 整關試玩：開場和換的時候，右下角寫 6 秒現在是哪一種節奏
  function tag(host, RH) {
    const el = document.createElement('div'); el.hidden = true;
    el.style.cssText = 'position:absolute;right:16px;bottom:16px;padding:6px 12px;border-radius:4px;background:rgba(12,6,4,.78);color:#e6dcc4;font:700 16px/1.5 var(--text)';
    host.layer.appendChild(el); let seen = -1, until = 0;
    return {
      frame({ playing, nowMs }) {
        const now = nowMs == null ? performance.now() : nowMs;
        if (playing && seen !== RH.changed) { seen = RH.changed; until = now + 6000; el.textContent = '節奏：' + RH.name() + '　（1 舊版・6 小節制・7 最新・9 換加速長短）'; }
        el.hidden = !playing || now > until;
      },
      menu() { el.hidden = true; },
    };
  }

  TF.illu = {
    init(host) {
      if (!host.query) return {};
      const RH = typeof window !== 'undefined' && window.TroyRhythm;
      if (host.query.get('lab') !== 'illu') return RH && RH.on ? tag(host, RH) : {};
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

      // 小節制：一格一拍，第 1 格（最響一擊）比較高、用亮黃；走過的格子填滿，現在這格填亮
      function bars(b) {
        if (!b) return;
        const w = (W - X0) / b.len;
        for (let i = 1; i <= b.len; i++) {
          const hit = i === b.hit, y = hit ? 54 : 58, h = hit ? 20 : 12;
          x.globalAlpha = i === b.beat ? 1 : i < b.beat ? .55 : .25; x.fillStyle = hit ? '#ffd23f' : '#e6dcc4'; x.fillRect(X0 + (i - 1) * w + 1, y, w - 3, h);
        }
        x.globalAlpha = 1;
      }
      function draw(g, I, t) {
        x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
        x.font = font; x.textBaseline = 'middle'; x.fillStyle = '#e6dcc4';
        x.fillText('踩得到的拍', 0, 16); x.fillText('加速的鼓', 0, 42); x.fillText(I.bar ? '這一圈' : '多急', 0, 65);
        const px = b => X0 + 30 + (b - t) / FUT * (W - X0 - 30);
        const row = (list, y, r, col) => { for (const b of list) { const X = px(b.t); if (X < X0 || X > W) continue; x.globalAlpha = Math.min(1, .35 + .65 * b.gain); x.fillStyle = col; x.beginPath(); x.arc(X, y, (b.strong ? 1.35 : 1) * r * (.5 + .5 * b.gain), 0, 7); x.fill(); } x.globalAlpha = 1; };
        row(R.beatsBetween(t - PAST, t + FUT, g), 42, 5, '#b8643a');
        row(R.maskBeats(t - PAST, t + FUT, g), 16, 7, '#6FB3A6');
        x.fillStyle = '#e6dcc4'; x.fillRect(px(t) - 1, 4, 2, 48);
        if (I.bar) { bars(R.barInfo(t, g)); return; }
        const k = Math.max(0, Math.min(1, ((I.drive == null ? .3 : I.drive) - .3) / .7));
        x.fillStyle = 'rgba(230,220,196,.2)'; x.fillRect(X0, 60, W - X0, 10); x.fillStyle = '#b8643a'; x.fillRect(X0, 60, (W - X0) * k, 10);
      }
      return {
        frame({ playing }) {
          const g = host.game(), I = g && g.illuInfo;
          box.hidden = !playing || !I; if (box.hidden) return;
          const i = I.bar ? (I.ret ? 5 : 4) : (I.steady ? 2 : 0) + (I.push === 'stir' ? 1 : 0);
          for (let j = 0; j < 6; j++) tabs.children[j].classList.toggle('on', i === j);
          const t = I.bar && host.heard ? host.heard().t : host.now(); draw(g, I, t == null ? g.time : t);
          const b = I.bar && R.barInfo(t == null ? g.time : t, g);
          const s = b ? '第 ' + b.beat + ' 拍／' + b.len + '，再 ' + b.left + ' 拍最響一擊　下一圈 ' + I.nextLen + ' 拍：' + (I.hold ? '固定' : g.hunted ? '被追' : I.guard ? '衛兵 ' + I.dist.toFixed(0) + ' 公尺' : '沒有衛兵')
            : g.hunted ? '被追：最急，躲進影子甩掉他' : I.push === 'stir'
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
