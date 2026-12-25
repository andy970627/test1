/* 大廳復仇「踩拍射手」：聲音模組（瀏覽器全域 HallArcherAudio；Node 可 require，測試注入假的 AudioContext）
 * 規格：docs/design/2026-12-25-hall-archer.md 第 5.2 節。
 *
 * - 全部用 Web Audio 程式合成。每種聲音是一個「聲部」（VOICES），setSample(name, AudioBuffer) 之後改播外部音檔，起點對齊同一個時刻。
 * - 判定時鐘不在這裡：鼓只照 Rules.beatTime(game, k) 排，不自己算間隔，也不回頭影響規則。
 * - 座標沿用舊版 vengeance：面向 −z，+x 是右手邊。
 * - 訊號路徑：聲部 → 左右聲道 → 場次匯流排（stop 時整條淡出）→ DynamicsCompressor → 總音量 → 喇叭。
 *   壓縮器有約 6 毫秒的固定延遲，所有聲音一起晚，不影響彼此對齊；和裝置延遲一樣由開場校準吸收。
 * - 合成小工具 env／tone／noise 從 prototypes/vengeance/audio.js 複製後精簡。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HallArcherAudio = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var C = Object.freeze({
    TICK_MS: 50,            // 排程計時器間隔（毫秒）
    LOOKAHEAD: 0.25,        // 提前排多久的拍（秒）
    LATE_MAX: 0.05,         // 計時器卡住時，晚這麼多以內的拍立刻補敲；更晚的跳過，不擠成一串
    MASTER: 0.5,            // 總音量：離線渲染量過，所有聲部同一刻疊在一起峰值仍低於 −3 dBFS
    COMP_THRESHOLD: -12, COMP_KNEE: 8, COMP_RATIO: 4, COMP_ATTACK: 0.003, COMP_RELEASE: 0.15,
    FADE_OUT: 0.15,         // stop 的淡出（秒）
    CALIB_LEAD: 0.6,        // 校準第一下離現在多久（秒）
    PAN_X: 3, PAN_MAX: 0.9, // 出手者左右偏 PAN_X 公尺就幾乎全在那一側
    BOW_BASE_HZ: 196,       // 連珠第 1 箭的音高（G3）
    BOW_STEPS: Object.freeze([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24])   // 五聲音階（半音數）；超過最後一格就停在最高音
  });
  var NAMES = ['beat', 'accent', 'bow_cover', 'bow_on', 'bow_off', 'warn', 'impact', 'parry', 'hurt', 'hit', 'down', 'board', 'win', 'fall'];

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function panOf(from) { return from && isFinite(from.x) ? clamp(from.x / C.PAN_X, -C.PAN_MAX, C.PAN_MAX) : 0; }
  // 連珠數 → 相對第 1 箭的音高倍數
  function streakRatio(streak) {
    var i = clamp(Math.floor(+streak || 1) - 1, 0, C.BOW_STEPS.length - 1);
    return Math.pow(2, C.BOW_STEPS[i] / 12);
  }

  function create(opts) {
    opts = opts || {};
    var ctx = opts.ctx;
    if (!ctx) {
      var g = typeof globalThis !== 'undefined' ? globalThis : self, AC = g.AudioContext || g.webkitAudioContext;
      if (!AC) throw new Error('這個環境沒有 Web Audio（AudioContext）');
      ctx = new AC({ latencyHint: 'interactive' });
    }
    var muted = !!opts.mute, samples = {}, bus = null, live = [], timer = null;
    var game = null, Rules = null, nextK = 0, ended = false;

    // ---------- 輸出 ----------
    var master = ctx.createGain(); master.gain.value = muted ? 0 : C.MASTER; master.connect(ctx.destination);
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = C.COMP_THRESHOLD; comp.knee.value = C.COMP_KNEE; comp.ratio.value = C.COMP_RATIO;
    comp.attack.value = C.COMP_ATTACK; comp.release.value = C.COMP_RELEASE;
    comp.connect(master);
    function ensureBus() {
      if (!bus) { bus = ctx.createGain(); bus.gain.value = 1; bus.connect(comp); }
      return bus;
    }

    var noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate), ctx.sampleRate);
    (function () { var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; })();

    // ---------- 合成小工具 ----------
    function run(src, t, end, offset) {     // 記下還沒播完的聲源，stop 時才能取消
      var now = ctx.currentTime;
      live = live.filter(function (l) { return l.end > now; });
      if (offset != null) src.start(t, offset); else src.start(t);
      src.stop(end); live.push({ src: src, end: end });
    }
    function env(param, t, peak, att, dec) {
      param.setValueAtTime(0.0001, t);
      param.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + att);
      param.exponentialRampToValueAtTime(0.0001, t + att + dec);
    }
    // 音高 f1 → f2（glide 秒滑過去）；lp 給了就再過一層低通
    function tone(dest, t, type, f1, f2, glide, peak, att, dec, lp) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f1, t);
      if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, t + glide);
      env(g.gain, t, peak, att, dec);
      if (lp) {
        var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.7;
        o.connect(f); f.connect(g);
      } else o.connect(g);
      g.connect(dest); run(o, t, t + att + dec + 0.03);
    }
    function noise(dest, t, ftype, f1, f2, q, peak, att, dec) {
      var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noiseBuf; s.loop = true;
      f.type = ftype; f.frequency.setValueAtTime(f1, t); f.Q.value = q;
      if (f2 !== f1) f.frequency.exponentialRampToValueAtTime(f2, t + att + dec);
      env(g.gain, t, peak, att, dec);
      s.connect(f); f.connect(g); g.connect(dest);
      run(s, t, t + att + dec + 0.03, Math.random() * 0.9);
    }

    // ---------- 聲部：(dest, t, data) ----------
    var VOICES = {
      beat: function (d, t) {                    // 敲盾沿：短、中頻
        tone(d, t, 'triangle', 420, 330, 0.05, 0.28, 0.002, 0.09);
        noise(d, t, 'bandpass', 950, 950, 1.2, 0.3, 0.001, 0.045);
      },
      accent: function (d, t) {                  // 重擊：大鼓＋低頻；150 Hz 那層讓筆電喇叭也聽得到
        tone(d, t, 'sine', 98, 46, 0.3, 0.5, 0.004, 0.6);
        tone(d, t, 'sine', 190, 120, 0.12, 0.22, 0.003, 0.24);
        noise(d, t, 'lowpass', 420, 420, 0.7, 0.22, 0.002, 0.08);
      },
      bow_cover: function (d, t) {               // 掩護箭：幾乎被鼓蓋住
        tone(d, t, 'triangle', 165, 147, 0.06, 0.05, 0.002, 0.12, 600);
      },
      bow_on: function (d, t, e) {               // 踩拍箭：短、悶，音高隨連珠升高
        var f = C.BOW_BASE_HZ * e.rate;
        tone(d, t, 'triangle', f, f, 0, 0.26, 0.002, 0.16, Math.min(f * 3, 1600));
        noise(d, t, 'lowpass', 500, 500, 0.7, 0.1, 0.001, 0.03);
      },
      bow_off: function (d, t) {                 // 亂射：又亮又響，尾巴抖，但低通在 3200 Hz 以下
        tone(d, t, 'sawtooth', 330, 294, 0.2, 0.2, 0.002, 0.3, 3200);
        tone(d, t, 'sawtooth', 338, 299, 0.2, 0.12, 0.002, 0.26, 3200);
        noise(d, t, 'bandpass', 2000, 1200, 0.9, 0.17, 0.001, 0.09);
      },
      warn: function (d, t, e) {                 // 預備：往上滑的刮擦＋短音；近身出手低一點
        var f = e.kind === 'strike' ? 390 : 587;
        noise(d, t, 'bandpass', f * 2, f * 3.4, 2, 0.26, 0.03, 0.12);
        tone(d, t, 'triangle', f, f * 1.2, 0.1, 0.16, 0.008, 0.15);
      },
      impact: function (d, t) {                  // 飛到：一下短促的破風收尾＋木頭聲（不表示受傷）
        noise(d, t, 'bandpass', 1300, 500, 1, 0.26, 0.002, 0.09);
        tone(d, t, 'triangle', 260, 170, 0.07, 0.2, 0.002, 0.11);
      },
      parry: function (d, t) {                   // 撥開：清脆金屬，最高泛音約 2.8 kHz
        var parts = [1, 1.48, 1.93, 2.55], amp = [0.14, 0.09, 0.06, 0.035];
        for (var i = 0; i < parts.length; i++) tone(d, t, 'sine', 1100 * parts[i], 1100 * parts[i], 0, amp[i], 0.002, 0.36 - i * 0.07);
        noise(d, t, 'bandpass', 2400, 2400, 1, 0.1, 0.001, 0.02);
      },
      hurt: function (d, t) {                    // 受傷：悶響
        tone(d, t, 'sine', 130, 62, 0.16, 0.36, 0.004, 0.3);
        noise(d, t, 'lowpass', 320, 200, 0.7, 0.32, 0.003, 0.14);
      },
      hit: function (d, t) {                     // 箭中人：短而小的一聲
        tone(d, t, 'sine', 240, 150, 0.05, 0.16, 0.002, 0.08);
        noise(d, t, 'lowpass', 900, 500, 0.7, 0.16, 0.001, 0.05);
      },
      down: function (d, t, e) {                 // 倒地：悶響，頭目重一點
        var v = e.leader ? 1.4 : 1;
        tone(d, t + 0.08, 'sine', 105, 58, 0.15, 0.2 * v, 0.005, 0.28);
        noise(d, t + 0.08, 'lowpass', 380, 200, 0.7, 0.2 * v, 0.004, 0.16);
      },
      board: function (d, t) {                   // 箭釘在桌板：木頭「篤」
        tone(d, t, 'triangle', 310, 235, 0.04, 0.24, 0.001, 0.1);
        tone(d, t, 'sine', 690, 640, 0.03, 0.08, 0.001, 0.05);
        noise(d, t, 'bandpass', 800, 800, 1.5, 0.16, 0.001, 0.03);
      },
      win: function (d, t) {                     // 贏：往上三個音
        [220, 330, 440].forEach(function (f, i) { tone(d, t + i * 0.18, 'triangle', f, f, 0, 0.18, 0.015, i === 2 ? 1.1 : 0.4, 1500); });
      },
      fall: function (d, t) {                    // 倒下：往下兩個低音
        [165, 110].forEach(function (f, i) { tone(d, t + i * 0.28, 'triangle', f, f * 0.94, 0.4, 0.24, 0.01, 0.6, 700); });
      }
    };

    // 播一個聲部；e = {pan, rate, kind, leader}
    function play(name, t, e) {
      e = e || {};
      var dest = ensureBus(), at = Math.max(t, ctx.currentTime);
      if (e.pan != null && ctx.createStereoPanner) {
        var p = ctx.createStereoPanner(); p.pan.value = e.pan; p.connect(dest); dest = p;
      }
      if (samples[name]) {
        var s = ctx.createBufferSource(), rate = e.rate || 1;
        s.buffer = samples[name]; s.playbackRate.value = rate; s.connect(dest);
        run(s, at, at + samples[name].duration / rate + 0.05);
      } else VOICES[name](dest, at, e);
    }

    // ---------- 鼓的排程 ----------
    function tick() {
      if (!game) return;
      if (ended || game.over) return;            // 分出勝負後不再敲新的拍
      var now = ctx.currentTime, bars = (game.T && game.T.BAR_BEATS) || 8;
      for (;;) {
        var t = Rules.beatTime(game, nextK);
        if (!(t <= now + C.LOOKAHEAD)) break;    // 寫成否定式：beatTime 給 NaN 時也會停
        if (t >= now - C.LATE_MAX) play(nextK % bars === 0 ? 'accent' : 'beat', t);
        nextK++;
      }
    }
    function endSession() {
      if (timer != null) { clearInterval(timer); timer = null; }
      game = null; Rules = null;
      if (!bus) return;
      var now = ctx.currentTime, end = now + C.FADE_OUT;
      bus.gain.setValueAtTime(1, now); bus.gain.linearRampToValueAtTime(0, end);
      live.forEach(function (l) { if (l.end > end) { try { l.src.stop(end); } catch (err) { /* 已經播完 */ } } });
      live = []; bus = null;                     // 下一場用新的匯流排，舊的聲音不會漏過去
    }
    function resume() {
      if (ctx.state === 'suspended' && ctx.resume) { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); }
    }

    function onEvents(events) {
      var now = ctx.currentTime;
      (events || []).forEach(function (e) {
        switch (e.type) {
          case 'shot':
            if (e.kind === 'cover') play('bow_cover', now);
            else if (e.kind === 'on') play('bow_on', now, { rate: streakRatio(e.streak) });
            else play('bow_off', now);
            break;
          case 'attack_warn':
            play('warn', now, { pan: panOf(e.from), kind: e.kind });
            if (isFinite(e.impactAt)) play('impact', e.impactAt, { pan: panOf(e.from) });
            break;
          case 'parry_ok': play('parry', now); break;
          case 'hurt': play('hurt', now); break;
          case 'hit': play('hit', now); break;
          case 'down': play('down', now, { leader: !!e.leader }); break;
          case 'board_hit': play('board', now); break;
          case 'win': case 'fall': ended = true; play(e.type, now); break;
        }
      });
    }

    return {
      ctx: ctx,
      now: function () { return ctx.currentTime; },
      inputTime: function () {
        var l = ctx.outputLatency || ctx.baseLatency || 0;
        return ctx.currentTime - (isFinite(l) && l > 0 ? l : 0);
      },
      start: function (g, R) {
        endSession(); resume();
        game = g; Rules = R; nextK = 0; ended = false;
        tick(); timer = setInterval(tick, C.TICK_MS);
      },
      onEvents: onEvents,
      calibClicks: function (count, period) {
        resume();
        var t0 = ctx.currentTime + C.CALIB_LEAD, out = [];
        for (var i = 0; i < count; i++) { out.push(t0 + i * period); play('beat', out[i]); }
        return out;
      },
      setMute: function (m) {
        muted = !!m;
        var p = master.gain, now = ctx.currentTime, cur = p.value;
        p.cancelScheduledValues(now); p.setValueAtTime(cur, now);
        p.linearRampToValueAtTime(muted ? 0 : C.MASTER, now + 0.02);
      },
      setSample: function (name, buffer) {       // buffer 給 null 就換回合成音
        if (NAMES.indexOf(name) < 0) throw new Error('沒有這個聲部：' + name);
        samples[name] = buffer || null;
      },
      stop: endSession
    };
  }

  return { create: create, streakRatio: streakRatio, panOf: panOf, VOICES: NAMES.slice(), CONST: C };
});
