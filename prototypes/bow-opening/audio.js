/* 比箭開場「一箭」：聲音層（UMD 全域 BowOpeningAudio）
 * 純 Web Audio，全部程式合成。底本：prototypes/bow-risset/audio.js。
 *
 * 時間全部來自規則（BowOpeningRules）：心跳時刻、輕重、求婚者人聲的大小都由規則算，
 * 這裡只用「音訊時間 = 規則時鐘 + offset」預先排程。
 *   - 心跳：follow(heart) 之後，計時器每 25 ms 補排 LOOKAHEAD 秒內的拍。heart.seq 一換就取消還沒響的拍重排；
 *     規則保證下一下的時刻不變，所以重排時心跳不會斷。
 *   - 重心跳：低頻的「撲通」疊一層 300～900 Hz 的弓臂悶響，筆電喇叭才聽得到。
 *   - 人聲、火聲：定神窗裡照舊，不壓低。
 *   - 拉弓上升音：setDraw(on, freq, strain)，頻率由規則的 drawPitch 給；放開就停；撐太久會抖。
 *   - 上弦的謝帕德音階、箭飛行的主題（playNotes）同底本。
 * opts.mute：總音量 0，時鐘和排程照跑。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BowOpeningAudio = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var C = {
    LOOKAHEAD: 0.4,        // 預先排程長度（秒）
    TICK_MS: 25,
    CTRL_STEP: 0.05,       // 人聲、環境聲控制點間隔（秒）
    CANCEL_MARGIN: 0.005,  // 這麼快就要響的拍不取消
    HEART_GAIN: 0.9,       // 心跳匯流排
    CROWD_GAIN: 0.16,      // 人聲（crowdLevel = 1 時）
    DRAW_GAIN: 0.075,      // 拉弓上升音（拉滿時）
    SHEP_VOICES: 6,
    SHEP_BASE: 55,         // 最低聲部（A1）
    SHEP_SIGMA: 0.2,
    SHEP_GAIN: 0.03,
    LYRE_LEN: 2.2,
    LYRE_DECAY: 0.996,
    LYRE_VEL: 0.32
  };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function midiHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function createAudio(ctx, opts) {
    opts = opts || {};
    var R = opts.rules || (typeof self !== 'undefined' && self.BowOpeningRules);
    var sr = ctx.sampleRate;
    var master = ctx.createGain(); master.gain.value = opts.mute ? 0 : 0.8;
    var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4;
    master.connect(comp); comp.connect(ctx.destination);
    var heartBus = ctx.createGain(); heartBus.gain.value = C.HEART_GAIN; heartBus.connect(master);
    var crowdBus = ctx.createGain(); crowdBus.gain.value = 0; crowdBus.connect(master);
    var ambBus = ctx.createGain(); ambBus.gain.value = 1; ambBus.connect(master);
    var musicBus = ctx.createGain(); musicBus.gain.value = 1; musicBus.connect(master);
    var sfxBus = ctx.createGain(); sfxBus.gain.value = 1; sfxBus.connect(master);

    var noiseBuf = ctx.createBuffer(1, sr * 3, sr);
    (function () { var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; })();

    // ---------- 基本合成 ----------
    function envG(g, t0, a, peak, dur) {
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    }
    function osc(type, f, t0, dur, peak, slideTo, dest) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      envG(g, t0, 0.005, peak, dur); o.connect(g); g.connect(dest || sfxBus); o.start(t0); o.stop(t0 + dur + 0.05);
    }
    function noise(t0, dur, peak, type, freq, q, dest) {
      var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q || 1;
      envG(g, t0, 0.004, peak, dur); s.connect(f); f.connect(g); g.connect(dest || sfxBus);
      s.start(t0, Math.random() * 2); s.stop(t0 + dur + 0.05);
      return f;
    }
    // 打擊用（複製自木馬之夜）：f1 → f2 滑音，attack／decay
    function tone(dest, t, type, f1, f2, glide, peak, att, dec) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f1, t);
      if (f2 && glide) o.frequency.exponentialRampToValueAtTime(f2, t + glide);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + att);
      g.gain.exponentialRampToValueAtTime(0.0001, t + att + dec);
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + att + dec + 0.05);
    }
    function nz(dest, t, ftype, freq, q, peak, att, dec) {
      var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noiseBuf; f.type = ftype; f.frequency.value = freq; f.Q.value = q;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + att);
      g.gain.exponentialRampToValueAtTime(0.0001, t + att + dec);
      s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + att + dec + 0.05);
    }

    // ---------- 心跳：撲（重）—通（輕）；重的那一下多一層弓臂悶響 ----------
    function playBeat(d, t, g, heavy) {
      tone(d, t, 'sine', heavy ? 104 : 92, 46, 0.2, 0.9 * g, 0.003, heavy ? 0.42 : 0.3);
      nz(d, t, 'lowpass', 240, 0.7, 0.3 * g, 0.002, 0.06);
      tone(d, t + 0.13, 'sine', 80, 44, 0.16, 0.45 * g, 0.003, 0.24);
      if (heavy) {
        tone(d, t, 'triangle', 420, 310, 0.12, 0.34 * g, 0.003, 0.22);
        nz(d, t, 'bandpass', 560, 1.0, 0.6 * g, 0.002, 0.14);
      }
    }

    // ---------- 環境：火的劈啪聲、低底噪----------
    var amb = (function () {
      var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass'; f.frequency.value = 320; g.gain.value = 0.05;
      s.connect(f); f.connect(g); g.connect(ambBus); s.start();
      return s;
    })();
    function crackle(t) { nz(ambBus, t, 'highpass', 1500 + Math.random() * 2000, 1, 0.03 + Math.random() * 0.05, 0.002, 0.02 + Math.random() * 0.03); }

    // ---------- 求婚者人聲：兩條「ㄚ」共振峰噪音＋慢速起伏（嘈雜交談）----------
    (function () {
      [[480, 0.9], [1150, 0.5], [2400, 0.18]].forEach(function (fm, i) {
        var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
        s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = fm[0]; f.Q.value = 4;
        g.gain.value = fm[1]; lfo.frequency.value = 2.3 + i * 1.7; lg.gain.value = fm[1] * 0.6;
        lfo.connect(lg); lg.connect(g.gain);
        s.connect(f); f.connect(g); g.connect(crowdBus); s.start(Math.max(0, ctx.currentTime), i * 0.7); lfo.start();
      });
    })();

    // ---------- 謝帕德音階（上弦）----------
    var shepWave = (function () {
      var re = new Float32Array([0, 1, 0.3, 0.12, 0.05]), im = new Float32Array(re.length);
      return ctx.createPeriodicWave(re, im);
    })();
    var shepLP = ctx.createBiquadFilter(); shepLP.type = 'lowpass'; shepLP.frequency.value = 1800; shepLP.Q.value = 0.5;
    var shepOut = ctx.createGain(); shepOut.gain.value = 0; shepLP.connect(shepOut); shepOut.connect(musicBus);
    var shep = null;
    function ensureShep() {
      if (shep) return shep;
      shep = { gains: [], oscs: [] };
      for (var i = 0; i < C.SHEP_VOICES; i++) {
        var g = ctx.createGain(); g.gain.value = 0; g.connect(shepLP); shep.gains.push(g.gain);
        [-6, 6].forEach(function (cents) {
          var o = ctx.createOscillator(); o.setPeriodicWave(shepWave);
          o.frequency.value = C.SHEP_BASE * Math.pow(2, i); o.detune.value = cents;
          o.connect(g); o.start(); shep.oscs.push({ o: o, off: cents });
        });
      }
      return shep;
    }
    function shepBell(x) { var d = (x - 0.5) / C.SHEP_SIGMA; return Math.exp(-d * d); }
    // on：是否在拉弦；pos：八度位置（規則 shepardPos）；tension 0..1 讓音量、亮度跟著繃緊
    function setShepard(on, pos, tension) {
      ensureShep();
      var t = ctx.currentTime, f = pos - Math.floor(pos);
      for (var i = 0; i < shep.oscs.length; i++) shep.oscs[i].o.detune.setTargetAtTime(1200 * f + shep.oscs[i].off, t, 0.03);
      // 跨八度那一刻 detune 從 1200 跳回 0：鐘形音量讓跳的聲部剛好在邊緣（幾乎無聲），所以聽不出來
      if (f < 0.02 || f > 0.98) for (i = 0; i < shep.oscs.length; i++) shep.oscs[i].o.detune.setValueAtTime(1200 * f + shep.oscs[i].off, t);
      for (i = 0; i < C.SHEP_VOICES; i++) shep.gains[i].setTargetAtTime(C.SHEP_GAIN * shepBell((i + f) / C.SHEP_VOICES), t, 0.03);
      shepOut.gain.setTargetAtTime(on ? 0.6 + 0.6 * clamp(tension || 0, 0, 1) : 0, t, on ? 0.05 : 0.25);
      shepLP.frequency.setTargetAtTime(1200 + 2600 * clamp(tension || 0, 0, 1), t, 0.1);
    }

    // ---------- 里拉琴（Karplus-Strong，複製自木馬之夜）----------
    var ksCache = {};
    function ksBuffer(midi) {
      if (ksCache[midi]) return ksCache[midi];
      var f = midiHz(midi), N = Math.max(2, Math.round(sr / f - 0.5)), len = Math.floor(sr * C.LYRE_LEN);
      var b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0), ring = new Float32Array(N), lp = 0, i, peak = 0, dc = 0;
      for (i = 0; i < N; i++) { lp = lp * 0.45 + (Math.random() * 2 - 1) * 0.55; ring[i] = lp; }
      for (i = 0; i < N; i++) dc += ring[i] / N;
      for (i = 0; i < N; i++) ring[i] -= dc;
      var idx = 0;
      for (i = 0; i < len; i++) {
        var cur = ring[idx], nx = ring[(idx + 1) % N];
        d[i] = cur; ring[idx] = C.LYRE_DECAY * 0.5 * (cur + nx); idx = (idx + 1) % N;
        if (Math.abs(cur) > peak) peak = Math.abs(cur);
      }
      var fade = Math.floor(sr * 0.12);
      for (i = 0; i < len; i++) { d[i] /= (peak || 1); if (i > len - fade) d[i] *= (len - i) / fade; }
      ksCache[midi] = { buf: b, rate: f * (N + 0.5) / sr };
      return ksCache[midi];
    }
    function lyre(dest, t, midi, vel) {
      var k = ksBuffer(midi), s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = k.buf; s.playbackRate.value = k.rate; g.gain.value = vel;
      s.connect(g); g.connect(dest); s.start(t); s.stop(t + C.LYRE_LEN);
      return s;
    }
    var noteNodes = [];
    // notes：[{ axe, at（射出後幾秒）, midi }]；at0：射出那一刻的音訊時間。每個音配一聲斧頭的青銅餘響（很輕）。
    function playNotes(notes, at0) {
      stopNotes();
      notes.forEach(function (n) {
        var t = Math.max(ctx.currentTime, at0 + n.at);
        var g = ctx.createGain(); g.gain.value = 1; g.connect(musicBus);
        lyre(g, t, n.midi, C.LYRE_VEL * (n.axe === 11 ? 1.25 : 1));
        lyre(g, t, n.midi - 12, C.LYRE_VEL * 0.35);
        tone(g, t, 'sine', midiHz(n.midi) * 2.76, 0, 0, 0.012, 0.002, 0.5);
        noteNodes.push({ t: t, g: g });
        if (log) log.push({ type: 'note', t: t, midi: n.midi, axe: n.axe });
      });
      [62, 69, 74].forEach(function (m) { ksBuffer(m); });
    }
    function stopNotes() {
      var now = ctx.currentTime;
      noteNodes.forEach(function (r) { if (r.t > now) { try { r.g.disconnect(); } catch (e) {} } });
      noteNodes = [];
    }

    // ---------- 跟隨規則的心跳 ----------
    var heart = null, seq = -1, offset = 0, upTo = -Infinity, ctrlUpTo = -Infinity, pending = [], crackleNext = 0;
    var log = opts.log ? [] : null;
    function follow(h, off) {
      if (off != null) offset = off;
      heart = h;
      if (h && h.seq !== seq) {
        var now = ctx.currentTime;
        seq = h.seq;
        pending = pending.filter(function (r) {
          if (r.t > now + C.CANCEL_MARGIN) { try { r.out.disconnect(); } catch (e) {} return false; }
          return r.t > now - 1;
        });
        upTo = now + C.CANCEL_MARGIN - offset;     // 沒取消的那一小段不重排，免得同一下響兩次
        ctrlUpTo = now;
        crowdBus.gain.cancelScheduledValues(now); crowdBus.gain.setValueAtTime(crowdBus.gain.value, now);
        scheduleTo(now + C.LOOKAHEAD);
      }
    }
    function setOffset(off) { offset = off; }
    function scheduleTo(end) {
      if (!heart || !R) return;
      var now = ctx.currentTime;
      var a = Math.max(upTo, now - offset), b = end - offset;
      if (b > a) {
        R.heartBeatsBetween(heart, a, b).forEach(function (bt) {
          var t = bt.t + offset, out = ctx.createGain();
          out.connect(heartBus);
          playBeat(out, t, bt.gain, bt.heavy);
          pending.push({ t: t, out: out });
          if (log) log.push({ type: 'beat', t: t, gain: bt.gain, heavy: bt.heavy, n: bt.n });
        });
        upTo = b;
      }
      var c0 = Math.max(ctrlUpTo, now);
      while (c0 < end) {
        c0 += C.CTRL_STEP;
        crowdBus.gain.linearRampToValueAtTime(C.CROWD_GAIN * R.crowdLevel(heart, c0 - offset), c0);
        if (c0 > crackleNext && Math.random() < 0.15) { crackle(c0); crackleNext = c0 + 0.1; }
      }
      ctrlUpTo = c0;
      if (pending.length > 100) pending = pending.filter(function (r) { return r.t > now - 1; });
    }
    function tick() { scheduleTo(ctx.currentTime + C.LOOKAHEAD); }
    var worker = null, workerURL = null, timer = null;
    (function startTimer() {
      if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
        try {
          workerURL = URL.createObjectURL(new Blob(['setInterval(function(){postMessage(0)},' + C.TICK_MS + ');'], { type: 'text/javascript' }));
          worker = new Worker(workerURL);
          worker.onmessage = tick;
          worker.onerror = function () { try { worker.terminate(); } catch (e) {} worker = null; };
        } catch (e) { worker = null; }
      }
      timer = setInterval(tick, C.TICK_MS);   // 備援；重複呼叫只是補排
    })();

    // ---------- 效果音（複製自 bow-contest/index.html）----------
    var creak = null;
    function setCreak(level) {
      if (!creak) {
        var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        s.buffer = noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = 240; f.Q.value = 6; g.gain.value = 0;
        s.connect(f); f.connect(g); g.connect(sfxBus); s.start(); creak = { g: g, f: f };
      }
      creak.g.gain.setTargetAtTime(level * 0.1, ctx.currentTime, 0.05);
      creak.f.frequency.setTargetAtTime(200 + level * 220, ctx.currentTime, 0.1);
    }
    // 拉弓上升音：兩條弦音一起往上；freq 由規則給，strain 0..1 是撐太久的顫抖
    var pull = null;
    function setDraw(on, freq, strain) {
      if (!pull) {
        if (!on) return;
        var lp = ctx.createBiquadFilter(), g = ctx.createGain(), a = ctx.createOscillator(), b = ctx.createOscillator();
        var bg = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
        lp.type = 'lowpass'; lp.Q.value = 0.8; lp.frequency.value = freq * 3; g.gain.value = 0;
        a.type = 'sawtooth'; b.type = 'triangle'; b.detune.value = 5; bg.gain.value = 0.8;
        a.frequency.value = b.frequency.value = freq;
        lfo.frequency.value = 7; lg.gain.value = 0; lfo.connect(lg); lg.connect(a.detune); lg.connect(b.detune);
        a.connect(lp); b.connect(bg); bg.connect(lp); lp.connect(g); g.connect(musicBus);
        a.start(); b.start(); lfo.start();
        pull = { a: a, b: b, lp: lp, g: g, lg: lg, on: false };
      }
      var t = ctx.currentTime;
      if (on) {
        [pull.a.frequency, pull.b.frequency].forEach(function (p) {
          if (!pull.on) { p.cancelScheduledValues(t); p.setValueAtTime(freq, t); } else p.setTargetAtTime(freq, t, 0.02);
        });
        pull.lp.frequency.setTargetAtTime(freq * 3, t, 0.03);
        pull.lg.gain.setTargetAtTime(6 + 45 * clamp(strain || 0, 0, 1), t, 0.1);
      }
      if (on !== pull.on) pull.g.gain.setTargetAtTime(on ? C.DRAW_GAIN : 0, t, on ? 0.12 : 0.012);
      pull.on = on;
    }
    var sfx = {
      knock: function () {                 // 起鬨前：有人用杯底敲桌子三下
        var t = ctx.currentTime;
        for (var i = 0; i < 3; i++) { var k = t + i * 0.13; tone(sfxBus, k, 'sine', 240, 140, 0.05, 0.22, 0.002, 0.1); nz(sfxBus, k, 'bandpass', 1100, 2, 0.16, 0.001, 0.03); }
      },
      twang: function () { var t = ctx.currentTime; osc('sawtooth', 210, t, 0.45, 0.16, 70); osc('triangle', 420, t, 0.25, 0.08, 160); noise(t, 0.08, 0.25, 'bandpass', 1800, 2); },
      swallow: function () { var t = ctx.currentTime; for (var i = 0; i < 3; i++) osc('sine', 2600 + i * 180, t + i * 0.13, 0.11, 0.06, 3400); },
      thunder: function () {
        var t = ctx.currentTime + 0.25;
        var f = noise(t, 3.2, 0.5, 'lowpass', 180, 0.7); f.frequency.setValueAtTime(380, t); f.frequency.exponentialRampToValueAtTime(70, t + 3);
        noise(t + 0.35, 2.2, 0.3, 'lowpass', 110, 0.7);
      },
      thunk: function () { var t = ctx.currentTime; osc('square', 130, t, 0.18, 0.12, 55); noise(t, 0.12, 0.35, 'lowpass', 900); osc('sine', 880, t, 0.5, 0.03, 860); },
      land: function () { var t = ctx.currentTime; noise(t, 0.25, 0.25, 'lowpass', 500); osc('triangle', 160, t, 0.15, 0.06, 80); },
      laugh: function () {
        var t0 = ctx.currentTime + 0.15;
        for (var v = 0; v < 5; v++) {
          var base = 150 + Math.random() * 120, start = t0 + v * 0.18 + Math.random() * 0.2, n = 5 + (Math.random() * 4 | 0);
          for (var k = 0; k < n; k++) {
            var t = start + k * (0.12 + Math.random() * 0.03);
            var o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
            o.type = 'sawtooth'; o.frequency.setValueAtTime(base * (1.15 - k * 0.02), t); o.frequency.exponentialRampToValueAtTime(base * 0.85, t + 0.09);
            f.type = 'bandpass'; f.frequency.value = 700 + Math.random() * 300; f.Q.value = 3;
            envG(g, t, 0.01, 0.05, 0.1); o.connect(f); f.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 0.14);
          }
        }
      },
      cue: function (kind) {
        var t = ctx.currentTime, f;
        if (kind === 'pound') { noise(t, 0.35, 0.12, 'bandpass', 380, 3); osc('sawtooth', 120, t, 0.3, 0.03, 90); }
        else if (kind === 'jeer') { f = noise(t, 0.5, 0.1, 'bandpass', 2500, 4); f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(3600, t + 0.45); }
        else { f = noise(t, 0.5, 0.14, 'bandpass', 500, 2); f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(1400, t + 0.48); }
      },
      hit: function (kind) {
        var t = ctx.currentTime, i;
        if (kind === 'pound') { for (i = 0; i < 2; i++) { noise(t + i * 0.16, 0.22, 0.5, 'lowpass', 220); osc('sine', 70, t + i * 0.16, 0.2, 0.2, 45); } osc('sine', 1300, t + 0.02, 0.4, 0.02, 1250); }
        else if (kind === 'jeer') { noise(t, 0.5, 0.18, 'bandpass', 3000, 3); sfx.laugh(); }
        else { for (i = 0; i < 5; i++) { var k = t + i * (0.07 + Math.random() * 0.05); osc('square', 900 + Math.random() * 600, k, 0.05, 0.05, 500); noise(k, 0.04, 0.2, 'highpass', 2500); } }
      }
    };

    return {
      CONST: C, ctx: ctx, now: function () { return ctx.currentTime; },
      follow: follow, setOffset: setOffset, setShepard: setShepard, setCreak: setCreak, setDraw: setDraw,
      playNotes: playNotes, stopNotes: stopNotes, sfx: sfx,
      get log() { return log; },
      drainLog: function () { return log ? log.splice(0, log.length) : []; },
      close: function () {
        if (worker) { try { worker.terminate(); } catch (e) {} }
        if (workerURL) { try { URL.revokeObjectURL(workerURL); } catch (e) {} }
        if (timer) clearInterval(timer);
        try { amb.stop(); } catch (e) {}
      }
    };
  }

  return { createAudio: createAudio, CONST: C, midiHz: midiHz };
});
