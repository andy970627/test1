// 新功能檔：雙指雙層節拍的兩條拍子條（12/23，規則串，試玩版）。約定：docs/process/architecture.md 第 6 節。
//   只在網址帶 ?keys=layer（兩指）或 ?keys=gear（一鍵換檔，兩條都是空白鍵）時開。上面一條是手指（快的鼓），下面一條是空白鍵（慢的鼓）；拍點從右邊往左邊的豎線走，碰到豎線就是該按的時候。
//   兩條同時到＝可以一起按；最響一擊畫成比較高的一根。右邊寫上一下早或晚幾毫秒。顏色固定、不閃，只有位置在動。
//   這是給試玩看得懂用的最小畫面，正式的提示長相由畫面串接手。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const AHEAD = 2.4, BEHIND = 0.25, W = 460, ROW = 26, LEFT = 92, RIGHT = 84;   // 往前看幾秒、過了豎線留幾秒；畫布尺寸（px）
  const HUNT_NAME = { single: '空白鍵打拍、W A S D 按住方向', shift: '兩邊都跟慢一倍的鼓', same: '和平常一樣' };

  TF.layer = {
    init(host) {
      const R = host.rules;
      if (!host.query || !['layer', 'gear'].includes(host.query.get('keys')) || !R || typeof R.layerBeatsIn !== 'function') return {};
      const css = document.createElement('style');
      css.textContent = `
#stepRing { display: none !important; }
#feetKeys { max-width: 32vw; white-space: normal !important; }
.feat-layer .ly-box { position: absolute; left: 50%; bottom: calc(27vh + var(--st, 0px)); transform: translateX(-50%); width: ${W}px; background: rgba(12, 6, 4, .62); border-radius: 4px; padding: 6px 8px; }
.feat-layer canvas { display: block; width: 100%; }
.feat-layer .ly-line { color: #e6dcc4; font: 400 13px/1.5 var(--text, sans-serif); text-align: center; }
`;
      document.head.appendChild(css);
      const box = document.createElement('div'); box.className = 'ly-box'; box.hidden = true;
      const cv = document.createElement('canvas'), line = document.createElement('div'); line.className = 'ly-line';
      const dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = W * dpr; cv.height = ROW * 2 * dpr; cv.style.height = 'auto';
      box.append(cv, line); host.layer.appendChild(box);
      const c = cv.getContext('2d');
      const judge = (F) => (!F.n ? '' : !F.ok ? '歪了' : Math.abs(F.err) < 0.015 ? '正中' : (F.err < 0 ? '早 ' : '晚 ') + Math.round(Math.abs(F.err) * 1000) + ' 毫秒');
      const x0 = LEFT + 14, x1 = W - RIGHT, px = (dt) => x0 + (x1 - x0) * dt / AHEAD;
      let text = '';
      return {
        frame({ playing }) {
          const g = host.game(), show = !!(playing && g && g.phase === 'play' && g.fingers && g.T.TWO_LAYER_MODE && !g.story);
          box.hidden = !show; if (!show) return;
          const t = g.time, win = g.player.crouching ? g.T.CROUCH_STEP_WIN : g.T.STEP_WIN;
          c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, ROW * 2);
          c.font = '14px sans-serif'; c.textBaseline = 'middle';
          const one = !!g.T.TWO_LAYER_ONE;   // 一鍵換檔：兩條都是空白鍵，上面那條是中間要補的拍
          (one ? [['fast', '中間補'], ['slow', '大步']] : [['fast', 'W A S D'], ['slow', '空白鍵']]).forEach(([name, label], i) => {
            const y = ROW * i + ROW / 2, k = R.fingerLayer(g, name), F = g.fingers[one ? 'slow' : name], mine = !one || g.hunted || (F.gear === 'fast') === (name === 'fast');
            c.fillStyle = '#e6dcc4'; c.textAlign = 'left'; c.fillText(label, 0, y);
            if (k == null) { c.fillText(one ? '不用補' : '按住方向就好', x0, y); return; }
            c.textAlign = 'right'; if (mine) c.fillText(judge(F), W, y);
            c.fillStyle = 'rgba(230, 220, 196, .22)'; c.fillRect(px(-win), y - 10, px(win) - px(-win), 20);   // 判定寬度
            for (const b of R.layerBeatsIn(t - BEHIND * 0.4, t + AHEAD, g, k)) {
              if (one && name === 'fast' && R.nearestLayerBeat(b.t, g, g.T.TWO_LAYER.slow, 1e-6)) continue;   // 大步那條已經畫了
              const top = b.p < 1e-9 && !g.hunted;   // 最響一擊
              c.fillStyle = name === 'slow' ? '#d9793f' : '#e6dcc4';
              c.globalAlpha = b.t < t - win ? 0.3 : 1;
              c.fillRect(px(b.t - t) - (top ? 3 : 2), y - (top ? 12 : 7), top ? 6 : 4, top ? 24 : 14);
            }
            c.globalAlpha = 1; c.fillStyle = '#e6dcc4'; c.fillRect(px(0) - 1, y - 12, 2, 24);
          });
          const s = g.hunted ? '被追：' + (HUNT_NAME[g.T.TWO_LAYER_HUNT_MODE] || '') : one ? (g.fingers.slow.gear === 'fast' ? '快檔' : '慢檔') + '・踩準 ' + g.fingers.slow.hit + '／' + g.fingers.slow.n + '・衝刺 ' + g.fingers.dashes : '踩準 空白鍵 ' + g.fingers.slow.hit + '／' + g.fingers.slow.n + '・WASD ' + g.fingers.fast.hit + '／' + g.fingers.fast.n + '・小衝 ' + g.fingers.hops + '・衝刺 ' + g.fingers.dashes;
          if (s !== text) line.textContent = text = s;
        },
        menu() { box.hidden = true; },
      };
    },
  };
})();
