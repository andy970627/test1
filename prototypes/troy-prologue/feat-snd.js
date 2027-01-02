// 新功能檔：1月2日的新聲音（真樂器和擬音的音檔＋三種狀態的音樂）。規格 docs/design/2027-01-02-新聲音素材與接法.md，素材 media/snd-0102/。
//   這裡只管「載入、開關、畫面小字」；什麼時候響、怎麼接在 audio.js（RissetAudio.samples，沒開就照舊現場合成）。
//   預設全開。?snd=old＝全部照舊；?snd=drum,lyre＝只開列出來的；單項關掉：?lead=0 鋪陳三下、?streak=0 連續踩準獎勵、?music=0 音樂、?foley=0 腳步和衛兵、?gong=0 餘韻、?storysnd=0 劇情字卡。
//   ?perc=1＝音樂多一層小打擊（預設不開，怕和主鼓搶）。遊戲中按 G 整包切換新舊。
//   交件、班展那幾包（?pack=expo、final、safe、low、all）預設不開，網址明寫 ?snd= 才開。
//   某一項的音檔有一個載不到，那一項就整項留在合成聲，其他照開。
(function () {
  'use strict';
  const DIR = 'media/snd-0102/';
  // 項目 → 用到清單裡哪幾組。順序就是載入順序：字卡最先（開場第一張就要用），接著判定要聽的，音樂最大、最後到
  const ITEMS = {
    story: ['story-cart', 'story-cheer', 'story-feast', 'story-outro'],
    drum: ['steady-normal', 'steady-accent', 'steady-strong'], pre: ['pre'], knock: ['knock-wood', 'knock-cajon'],
    big: ['big'], lead: ['lead-1', 'lead-2', 'lead-3'], lyre: ['lyre'], step: ['step'], guard: ['step', 'armor', 'leather'],
    streak: ['lyre', 'streak-end', 'miss'], gong: ['big-gong'], win: ['win'], music: [], perc: [],
  };
  const OLD_PACKS = ['expo', 'final', 'safe', 'low', 'all'];
  /** 網址參數 → 要開哪幾項（Set） */
  function wanted(q) {
    const v = q.get('snd'), only = v && !['old', '0', '1', 'new', 'on'].includes(v) ? new Set(v.split(',').map(s => s.trim())) : null;
    if (v === 'old' || v === '0' || (v === null && OLD_PACKS.includes(q.get('pack')))) return new Set();
    const off = k => q.get(k) === '0', out = new Set();
    for (const k of Object.keys(ITEMS)) {
      if (k === 'perc') { if (q.get('perc') === '1') out.add(k); continue; }
      if (only && !only.has(k) && !(only.has('foley') && (k === 'step' || k === 'guard'))) continue;
      if (off(k === 'story' ? 'storysnd' : k) || (off('foley') && (k === 'step' || k === 'guard'))) continue;
      out.add(k);
    }
    return out;
  }
  /** 照清單載入。get(路徑) → 解好的聲音；每載完一項就填進 smp 並開啟。回 { ok, bad } */
  async function load(smp, man, want, get, enabled) {
    const cache = {}, ok = [], bad = [], one = f => cache[f] || (cache[f] = get(f));
    for (const k of Object.keys(ITEMS)) {
      if (!want.has(k)) continue;
      try {
        if (k === 'music' || k === 'perc') {
          const part = k === 'music' ? 'mel' : 'perc', names = Object.keys(man.music), bufs = await Promise.all(names.map(n => one(man.music[n][part].file)));
          names.forEach((n, i) => { smp.music[n] = Object.assign(smp.music[n] || {}, { [part]: bufs[i] }, part === 'mel' ? { gain: man.music[n].mel.gain } : {}); });
        } else {
          const got = await Promise.all(ITEMS[k].map(n => Promise.all(man.groups[n].files.map(f => one(f.file)))));
          ITEMS[k].forEach((n, i) => { if (!smp.groups[n]) smp.groups[n] = Object.assign({}, man.groups[n], { bufs: got[i] }); });
        }
        ok.push(k); smp.on[k] = enabled();
      } catch (e) { bad.push(k + '（' + (e && e.message || e) + '）'); }
    }
    return { ok, bad };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { ITEMS, DIR, wanted, load }; return; }

  const TF = window.TroyFeatures = window.TroyFeatures || {};
  TF.snd = {
    state: null,
    init(host) {
      const A = window.RissetAudio, smp = A && A.samples, want = wanted(host.query);
      if (!smp || !want.size || host.query.get('mute') === '1') return {};
      const S = TF.snd.state = { on: true, ok: [], bad: [], done: false };
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext, dec = OAC ? new OAC(2, 1, 48000) : null;
      const get = async f => {
        const r = await fetch(DIR + f); if (!r.ok) throw new Error(f + ' ' + r.status);
        const ab = await r.arrayBuffer();
        return new Promise((res, rej) => { const p = dec.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
      };
      (async () => {
        try {
          const r = await fetch(DIR + 'manifest.json'); if (!r.ok || !dec) throw new Error('manifest ' + r.status);
          Object.assign(S, await load(smp, await r.json(), want, get, () => S.on));
        } catch (e) { S.bad.push('manifest'); }
        S.done = true; if (S.bad.length) host.warn('這幾項沒載到，照舊用合成聲：', S.bad.join('、'));
      })();

      const el = document.createElement('div'); el.hidden = true;
      el.style.cssText = 'position:absolute;right:16px;bottom:62px;padding:6px 12px;border-radius:4px;background:rgba(12,6,4,.78);color:#e6dcc4;font:700 16px/1.5 var(--text)';
      host.layer.appendChild(el);
      let until = 0, shown = false;
      const show = now => { el.textContent = '聲音：' + (!S.on ? '舊版' : S.done && !S.ok.length ? '載不到，用舊版' : '新版') + '　（G 換新舊）'; until = now + 6000; };
      const q = host.query, gTaken = q.get('shortdrum') === '1' || (q.get('drum') || '') !== '';
      if (!gTaken) window.addEventListener('keydown', e => {
        const t = e.target;
        if (e.code !== 'KeyG' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        S.on = !S.on; for (const k of Object.keys(smp.on)) smp.on[k] = S.on;
        show(performance.now());
      }, true);
      return {
        frame({ playing, nowMs }) {
          if (playing && !shown) { shown = true; show(nowMs); }
          const h = !playing || nowMs > until; if (el.hidden !== h) el.hidden = h;
        },
        menu() { el.hidden = true; },
      };
    },
  };
})();
