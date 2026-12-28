// 新功能檔：上下回紋帶往前捲（畫面串 12/28，試玩用，預設關）。約定：docs/process/architecture.md 第 6 節。
// 依據：docs/design/2026-12-27-無限加速能不能當玩法.md 第 8、10 節（使用者 12/28 選 A 方案先試）。
//   平常　　回紋一直往右捲，每一圈從慢到快（末速＝初速的 2 倍，和鼓的無限加速同一個感覺），衛兵越近、鼓一圈越短，整體越快。
//   最響一擊　帶子上有一朵米白的花，會剛好在最響一擊那一刻走到正中央的框裡，然後整條停住（停多久＝規則的掩護窗，約 0.6 秒），線條亮成米白。停住＝可以走。
//   被追　　鼓在被追時不打最響一擊，所以花和框都收掉，只剩火舌紋一直捲、不停。
//   ?scroll=1 照鼓速（建議）；?scroll=2 一半速度，給容易頭暈的人；0 或不帶＝現在的樣子。遊戲中按 T 輪流換。
//   只讀規則狀態，不改規則、不叫聲音。設定「減少動態」開著時不捲，退回現在的樣子。
//   光影安全：任何一點每秒最多換過 VMAX 格（3 格）；整條變亮一圈只有一次。
(function () {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;
  const TF = root.TroyFeatures = root.TroyFeatures || {};
  const C = {
    V_FAR: .9, V_NEAR: 2,         // 平均每秒捲幾格：一圈 12 秒時、一圈 3 秒時（中間內插）
    T_FAR: 12, T_NEAR: 3,
    V_HUNT: 2.2,                  // 被追：固定速度，不停
    VMAX: 3, VMIN: .3,            // 每秒最多、最少幾格（超出就把花改放近一點或遠一點，不硬追）
    SNAP: 12,                     // 最響一擊開始時，差一點點沒到中央的話，用每秒幾格補上
    HALF: .5,                     // ?scroll=2 的倍率
    HOLD_UP: .08, HOLD_DOWN: .35, // 停住時線條亮起、退掉的秒數
    H: 24, H_SMALL: 15,           // 帶子高度（像素）；窄螢幕用小的
  };
  /** 一圈 T 秒時的平均速度（格／秒） */
  function avgSpeed(T, mul) {
    const k = Math.max(0, Math.min(1, (C.T_FAR - T) / (C.T_FAR - C.T_NEAR)));
    return (C.V_FAR + (C.V_NEAR - C.V_FAR) * k) * mul;
  }
  /** s＝已經捲了幾格；rose＝下一朵花在第幾格（s 等於它時花在正中央，null＝沒有）；past＝剛過去的那朵 */
  function newState() { return { s: 0, v: 0, rose: null, past: null, hold: false, lit: 0, seg: null }; }
  /**
   * 往前一步。q：{ t 現在, blind 掩護窗開著嗎, blindFrom 下一次最響一擊（預估）, T 一圈秒數, hunted, mul 速度倍率 }
   * 做法：每一幀都用「還剩幾格、還剩幾秒」重算速度，所以一圈的長度中途變了，花還是準時到，而且永遠只往前、不跳。
   */
  function step(st, q, dt) {
    dt = Math.max(0, dt);
    const mul = q.mul || 1;
    if (st.seg == null || q.t < st.seg) st.seg = q.t;
    if (q.hunted) {
      st.hold = false; st.rose = null; st.past = null; st.seg = q.t;
      st.v = C.V_HUNT * mul;
      st.s += st.v * dt;
    } else if (q.blind) {
      if (!st.hold) { st.hold = true; if (st.rose == null || st.rose - st.s > 1) st.rose = Math.ceil(st.s - 1e-6); }
      st.v = 0;
      st.s = Math.min(st.rose, st.s + C.SNAP * dt);
      st.seg = q.t;
    } else {
      if (st.hold) { st.hold = false; st.s = st.rose; st.past = st.rose; st.rose = null; st.seg = q.t; }
      const left = Math.max(1e-3, q.blindFrom - q.t), D = (q.t - st.seg) + left, u = Math.max(0, Math.min(1, (q.t - st.seg) / D));
      const want = () => Math.max(1, Math.round(avgSpeed(q.T, mul) * left));
      if (st.rose == null) st.rose = Math.ceil(st.s - 1e-6) + want();
      // 速度沿著 2 的 u 次方變快，末速是初速的 2 倍；剩下的路程剛好在最響一擊走完
      const e = Math.pow(2, u), speed = () => Math.max(0, st.rose - st.s) * Math.LN2 * e / Math.max(1e-4, 2 - e) / D;
      let v = speed();
      if (left > .25 && (v > C.VMAX || v < C.VMIN * mul)) { st.rose = Math.ceil(st.s - 1e-6) + want(); v = speed(); }   // 一圈忽然變短或變長：花換一格，不硬追
      st.v = Math.min(C.VMAX, v);
      st.s = Math.min(st.rose, st.s + st.v * dt);
    }
    const tgt = st.hold ? 1 : 0, m = dt / (tgt ? C.HOLD_UP : C.HOLD_DOWN);
    st.lit += Math.max(-m, Math.min(m, tgt - st.lit));
    return st;
  }
  const mix = (a, b, k) => Math.round(a + (b - a) * k);

  function paintBand(x, st, p, flip) {
    const { W, H, cw, band } = p, k = st.lit;
    x.setTransform(p.dpr, 0, 0, p.dpr, 0, 0); x.clearRect(0, 0, W, H);
    x.fillStyle = band === 2 ? 'rgba(96,18,12,.82)' : band === 1 ? 'rgba(40,16,8,.72)' : 'rgba(10,6,4,.78)'; x.fillRect(0, 0, W, H);
    if (band === 1 && p.side) {                    // 起疑的衛兵在哪一側，那一半加亮（和現在的帶子一樣）
      const gr = x.createLinearGradient(0, 0, W, 0), a = 'rgba(184,100,58,.38)', z = 'rgba(184,100,58,0)';
      if (p.side < 0) { gr.addColorStop(0, a); gr.addColorStop(.5, z); } else { gr.addColorStop(.5, z); gr.addColorStop(1, a); }
      x.fillStyle = gr; x.fillRect(0, 0, W, H);
    }
    // 捲動時線條比原本淡（.5，原本 .7）：線條掃過同一點時亮度差壓在一成上下，不算閃爍
    const line = 'rgba(' + mix(184, 236, k) + ',' + mix(100, 226, k) + ',' + mix(58, 204, k) + ',' + (.5 + .45 * k).toFixed(3) + ')';
    const cream = 'rgba(236,226,204,.95)', x0 = W / 2 - cw / 2, half = Math.ceil(W / 2 / cw) + 1;
    const cell = (cx, kind, col, on) => {
      x.save(); x.translate(cx, 0); if (flip) { x.translate(cw, H); x.scale(-1, -1); }
      x.strokeStyle = x.fillStyle = col; x.lineWidth = Math.max(1.4, H / 9); p.cell(x, kind, cw, H, on); x.restore();
    };
    const j0 = Math.floor(st.s);
    for (let j = j0 - half; j <= j0 + half; j++) {
      const cx = x0 + (st.s - j) * cw; if (cx > W || cx < -cw) continue;
      const next = st.rose === j, isRose = next || st.past === j;
      cell(cx, isRose ? 'rose' : band, next ? cream : line, next && st.hold);
    }
    if (!st.hunted) {                              // 正中央的框：花走進來＝最響一擊。框底跟著低鼓一下一下亮（接手原本「亮格」的工作）
      if (p.kill) { x.fillStyle = 'rgba(10,6,4,.95)'; x.fillRect(x0, 0, cw, H); cell(x0, 'rose', cream, true); }
      x.fillStyle = 'rgba(230,220,196,' + (.3 * (1 - p.frac * .75)).toFixed(3) + ')'; x.fillRect(x0, 0, cw, H);
      x.fillStyle = cream; x.fillRect(x0 - 3, 0, 3, H); x.fillRect(x0 + cw, 0, 3, H);
    }
    if (p.slip) {                                  // 這一步被聽到：中央打一個叉
      x.strokeStyle = 'rgba(138,30,20,.95)'; x.lineWidth = Math.max(2, H / 6);
      x.beginPath(); x.moveTo(x0 + cw * .2, 2); x.lineTo(x0 + cw * .8, H - 2); x.moveTo(x0 + cw * .8, 2); x.lineTo(x0 + cw * .2, H - 2); x.stroke();
    }
    if (!flip && p.miss > .001) { x.fillStyle = 'rgba(0,0,0,' + p.miss.toFixed(3) + ')'; x.fillRect(0, 0, W, H); }
  }

  TF.scroll = {
    _t: { C, avgSpeed, newState, step },           // 純函式（Node 測試用）
    init(host) {
      const raw = host.query.get('scroll');
      if (raw !== '1' && raw !== '2') return {};    // 預設關
      let mode = +raw, applied = null, st = newState();
      const NAMES = ['回紋帶：現在的樣子', '回紋帶：往前捲', '回紋帶：往前捲，慢一半'];
      const api = root.TroyScroll = { get mode() { return mode; }, set(m) { mode = m; }, get state() { return st; } };   // 自動驗證與截圖用
      const paint = p => {
        const c = p.g.cycle || {};
        step(st, { t: p.t, blind: !!c.blind, blindFrom: c.blindFrom, T: c.T || C.T_FAR, hunted: !!p.g.hunted, mul: mode === 2 ? C.HALF : 1 }, p.dt);
        st.hunted = !!p.g.hunted;
        const B = host.bars(); if (!B) return;
        paintBand(B.top.getContext('2d'), st, p, false); paintBand(B.bot.getContext('2d'), st, p, true);
      };
      const css = document.createElement('style');   // 帶子比原本高 8 像素，左上區名、左下屏息跟著讓開（?frieze=1 自己有排版，不動）
      css.textContent = '.feat-scroll-on:not(.feat-frieze-on) #zone { margin-top: 10px; } .feat-scroll-on:not(.feat-frieze-on) #breath { margin-bottom: 10px; }';
      document.head.appendChild(css);
      root.addEventListener('keydown', e => {
        if (e.code !== 'KeyT' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !host.game()) return;
        if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;
        api.set((mode + 1) % 3); host.msg(NAMES[mode]);
      });
      return {
        start() { st = newState(); },
        frame() {
          const B = host.bars(), on = mode > 0 && !host.reduced(); if (!B || on === applied) return;
          applied = on; document.documentElement.classList.toggle('feat-scroll-on', on); B.setPaint(on ? paint : null, W => (W < 600 ? C.H_SMALL : C.H));
        },
      };
    },
  };
})();
