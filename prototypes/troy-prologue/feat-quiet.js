// 新功能檔：該安靜的時候安靜（12/27 使用者：「被抓到的暂停画面就不用有声音了……切到其他页面，等等就静音自动静音」）。約定：docs/process/architecture.md 第 6 節。只在 ?quiet=1 開（班展版 ?pack=expo 會補上）。
//   (1) 被抓後停住的畫面：被抓那一聲響完就全靜；按重來、從頭開始、回大廳就恢復。
//   (2) 切到別的分頁、視窗或 App：靜音；回來就恢復。遊玩中切走本來就會暫停，這裡補上字卡、鏡頭動畫、校準、過關這些原本照響的畫面。
//   做法：喇叭前面加一道總開關，只轉音量，不停音訊時鐘，所以拍點、校準和規則的時間不變。
//   手把：視窗沒有焦點（例如跳出系統通知）但頁面還看得到、手把還在按，就當作還在玩，不靜音。
(function () {
  'use strict';
  const CUE_S = .9, FADE_S = .7;       // 被抓那一聲留多久、之後幾秒收到全靜
  const PAD_GRACE_MS = 400;            // 離開視窗後過這麼久還在動手把，才算還在玩
  /** 切走了嗎。s = { hidden, focus, lostAt（失去焦點的時間，毫秒）, padAt（最後一次動手把的時間） } */
  const away = s => !!s.hidden || (!s.focus && !(s.padAt > s.lostAt + PAD_GRACE_MS));
  /** 被抓後第 sec 秒的音量（0～1） */
  const failLevel = sec => Math.max(0, Math.min(1, 1 - (sec - CUE_S) / FADE_S));
  if (typeof module !== 'undefined' && module.exports) { module.exports = { away, failLevel, CUE_S, FADE_S, PAD_GRACE_MS }; return; }

  const TF = window.TroyFeatures = window.TroyFeatures || {};
  TF.quiet = {
    away, failLevel, api: null,
    init(host) {
      if (host.query.get('quiet') !== '1' || !window.AudioNode) return {};
      const gates = new Set(), connect0 = AudioNode.prototype.connect;
      let level = 1, lostAt = null, failAt = null;
      // 接到喇叭的線一律先經過總開關；connect0 是主檔攔過的那一個，錄影照樣收得到
      AudioNode.prototype.connect = function (dst, ...rest) {
        if (!(dst instanceof AudioDestinationNode) || (window.OfflineAudioContext && dst.context instanceof OfflineAudioContext)) return connect0.call(this, dst, ...rest);
        const ctx = dst.context;
        if (!ctx.__quietGate) { const g = ctx.__quietGate = ctx.createGain(); g.gain.value = level; connect0.call(g, dst); gates.add(g); }
        connect0.call(this, ctx.__quietGate, ...rest); return dst;
      };
      function update() {
        const now = performance.now(), g = host.game(), focus = document.hasFocus();
        lostAt = focus && !document.hidden ? null : lostAt == null ? now : lostAt;
        failAt = g && g.phase === 'fail' ? (failAt == null ? now : failAt) : null;
        const out = away({ hidden: document.hidden, focus, lostAt, padAt: TF.pad ? TF.pad.activeAt : -1e9 });
        const v = out ? 0 : failAt == null ? 1 : failLevel((now - failAt) / 1000);
        if (v === level) return;
        level = v;
        for (const q of gates) { const p = q.gain, t = q.context.currentTime; p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(v, t + .04); }   // 0.04 秒轉到位，不會有爆音
      }
      for (const t of ['blur', 'focus', 'pageshow', 'pagehide']) window.addEventListener(t, () => update());
      document.addEventListener('visibilitychange', update);
      setInterval(update, 100);        // 切到背景時畫面不更新，靠這個和上面的事件
      TF.quiet.api = { get level() { return level; } };
      return { start: update, frame: update, menu: update };
    },
  };
})();
