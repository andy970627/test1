// 示意用的聲音：全部在瀏覽器裡當場合成，沒有任何人聽過，只用來聽「每個聲音落在哪一拍、屏息時誰退後誰往前」。
//   不是遊戲裡的音色。真的要做時接「發想讓人有好感的聲音和音樂」串選定的素材。
(function () {
  'use strict';
  let ctx = null, out, drumBus, ambBus, stepBus, fxBus, drumLP, ambLP, fire = null, rate = 1;
  const S = { on: false };
  function init() {
    if (ctx) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); out = ctx.createDynamicsCompressor(); out.threshold.value = -10; out.ratio.value = 8; const m = ctx.createGain(); m.gain.value = .8; out.connect(m); m.connect(ctx.destination);
    drumLP = ctx.createBiquadFilter(); drumLP.type = 'lowpass'; drumLP.frequency.value = 18000; drumBus = ctx.createGain(); drumBus.connect(drumLP); drumLP.connect(out);
    ambLP = ctx.createBiquadFilter(); ambLP.type = 'lowpass'; ambLP.frequency.value = 18000; ambBus = ctx.createGain(); ambBus.gain.value = .5; ambBus.connect(ambLP); ambLP.connect(out);
    stepBus = ctx.createGain(); stepBus.gain.value = .14; stepBus.connect(out); fxBus = ctx.createGain(); fxBus.connect(out);
  }
  const noiseBuf = () => { const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
  let NB = null;
  function noise(to, t, dur, type, f, q, g, a) {
    NB = NB || noiseBuf(); const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), e = ctx.createGain(); s.buffer = NB; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q || .7;
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + (a || .004)); e.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(fl); fl.connect(e); e.connect(to); s.start(t, Math.random() * .5); s.stop(t + dur + .02); return { s, fl, e };
  }
  function tone(to, t, dur, f0, f1, g, type, a) {
    const o = ctx.createOscillator(), e = ctx.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f0 * rate, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * rate), t + dur);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + (a || .003)); e.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(e); e.connect(to); o.start(t); o.stop(t + dur + .02);
  }
  const P = {
    drum(loud) { const t = ctx.currentTime; tone(drumBus, t, loud ? .42 : .2, loud ? 120 : 150, loud ? 48 : 92, loud ? .95 : .5); noise(drumBus, t, .05, 'bandpass', 1400, .8, loud ? .3 : .16); if (loud) tone(drumBus, t, .7, 62, 38, .6); },
    step(near) { const t = ctx.currentTime; noise(stepBus, t, .09, 'lowpass', 420, .7, .8); tone(stepBus, t + .01, .05, 1800, 1700, .25 * near, 'triangle'); tone(stepBus, t + .03, .04, 2300, 2200, .18 * near, 'triangle'); },
    // 背刺：每一聲都排在鼓點上，讓鼓蓋住
    grab() { const t = ctx.currentTime; noise(fxBus, t, .09, 'bandpass', 2600, .9, .16, .01); tone(fxBus, t + .02, .16, 150, 95, .2, 'sawtooth', .01); },   // 布料＋被摀住的悶哼
    stab() { const t = ctx.currentTime; tone(fxBus, t, .22, 58, 32, .7); noise(fxBus, t, .04, 'lowpass', 300, .7, .3); },
    slack() { const t = ctx.currentTime; noise(fxBus, t, .2, 'bandpass', 900, .6, .07, .05); tone(fxBus, t + .05, .03, 620, 560, .06, 'triangle'); },          // 他鬆掉、矛桿靠上你的手臂
    lower() { const t = ctx.currentTime; noise(fxBus, t, .28, 'lowpass', 180, .7, .5, .02); noise(fxBus, t + .04, .18, 'bandpass', 2000, .8, .06, .03); },       // 放到地上：悶的一下＋布料
    fall() { const t = ctx.currentTime; noise(fxBus, t, .3, 'lowpass', 240, .7, .7, .005); for (const f of [905, 1372, 2210]) tone(fxBus, t + .03, .5, f, f * .995, .07, 'sine'); },   // 現在：直接倒地，盔甲響
    inhale() { const t = ctx.currentTime; const n = noise(fxBus, t, .34, 'bandpass', 1500, 1.2, .1, .22); n.fl.frequency.linearRampToValueAtTime(2600, t + .3); },
    gasp() { const t = ctx.currentTime; const n = noise(fxBus, t, .5, 'bandpass', 2200, 1, .22, .03); n.fl.frequency.linearRampToValueAtTime(900, t + .45); },
  };
  function fireLoop() {
    if (fire || !ctx) return; NB = NB || noiseBuf(); const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = NB; s.loop = true; f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = .4; g.gain.value = .05; s.connect(f); f.connect(g); g.connect(ambBus); s.start();
    fire = { s, g, id: setInterval(() => { if (S.on && fire.on && Math.random() < .5) noise(ambBus, ctx.currentTime, .03, 'highpass', 2500 * rate, .7, .12 + Math.random() * .1); }, 170) };
  }
  Object.assign(S, {
    toggle() { init(); if (!ctx) return false; S.on = !S.on; if (S.on) { ctx.resume(); fireLoop(); } else ctx.suspend(); return S.on; },
    play(n, a) { if (S.on && ctx && P[n]) P[n](a); },
    fire(on) { if (fire) { fire.on = on; fire.g.gain.setTargetAtTime(on ? .05 : 0, ctx.currentTime, .05); } },
    /** 屏息時的混音。k 0～1；mode：'now' 鼓退衛兵進｜'chest' 鼓變成胸口裡的悶響、周圍安靜｜'slow' 整個世界變慢（鼓也慢） */
    focus(k, mode, r) {
      if (!ctx) return; const t = ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, .06); rate = r || 1;
      set(drumBus.gain, mode === 'chest' ? 1 - .2 * k : 1 - .5 * k); set(drumLP.frequency, mode === 'chest' ? 18000 - 17300 * k : mode === 'slow' ? 18000 - 16500 * k : 18000);
      set(ambBus.gain, mode === 'now' ? .5 : .5 - .44 * k); set(ambLP.frequency, mode === 'now' ? 18000 : 18000 - 17500 * k);
      set(stepBus.gain, .14 + (mode === 'now' ? .14 : .5) * k);
    },
  });
  window.Snd = S;
})();
