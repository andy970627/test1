/* 大廳復仇近戰段「門檻三攻位」：聲音模組（瀏覽器全域 HallMeleeAudio；Node 可 require，測試注入假的 AudioContext）
 * 規格：docs/design/2026-12-25-hall-melee.md 第 5.2 節。
 * 從 prototypes/hall-archer/audio.js 複製後改，不 require 那個資料夾，近戰段才能整包刪掉。
 *
 * - 全部用 Web Audio 程式合成。每種聲音是一個「聲部」（VOICES），setSample(name, AudioBuffer) 之後改播外部音檔，起點對齊同一個時刻。
 * - 判定時鐘不在這裡：鼓只照 Rules.beatTime(game, k) 排，不自己算間隔，也不回頭影響規則。
 * - 左右定位只看攻位（0 左、1 中、2 右），不隨玩家轉身改變。
 * - 每次出手預排的 impact 用攻擊編號記著，attack_cancel、parry_ok 時停掉。
 * - 訊號路徑：聲部 → 左右聲道 → 場次匯流排（stop 時整條淡出）→ DynamicsCompressor → 總音量 → 喇叭。
 *   壓縮器有約 6 毫秒的固定延遲，所有聲音一起晚，不影響彼此對齊；和裝置延遲一樣由開場校準吸收。
 * - 合成小工具 env／tone／noise 從 prototypes/vengeance/audio.js 複製後精簡。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HallMeleeAudio = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var C = Object.freeze({
    TICK_MS: 50,            // 排程計時器間隔（毫秒）
    LOOKAHEAD: 0.25,        // 提前排多久的拍（秒）
    LATE_MAX: 0.05,         // 計時器卡住時，晚這麼多以內的拍立刻補敲；更晚的跳過，不擠成一串
    MASTER: 0.5,            // 總音量：用 Node 自寫的簡化渲染估過，重擊＋十幾個聲部同一刻疊在一起約 −7 dBFS（不是瀏覽器實測）
    COMP_THRESHOLD: -12, COMP_KNEE: 8, COMP_RATIO: 4, COMP_ATTACK: 0.003, COMP_RELEASE: 0.15,
    FADE_OUT: 0.15,         // stop 的淡出（秒）
    CALIB_LEAD: 0.6,        // 校準第一下離現在多久（秒）
    CANCEL_FADE: 0.012,     // 取消 impact 的淡出（秒）：招架可以晚到命中後，這時已經在響，直接切斷會有喀聲
    SLOT_PAN: Object.freeze([-0.8, 0, 0.8]),   // 攻位 左、中、右
    THRUST_BASE_HZ: 196,    // 連珠第 1 下的音高（G3，和射箭段同一個起音）
    THRUST_STEPS: Object.freeze([0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24])   // 五聲音階（半音數）；超過最後一格就停在最高音
  });
  var NAMES = ['beat', 'accent', 'thrust_on', 'bash', 'guard', 'deflect', 'whiff', 'stagger', 'warn', 'impact',
    'parry', 'parry_wrong', 'hurt', 'down', 'enter', 'win', 'fall'];

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function panOf(slot) { return C.SLOT_PAN[slot] || 0; }
  // 連珠數 → 相對第 1 下的音高倍數
  function streakRatio(streak) {
    var i = clamp(Math.floor(+streak || 1) - 1, 0, C.THRUST_STEPS.length - 1);
    return Math.pow(2, C.THRUST_STEPS[i] / 12);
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
    var attacks = new Map(), collect = null;   // 攻擊編號 → {at, gate, srcs}；collect 有值時，run 把聲源也記進去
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
      if (collect) collect.push(src);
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
      beat: function (d, t) {                    // 敲盾沿：和射箭段相同，底下多一層很輕的踏地
        tone(d, t, 'triangle', 420, 330, 0.05, 0.28, 0.002, 0.09);
        noise(d, t, 'bandpass', 950, 950, 1.2, 0.3, 0.001, 0.045);
        noise(d, t, 'lowpass', 260, 180, 0.7, 0.12, 0.003, 0.07);
      },
      accent: function (d, t) {                  // 重擊：和射箭段相同；150 Hz 那層讓筆電喇叭也聽得到
        tone(d, t, 'sine', 98, 46, 0.3, 0.5, 0.004, 0.6);
        tone(d, t, 'sine', 190, 120, 0.12, 0.22, 0.003, 0.24);
        noise(d, t, 'lowpass', 420, 420, 0.7, 0.22, 0.002, 0.08);
      },
      thrust_on: function (d, t, e) {            // 踩拍刺：往上竄的破風＋短促的金屬尖；沒有弓弦的長尾
        var f = C.THRUST_BASE_HZ * e.rate;
        noise(d, t, 'bandpass', 1100, 2400, 1.4, 0.17, 0.004, 0.05);
        tone(d, t, 'square', f, f, 0, 0.12, 0.002, 0.085, Math.min(f * 4, 2200));
        tone(d, t, 'sine', f * 2.76, f * 2.76, 0, 0.055, 0.001, 0.07);
      },
      bash: function (d, t) {                    // 盾撞：低而重；基音避開大鼓的 98→46 Hz，疊在一起不會全加在同一段
        tone(d, t, 'sine', 150, 78, 0.14, 0.32, 0.004, 0.26);
        tone(d, t, 'triangle', 270, 180, 0.06, 0.14, 0.002, 0.11);
        noise(d, t, 'lowpass', 700, 260, 0.7, 0.26, 0.002, 0.13);
      },
      guard: function (d, t) {                   // 矛尖打在盾上：木頭為主，帶一點金屬
        tone(d, t, 'triangle', 330, 245, 0.04, 0.22, 0.001, 0.1);
        tone(d, t, 'sine', 1320, 1290, 0.05, 0.05, 0.001, 0.12);
        noise(d, t, 'bandpass', 850, 850, 1.4, 0.15, 0.001, 0.035);
      },
      deflect: function (d, t) {                 // 被格開：兩個只差半音的鋸齒波互磨，往下掉；低通在 3200 Hz
        tone(d, t, 'sawtooth', 520, 430, 0.18, 0.17, 0.002, 0.24, 3200);
        tone(d, t, 'sawtooth', 551, 456, 0.18, 0.14, 0.002, 0.24, 3200);
        noise(d, t, 'bandpass', 2300, 1300, 1, 0.17, 0.001, 0.08);
      },
      whiff: function (d, t) {                   // 刺空：很輕的破風
        noise(d, t, 'bandpass', 900, 420, 1, 0.08, 0.015, 0.1);
      },
      stagger: function (d, t) {                 // 踉蹌：晚一點點出來的兩個上行短音，讓開招架或盾撞的起音
        tone(d, t + 0.07, 'triangle', 370, 370, 0, 0.13, 0.004, 0.08, 1800);
        tone(d, t + 0.15, 'triangle', 494, 494, 0, 0.15, 0.004, 0.13, 1800);
      },
      warn: function (d, t) {                    // 預備：往上滑的刮擦＋短音，和射箭段的近身預備同一個音高
        noise(d, t, 'bandpass', 780, 1330, 2, 0.26, 0.03, 0.12);
        tone(d, t, 'triangle', 390, 468, 0.1, 0.16, 0.008, 0.15);
      },
      impact: function (d, t) {                  // 命中時刻：揮到底的破風＋木頭聲（不表示受傷）
        noise(d, t, 'bandpass', 1100, 420, 1, 0.26, 0.002, 0.1);
        tone(d, t, 'triangle', 230, 150, 0.07, 0.22, 0.002, 0.12);
      },
      parry: function (d, t) {                   // 招架成功：清脆金屬，最高泛音約 2.8 kHz
        var parts = [1, 1.48, 1.93, 2.55], amp = [0.14, 0.09, 0.06, 0.035];
        for (var i = 0; i < parts.length; i++) tone(d, t, 'sine', 1100 * parts[i], 1100 * parts[i], 0, amp[i], 0.002, 0.36 - i * 0.07);
        noise(d, t, 'bandpass', 2400, 2400, 1, 0.1, 0.001, 0.02);
      },
      parry_wrong: function (d, t) {             // 方向不對：揮空，接一聲悶的，沒有金屬
        noise(d, t, 'bandpass', 1000, 450, 1, 0.16, 0.01, 0.09);
        tone(d, t + 0.06, 'triangle', 185, 130, 0.08, 0.2, 0.003, 0.12, 500);
      },
      hurt: function (d, t) {                    // 受傷：悶響
        tone(d, t, 'sine', 130, 62, 0.16, 0.36, 0.004, 0.3);
        noise(d, t, 'lowpass', 320, 200, 0.7, 0.32, 0.003, 0.14);
      },
      down: function (d, t, e) {                 // 倒地：悶響；反擊倒的多一下脆的起音，倒地也更快更短
        var w = e.counter ? 0.03 : 0.08;
        if (e.counter) {
          tone(d, t, 'triangle', 620, 310, 0.04, 0.2, 0.001, 0.07);
          noise(d, t, 'bandpass', 1500, 900, 1, 0.2, 0.001, 0.04);
        }
        tone(d, t + w, 'sine', 105, 58, 0.15, e.counter ? 0.26 : 0.2, 0.005, e.counter ? 0.18 : 0.28);
        noise(d, t + w, 'lowpass', 380, 200, 0.7, 0.2, 0.004, e.counter ? 0.1 : 0.16);
      },
      enter: function (d, t) {                   // 上前：兩步腳步
        [0, 0.17].forEach(function (dt, i) {
          noise(d, t + dt, 'lowpass', 480, 220, 0.7, 0.15 - i * 0.03, 0.003, 0.06);
          tone(d, t + dt, 'sine', 125, 85, 0.04, 0.09, 0.003, 0.06);
        });
      },
      win: function (d, t) {                     // 贏：往上三個音
        [220, 330, 440].forEach(function (f, i) { tone(d, t + i * 0.18, 'triangle', f, f, 0, 0.18, 0.015, i === 2 ? 1.1 : 0.4, 1500); });
      },
      fall: function (d, t) {                    // 倒下：往下兩個低音
        [165, 110].forEach(function (f, i) { tone(d, t + i * 0.28, 'triangle', f, f * 0.94, 0.4, 0.24, 0.01, 0.6, 700); });
      }
    };

    // 播一個聲部；e = {pan, rate, counter, gate}，gate 是取消用的音量節點
    function play(name, t, e) {
      e = e || {};
      var dest = e.gate || ensureBus(), at = Math.max(t, ctx.currentTime);
      if (e.pan != null && ctx.createStereoPanner) {
        var p = ctx.createStereoPanner(); p.pan.value = e.pan; p.connect(dest); dest = p;
      }
      if (samples[name]) {
        var s = ctx.createBufferSource(), rate = e.rate || 1;
        s.buffer = samples[name]; s.playbackRate.value = rate; s.connect(dest);
        run(s, at, at + samples[name].duration / rate + 0.05);
      } else VOICES[name](dest, at, e);
    }

    // ---------- 命中聲的預排與取消 ----------
    function scheduleImpact(id, at, pan) {
      var now = ctx.currentTime, gate = ctx.createGain(), srcs = [];
      cancelImpact(id);                          // 同一個編號重新預告時，不留兩聲
      attacks.forEach(function (a, k) { if (a.at < now - 1) attacks.delete(k); });
      gate.gain.value = 1; gate.connect(ensureBus());
      collect = srcs;
      // 卡住好幾秒才回來時，早就過去的命中聲不補響（否則會一口氣全部響）
      try { if (at >= now - C.LATE_MAX) play('impact', at, { pan: pan, gate: gate }); } finally { collect = null; }
      attacks.set(id, { at: at, gate: gate, srcs: srcs });
    }
    function cancelImpact(id) {
      var a = attacks.get(id);
      if (!a) return;
      attacks.delete(id);
      var now = ctx.currentTime, end = now + C.CANCEL_FADE;
      a.gate.gain.setValueAtTime(1, now); a.gate.gain.linearRampToValueAtTime(0, end);
      a.srcs.forEach(function (s) { try { s.stop(end); } catch (err) { /* 已經播完 */ } });
      // 從 live 拿掉，否則之後 stop() 會把結束時刻又往後改
      live = live.filter(function (l) { return a.srcs.indexOf(l.src) < 0; });
    }

    // ---------- 鼓的排程 ----------
    function tick() {
      if (!game) return;
      if (ended || game.over) return;            // 分出勝負後不再敲新的拍
      var now = ctx.currentTime, bars = (game.T && (game.T.BAR || game.T.BAR_BEATS)) || 8;   // 規則的常數叫 BAR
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
      live = []; bus = null; attacks.clear();    // 下一場用新的匯流排，舊的聲音不會漏過去
    }
    function resume() {
      if (ctx.state === 'suspended' && ctx.resume) { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); }
    }

    function onEvents(events) {
      var now = ctx.currentTime, staggered = false;
      (events || []).forEach(function (e) {
        switch (e.type) {
          case 'thrust':                         // off 由 deflect 出聲；bash 事件不再出聲，免得盾撞響兩次
            if (e.kind === 'on') play('thrust_on', now, { rate: streakRatio(e.streak) });
            else if (e.kind === 'bash') play('bash', now);
            break;
          case 'guard_hit': play('guard', now); break;
          case 'deflect': case 'whiff': case 'parry_wrong': case 'hurt': play(e.type, now); break;
          case 'stagger':                        // 盾撞會同時讓好幾個人踉蹌，同一批只響一次
            if (!staggered) play('stagger', now);
            staggered = true;
            break;
          case 'down': play('down', now, { counter: !!e.counter }); break;
          case 'enter': play('enter', now, { pan: panOf(e.slot) }); break;
          case 'attack_warn':
            play('warn', now, { pan: panOf(e.slot) });
            if (isFinite(e.impactAt)) scheduleImpact(e.id, e.impactAt, panOf(e.slot));
            break;
          case 'attack_cancel': cancelImpact(e.id); break;
          case 'parry_ok': cancelImpact(e.id); play('parry', now); break;
          case 'win': case 'fall':               // 還沒到的命中不再響；正在響的讓它響完
            ended = true;
            attacks.forEach(function (a, id) { if (a.at > now) cancelImpact(id); });
            play(e.type, now);
            break;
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
