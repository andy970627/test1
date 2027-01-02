// 新功能檔：上下回紋帶往前捲（畫面串 12/28；1/1 改成一格一拍）。約定：docs/process/architecture.md 第 6 節。
// 小節制開著時（節奏第 6、7 種，RissetRules.barInfo 有值）：
//   一格＝一拍。每一拍帶子往右走一格，拍點那一刻剛好到位，停一下再走；速度永遠一樣，因為穩鼓永遠不變速。
//   花＝最響一擊那一拍。花走進正中央的框就是最響一擊，整條亮成米白，亮多久＝規則的掩護窗（約 0.6 秒）。
//   換檔（16、8、4 拍）只改花和花隔幾格，格子大小和速度都不變：花越密＝越急。換檔只發生在最響一擊，正好整條在亮，重排看不出跳動。
//   被追（4 拍）一樣有花，只是回紋換成火舌紋。
// 舊節奏（按 1）沒有整數拍，barInfo 是 null，帶子退回主檔原本的畫法。12/28 的「一直捲」做法要看請回 43da1c5。
// 開關：跟著試玩的新節奏一起預設開；?scroll=old 從原本的樣子開始、?scroll=1 一定開。遊戲中按 T 兩種互換。
// 時間一律用玩家聽到的（host.heard()，扣掉輸出延遲）。只讀規則狀態，不改規則、不叫聲音。設定「減少動態」開著時不捲。
(function () {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;
  const TF = root.TroyFeatures = root.TroyFeatures || {};
  const C = {
    REST: 1 / 3,                  // 一格一拍：拍點後先停這麼多拍再走，走到下一拍剛好到位（0.75 秒一拍時最快約每秒 3 格）
    AHEAD: .55,                   // 下一朵以後的花（照現在的拍數推的）畫多亮
    PAST: .3,                     // 已經過去的花畫多亮
    HOLD_UP: .08, HOLD_DOWN: .35, // 停住時線條亮起、退掉的秒數
    H: 24, H_SMALL: 15,           // 帶子高度（像素）；窄螢幕用小的
  };
  /** s＝帶子走到第幾格；rose＝現在該看的那朵花（在第幾格）；roses＝看得到的花；hits＝已經發生的最響一擊；lit＝線條多亮 */
  function newState() { return { n: -1, s: 0, rose: null, roses: [], hits: null, hold: false, lit: 0 }; }
  /** 整條亮成米白：最響一擊開始時快速亮起，結束後慢慢退 */
  function glow(st, on, dt) {
    const tgt = on ? 1 : 0, m = dt / (on ? C.HOLD_UP : C.HOLD_DOWN);
    st.lit += Math.max(-m, Math.min(m, tgt - st.lit));
    return st;
  }
  /**
   * 一格一拍。b＝RissetRules.barInfo（用聽到的時間問），t0＝第 0 拍的時間，reach＝中央左右各看得到幾格。
   * 位置直接由時間算，不累積誤差：s＝第幾拍，拍點時剛好是整數。roses＝看得到的花（第幾格）；過去的花照實際發生的記，換檔也不會搬家。
   */
  function barStep(st, b, t0, blind, reach, dt) {
    const n = Math.round((b.start - t0) / b.period) + b.beat - 1, k = Math.max(0, (b.frac - C.REST) / (1 - C.REST));
    const hit = n - b.beat + 1, next = hit + b.len;
    if (!st.hits || n < st.n) st.hits = [];
    if (st.hits[st.hits.length - 1] !== hit) st.hits.push(hit);
    while (st.hits.length > 1 && st.hits[0] < n - reach) st.hits.shift();
    st.n = n; st.s = n + k * k * (3 - 2 * k); st.hold = blind; st.rose = blind ? hit : next;
    st.roses = st.hits.slice(); for (let j = next; j <= n + reach + 1; j += b.len) st.roses.push(j);
    return glow(st, blind && k < .02, dt);         // 線條只在停住時亮：亮著的線掃過去會一閃一閃。整段掩護窗由底色和框繼續亮（paintBand）
  }
  const mix = (a, b, k) => Math.round(a + (b - a) * k);

  function paintBand(x, st, p, flip) {
    const { W, H, cw, band } = p, k = st.lit, bar = p.bar;
    x.setTransform(p.dpr, 0, 0, p.dpr, 0, 0); x.clearRect(0, 0, W, H);
    x.fillStyle = band === 2 ? 'rgba(96,18,12,.82)' : band === 1 ? 'rgba(40,16,8,.72)' : 'rgba(10,6,4,.78)'; x.fillRect(0, 0, W, H);
    if (band === 1 && p.side) {                    // 起疑的衛兵在哪一側，那一半加亮（和現在的帶子一樣）
      const gr = x.createLinearGradient(0, 0, W, 0), a = 'rgba(184,100,58,.38)', z = 'rgba(184,100,58,0)';
      if (p.side < 0) { gr.addColorStop(0, a); gr.addColorStop(.5, z); } else { gr.addColorStop(.5, z); gr.addColorStop(1, a); }
      x.fillStyle = gr; x.fillRect(0, 0, W, H);
    }
    // 捲動時線條比原本淡（.5，原本 .7）：線條掃過同一點時亮度差壓在一成上下，不算閃爍
    const line = 'rgba(' + mix(184, 236, k) + ',' + mix(100, 226, k) + ',' + mix(58, 204, k) + ',' + ((band === 2 ? .4 : .5) + .45 * k).toFixed(3) + ')';   // 追殺的底色較亮，線再淡一點
    const cream = 'rgba(236,226,204,.95)', x0 = W / 2 - cw / 2, half = Math.ceil(W / 2 / cw) + 1;
    const cell = (cx, kind, col, on, a) => {
      x.save(); x.globalAlpha = a || 1; x.translate(cx, 0); if (flip) { x.translate(cw, H); x.scale(-1, -1); }
      x.strokeStyle = x.fillStyle = col; x.lineWidth = Math.max(1.4, H / 9); p.cell(x, kind, cw, H, on); x.restore();
    };
    if (st.hold) { x.fillStyle = 'rgba(236,226,204,.16)'; x.fillRect(0, 0, W, H); }   // 最響一擊還沒過：底色整片亮著
    const j0 = Math.floor(st.s);
    for (let j = j0 - half; j <= j0 + half; j++) {
      const cx = x0 + (st.s - j) * cw; if (cx > W || cx < -cw) continue;
      const next = st.rose === j, isRose = st.roses.includes(j);
      cell(cx, isRose ? 'rose' : band, next ? cream : line, isRose, next || !isRose ? 1 : j > st.rose ? C.AHEAD : C.PAST);   // 花一律填滿，遠遠就看得出隔幾格；最亮的那朵是下一次
    }
    // 正中央的框：花走進來＝最響一擊。框底跟著穩鼓一下一下亮
    if (p.kill) { x.fillStyle = 'rgba(10,6,4,.95)'; x.fillRect(x0, 0, cw, H); cell(x0, 'rose', cream, true); }
    x.fillStyle = st.hold ? 'rgba(236,226,204,.5)' : 'rgba(230,220,196,' + (.3 * (1 - bar.frac * .75)).toFixed(3) + ')'; x.fillRect(x0, 0, cw, H);
    x.fillStyle = cream; x.fillRect(x0 - 3, 0, 3, H); x.fillRect(x0 + cw, 0, 3, H);
    if (p.slip) {                                  // 這一步被聽到：中央打一個叉
      x.strokeStyle = 'rgba(138,30,20,.95)'; x.lineWidth = Math.max(2, H / 6);
      x.beginPath(); x.moveTo(x0 + cw * .2, 2); x.lineTo(x0 + cw * .8, H - 2); x.moveTo(x0 + cw * .8, 2); x.lineTo(x0 + cw * .2, H - 2); x.stroke();
    }
    if (!flip && p.miss > .001) { x.fillStyle = 'rgba(0,0,0,' + p.miss.toFixed(3) + ')'; x.fillRect(0, 0, W, H); }
  }

  TF.scroll = {
    _t: { C, newState, barStep },  // 純函式（Node 測試用）
    init(host) {
      const raw = host.query.get('scroll'), RH = root.TroyRhythm;
      if (raw !== '1' && !(RH && RH.on)) return {};
      let on = raw !== 'old', applied = null, st = newState();
      const R = host.rules;
      root.TroyScroll = { get on() { return on; }, set(v) { on = !!v; }, get state() { return st; } };   // 自動驗證與截圖用
      const paint = p => {
        const h = host.heard(), bar = p.bar = R.barInfo(h.t, p.g); if (!bar) return;
        barStep(st, bar, p.g.cycle.t0, h.blind, Math.ceil(p.W / 2 / p.cw) + 1, p.dt);
        const B = host.bars(); if (!B) return;
        paintBand(B.top.getContext('2d'), st, p, false); paintBand(B.bot.getContext('2d'), st, p, true);
      };
      const css = document.createElement('style');   // 帶子比原本高 8 像素，左上區名、左下屏息跟著讓開（?frieze=1 自己有排版，不動）
      css.textContent = '.feat-scroll-on:not(.feat-frieze-on) #zone { margin-top: 10px; } .feat-scroll-on:not(.feat-frieze-on) #breath { margin-bottom: 10px; }';
      document.head.appendChild(css);
      root.addEventListener('keydown', e => {
        if (e.code !== 'KeyT' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !host.game() || !R.barInfo(host.heard().t, host.game())) return;   // 舊節奏沒有整數拍，沒得換
        if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;
        on = !on; host.msg(on ? '回紋帶：往前捲' : '回紋帶：原本的樣子');
      });
      return {
        start() { st = newState(); },
        frame() {
          const B = host.bars(), g = host.game(), want = on && !host.reduced() && !!(g && R.barInfo && R.barInfo(host.heard().t, g)); if (!B || want === applied) return;
          applied = want; st = newState(); document.documentElement.classList.toggle('feat-scroll-on', want); B.setPaint(want ? paint : null, W => (W < 600 ? C.H_SMALL : C.H));
        },
      };
    },
  };
})();
