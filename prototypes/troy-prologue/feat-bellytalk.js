// 新功能檔：腹中「按 E 聽同伴說」（12/18 敘事定案，docs/decisions/2026-12-18-敘事定案.md）。約定：docs/process/architecture.md 第 6 節「新功能檔怎麼接主檔」。
//   木馬腹中等鼓的空檔，右下角出現一行小字「E 聽同伴說」。按一次 E，同伴的三句話依序浮出（每句 2 秒，合計約 6 秒）；不按就照常教學，什麼都不變。
//   三句用主檔既有的同伴低語字幕（#whisper）顯示，樣式、位置跟「就是現在。」「別動。」同一套。一局只講一次；重新整理頁面才會再出現。
//   只讀規則狀態，不改規則、不改玩法數值、不加新聲音。關掉：網址加 ?bellytalk=0。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const WHO = '同伴低聲';
  const LINES = ['十年了，那道城牆一次都沒破過。', '所以我們留下這匹馬，假裝走了。', '等城裡的人睡著，就從裡面開門。'];
  const LINE_MS = window.TroyRead && window.TroyRead.hold ? 3800 : 2000;   // 每句停多久（三句合計約 6 秒）；12/24 ?read=1 停久一點，約 11 秒

  TF.bellytalk = {
    init(host) {
      const css = document.createElement('style');
      css.textContent = `
.feat-bellytalk .bt-tip { position: absolute; right: calc(24px + var(--sr, 0px)); bottom: calc(132px + var(--sb, 0px)); display: flex; align-items: center; gap: 8px;
  color: #e6dcc4; font-family: var(--font-story, "LXGW WenKai TC", serif); font-weight: 700; font-size: max(15px, 1.85vh); letter-spacing: .04em;
  text-shadow: 0 1px 3px #000, 0 0 10px #000; opacity: 0; transition: opacity .5s; }
.feat-bellytalk .bt-tip.on { opacity: .82; }
.feat-bellytalk .bt-tip kbd { font: 700 .9em/1 var(--text, sans-serif); color: #e6dcc4; background: rgba(12, 6, 4, .85); border: 1px solid rgba(230, 220, 196, .6); border-radius: 4px; padding: 5px 9px; }
@media (prefers-reduced-motion: reduce) { .feat-bellytalk .bt-tip { transition: none; } }
`;
      document.head.appendChild(css);
      const tip = document.createElement('div');
      tip.className = 'bt-tip';
      tip.innerHTML = '<kbd>' + ((typeof location !== 'undefined' && /[?&]keys=fit(&|$)/.test(location.search || '')) ? '左鍵' : 'E') + '</kbd><span>聽同伴說</span>';
      host.layer.appendChild(tip);

      const ST = { used: false, talking: false, i: -1, shown: false, timers: [] };
      window.TroyBellyTalk = ST;                    // 自動驗證讀；feat-etip.js 也讀 shown、used 決定鍵要不要貼在同伴旁
      const hiddenEl = id => { const el = host.$(id); return !el || el.hidden; };
      // 等鼓的空檔：人在腹中、沒有字卡、校準面板沒開、沒在演開場鏡頭
      const idle = g => !!(g && g.phase === 'play' && g.player && g.player.inBelly && !g.story && hiddenEl('story') && hiddenEl('calib') && !host.cam.active()
        && !(typeof g.nearTrapdoor === 'function' && g.nearTrapdoor()));   // 12/20：站在暗門木板旁時 E 是開暗門，這裡不搶
      function say(i) {
        const el = host.$('whisper'); if (!el) return;
        ST.i = i;
        el.innerHTML = '';
        const who = document.createElement('i'); who.textContent = WHO;
        el.appendChild(who); el.appendChild(document.createTextNode('「' + LINES[i] + '」'));
        el.style.opacity = 1;
      }
      function stop() {
        ST.timers.forEach(clearTimeout); ST.timers = [];
        if (ST.talking) { const el = host.$('whisper'); if (el) el.style.opacity = 0; }
        ST.talking = false;
      }
      function start() {
        ST.used = true; ST.talking = true; tip.classList.remove('on'); ST.shown = false;
        LINES.forEach((t, i) => ST.timers.push(setTimeout(() => say(i), i * LINE_MS)));
        ST.timers.push(setTimeout(stop, LINES.length * LINE_MS));
      }
      window.addEventListener('keydown', e => {
        if (e.code !== 'KeyE' || e.repeat || ST.used || !ST.shown) return;
        start();
      });
      return {
        frame({ playing }) {
          const g = host.game();
          const show = !!playing && !ST.used && idle(g);
          if (show !== ST.shown) { ST.shown = show; tip.classList.toggle('on', show); }
          if (ST.talking && !(g && g.phase === 'play')) stop();   // 講到一半失敗或回大廳：收掉
        },
        menu() { stop(); ST.shown = false; tip.classList.remove('on'); },
      };
    },
  };
})();
