// 新功能檔：操作提示在「鍵盤滑鼠」和「手把」之間切換（使用者 12/25：「手把提示用成能切换的跟键盘」）。約定：docs/process/architecture.md 第 6 節。
//   只在 ?pad=1 開。設定（大廳、暫停）多一項「操作提示」：自動（最後用哪個就寫哪個）、鍵盤滑鼠、手把；網址 ?prompt=pad｜kbd 可以直接指定。
//   做法：遊戲各處照舊寫鍵盤的字，這裡在畫面那一層把鍵名換掉，換回鍵盤時還原原本的字；所以大廳、教學、遊戲中、暫停、失敗都不用各改一份。
//   以後新加的提示只要照現有寫法寫鍵名（空白鍵、左鍵、D、F…），就會自動有手把版；對照表是下面的 RULES。
//   整張的操作表（大廳「操作」、暫停頁那一排）換字會不通順，另外寫一份手把版，用 html.padUI 切換。
(function () {
  'use strict';
  const S = '(?<![A-Za-z0-9])', E = '(?![A-Za-z0-9])';   // 單一英文字母的鍵：前後不能是別的英數字
  const ok = c => (c === 'story' || c === 'calib' || c === 'cam' || c === 'lobby');
  // [要找的字, 換成什麼]；由上往下，先對到的先換，換過的不再換。函式收到現在是哪個畫面
  const RULES = [
    ['滑鼠往左、往右轉', '右搖桿往左、往右推'],
    ['A 往左、S 往右；都不按就朝你看的方向', '往左推、往右推；不推就朝你看的方向'],
    ['都不按就朝你看的方向', '不推就朝你看的方向'], ['^A$', '左搖桿'], ['^S$', ''],   // 12/26 一顆鍵一個鍵帽時
    ['按住一個再踩', '推著再踩'], ['按住再踩', '推著再踩'],
    ['要鍵盤和滑鼠', '手把和鍵盤都能玩'],
    ['・K 換配置', ''], ['（E 也可以）', ''], ['（滑鼠右鍵也可以）', ''],
    ['（空白鍵／右鍵）', '（L2）'], ['空白鍵／右鍵', 'L2'], ['空白鍵／滑鼠右鍵', 'L2'], ['滑鼠右鍵', 'L2'],
    ['Esc／空白鍵', '○'],
    ['D＋F', 'L1＋R1'], [S + 'D F' + E, 'L1 R1'], [S + 'D 或 F' + E, 'L1 或 R1'], [S + 'A S' + E, '左搖桿'], [S + 'A F' + E, '左搖桿＋R1'], ['W A S D', '左搖桿'],
    ['按住空白鍵', '按住 L2 '], ['空白鍵', c => (ok(c) ? '✕' : 'L2')], ['左鍵', '✕'], ['滑鼠', '右搖桿'],
    [S + 'Enter' + E, c => (ok(c) ? '✕' : '△')], [S + 'Esc' + E, c => (c === 'pause' ? 'Options' : '○')], [S + 'Alt' + E, 'R2'],
    [S + 'D' + E, 'L1'], [S + 'F' + E, 'R1'], [S + 'E' + E, '✕'], [S + 'R' + E, '✕'], [S + 'Z' + E, 'R2'], [S + 'Q' + E, '□'],
  ];
  const RE = new RegExp(RULES.map(r => '(' + r[0] + ')').join('|'), 'g');
  const SKIP = /鎖住滑鼠|點一下滑鼠|鍵盤滑鼠/;          // 講的就是滑鼠本身，不換
  /** 鍵盤寫法 → 手把寫法。where：'story'｜'calib'｜'cam'｜'lobby'｜'pause'｜''（遊戲中） */
  function toPad(text, where) {
    if (!text || SKIP.test(text)) return text;
    return text.replace(RE, (...m) => { const i = m.slice(1, RULES.length + 1).findIndex(x => x !== undefined), to = RULES[i][1]; return typeof to === 'function' ? to(where || '') : to; });
  }
  /** 現在該寫哪一種：pick＝設定（auto｜kbd｜pad），last＝最後用的裝置 */
  const modeOf = (pick, last) => (pick === 'pad' || pick === 'kbd' ? pick : last);

  if (typeof module !== 'undefined' && module.exports) { module.exports = { toPad, modeOf }; return; }

  const OPS = [   // 大廳「操作」的手把版
    ['<kbd>L1</kbd> <kbd>R1</kbd> 輪流按・右搖桿', '走（L1 左腳、R1 右腳，每一下踩在鼓點上）、看'],
    ['<kbd>L1</kbd>＋<kbd>R1</kbd> 一起按', '大衝：地上的大圈一冒出來就按，圈收掉就衝不出去了'],
    ['<kbd>左搖桿</kbd> 推著再踩', '往旁邊走、後退；不推就朝你看的方向走'],
    ['<kbd>L2</kbd> 按住', '屏息：不出聲，但不能動。太久會喘出聲'],
    ['<kbd>R2</kbd> 按住', '蹲走，速度慢一半，水缸、貨堆擋得住視線；放倒、推門閂要先站起來'],
    ['<kbd>✕</kbd>', '走到衛兵背後，最響的一擊落下時按：放倒他；在城門，最響的一擊落下時按一下：推門閂；暗門、木馬旁也是這顆'],
    ['<kbd>Options</kbd>', '暫停（可回大廳）'],
  ];
  const LINE = [['L1</kbd> <kbd>R1', '輪流踩＝走'], ['L1</kbd>＋<kbd>R1', '大衝'], ['L2', '屏息'], ['✕', '背刺、推門閂、上下馬'], ['左搖桿', '側移'], ['R2', '蹲'], ['右搖桿', '轉頭']];

  const TF = window.TroyFeatures = window.TroyFeatures || {};
  TF.padhint = {
    toPad, modeOf, api: null,
    init(host) {
      if (host.query.get('pad') !== '1') return {};
      const root = document.documentElement, $ = host.$;
      const css = document.createElement('style');
      css.textContent = 'html:not(.padUI) .pk{display:none !important}html.padUI dl.keys:has(.pk)>:not(.pk),html.padUI .keysLine>:not(.pk){display:none !important}html.padUI #lockHint{display:none !important}html.padUI body{cursor:none}';
      document.head.appendChild(css);
      const dl = document.querySelector('#intro dl.keys'), line = document.querySelector('#pause .keysLine');
      if (dl) dl.insertAdjacentHTML('beforeend', OPS.map(r => `<dt class="pk">${r[0]}</dt><dd class="pk">${r[1]}</dd>`).join(''));
      if (line) line.insertAdjacentHTML('beforeend', LINE.map(r => `<span class="pk"><kbd>${r[0]}</kbd> ${r[1]}</span>`).join(''));

      // 設定多一項；feat-lobby.js 的 SET_IDS 和主檔 PAUSE_SET 認得 oPrompt，會跟著搬進大廳與暫停的「設定」
      const forced = host.query.get('prompt');
      const lab = document.createElement('label'); lab.className = 'padSet';
      lab.innerHTML = '操作提示 <select id="oPrompt"><option value="auto">自動（用哪個就寫哪個）</option><option value="kbd">鍵盤滑鼠</option><option value="pad">手把</option></select>';
      const aid = $('oAid').closest('label'); aid.parentNode.insertBefore(lab, aid);
      const sel = $('oPrompt'); if (forced === 'pad' || forced === 'kbd') sel.value = forced;

      // 換字
      const memo = new WeakMap();                    // 文字節點 → { src 鍵盤的字, out 手把的字 }
      const OUT = '.pk, #opts, .padSet, #padNote, .devFold, script, style, textarea';
      const whereOf = el => { const s = el.closest('#story, #calib, #camSkip, #pause, .feat-lobby'); return !s ? '' : s.id === 'story' ? 'story' : s.id === 'calib' ? 'calib' : s.id === 'camSkip' ? 'cam' : s.id === 'pause' ? 'pause' : s.querySelector('.lbPanel:not([hidden])') && el.closest('.lbPanel') ? '' : 'lobby'; };
      const turn = n => {
        const m = memo.get(n); if (m && n.data === m.out) return;
        const el = n.parentElement; if (!el || el.closest(OUT)) return;
        const out = toPad(n.data, whereOf(el)); if (out === n.data) { if (m) memo.delete(n); return; }
        memo.set(n, { src: n.data, out }); n.data = out;
      };
      const walk = (from, fn) => { if (from.nodeType === 3) { fn(from); return; } if (from.nodeType !== 1) return; const w = document.createTreeWalker(from, NodeFilter.SHOW_TEXT); const all = []; while (w.nextNode()) all.push(w.currentNode); all.forEach(fn); };
      const mo = new MutationObserver(list => { for (const r of list) { if (r.type === 'characterData') turn(r.target); else r.addedNodes.forEach(n => walk(n, turn)); } });
      let mode = 'kbd', last = 'kbd';
      const apply = () => {
        const next = modeOf(sel.value, last); if (next === mode) return;
        mode = next; root.classList.toggle('padUI', mode === 'pad');
        if (mode === 'pad') { walk(document.body, turn); mo.observe(document.body, { subtree: true, childList: true, characterData: true }); }
        else { mo.disconnect(); walk(document.body, n => { const m = memo.get(n); if (m && n.data === m.out) n.data = m.src; memo.delete(n); }); }
      };
      sel.addEventListener('change', apply);

      // 最後用的是哪個：手把由 feat-pad.js 記時間；鍵盤、滑鼠鍵一按就換回來，滑鼠要真的移了一段才算（碰到桌子不算）
      const kbd = () => { last = 'kbd'; seenPad = TF.pad ? TF.pad.usedAt : 0; apply(); };
      let seenPad = TF.pad ? TF.pad.usedAt : 0, mx = 0, my = 0, movedAt = 0;
      for (const t of ['keydown', 'keyup']) window.addEventListener(t, e => { if (e.isTrusted) kbd(); }, true);   // 大廳、字卡、校準會攔走 keydown，所以也聽 keyup
      window.addEventListener('mousedown', e => { if (e.isTrusted) kbd(); }, true);
      window.addEventListener('mousemove', e => {
        if (!e.isTrusted || last === 'kbd') return;
        if (e.timeStamp - movedAt > 400) mx = my = 0;
        movedAt = e.timeStamp; mx += e.movementX; my += e.movementY; if (Math.hypot(mx, my) > 60) { mx = my = 0; kbd(); }   // 看離起點多遠：原地晃不算
      }, true);
      window.addEventListener('gamepaddisconnected', () => { if (![...(navigator.getGamepads ? navigator.getGamepads() : [])].some(p => p && p.connected)) kbd(); });
      const tick = () => { requestAnimationFrame(tick); if (TF.pad && TF.pad.usedAt > seenPad) { seenPad = TF.pad.usedAt; if (last !== 'pad') { last = 'pad'; apply(); } } };
      requestAnimationFrame(tick);
      apply();
      TF.padhint.api = { get mode() { return mode; }, reset() { sel.value = forced === 'pad' || forced === 'kbd' ? forced : 'auto'; apply(); } };
      return {};
    },
  };
})();
