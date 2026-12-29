// 新功能檔：暫停時試看試聽素材（12/22，Andy：暫停時要能播宣傳片和聲音，長時間反覆聽，邊聽邊寫回饋）。約定：docs/process/architecture.md 第 6 節。
//   只在 ?report=1（試玩紀錄）開著時出現：暫停畫面多一顆「試看試聽素材」。正式遊玩沒有這顆，也不下載任何素材。
//   - 遊戲暫停時遊戲的音訊時鐘停住，這裡用瀏覽器自己的 <audio>／<video> 播，兩邊互不影響；回到遊戲一定先停播。
//   - 點了哪一項才下載哪一項。新舊兩版切換時接著同一秒播，方便比較。
//   - 回饋走 feat-report.js 的同一份紀錄（存在瀏覽器、一起匯出、一起複製），不另存一份。
// 加素材：檔案放 media/review/（影片先壓成 720p、faststart），在下面 ITEMS 加一筆就好，不用改別的檔。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};
  const DIR = 'media/review/';
  // id 不要重複用；vers 第一個是預設版本；cues 是可以直接跳過去的時間點（秒）；picks 是一鍵結論；版本可加 why（一句設計理由，切到那版時顯示）
  const ITEMS = [
    { id: 'alert15', type: 'audio', name: '15 整段追殺的聲音', len: 64, ask: '追兵跟丟時，加速一刀切斷、喘氣、再數三下，這樣聽起來合理嗎？',
      vers: [{ k: '新版', f: 'alert15-new.mp3' }, { k: '舊版', f: 'alert15-old.mp3' }],
      cues: [[0, '被發現'], [10, '追兵被拉遠'], [30, '追兵跟丟'], [60, '警戒解除']], picks: ['用新版', '留舊版', '還要改'] },
    { id: 'near16', type: 'audio', name: '16 平常有衛兵走近的聲音', len: 20, ask: '新版離衛兵遠時沒有加速感，走近才慢慢出現。比一直都有好嗎？',
      vers: [{ k: '新版', f: 'near16-new.mp3' }, { k: '舊版', f: 'near16-old.mp3' }],
      cues: [[0, '衛兵還遠'], [3, '開始走近'], [11, '最近'], [13, '被發現']], picks: ['用新版', '留舊版', '還要改'] },
    { id: 'caught17', type: 'audio', name: '17 被衛兵抓到那一刻', len: 16, ask: '前半是迎面撞上衛兵，後半是被追上。哪一版最像「完了」，又聽很多次也不煩？',
      vers: [{ k: '現行', f: 'caught17-bell.mp3', why: '重擊加警鐘：像系統宣布失敗，最清楚，也最重。' },
        { k: 'A 一把抓住', f: 'caught17-grab.mp3', why: '抓你的是人：拉到布、手甲撞上、一口氣突然斷掉。最短、最貼身，和撞到衛兵最搭。' },
        { k: 'B 鼓聲斷掉（推薦）', f: 'caught17-drumstop.mp3', why: '你一路靠鼓聲藏身，鼓慢下來、散掉，就是沒得躲了。和核心玩法直接相關，大約兩秒就收乾淨。' },
        { k: 'C 號角傳開', f: 'caught17-horn.mp3', why: '你把城吵醒了：身邊先吹，遠處兩支接著回應。故事感最強，拖得比較長。' }],
      cues: [[2.5, '撞上前'], [4, '撞上被抓'], [10.5, '被追上前'], [12, '被追上被抓']], picks: ['留現行', '用 A', '用 B', '用 C', '都不要'] },
    { id: 'promo1', type: 'video', name: '宣傳片粗剪（沒有字、沒有聲音）', len: 40, ask: '鏡頭順序和長短可以嗎？哪一秒要換，播到那裡停下來寫。',
      vers: [{ k: '粗剪', f: 'promo-v1.mp4' }],
      cues: [[0, '城外'], [13.5, '木馬腹中'], [22, '被發現'], [29.4, '快剪'], [34.6, '片名位置']], picks: ['可以用', '還要改'] },
  ];
  const mmss = s => (Number.isFinite(s) ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '0:00');
  // 一筆素材回饋：mark.asset 有值，feat-report.js 的摘要就會放進【素材回饋】那段
  function noteOf(item, ver, sec, pick, note) {
    return { cat: '素材', asset: item.id, assetName: item.name, ver: item.vers.length > 1 ? ver : '', at: +(+sec || 0).toFixed(1), pick: pick || '', note: String(note || '').trim() };
  }

  TF.review = {
    _t: { ITEMS, DIR, noteOf, mmss },
    init(host) {
      const q = host.query;
      if (!q || q.get('report') !== '1' || typeof document === 'undefined') return {};
      const pb = host.$('pause') && host.$('pause').querySelector('.btns');
      if (!pb) return {};
      const css = document.createElement('style');
      css.textContent = `
.rpOv:has(.feat-review){background:#080706}
.rpOv:has(.feat-review) button:hover{color:#fff;background:#3a3226}
.rpOv:has(.feat-review) button:is(.on,.pri):hover{color:#000;background:#fff}
.feat-review{display:grid;grid-template-columns:minmax(180px,260px) minmax(0,1fr);gap:16px;flex:1;min-height:0}
.feat-review .rvList{display:flex;flex-direction:column;gap:6px;overflow:auto}
.feat-review .rvList button{text-align:left;padding:9px 12px}
.feat-review .rvMain{display:flex;flex-direction:column;gap:10px;min-height:0;overflow:auto}
.feat-review .rvMain>*{flex:none}
.feat-review video{display:block;width:100%;max-height:46vh;background:#000;border:1px solid rgba(232,220,192,.3);box-sizing:border-box}
.feat-review .rvSeek{flex:1;min-width:120px;padding:0;accent-color:#e8dcc0}
.feat-review .rvTime{font-variant-numeric:tabular-nums;min-width:86px;text-align:right}
.feat-review textarea{height:62px;font-size:14px}
.feat-review .rvErr{color:#ff8a6b}
.feat-review button:focus-visible,.feat-review input:focus-visible,.feat-review textarea:focus-visible{outline:2px solid #ffd23f;outline-offset:2px}
@media (max-width:760px){.feat-review{display:flex;flex-direction:column;overflow:auto}.feat-review .rvList,.feat-review .rvMain{overflow:visible;flex:none}}`;
      document.head.appendChild(css);
      const el = (tag, cls, text) => { const d = document.createElement(tag); if (cls) d.className = cls; if (text != null) d.textContent = text; return d; };
      const btn = (text, fn, cls) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
      const drafts = {}; let R = null, cur = null, loop = true, vol = 1, lastId = ITEMS[0].id;   // 沒存的字、循環、音量：關掉面板再開還在

      function stop() { if (!cur) return; for (const m of cur.media) { if (!m) continue; m.pause(); m.removeAttribute('src'); m.load(); } cur = null; }
      function onKey(e) {   // 面板開著時按鍵都不進遊戲（不然焦點不在輸入框時，Esc、P 會直接繼續遊戲）
        const typing = /^(TEXTAREA|SELECT)$/.test(e.target.tagName) || (e.target.tagName === 'INPUT' && e.target.type !== 'range');
        e.stopImmediatePropagation();
        if (e.type !== 'keydown') return;
        if (e.code === 'Escape') { e.preventDefault(); R.close(); }
        else if (e.code === 'Space' && !typing && e.target.tagName !== 'BUTTON' && cur) { e.preventDefault(); if (!e.repeat) cur.toggle(); }
      }
      function open() {
        R = TF.report && TF.report.api; if (!R || R.busy()) return;
        const root = el('div', 'feat-review'), list = el('div', 'rvList'), main = el('div', 'rvMain'), note = el('div', 'rpDim');
        note.setAttribute('role', 'status');
        const top = el('div', 'rpTop'), acts = el('div', 'rpRow');
        acts.append(btn('複製素材回饋', () => { const t = R.assetText(); if (!t) { note.textContent = '還沒有存下任何素材回饋。'; return; } R.copy(t).then(ok => { note.textContent = ok ? '已複製，貼回聊天就好。' : '瀏覽器不讓複製，請改用「試玩紀錄與匯出」裡的文字框。'; }); }), btn('關閉（Esc）', () => R.close()));
        top.append(el('b', null, '試看試聽素材'), acts);
        root.append(list, main);
        R.open([top, el('div', 'rpDim', '遊戲暫停中。點左邊一項開始播，播著也可以寫回饋；關掉這頁就停播。'), root, note], () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('keyup', onKey, true); stop(); });
        window.addEventListener('keydown', onKey, true); window.addEventListener('keyup', onKey, true);
        const tabs = ITEMS.map(it => { const b = btn(it.name + '（' + mmss(it.len) + '）', () => show(it, true)); b._id = it.id; list.append(b); return b; });

        function show(item, play) {
          stop(); lastId = item.id; main.textContent = ''; note.textContent = '';
          tabs.forEach(b => b.classList.toggle('on', b._id === item.id));
          const st = cur = { media: [], v: 0, toggle, item }, err = el('div', 'rvErr'), stage = el('div'); err.hidden = true;
          const live = () => cur === st, M = () => st.media[st.v];
          function make(i) {   // 真的要播才建立（才會下載）
            if (st.media[i]) return st.media[i];
            const m = document.createElement(item.type === 'video' ? 'video' : 'audio');
            m.preload = 'auto'; m.loop = loop; m.volume = vol; if (item.type === 'video') { m.playsInline = true; m.onclick = toggle; stage.append(m); }
            m.ontimeupdate = m.onplay = m.onpause = m.onended = m.onloadedmetadata = () => { if (live() && m === M()) paint(); };
            m.onerror = () => { if (!live()) return; err.hidden = false; err.textContent = '這個檔載不到。claude.ai 上的試玩頁沒有附素材，請用網頁版（vercel.app）的試玩連結開。'; };
            m.src = DIR + item.vers[i].f; st.media[i] = m; return m;
          }
          function start(m) { const p = m.play(); if (p && p.catch) p.catch(() => { if (live()) paint(); }); }
          function toggle() { const m = make(st.v); if (m.paused) start(m); else m.pause(); }
          function seek(s) { const m = make(st.v); const go = () => { m.currentTime = Math.max(0, Math.min(s, (m.duration || item.len) - .05)); if (live()) paint(); }; if (m.readyState >= 1) go(); else m.addEventListener('loadedmetadata', go, { once: true }); }
          function swap(i) {   // 換版本：停在原本那一秒接著播
            if (i === st.v && st.media[i]) return; const old = M(), t = old ? old.currentTime : 0, was = old ? !old.paused : true;
            if (old) { old.pause(); old.hidden = true; } st.v = i; const m = make(i); m.hidden = false; seek(t); if (was) start(m); paint();
          }
          const pp = btn('播放', toggle, 'pri'), bar = el('input', 'rvSeek'), time = el('span', 'rvTime');
          bar.type = 'range'; bar.min = 0; bar.max = item.len; bar.step = .1; bar.value = 0; bar.setAttribute('aria-label', '播放位置'); bar.oninput = () => seek(+bar.value);
          const lp = btn('循環播放', () => { loop = !loop; st.media.forEach(m => { if (m) m.loop = loop; }); paint(); });
          const row = el('div', 'rpRow'); row.append(pp, bar, time, lp);
          if (item.type === 'audio') { const vb = el('input'); vb.type = 'range'; vb.min = 0; vb.max = 1; vb.step = .05; vb.value = vol; vb.style.cssText = 'flex:none;min-width:0;width:90px;padding:0;accent-color:#e8dcc0'; vb.setAttribute('aria-label', '試聽音量'); vb.oninput = () => { vol = +vb.value; st.media.forEach(m => { if (m) m.volume = vol; }); }; row.append(el('span', 'rpDim', '音量'), vb); }
          const vr = el('div', 'rpRow'), vbs = item.vers.map((v, i) => btn(v.k, () => swap(i))); if (vbs.length > 1) vr.append(el('span', 'rpDim', '版本（切換時接著同一秒播）'), ...vbs);
          const cr = el('div', 'rpRow'); cr.append(el('span', 'rpDim', '跳到'), ...item.cues.map(([s, t]) => btn(mmss(s) + ' ' + t, () => { seek(s); const m = M(); if (m.paused) start(m); })));
          const ta = el('textarea'); ta.placeholder = '寫回饋（會記下現在播到第幾秒、哪一版）'; ta.value = drafts[item.id] || ''; ta.oninput = () => { drafts[item.id] = ta.value; };
          const why = el('div', 'rpDim'), old = el('div');
          const save = pick => {
            const text = ta.value.trim(); if (!pick && !text) { note.textContent = '先寫一句，或直接按一個結論。'; ta.focus(); return; }
            const m = M(), rec = noteOf(item, item.vers[st.v].k, m ? m.currentTime : 0, pick, text);
            R.addMark(rec); drafts[item.id] = ta.value = ''; note.textContent = '已存下：' + R.assetLine(rec); past();
          };
          const pk = el('div', 'rpRow'); pk.append(el('span', 'rpDim', '存成結論（連同上面寫的字）'), ...item.picks.map(p => btn(p, () => save(p))));
          pk.prepend(btn('只存這一句', () => save(''), 'pri'));
          function past() { old.textContent = ''; const L = R.marks().filter(m => m.asset === item.id); if (!L.length) return; old.append(el('div', 'rpDim', '這一項已存的回饋（' + L.length + '）')); for (const m of L) old.append(el('div', null, R.assetLine(m))); }
          function paint() {
            const m = M(), t = m ? m.currentTime : 0, d = m && m.duration || item.len;
            pp.textContent = m && !m.paused ? '暫停' : '播放'; bar.max = d; bar.value = t; time.textContent = mmss(t) + ' / ' + mmss(d);
            why.textContent = item.vers[st.v].why || '';
            lp.classList.toggle('on', loop); lp.setAttribute('aria-pressed', loop); vbs.forEach((b, i) => { b.classList.toggle('on', i === st.v); b.setAttribute('aria-pressed', i === st.v); });
          }
          main.append(el('div', null, item.ask), stage, err, row); if (vbs.length > 1) main.append(vr); if (item.vers.some(v => v.why)) main.append(why); main.append(cr, ta, pk, old);
          if (play) start(make(st.v)); paint(); past();
        }
        show(ITEMS.find(i => i.id === lastId) || ITEMS[0], false);
      }
      pb.insertBefore(btn('試看試聽素材', open, 'btnReview'), pb.querySelector('.btnIntro'));
      return {};
    },
  };
  if (typeof module === 'object' && module.exports) module.exports = TF.review;
})();
