// 新功能檔：城牆火把大廳（開場選單）（畫面角色）。約定：docs/process/architecture.md 第 6 節「新功能檔怎麼接主檔」。
// 12/15 照原型做（artifact D7GmcXLXC3aqvnrqbErVq2 的 lobby 分頁；使用者 12/15 定案）：
//   背景：首尾版運鏡影片（media/lobby/fly.mp4，城門→木馬、全程平視、1080p 固定時間步，tools/lobby-fly/fly.cjs 錄）播一次，
//         停在最後一格，再換六張定格（media/lobby/still1～6.jpg）每 5 秒淡入輪播、慢慢推近。
//   前景：火把，順序「開始、操作、設定、工坊」（使用者 12/15 21:45 定；12/23 起展示路線沒有工坊）。←→ 換、Enter／點一下確定，選到的火把燒旺。
//     開始：火把由右到左一支支熄、畫面推近，接著按主檔原本的「開始」（#btnStart），之後的開場鏡頭、故事字卡照舊。
//     操作：照抄主檔開場頁的按鍵表（#intro dl.keys），文字跟著主檔走，不另寫一份。
//     設定：把主檔的播放裝置、音量、視覺輔助、減少動態、難度搬進來，關掉再搬回原位（跟暫停頁同一招）。
//     工坊：把整個實驗開關面板 #opts 搬進來（試驗場、錄影、匯出、鼓聲模式…），關掉搬回原位。
//   關掉對照：?lobby=0；自動化瀏覽器（navigator.webdriver）預設不開，免得擋住既有自動測試按 #btnStart；要測就加 ?lobby=1。
//   不動玩法數值、不加聲音；減少動態開著時不播運鏡、定格不推近。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const ITEMS = [{ k: 'start', n: '開始' }, { k: 'ops', n: '操作' }, { k: 'set', n: '設定' }];
  if (!window.ODY_SHOW) ITEMS.push({ k: 'dev', n: '工坊' });   // 12/23 展示路線（觀眾）只有前三支；工坊裡有試驗場連結，測試路線才放
  const SET_IDS = ['oSynthVol', 'oPrompt', 'oAid', 'oMotion', 'oT'];   // 設定頁搬進來的幾項（oPrompt 只有 ?pad=1 才有）（主檔 label 的 id）
  const STILL_MS = 5000, OUT_MS = 260;

  // 12/24 火把造型對齊遊戲（使用者選甲「全部對齊」；原型 artifact KyeJft3eqSKGqXKsiTVa4C）：照主檔 flame() 三個尖角火焰的側影，平塗加黑邊，
  //   選到的火把後面一個硬邊米白圓盤（同 A3HALO），桿、杯、地上光圈改赤陶平塗。火焰擺動的時間與幅度沒動。?ltorch=old 看舊的圓形火焰。
  const FLAME = '<svg viewBox="0 0 51 73" aria-hidden="true"><path d="M19 5 25.500 21 30 14 35 29 40 23 50 64 37 66.500 29.500 70.500 19 72 0 69Z" fill="#120804" stroke="#120804" stroke-width="5" stroke-linejoin="miter" stroke-miterlimit="9"/><path d="M40 21 49.500 63 36.500 65.500 34.500 38Z" fill="#FFD890"/><path d="M30 12 37 38 37 66 28 70 26 22Z" fill="#D8602A"/><path d="M19 3 28.500 32 28.500 69.500 19 71 1 68Z" fill="#F0A85A"/></svg>';
  const CUP = '<svg viewBox="0 0 38 20" aria-hidden="true"><path d="M2 2H36L28 18H10Z" fill="#B94F1F" stroke="#120804" stroke-width="3.500"/><path d="M22 3.700H33.300L27 16.300H22Z" fill="#54230E"/></svg>';
  // 疊放順序：場景（背景、標題、火把、火光）自成一層 z-index:0，裡面的火焰、火杯再怎麼往上疊都出不來；面板 z-index:2 一律在最上面。
  const CSS = `
.feat-lobby{position:fixed;inset:0;pointer-events:auto;color:#F2ECDD;font:16px/1.6 "Noto Sans TC","PingFang TC",sans-serif;background:#000;overflow:hidden;
 --lb-ink:#F2ECDD;--lb-mute:rgba(242,236,221,.7);--lb-bronze:#C9A55C;--lb-torch:#E8893B;--lb-clay:#B9542A;--lb-stone:#232838;--lb-beat:#6FB3A6}
.feat-lobby[hidden]{display:none}
.feat-lobby .lbScene{position:absolute;inset:0;z-index:0;transition:transform 1.6s cubic-bezier(.6,0,.4,1),filter 1.6s}
.feat-lobby.push .lbScene{transform:scale(2.2);filter:brightness(.12)}
.feat-lobby.gone{opacity:0;transition:opacity .6s}
.feat-lobby .lbBg{position:absolute;inset:0;background:#0E1322}
.feat-lobby .lbBg video,.feat-lobby .lbBg img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.feat-lobby .lbBg img{opacity:0;transform:scale(1);transition:opacity 1.2s ease,transform 6.5s linear}
.feat-lobby .lbBg img.on{opacity:1;transform:scale(1.06)}
.feat-lobby .lbBg img.hold{transform:none}
.feat-lobby.still .lbBg img{transition:opacity .6s ease;transform:none}
.feat-lobby .lbShade{position:absolute;inset:0;background:linear-gradient(rgba(14,19,34,.82),rgba(14,19,34,.15) 32%,rgba(14,19,34,0) 50%,rgba(14,19,34,.55) 72%,rgba(14,19,34,.92))}
.feat-lobby .lbTitle{position:absolute;left:0;right:0;top:9%;text-align:center}
.feat-lobby .lbTitle h1{font:900 clamp(44px,8vw,96px)/1 "Noto Serif TC",serif;margin:0;letter-spacing:.06em;text-shadow:0 4px 24px rgba(0,0,0,.6);color:var(--lb-ink)}
.feat-lobby .lbTitle p{margin:14px 0 0;color:var(--lb-mute);font-size:clamp(14px,1.6vw,18px)}
.feat-lobby .lbTorches{position:absolute;left:14%;right:14%;bottom:17%;display:flex;justify-content:space-around;align-items:flex-end}
.feat-lobby .torch{position:relative;background:none;border:0;padding:0 8px;cursor:pointer;display:flex;flex-direction:column;align-items:center;width:22%;color:inherit;font:inherit;box-shadow:none}
.feat-lobby .torch .pole{width:6px;height:min(22vh,200px);background:linear-gradient(#e9dfc8,#bfb39a);border-radius:2px}
.feat-lobby .torch .cup{width:26px;height:14px;background:#e9dfc8;clip-path:polygon(0 0,100% 0,80% 100%,20% 100%)}
.feat-lobby .flame{width:24px;height:40px;background:radial-gradient(60% 70% at 50% 75%,#fff2c8 0,#ffc062 35%,#e8893b 70%,transparent 72%);border-radius:50% 50% 45% 45%/70% 70% 30% 30%;transform-origin:50% 100%;transition:transform .35s,opacity .4s;animation:lbFlick 1.6s ease-in-out infinite;margin-bottom:-4px}
@keyframes lbFlick{0%,100%{transform:scaleY(1) skewX(0)}50%{transform:scaleY(1.12) skewX(-4deg)}}
.feat-lobby .torch.on .flame{transform:scale(1.9);animation:lbFlickBig 1.2s ease-in-out infinite}
@keyframes lbFlickBig{0%,100%{transform:scale(1.9)}50%{transform:scale(2.05,2.2) skewX(-5deg)}}
.feat-lobby .torch .glow{position:absolute;top:-80px;width:220px;height:220px;border-radius:50%;background:radial-gradient(closest-side,rgba(255,170,80,.28),transparent);opacity:0;transition:opacity .4s;pointer-events:none}
.feat-lobby .torch .pool{position:absolute;bottom:-34px;width:190px;height:34px;border-radius:50%;background:radial-gradient(closest-side,rgba(255,180,90,.55),transparent);opacity:0;transition:opacity .4s;pointer-events:none}
.feat-lobby .torch.on .glow,.feat-lobby .torch.on .pool{opacity:1}
.feat-lobby .torch b{margin-top:16px;font:700 clamp(17px,1.7vw,22px)/1.2 "Noto Serif TC",serif;color:var(--lb-torch);letter-spacing:.08em;white-space:nowrap}
.feat-lobby .torch.on b{color:var(--lb-ink)}
.feat-lobby .torch:focus{outline:none}.feat-lobby .torch:focus-visible b{text-decoration:underline;text-decoration-color:var(--lb-bronze);text-underline-offset:6px}
.feat-lobby .torch.out .flame{opacity:0;transform:scale(.2)}.feat-lobby .torch.out .glow,.feat-lobby .torch.out .pool{opacity:0}
.feat-lobby .lbFoot{position:absolute;left:0;right:0;bottom:3.5%;text-align:center;font-size:15px;color:var(--lb-mute);margin:0}
.feat-lobby kbd{display:inline-block;min-width:1.9em;padding:0 .45em;margin:0 .15em;font:500 .9em/1.6 inherit;color:var(--lb-ink);background:var(--lb-stone);border:1px solid var(--lb-bronze);border-bottom-width:2px;border-radius:2px;text-align:center}
.feat-lobby .lbSkip{position:absolute;right:12px;bottom:12px;font-size:13px;background:rgba(18,22,36,.85);border:1px solid rgba(242,236,221,.3);border-radius:3px;padding:6px 10px;cursor:pointer;color:var(--lb-ink);box-shadow:none}
.feat-lobby .lbSkip[hidden]{display:none}
.feat-lobby .lbPanel{position:absolute;z-index:2;left:4%;top:50%;transform:translateY(-50%);width:min(440px,92vw);max-height:84vh;overflow:auto;background:rgba(18,22,36,.94);border:1px solid rgba(201,165,92,.5);border-radius:6px;padding:20px 22px;box-shadow:0 10px 40px rgba(0,0,0,.6);text-align:left}
.feat-lobby .lbPanel[hidden]{display:none}
.feat-lobby .lbPanel.wide{width:min(720px,92vw)}
.feat-lobby .lbPanel h2{font:900 26px/1.2 "Noto Serif TC",serif;margin:0 0 4px;color:var(--lb-ink);text-shadow:none}
.feat-lobby .lbPanel .sub{color:var(--lb-mute);font-size:14px;margin:0 0 14px}
.feat-lobby .lbPanel dl{display:grid;grid-template-columns:auto 1fr;gap:8px 14px;margin:0}
.feat-lobby .lbPanel dt{white-space:nowrap;color:var(--lb-ink)}.feat-lobby .lbPanel dd{margin:0;color:var(--lb-mute)}
.feat-lobby .lbPanel [hidden]{display:none}
.feat-lobby .lbSet>label,.feat-lobby .lbSet>.mrow{display:grid;grid-template-columns:6.5em minmax(0,1fr);align-items:center;justify-items:start;gap:8px 12px;padding:9px 0;border-bottom:1px solid rgba(242,236,221,.12);color:var(--lb-bronze);font-size:15px}
.feat-lobby .lbSet>.mrow{display:flex;flex-wrap:wrap}.feat-lobby .lbSet>.mrow .mlabel{width:6.5em;color:var(--lb-bronze)}
.feat-lobby .lbSet>.mrow label{color:var(--lb-ink);display:inline-flex;gap:4px;align-items:center}
.feat-lobby .lbPanel select,.feat-lobby .lbPanel input[type=range]{font-size:15px;background:var(--lb-stone);color:var(--lb-ink);border:1px solid rgba(242,236,221,.25);border-radius:3px;padding:4px 6px}
.feat-lobby .lbPanel .note{font-size:13px;color:var(--lb-mute);margin:8px 0 0}
.feat-lobby .lbClose{margin-top:16px;background:var(--lb-clay);border:0;padding:10px 18px;border-radius:3px;cursor:pointer;font-weight:700;color:var(--lb-ink);box-shadow:none}
.feat-lobby .tag{display:inline-block;font:400 12px/1.6 "Noto Sans TC",sans-serif;border:1px solid var(--lb-torch);color:var(--lb-torch);border-radius:3px;padding:0 6px;margin-left:6px;vertical-align:middle}
.feat-lobby .lbDev #opts{display:grid;gap:8px;color:var(--lb-ink)}
.feat-lobby.t3 .flame{width:36px;height:46px;background:none;border-radius:0;margin-bottom:-7px;position:relative;z-index:1}
.feat-lobby.t3 .flame svg{display:block;width:100%;height:100%;overflow:visible}
.feat-lobby.t3 .torch .glow{top:-74px;width:124px;height:124px;background:#E6DCC4;transform:scale(.4);transition:opacity .12s,transform .25s}
.feat-lobby.t3 .torch.on .glow{transform:none}
.feat-lobby.t3 .torch .cup{width:38px;height:20px;background:none;clip-path:none;position:relative;z-index:1}
.feat-lobby.t3 .torch .cup svg{display:block;width:100%;height:100%;overflow:visible}
.feat-lobby.t3 .torch .pole{width:15px;margin-top:-2px;border-radius:0;background:linear-gradient(90deg,#B94F1F 58%,#54230E 58%);border:3px solid #120804;box-sizing:border-box}
.feat-lobby.t3 .torch .pool{background:#B94F1F;height:22px;width:170px;bottom:-30px}
@media (max-width:700px){.feat-lobby .lbTorches{left:4%;right:4%;bottom:20%}.feat-lobby .torch .pole{height:16vh}}
@media (prefers-reduced-motion:reduce){.feat-lobby *{animation:none!important;transition:none!important}}
`;

  TF.lobby = {
    init(host) {
      const q = host.query;
      const auto = !!(navigator && navigator.webdriver);
      if (q.get('lobby') !== '1' && (auto || q.get('demo') === '1' || q.has('lab') || q.get('direct') === '1' || q.get('from') === 'test')) return {};   // 自動化、展示機、試驗場、直接進段落（?direct=1）不擋
      const intro = host.$('intro'), btnStart = host.$('btnStart');
      if (!intro || !btnStart) { host.warn('找不到開場頁或開始鍵，大廳不開'); return {}; }

      const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      const root = host.layer; root.hidden = true;
      const t3 = q.get('ltorch') !== 'old'; root.classList.toggle('t3', t3);
      const base = 'media/lobby/', CAP = host.query.get('keycap') === '1';   // 12/26 按鍵提示統一
      root.innerHTML = `<div class="lbScene">
  <div class="lbBg"><video class="lbFly" muted playsinline preload="none"></video><img class="hold" alt=""></div>
  <div class="lbShade"></div>
  <div class="lbTitle"><h1>木馬之夜</h1><p>今晚，由你打開城門。</p></div>
  <div class="lbTorches" role="menu" aria-label="大廳選單"></div>
  <p class="lbFoot"><kbd>←</kbd><kbd>→</kbd> 換火把　<kbd>Enter</kbd> 確定　戴上耳機效果最好</p>
</div>
<div class="lbPanel" role="dialog" aria-modal="false" hidden></div>
<button type="button" class="lbSkip">${CAP ? '略過' : '跳過'}運鏡</button>`;
      const $ = s => root.querySelector(s);
      const bg = $('.lbBg'), fly = $('.lbFly'), hold = $('.hold'), skip = $('.lbSkip'), panel = $('.lbPanel'), box = $('.lbTorches');
      hold.src = base + 'fly-last.jpg';
      const stills = [1, 2, 3, 4, 5, 6].map(i => { const im = document.createElement('img'); im.alt = ''; im.src = base + 'still' + i + '.jpg'; bg.appendChild(im); return im; });
      const showBg = el => { [hold, ...stills].forEach(x => x.classList.toggle('on', x === el)); };
      let si = -1, rot = null;
      const startStills = () => { if (rot) return; rot = setInterval(() => { si = (si + 1) % stills.length; showBg(stills[si]); }, STILL_MS); };
      const stopStills = () => { if (rot) clearInterval(rot); rot = null; si = -1; };
      const endFly = () => { skip.hidden = true; try { fly.pause(); } catch (e) {} fly.hidden = true; showBg(hold); startStills(); };
      fly.addEventListener('ended', endFly); fly.addEventListener('error', endFly); skip.onclick = endFly;
      const playFly = () => {
        stopStills(); showBg(null);
        root.classList.toggle('still', !!host.reduced());
        if (host.reduced()) { endFly(); return; }
        fly.hidden = false; skip.hidden = false;
        if (!fly.src) fly.src = base + (fly.canPlayType('video/mp4; codecs="avc1.640028"') ? 'fly.mp4' : 'fly.webm');   // 沒有 H.264 的瀏覽器（例如部分 Chromium）改放 VP9
        fly.preload = 'auto'; try { fly.currentTime = 0; } catch (e) {}
        const p = fly.play(); if (p && p.catch) p.catch(endFly);
      };

      box.innerHTML = ITEMS.map((it, i) => `<button type="button" class="torch${i ? '' : ' on'}" role="menuitem" data-i="${i}"><span class="glow"></span><span class="flame">${t3 ? FLAME : ''}</span><span class="cup">${t3 ? CUP : ''}</span><span class="pole"></span><span class="pool"></span><b>${it.n}</b></button>`).join('');
      const ts = [...box.children]; let cur = 0, busy = false, moved = [];
      const sel = i => { cur = (i + ts.length) % ts.length; ts.forEach((t, j) => t.classList.toggle('on', j === cur)); try { ts[cur].focus({ preventScroll: true }); } catch (e) {} };

      // 把主檔元素搬進面板，關掉時用註解錨點搬回原位
      const borrow = (el, into) => { if (!el || !el.parentNode) return; const mark = document.createComment('lobby:' + (el.id || el.className)); el.parentNode.insertBefore(mark, el); moved.push([el, mark]); into.appendChild(el); };
      const giveBack = () => { for (const [el, mark] of moved.reverse()) { if (mark.parentNode) { mark.parentNode.insertBefore(el, mark); mark.remove(); } } moved = []; };

      const closeP = () => { giveBack(); panel.hidden = true; panel.classList.remove('wide'); panel.innerHTML = ''; try { ts[cur].focus({ preventScroll: true }); } catch (e) {} };
      const open = i => {
        sel(i); const k = ITEMS[cur].k;
        if (k === 'start') { start(); return; }
        giveBack(); panel.innerHTML = ''; panel.classList.toggle('wide', k === 'dev');
        const h = document.createElement('h2'), sub = document.createElement('p'); sub.className = 'sub'; panel.append(h, sub);
        const body = document.createElement('div'); panel.appendChild(body);
        if (k === 'ops') {
          h.textContent = '操作'; sub.textContent = '要鍵盤和滑鼠，戴耳機效果最好。';
          const keys = intro.querySelector('dl.keys'); if (keys) body.appendChild(keys.cloneNode(true));
        } else if (k === 'set') {
          h.textContent = '設定'; sub.textContent = ''; body.className = 'lbSet';
          const dev = host.$('telBox') && host.$('telBox').querySelector('.mrow'); if (dev && !host.$('telBox').hidden) borrow(dev, body);
          for (const id of SET_IDS) { const el = host.$(id); borrow(el && el.closest('label'), body); }
          const note = document.createElement('p'); note.className = 'note'; note.textContent = '音量、視覺輔助馬上生效；難度從下一局開始套用。'; body.appendChild(note);
        } else {
          h.innerHTML = '工坊<span class="tag">開發用</span>'; sub.textContent = '試驗場和除錯工具都收在這裡，評審不會看到。'; body.className = 'lbDev';
          borrow(host.$('opts'), body);
        }
        const c = document.createElement('button'); c.type = 'button'; c.className = 'lbClose'; c.innerHTML = CAP ? '<kbd>Esc</kbd> 關閉' : '關閉（Esc）'; c.onclick = closeP; panel.appendChild(c);
        panel.hidden = false;
      };

      const start = () => {
        if (busy) return; busy = true; closeP();
        const n = ts.length;
        ts.forEach((t, j) => setTimeout(() => t.classList.add('out'), OUT_MS * (n - 1 - j)));
        setTimeout(() => {
          root.classList.add('push');
          btnStart.click();                                 // 主檔原本的開始：解鎖聲音、接開場鏡頭與故事字卡（點擊後 1 秒內，仍算使用者手勢）
          setTimeout(() => { root.classList.add('gone'); }, 900);
          setTimeout(() => hide(), 1500);
        }, OUT_MS * n);
      };

      const show = () => {
        busy = false; root.hidden = false; root.classList.remove('push', 'gone');
        ts.forEach(t => t.classList.remove('out')); sel(0); playFly();
      };
      const hide = () => { closeP(); root.hidden = true; stopStills(); try { fly.pause(); } catch (e) {} };

      // 展場：滑鼠在火把上真的移了一小段才跟著選（回到大廳時游標剛好停在某支火把上，不能替下一位選走）；其他版本照舊，一移進去就選
      let clicked = false, slid = 0; const booth = /^1$|\bnext\b/.test(host.query.get('booth') || '');
      ts.forEach((t, i) => {
        t.addEventListener('mouseenter', () => { slid = 0; if (!booth && !busy) sel(i); });
        if (booth) t.addEventListener('mousemove', e => { slid += Math.abs(e.movementX) + Math.abs(e.movementY); if (!busy && i !== cur && slid > 8) sel(i); });
        t.addEventListener('click', () => { if (busy) return; if (booth && !clicked && i > 0) { sel(0); return; } open(i); });   // 展場：開頁後的第一下是用來打開聲音的，點到操作、設定不打開
      });
      root.addEventListener('click', () => { clicked = true; });
      window.addEventListener('keydown', e => { if (e.isTrusted) clicked = true; }, true);   // 按過鍵盤或開過局，聲音已經開了
      TF.lobby.home = () => { if (!root.hidden && !busy && cur) sel(0); };   // 展場換人：選回「開始」
      window.addEventListener('keydown', e => {
        if (root.hidden) return;
        if (panel.contains(e.target) && !['Escape'].includes(e.key)) { e.stopImmediatePropagation(); return; }   // 面板裡的選單照常用，但不讓主檔接到
        e.stopImmediatePropagation();
        if (busy) { e.preventDefault(); return; }
        if (e.key === 'ArrowRight') { sel(cur + 1); e.preventDefault(); }
        else if (e.key === 'ArrowLeft') { sel(cur - 1); e.preventDefault(); }
        else if (e.key === 'Escape') { if (!panel.hidden) closeP(); else if (!skip.hidden) endFly(); e.preventDefault(); }
        else if (e.key === 'Enter' || e.key === ' ') { if (panel.hidden) { open(cur); e.preventDefault(); } }
      }, true);

      // 頁面一開就是開場：主檔的開場頁還在後面，大廳蓋在上面
      if (!intro.hidden) show();
      return {
        menu() { show(); },                                  // 回到開場（暫停「回到大廳」、失敗、過關）
        start() { clicked = true; if (!root.hidden && !busy) hide(); },      // 有別的路開了局（例如網址直接開局）就收掉
      };
    },
  };
})();
