// 12/24 報告候選版的四版切換：?pack=final（定版）｜safe（保底）｜low（低風險）｜all（全部）。入口頁 ../report-1224.html。
//   做法：在頁面讀任何網址參數之前，把這一版的開關補進網址，其他程式照舊讀自己的參數，不必認得 pack。
//   網址自己帶的參數優先，所以每一項都能單獨改，例如 ?pack=all&keys=left（全部融合，按鍵退回原本的）。
//   沒帶 pack＝這個檔什麼都不做。上方四個按鈕換版，右上角的小字寫正在玩哪一版；按 H 或 ?badge=0 全部收起來。
//   pack=final 是同一份程式把新東西全部關掉，用來比較；報告定版本身是 b10ec67，不受這個檔影響。
(function () {
  'use strict';
  const KEY = 'troy.pack.bar';
  const PACKS = {
    final: { name: '定版', q: { ring: 'old', sv: '0', etipkill: 'on', nav: 'patrol', keys: 'left', ltorch: 'old' } },
    safe: { name: '保底融合', q: { ring: 'fit', sv: '0', etipkill: 'on', nav: 'patrol', keys: 'left' } },
    low: { name: '低風險融合', q: { ring: 'fit', sv: 'b', etipkill: 'glow', nav: 'patrol', keys: 'left' } },
    all: { name: '全部融合', q: { ring: 'fit', sv: 'b', etipkill: 'glow', nav: 'soft', huntcap: '2.5', keys: 'fit', shortdrum: 'on', basics: '1' } },
  };
  // 12/25 班展版（12月27～29日）：?pack=expo，或直接開 ../expo.html。全部融合＋大字、新手教學、起點衛兵站遠、手把、展場模式；沒有換版按鈕，也不列在上面的切換表。
  //   換鼓聲只改 EXPO.drum 一格：'' 現在的鼓，'1' 大皮鼓、'2' 遠處祭鼓、'3' 木身鼓、'4' 放大的框鼓（使用者選好才填）；撥弦同理改 lyre。
  const EXPO = { ...PACKS.all.q, map: 'final', art: '3', gate: 'hits', aid: 'on', clean: '1', read: '1', newbie: '1', startfar: '1', pad: '1', booth: '1', keycap: '1', quiet: '1', drum: '', lyre: '' };
  // 12/29 1月8日交件候選版：?pack=jan8，或直接開 ../jan8.html。內容和班展版一樣，展場行為只留三項（收起測試鍵、不出快問、不讓螢幕關掉）；
  //   沒人玩回大廳（idle）、換下一位歸零（next）不開，等使用者決定。直溝石柱是預設，不用寫。踩拍方向、選單面板、畫面質感還沒定，沒放。
  const JAN8 = { ...EXPO, booth: 'keys,ask,wake' };
  /** 補好開關的網址參數；沒帶 pack 或名稱不認得就回 null。 */
  function apply(search) {
    const q = new URLSearchParams(search), P = q.get('pack') === 'expo' ? { q: EXPO } : q.get('pack') === 'jan8' ? { q: JAN8 } : PACKS[q.get('pack')];
    if (!P) return null;
    for (const k of Object.keys(P.q)) if (!q.has(k) && P.q[k] !== '') q.set(k, P.q[k]);
    return '?' + q.toString();
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { PACKS, EXPO, JAN8, apply }; return; }
  const next = apply(location.search);
  if (!next) return;
  if (next !== location.search) history.replaceState(history.state, '', next + location.hash);
  const cur = new URLSearchParams(next).get('pack');
  if (cur === 'expo' || cur === 'jan8') return;      // 班展版、交件候選版沒有換版按鈕

  /** 換版的網址：地圖與美術照舊，這一版自己的開關全部換掉；人已經離開木馬就從同一段開始，還在大廳或腹中就從頭。 */
  function hrefOf(k) {
    const now = new URLSearchParams(location.search), q = new URLSearchParams();
    for (const n of ['map', 'art', 'gate', 'chase']) if (now.has(n)) q.set(n, now.get(n));
    q.set('pack', k);
    const g = window.TroyDebug && window.TroyDebug.game;
    if (g && g.phase !== 'intro' && g.phase !== 'win' && g.zone >= 1 && !(g.player && g.player.inBelly) && document.body.classList.contains('playing')) { q.set('startZone', g.zone); q.set('go', '1'); }
    return location.pathname + '?' + q.toString();
  }
  document.addEventListener('DOMContentLoaded', function () {
    const css = document.createElement('style');
    css.textContent = '#packBar{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:8000;display:flex;gap:6px;font:500 14px/1.4 "Noto Sans TC",sans-serif}'
      + '#packBar button{font:inherit;cursor:pointer;padding:6px 12px;border:1px solid #C9A55C;border-radius:2px;background:rgba(14,19,34,.88);color:#C9A55C}'
      + '#packBar button[aria-pressed=true]{background:#C9A55C;color:#0E1322}#packBar button.hide{border-color:transparent;color:#F2ECDD}'
      + '#packBadge{position:fixed;top:10px;right:14px;z-index:8000;pointer-events:none;font:500 14px/1.4 "Noto Sans TC",sans-serif;color:#F2ECDD;opacity:.6;text-shadow:0 0 4px #000,0 0 2px #000}'
      + 'body:has(#packBar:not([hidden])) #msgs{top:calc(52px + var(--st, 0px))}'   // 換版按鈕看得到時，上方旁白往下讓
      + '#packBar[hidden],#packBadge[hidden]{display:none}';
    document.head.appendChild(css);
    const bar = document.createElement('div'), badge = document.createElement('div');
    bar.id = 'packBar'; badge.id = 'packBadge'; badge.textContent = PACKS[cur].name;
    const button = (text, fn) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = text;
      for (const t of ['mousedown', 'pointerdown', 'keydown']) b.addEventListener(t, (e) => e.stopPropagation());   // 不要被當成「點畫面繼續」
      b.addEventListener('click', (e) => { e.stopPropagation(); b.blur(); fn(); }); bar.appendChild(b); return b;
    };
    for (const k of Object.keys(PACKS)) button(PACKS[k].name, () => { location.href = hrefOf(k); }).setAttribute('aria-pressed', String(k === cur));
    button('隱藏（H）', () => show(false)).className = 'hide';
    document.body.append(bar, badge);

    // 隱藏記在這個分頁，換版、重開都照舊；按 H 叫回來。遊戲中滑鼠鎖住時只留角落的版名，按 Esc 暫停就看得到按鈕。
    let on = new URLSearchParams(location.search).get('badge') !== '0';
    try { if (sessionStorage.getItem(KEY) === '0') on = false; } catch (e) { /* 沒有儲存空間就照網址 */ }
    function draw() { bar.hidden = !on || !!document.pointerLockElement; badge.hidden = !on; }
    function show(v) { on = v; try { sessionStorage.setItem(KEY, v ? '1' : '0'); } catch (e) { /* 同上 */ } draw(); }
    document.addEventListener('pointerlockchange', draw);
    window.addEventListener('keydown', (e) => { if (e.code === 'KeyH' && !e.repeat && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName || '')) show(!on); });
    draw();
  });
})();
