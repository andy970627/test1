// 新功能檔：展場模式（班展 12月27～29日）。約定：docs/process/architecture.md 第 6 節。只在 ?booth=1 開（班展版 ?pack=expo 會補上）。
//   (1) 沒人碰鍵盤、滑鼠、手把一段時間（預設 60 秒，?idle=秒數 可改，0＝不自動回去），畫面倒數 10 秒，然後回大廳等下一位；倒數中動一下就繼續。
//   (2) 回大廳不重新載入頁面：瀏覽器要有人點過一次才肯出聲，重新載入就得再點一次。主檔 backToIntro 會把教學、校準歸零，這裡把設定改回開展時的樣子。
//   (3) 收起試聽、換按鍵配置這些測試用的鍵（G、K、L、H、\）和右鍵選單；工坊、回測試入口本來就不在展示路線出現。
//       一局結束的快問三題也不出現（觀察紀錄改用紙本）。
//   (4) 請系統不要關螢幕（手把按鍵不算使用電腦，光用手把玩，螢幕可能自己變暗）；瀏覽器不支援就略過，電腦的省電仍要手動關。
//   12/29 可以只開其中幾項：?booth=1 全開（班展版），?booth=keys,ask,wake 只開列出來的。
//     idle 沒人玩自動回大廳｜next 回大廳＝換下一位（教學、校準、設定歸零）｜keys 收起測試用的鍵和右鍵選單｜ask 不出快問三題｜wake 不讓螢幕關掉
(function () {
  'use strict';
  const PARTS = ['idle', 'next', 'keys', 'ask', 'wake'];
  /** ?booth= 的值 → 開了哪幾項 */
  const partsOf = v => new Set(v === '1' ? PARTS : String(v || '').split(',').filter(p => PARTS.includes(p)));
  const IDLE_S = 60, WARN_S = 10;
  const HUSH = new Set(['KeyG', 'KeyK', 'KeyL', 'KeyH', 'Backslash', 'IntlBackslash']);
  /** 閒置 sec 秒時該做什麼：'' 沒事｜數字＝倒數剩幾秒｜'reset' 回大廳 */
  function stage(sec, idle) {
    if (!(idle > 0) || sec < idle) return '';
    const left = Math.ceil(idle + WARN_S - sec);
    return left > 0 ? left : 'reset';
  }
  const idleOf = q => { const v = q.get('idle'); return v !== null && v !== '' && Number.isFinite(+v) && +v >= 0 ? +v : IDLE_S; };
  if (typeof module !== 'undefined' && module.exports) { module.exports = { PARTS, partsOf, stage, idleOf, IDLE_S, WARN_S, HUSH }; return; }

  const TF = window.TroyFeatures = window.TroyFeatures || {};
  TF.booth = {
    stage, idleOf, api: null,
    init(host) {
      const on = partsOf(host.query.get('booth')); if (!on.size) return {};
      const idle = on.has('idle') ? idleOf(host.query) : 0, $ = host.$;
      const css = document.createElement('style');
      css.textContent = (on.has('ask') ? '#survey,.surveySlot,#surveyThanks,details.sv{display:none !important}' : '') + '#boothNote{position:fixed;inset:0;z-index:8900;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.4em;background:rgba(10,8,14,.78);color:#f2ecdd;text-align:center;font:700 max(28px,5vh)/1.5 "Noto Sans TC",sans-serif}#boothNote[hidden]{display:none}#boothNote small{font-size:.6em;font-weight:500;color:#c9a55c}';
      document.head.appendChild(css);
      const box = document.createElement('div'); box.id = 'boothNote'; box.hidden = true; box.setAttribute('role', 'status');
      const l1 = document.createElement('div'), l2 = document.createElement('small'); l1.textContent = '還在玩嗎？動一下就繼續'; box.append(l1, l2); document.body.appendChild(box);

      let at = performance.now(), resets = 0;
      const touch = () => { at = performance.now(); if (!box.hidden) box.hidden = true; };
      for (const t of ['keydown', 'keyup', 'mousedown', 'wheel', 'touchstart']) window.addEventListener(t, e => { if (e.isTrusted) touch(); }, { capture: true, passive: true });
      window.addEventListener('mousemove', e => { if (e.isTrusted && Math.abs(e.movementX) + Math.abs(e.movementY) > 2) touch(); }, true);
      if (on.has('keys')) window.addEventListener('contextmenu', e => e.preventDefault(), true);
      if (on.has('keys')) window.addEventListener('keydown', e => { if (HUSH.has(e.code) && !e.ctrlKey && !e.metaKey) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

      // 開展時的設定；下一位從這裡開始
      const SET = ['oSynthVol', 'oAid', 'oMotion', 'oT'];
      const base = {}; for (const id of SET) if ($(id)) base[id] = $(id).value;
      const restore = () => {
        for (const id of SET) { const el = $(id); if (!el || el.value === base[id]) continue; el.value = base[id]; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
        if (TF.padhint && TF.padhint.api) TF.padhint.api.reset();
      };
      const inLobby = () => { const g = host.game(), i = $('intro'); return !g && !!i && !i.hidden; };
      const dirty = () => !!document.querySelector('.feat-lobby .lbPanel:not([hidden])') || SET.some(id => $(id) && $(id).value !== base[id]) || ($('oPrompt') && $('oPrompt').value !== 'auto' && !host.query.get('prompt'));
      function reset() {
        box.hidden = true; at = performance.now(); resets++;
        if (inLobby()) { const c = document.querySelector('.feat-lobby .lbPanel:not([hidden]) .lbClose'); if (c) c.click(); if (TF.lobby && TF.lobby.home) TF.lobby.home(); }
        else window.TroyDebug.backToIntro();
        restore();
      }
      if (idle > 0) setInterval(() => {
        if (document.hidden) { at = performance.now(); return; }
        if (TF.pad && TF.pad.activeAt > at) touch();
        if (inLobby() && !dirty()) { box.hidden = true; if (idle > 0 && performance.now() - at > idle * 1000 && TF.lobby && TF.lobby.home) TF.lobby.home(); return; }   // 只移過火把：靜靜選回「開始」； 已經在乾淨的大廳：不用倒數
        const s = stage((performance.now() - at) / 1000, idle);
        if (s === 'reset') reset();
        else if (s === '') box.hidden = true;
        else { const t = s + ' 秒後回到大廳'; if (l2.textContent !== t) l2.textContent = t; box.hidden = false; }
      }, 250);

      let lock = null;
      const awake = () => { if (lock || document.hidden || !navigator.wakeLock) return; navigator.wakeLock.request('screen').then(w => { lock = w; w.addEventListener('release', () => { lock = null; }); }).catch(() => {}); };
      if (on.has('wake')) { for (const t of ['mousedown', 'keydown']) window.addEventListener(t, awake, true); document.addEventListener('visibilitychange', awake); awake(); }

      TF.booth.api = { reset, get resets() { return resets; }, idle };
      const fromTop = () => { const q = new URLSearchParams(location.search); if (q.has('startZone') || q.has('go')) { q.delete('startZone'); q.delete('go'); history.replaceState(history.state, '', '?' + q + location.hash); } };   // 替卡住的人直接開某一區之後，下一位照樣從頭玩
      if (!on.has('next')) return {};
      return { menu() { at = performance.now(); fromTop(); setTimeout(restore, 0); } };   // 自己按「回到大廳」也換下一位的設定
    },
  };
})();
