// 新功能檔：試玩紀錄與問題標記（12/22 支援，Andy：能自動做的都放進遊戲內，不要叫他自己做）。約定：docs/process/architecture.md 第 6 節。
//   只在試玩版開：網址加 ?report=1（試玩總入口的「最新版」已帶）。正式遊玩不載入任何東西。
//   1. 標問題：遊戲中按 B（或暫停畫面的「標出這一刻的問題」）→ 凍結這一格畫面，點出哪裡有問題、選類別、寫一句；
//      自動附上：第幾區、遊戲時間、節拍循環、玩家位置、是否被追、當下提示字、影片第幾秒。
//   2. 自動數值：每區花多久、被發現、被抓、失敗、暗殺、卡住（25 秒內沒走開 2 公尺）；另附原本的試玩數據（Telemetry）摘要與整局紀錄（含按鍵）。
//   3. 自動錄影：第一次進遊戲就開始錄 3D 畫面＋遊戲聲音（canvas.captureStream，不用按分享）。HTML 疊層（提示字、面板）不在影片裡，標記會記下當時的提示字。
//   4. 自動儲存：存在瀏覽器（IndexedDB），關掉頁面不會丟；下次打開一起匯出。
//   5. 一鍵匯出：暫停畫面「試玩紀錄與匯出」→ 下載一個 zip（文字摘要、report.json、標記截圖、影片），或複製文字摘要貼回聊天。
//   標記、數值、影片共用同一條時間軸：每筆都有「影片第幾秒」和「遊戲時間」。
(function () {
  'use strict';
  const TF = window.TroyFeatures = window.TroyFeatures || {};

  // ---------- 純函式（Node 測試用 TF.report._t） ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  // 只存不壓的 zip（影片、jpg 本來就壓過了）；檔名用 UTF-8（旗標 0x0800）
  function zip(files) {
    const enc = new TextEncoder(), parts = [], cent = []; let off = 0;
    const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    for (const f of files) {
      const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
      const head = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)];
      parts.push(new Uint8Array([...u32(0x04034b50), ...head]), name, data);
      cent.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...head, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
      off += 30 + name.length + data.length;
    }
    const csize = cent.reduce((s, p) => s + p.length, 0);
    return [...parts, ...cent, new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(csize), ...u32(off), ...u16(0)])];
  }
  const mmss = s => (Number.isFinite(s) ? Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') : '—');
  const dur = s => (s >= 60 ? Math.floor(s / 60) + ' 分 ' + Math.round(s % 60) + ' 秒' : Math.round(s) + ' 秒');
  const KIND = { zone: '進入', hunt: '被發現、開始追', caught: '被抓', fail: '失敗', win: '過關', stuck: '卡住（25 秒沒走開）', takedown: '暗殺', retry: '重來', mark: '標記' };
  function whereOf(a) { return (a.zoneLabel || ('第 ' + a.zone + ' 區')) + '｜遊戲 ' + mmss(a.gt) + (a.vt != null ? '｜影片 ' + mmss(a.vt) : ''); }
  // 素材回饋（feat-review.js 存的，m.asset 有值）：記的是素材播到第幾秒，不是遊戲時間
  const assetLine = m => '[' + m.assetName + '] ' + [m.ver, '播到 ' + mmss(m.at)].filter(Boolean).join('，') + '：' + ([m.pick && '結論「' + m.pick + '」', m.note].filter(Boolean).join('，') || '（沒寫備註）');
  function assetText(marks) { const A = (marks || []).filter(m => m.asset); return A.length ? ['【素材回饋】', ...A.map((m, i) => (i + 1) + '. ' + assetLine(m))].join('\n') : ''; }
  function summaryText(sessions) {
    const L = [];
    for (const S of sessions) {
      const d = new Date(S.started);
      L.push('木馬之夜 試玩回報（' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ' 開始，紀錄 ' + dur(S.span || 0) + '）');
      L.push('版本參數：' + (S.query || '（無）') + (S.video ? '；影片 ' + S.video : '；沒有影片'));
      L.push('【各區數字】');
      const zs = Object.keys(S.zones || {}).sort((a, b) => a - b);
      if (!zs.length) L.push('- （還沒進遊戲）');
      for (const k of zs) { const Z = S.zones[k]; L.push('- ' + (Z.label || '第 ' + k + ' 區') + '：' + dur(Z.sec) + '，進入 ' + Z.enters + ' 次，被發現 ' + Z.hunts + '，被抓 ' + Z.caught + '，失敗 ' + Z.fails + '，暗殺 ' + Z.takedowns + '，卡住 ' + Z.stuck); }
      if (S.tel) L.push('- 整局（試玩數據）：失敗 ' + S.tel.fails + '，重來 ' + S.tel.retries + (S.tel.steps && S.tel.steps.rate != null ? '，腳步踩在鼓聲裡的比例 ' + Math.round(S.tel.steps.rate * 100) + '%' : '') + (S.tel.fpsMedian ? '，幀率中位數 ' + Math.round(S.tel.fpsMedian) : ''));
      L.push('【問題標記】');
      const gm = (S.marks || []).filter(m => !m.asset);
      if (!gm.length) L.push('- （沒有）');
      gm.forEach((m, i) => L.push((i + 1) + '. [' + (m.cat || '未分類') + '] ' + whereOf(m) + '：' + (m.note || '（沒寫備註）') + '｜' + [m.hunted ? '被追中' : '', m.hint ? '提示：' + m.hint : '', m.beat || '', m.pt ? '點在畫面 ' + Math.round(m.pt[0] * 100) + '%,' + Math.round(m.pt[1] * 100) + '%' : '沒點位置', m.img ? '截圖 ' + m.img : ''].filter(Boolean).join('｜')));
      const at = assetText(S.marks); if (at) L.push(at);
      L.push('【時間軸重點】');
      const ev = (S.log || []).filter(e => e.k !== 'zone' || e.first);
      if (!ev.length) L.push('- （沒有）');
      for (const e of ev.slice(-60)) L.push('- ' + whereOf(e) + '：' + (KIND[e.k] || e.k) + (e.why || e.code ? '（' + (e.why || e.code) + '）' : ''));
      L.push('');
    }
    return L.join('\n');
  }

  TF.report = {
    _t: { crc32, zip, mmss, summaryText, assetLine, assetText },
    init(host) {
      const q = host.query;
      if (!q || q.get('report') !== '1' || typeof document === 'undefined') return {};
      const SID = 's' + Date.now().toString(36), T0 = performance.now(), CATS = ['畫面／美術', '提示文字', '操作手感', '機制', '聲音', '其他'];
      const S = { sid: SID, started: Date.now(), span: 0, query: location.search, zones: {}, log: [], marks: [], video: null, tel: null };
      const TD = () => window.TroyDebug || {};
      const txt = id => { const el = host.$(id); return el && !el.hidden && el.offsetParent !== null ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : ''; };
      const zoneLabel = () => [txt('zoneNo'), txt('zoneName')].filter(Boolean).join(' ');

      // ---------- 儲存（IndexedDB；不能用時只留在記憶體） ----------
      let dbp = null, dbOk = true, memVid = [], memImg = {};
      const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const db = () => dbp || (dbp = new Promise((res, rej) => { try { const r = indexedDB.open('troyReport', 1); r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('meta'); d.createObjectStore('img'); d.createObjectStore('vid', { autoIncrement: true }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
      const put = (st, v, k) => db().then(d => req(d.transaction(st, 'readwrite').objectStore(st).put(v, k))).catch(e => { if (dbOk) host.warn('瀏覽器不讓存，紀錄只留在這一頁', e); dbOk = false; throw e; });
      const all = st => db().then(d => req(d.transaction(st).objectStore(st).getAll())).catch(() => []);
      let saveT = 0;
      function save(now) {
        if (!now && performance.now() - saveT < 5000) return; saveT = performance.now();
        S.span = (performance.now() - T0) / 1000;
        try { const T = TD().telemetry; S.tel = T && T.summary ? T.summary() : S.tel; } catch (e) {}
        put('meta', JSON.parse(JSON.stringify(S)), SID).catch(() => {});
      }
      addEventListener('visibilitychange', () => { if (document.hidden) save(true); });
      addEventListener('pagehide', () => save(true));

      // ---------- 自動錄影 ----------
      let mr = null, recT0 = null, vidN = 0, vidBytes = 0, holdAt = null;
      const vt = () => (recT0 == null ? null : ((holdAt == null ? performance.now() : holdAt) - recT0) / 1000);
      // 看素材可能一待半小時：這段不錄（不然影片全是靜止畫面），影片時間軸也一起停，之後的標記仍對得上影片秒數
      function recHold(on) {
        try {
          if (on && holdAt == null && mr && mr.state === 'recording') { mr.pause(); holdAt = performance.now(); }
          else if (!on && holdAt != null) { recT0 += performance.now() - holdAt; holdAt = null; mr.resume(); }
        } catch (e) { host.warn(e); }
      }
      function recStart() {
        if (mr || typeof MediaRecorder !== 'function') return;
        try {
          const cv = host.view().renderer.domElement, tracks = cv.captureStream(24).getVideoTracks();
          const R = TD().rec, ac = TD().actx;
          if (R && ac && typeof ac.createMediaStreamDestination === 'function') {
            const dest = ac.createMediaStreamDestination(), raw = R.rawConnect || AudioNode.prototype.connect;
            for (const n of R.taps || []) { try { if (n.context === ac) raw.call(n, dest); } catch (e) {} }
            const prev = AudioNode.prototype.connect;   // 之後每局重建的聲音也接一條過來（接在主檔的攔截之上）
            AudioNode.prototype.connect = function (dst, ...rest) { const r = prev.call(this, dst, ...rest); try { if (dst instanceof AudioDestinationNode && this.context === ac) raw.call(this, dest); } catch (e) {} return r; };
            tracks.push(...dest.stream.getAudioTracks());
          }
          const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(m => MediaRecorder.isTypeSupported(m)) || '';
          mr = new MediaRecorder(new MediaStream(tracks), { mimeType: mime || undefined, videoBitsPerSecond: 1200000, audioBitsPerSecond: 96000 });
          S.video = 'video/' + SID + (/mp4/.test(mr.mimeType) ? '.mp4' : '.webm'); S.mime = mr.mimeType;
          mr.ondataavailable = e => {
            if (!e.data || !e.data.size) return; vidBytes += e.data.size;
            const rec = { sid: SID, i: vidN++, blob: e.data };
            if (dbOk) put('vid', rec).catch(() => memVid.push(rec)); else if (vidBytes < 3e8) memVid.push(rec);
          };
          mr.start(5000); recT0 = performance.now();
        } catch (e) { host.warn('自動錄影開不了（數值和標記照記）', e); mr = null; S.video = null; }
      }

      // ---------- 自動數值 ----------
      const zoneOf = z => S.zones[z] || (S.zones[z] = { label: '', sec: 0, enters: 0, hunts: 0, caught: 0, fails: 0, takedowns: 0, stuck: 0 });
      function stamp(g) {
        const P = g && g.player;
        return { st: +((performance.now() - T0) / 1000).toFixed(1), vt: vt() == null ? null : +vt().toFixed(1), gt: g && Number.isFinite(g.time) ? +g.time.toFixed(2) : null, zone: g ? g.zone : null, zoneLabel: zoneLabel(), x: P ? +P.x.toFixed(2) : null, z: P ? +P.z.toFixed(2) : null };
      }
      function log(k, g, extra) { const e = Object.assign({ k }, stamp(g), extra || {}); S.log.push(e); if (S.log.length > 3000) S.log.splice(0, 500); if (g && g.zone != null && k in { hunt: 1, caught: 1, fail: 1, takedown: 1, stuck: 1 }) zoneOf(g.zone)[k === 'fail' ? 'fails' : k === 'hunt' ? 'hunts' : k === 'takedown' ? 'takedowns' : k]++; return e; }
      let chipT = 0, lastZone = null, lastPhase = null, lastGame = null, stuckRef = null, stuckOn = false;

      // ---------- 畫面元件 ----------
      const css = document.createElement('style');
      css.textContent = `
.rpChip{position:fixed;top:10px;right:12px;z-index:60;pointer-events:none;font:12px/1.4 system-ui,"Noto Sans TC",sans-serif;color:#e8dcc0;background:rgba(0,0,0,.55);border:1px solid rgba(232,220,192,.35);padding:3px 9px;border-radius:3px;display:none}
body.playing .rpChip{display:block}.rpChip b{color:#d9573a;font-weight:600}
.rpOv{position:fixed;inset:0;z-index:9600;background:rgba(0,0,0,.92);color:#e8dcc0;font:14px/1.5 system-ui,"Noto Sans TC",sans-serif;display:flex;flex-direction:column;gap:8px;padding:12px;box-sizing:border-box}
.rpOv[hidden]{display:none}.rpTop{display:flex;justify-content:space-between;gap:12px;align-items:center}
.rpImgW{position:relative;flex:1;min-height:0;display:flex;justify-content:center;align-items:center}
.rpImgW img{max-width:100%;max-height:100%;border:1px solid rgba(232,220,192,.4);cursor:crosshair}
.rpDot{position:absolute;width:34px;height:34px;margin:-17px 0 0 -17px;border:3px solid #ff3b1f;border-radius:50%;box-shadow:0 0 0 2px #000;pointer-events:none}
.rpRow{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.rpOv button{font:inherit;color:#e8dcc0;background:#000;border:1px solid rgba(232,220,192,.5);padding:5px 12px;border-radius:3px;cursor:pointer}
.rpOv button.on,.rpOv button.pri{background:#e8dcc0;color:#000}
.rpOv input,.rpOv textarea{font:inherit;color:#e8dcc0;background:#000;border:1px solid rgba(232,220,192,.5);padding:5px 8px;border-radius:3px}
.rpOv input{flex:1;min-width:200px}.rpDim{color:rgba(232,220,192,.65);font-size:12px}
.rpScroll{flex:1;min-height:0;overflow:auto;border-top:1px solid rgba(232,220,192,.25);padding-top:8px}
.rpOv table{border-collapse:collapse;font-size:13px}.rpOv td,.rpOv th{border-bottom:1px solid rgba(232,220,192,.18);padding:3px 10px 3px 0;text-align:left}
.rpMark{display:flex;gap:10px;margin:6px 0}.rpMark img{width:160px;border:1px solid rgba(232,220,192,.3)}
.rpOv textarea{width:100%;height:140px;box-sizing:border-box;font-size:12px}`;
      document.head.appendChild(css);
      const chip = document.createElement('div'); chip.className = 'rpChip'; document.body.appendChild(chip);
      const ov = document.createElement('div'); ov.className = 'rpOv'; ov.hidden = true; document.body.appendChild(ov);
      ov.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') closeOv(); else if (e.key === 'Enter' && mark && e.target.tagName !== 'TEXTAREA') saveMark(); });
      ov.addEventListener('keyup', e => e.stopPropagation());
      const el = (tag, cls, text) => { const d = document.createElement(tag); if (cls) d.className = cls; if (text != null) d.textContent = text; return d; };
      const btn = (text, fn, cls) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
      let onClose = null;
      function closeOv() { ov.hidden = true; ov.textContent = ''; mark = null; const f = onClose; onClose = null; if (f) f(); }

      // ---------- 標問題 ----------
      let mark = null;
      function grab() {   // 在遊戲算完這一幀之後讀畫面（同一幀的 rAF，還沒送去顯示）
        try {
          const cv = host.view().renderer.domElement, w = Math.min(960, cv.width), h = Math.round(cv.height * w / cv.width);
          const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(cv, 0, 0, w, h);
          return c;
        } catch (e) { return null; }
      }
      function startMark() {
        const g = host.game(); if (!g || mark || !ov.hidden) return;
        const ph = host.$('pause');
        if (ph && ph.hidden && g.phase === 'play') { for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyP', key: 'p', bubbles: true })); }   // 先照常暫停（音訊時鐘一起停）
        const info = Object.assign(stamp(g), {
          hunted: !!g.hunted, hint: txt('hint') || txt('msgs'),
          beat: g.cycle ? '節拍循環第 ' + ((g.cycle.index | 0) + 1) + ' 圈（' + Math.round((+g.cycle.p || 0) * 100) + '%）' + (g.cycle.blind ? '，低鼓暗拍' : '') : '',
          phase: g.phase,
        });
        requestAnimationFrame(() => openMark(info, grab()));
      }
      function openMark(info, canvas) {
        mark = { id: SID + '-' + (S.marks.length + 1), info, canvas, pt: null, cat: '', note: '' };
        ov.textContent = ''; ov.hidden = false;
        const top = el('div', 'rpTop'); top.append(el('div', null, '點畫面上有問題的地方（可換位置，也可以不點）'), el('div', 'rpDim', '自動附上：' + [info.zoneLabel, '遊戲 ' + mmss(info.gt), info.vt != null ? '影片 ' + mmss(info.vt) : '', info.hunted ? '被追中' : '', info.beat].filter(Boolean).join('｜')));
        const wrap = el('div', 'rpImgW'), dot = el('i', 'rpDot'); dot.hidden = true;
        if (canvas) {
          const img = el('img'); img.src = canvas.toDataURL('image/jpeg', .8); img.alt = '這一格的畫面';
          img.onclick = e => { const r = img.getBoundingClientRect(); mark.pt = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; dot.hidden = false; dot.style.left = (e.clientX - wrap.getBoundingClientRect().left) + 'px'; dot.style.top = (e.clientY - wrap.getBoundingClientRect().top) + 'px'; };
          wrap.append(img, dot);
        } else wrap.append(el('div', 'rpDim', '（這個瀏覽器讀不到畫面，照樣可以記類別和備註）'));
        const cats = el('div', 'rpRow');
        for (const c of CATS) { const b = btn(c, () => { mark.cat = c; [...cats.children].forEach(x => x.classList.toggle('on', x === b)); }); cats.append(b); }
        const inp = el('input'); inp.placeholder = '一句話說哪裡怪（可以不寫）'; inp.oninput = () => { mark.note = inp.value; };
        const row = el('div', 'rpRow'); row.append(inp, btn('存下（Enter）', saveMark, 'pri'), btn('取消（Esc）', closeOv));
        ov.append(top, wrap, cats, row); setTimeout(() => inp.focus(), 0);
      }
      function saveMark() {
        if (!mark) return; const m = mark, i = m.info;
        const rec = Object.assign({ id: m.id, cat: m.cat || '未分類', note: m.note.trim(), pt: m.pt ? m.pt.map(v => +v.toFixed(3)) : null, img: m.canvas ? 'marks/' + m.id + '.jpg' : null }, i);
        if (m.canvas) {   // 截圖上直接畫紅圈，單看圖也知道指哪裡
          const x = m.canvas.getContext('2d');
          if (m.pt) { const px = m.pt[0] * m.canvas.width, py = m.pt[1] * m.canvas.height; x.lineWidth = 5; x.strokeStyle = '#000'; x.beginPath(); x.arc(px, py, 22, 0, 7); x.stroke(); x.lineWidth = 3; x.strokeStyle = '#ff3b1f'; x.stroke(); }
          x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect(0, 0, m.canvas.width, 22); x.fillStyle = '#e8dcc0'; x.font = '14px sans-serif'; x.fillText('#' + (S.marks.filter(k => !k.asset).length + 1) + ' [' + rec.cat + '] ' + whereOf(rec) + ' ' + rec.note, 6, 16);
          const url = m.canvas.toDataURL('image/jpeg', .75); memImg[m.id] = url; put('img', url, m.id).catch(() => {});
        }
        S.marks.push(rec); log('mark', host.game(), { id: rec.id, cat: rec.cat }); save(true); closeOv();
      }
      // 給 feat-review.js（暫停時試看試聽素材）：借同一個蓋版面板、同一份紀錄
      TF.report.api = {
        busy: () => !ov.hidden,
        open(nodes, done) { ov.textContent = ''; ov.hidden = false; ov.append(...nodes); recHold(true); onClose = () => { recHold(false); done(); }; },
        close: closeOv,
        marks: () => S.marks,
        addMark(m) { S.marks.push(Object.assign({ id: SID + '-' + (S.marks.length + 1), img: null }, stamp(host.game()), m)); save(true); },
        assetLine, assetText: () => assetText(S.marks),
        copy: copyText,
      };
      function copyText(text) {
        const old = () => { const t = el('textarea'); t.value = text; ov.append(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} t.remove(); return ok; };
        return navigator.clipboard ? navigator.clipboard.writeText(text).then(() => true, old) : Promise.resolve(old());
      }

      // ---------- 紀錄面板與匯出 ----------
      async function gather() {
        save(true);
        const metas = (await all('meta')).filter(x => x && x.sid !== SID); metas.push(JSON.parse(JSON.stringify(S)));
        metas.sort((a, b) => a.started - b.started);
        return metas;
      }
      async function exportZip(note) {
        note.textContent = '打包中…（影片大時要等一下）';
        try {
          if (mr && mr.state === 'recording') { mr.requestData(); await new Promise(r => setTimeout(r, 400)); }
          const sessions = await gather(), imgs = await all('img'), vids = (await all('vid')).concat(memVid), files = [];
          files.push({ name: '試玩回報.txt', data: summaryText(sessions) });
          let telRun = null; try { const T = TD().telemetry; telRun = T && T.current ? T.current() : null; } catch (e) {}
          files.push({ name: 'report.json', data: JSON.stringify({ schema: 'troy-report/1', exported: new Date().toISOString(), sessions, telemetryRun: telRun }, null, 1) });
          const imgMap = Object.assign({}, memImg); await db().then(d => req(d.transaction('img').objectStore('img').getAllKeys())).then(keys => keys.forEach((k, i) => { imgMap[k] = imgMap[k] || imgs[i]; })).catch(() => {});
          for (const s of sessions) for (const m of s.marks || []) { const u = imgMap[m.id]; if (u) files.push({ name: m.img, data: Uint8Array.from(atob(u.split(',')[1]), c => c.charCodeAt(0)) }); }
          for (const s of sessions) {
            const parts = vids.filter(v => v.sid === s.sid).sort((a, b) => a.i - b.i).map(v => v.blob);
            if (parts.length && s.video) files.push({ name: s.video, data: new Uint8Array(await new Blob(parts).arrayBuffer()) });
          }
          const blob = new Blob(zip(files), { type: 'application/zip' }), a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = 'troy-report-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '') + '.zip';
          document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
          note.textContent = '已下載 ' + a.download + '（' + (blob.size / 1e6).toFixed(1) + ' MB，' + files.length + ' 個檔）。沒看到下載的話，用「複製文字摘要」。';
        } catch (e) { note.textContent = '打包失敗：' + (e && e.message) + '。可以先用「複製文字摘要」。'; host.warn(e); }
      }
      async function openPanel() {
        if (!ov.hidden) return; ov.textContent = ''; ov.hidden = false;
        const sessions = await gather(), text = summaryText(sessions);
        const top = el('div', 'rpTop'); top.append(el('b', null, '試玩紀錄與匯出'), btn('關閉（Esc）', closeOv));
        const st = el('div', 'rpDim', '這一頁紀錄了 ' + dur(S.span) + '；' + (mr ? '自動錄影中（' + mmss(vt()) + '，約 ' + (vidBytes / 1e6).toFixed(0) + ' MB）' : '沒有錄影（瀏覽器不支援或還沒進遊戲）') + '；' + (dbOk ? '存在這個瀏覽器，關掉頁面不會丟' : '這個瀏覽器不讓存，關掉頁面前先匯出') + (sessions.length > 1 ? '；連之前沒清掉的共 ' + sessions.length + ' 次' : ''));
        const note = el('div', 'rpDim');
        const ta = el('textarea'); ta.readOnly = true; ta.value = text;
        const row = el('div', 'rpRow'); row.append(
          btn('下載整包（zip：摘要、數值、截圖、影片）', () => exportZip(note), 'pri'),
          btn('複製文字摘要', () => { ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => { note.textContent = '已複製，貼回聊天就好。'; }, () => { if (!ok) note.textContent = '瀏覽器不讓複製，請在下面的框裡全選後手動複製。'; }); if (ok) note.textContent = '已複製，貼回聊天就好。'; }),
          btn('清除全部紀錄', async () => {
            if (!confirm('清掉這個瀏覽器裡所有試玩紀錄、標記和影片？（建議先下載整包）')) return;
            await db().then(d => Promise.all(['meta', 'img', 'vid'].map(s => req(d.transaction(s, 'readwrite').objectStore(s).clear())))).catch(() => {});
            memVid = []; memImg = {}; S.marks = []; S.log = []; S.zones = {}; closeOv();
          }));
        const sc = el('div', 'rpScroll'), tb = el('table'), hd = el('tr');
        ['區', '花多久', '被發現', '被抓', '失敗', '暗殺', '卡住'].forEach(h => hd.append(el('th', null, h))); tb.append(hd);
        for (const k of Object.keys(S.zones).sort((a, b) => a - b)) { const Z = S.zones[k], tr = el('tr'); [Z.label || '第 ' + k + ' 區', dur(Z.sec), Z.hunts, Z.caught, Z.fails, Z.takedowns, Z.stuck].forEach(v => tr.append(el('td', null, String(v)))); tb.append(tr); }
        sc.append(el('div', 'rpDim', '這一次的各區數字'), tb, el('div', 'rpDim', '這一次的問題標記（' + S.marks.filter(m => !m.asset).length + '）'));
        S.marks.filter(m => !m.asset).forEach((m, i) => { const d = el('div', 'rpMark'); if (memImg[m.id]) { const im = el('img'); im.src = memImg[m.id]; d.append(im); } d.append(el('div', null, (i + 1) + '. [' + m.cat + '] ' + whereOf(m) + '：' + (m.note || '（沒寫備註）'))); sc.append(d); });
        if (assetText(S.marks)) { const d = el('div', null, assetText(S.marks)); d.style.whiteSpace = 'pre-line'; sc.append(d); }
        sc.append(el('div', 'rpDim', '文字摘要（貼回聊天用）'), ta);
        ov.append(top, st, row, note, sc);
      }

      // 暫停畫面加兩顆按鈕
      const pb = host.$('pause') && host.$('pause').querySelector('.btns');
      if (pb) { const r = el('div', 'two'); r.append(btn('標出這一刻的問題（B）', startMark), btn('試玩紀錄與匯出', openPanel)); pb.insertBefore(r, pb.querySelector('.btnIntro')); }
      window.addEventListener('keydown', e => {
        if (e.code !== 'KeyB' || e.repeat || !ov.hidden || q.get('lab') === 'backstab') return;
        const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
        const g = host.game(); if (!g || (g.phase !== 'play' && g.phase !== 'intro' && g.phase !== 'fail')) return;
        e.preventDefault(); e.stopImmediatePropagation(); startMark();
      }, true);

      return {
        start(g) { if (g && lastGame && g !== lastGame) log('retry', g); lastGame = g; lastZone = null; lastPhase = null; },
        event(e) {
          const g = host.game(); if (!e || e.type !== 'sfx' || !g) return;
          if (e.a === 'hunt') log('hunt', g); else if (e.a === 'caught') log('caught', g); else if (e.a === 'takedown') log('takedown', g);
        },
        frame(f) {
          const g = host.game(); if (!g) return;
          const playing = !!(f && f.playing) && g.phase === 'play';
          if (playing && !mr && recT0 == null) { recT0 = -1; recStart(); if (!mr) recT0 = null; }
          if (g.zone !== lastZone && g.zone != null) { const Z = zoneOf(g.zone); Z.enters++; log('zone', g, { first: Z.enters === 1 }); lastZone = g.zone; }
          if (g.zone != null) { const Z = zoneOf(g.zone); if (!Z.label) Z.label = zoneLabel(); if (playing) Z.sec += Math.min(.1, (f.dt > 1 ? f.dt / 1000 : f.dt) || 0); }
          if (g.phase !== lastPhase) { if (g.phase === 'fail') log('fail', g, { code: g.failCode || null, why: g.failReason || null }); if (g.phase === 'win') log('win', g); lastPhase = g.phase; }
          const P = g.player;
          if (playing && P) {
            const now = performance.now();
            if (!stuckRef || Math.hypot(P.x - stuckRef.x, P.z - stuckRef.z) > (stuckOn ? 4 : 2) || g.hunted) { stuckRef = { x: P.x, z: P.z, t: now }; stuckOn = false; }
            else if (!stuckOn && now - stuckRef.t > 25000 && !P.inBelly) { stuckOn = true; log('stuck', g); }
          }
          if (performance.now() - chipT > 250) { chipT = performance.now(); chip.textContent = ''; chip.append(el('b', null, mr ? '● 錄 ' + mmss(vt()) : '○ 試玩紀錄'), document.createTextNode('　標記 ' + S.marks.length + '　按 B 標問題')); }
          save(false);
        },
      };
    },
  };
  if (typeof module === 'object' && module.exports) module.exports = TF.report;
})();
