// 木馬之夜聲音層的純函式測試（Web Audio 本身在 Node 跑不起來，聲音實際輸出另用錄音工具量）。
// 木馬共鳴 C2：docs/design/2026-11-11-trojan-horse-directions.md 第 3 節。
const test = require('node:test');
const assert = require('node:assert');
const A = require('./audio.js');

const C = A.CONST;

test('木馬共鳴：貼著木馬時等於 HORSE_BOOM_GAIN', () => {
  assert.strictEqual(A.horseBoomGain(0), C.HORSE_BOOM_GAIN);
});

test('木馬共鳴：隨距離單調遞減（0～R 每 0.25 公尺取一點）', () => {
  let prev = Infinity;
  for (let d = 0; d <= C.HORSE_BOOM_R + 1e-9; d += 0.25) {
    const g = A.horseBoomGain(d);
    assert.ok(g <= prev, `d = ${d} 時音量 ${g} 比前一點 ${prev} 大`);
    assert.ok(g >= 0);
    prev = g;
  }
});

test('木馬共鳴：HORSE_BOOM_R 公尺外為 0，壞值也為 0', () => {
  for (const d of [C.HORSE_BOOM_R, C.HORSE_BOOM_R + 0.01, 30, 100, Infinity]) assert.strictEqual(A.horseBoomGain(d), 0, `d = ${d}`);
  for (const d of [NaN, -1, undefined, null]) assert.strictEqual(A.horseBoomGain(d), 0, `d = ${d}`);
});

test('木馬共鳴：R、G 可傳入覆寫（試驗場調常數用）', () => {
  assert.strictEqual(A.horseBoomGain(5, 10, 1), 0.25);
  assert.strictEqual(A.horseBoomGain(10, 10, 1), 0);
});

test('木馬腹中常數：低通 1200 Hz、四格里拉琴音往上', () => {
  assert.strictEqual(C.BELLY_LOWPASS_HZ, 1200);
  const ns = C.BELLY_STEP_NOTES;
  assert.strictEqual(ns.length, 4);
  for (let i = 1; i < ns.length; i++) assert.ok(ns[i] > ns[i - 1], '里拉琴音要往上');
});

test('C3 結尾：同伴落地時間和畫面的 CIN_FALL、CIN_GAP、CIN_N 同值（落地聲才對得上）', () => {
  const fs = require('node:fs'), path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const m = html.match(/CIN_GAP\s*=\s*([\d.]+)\s*,\s*CIN_FALL\s*=\s*([\d.]+)[^;]*CIN_N\s*=\s*(\d+)/);
  assert.ok(m, 'index.html 找不到 CIN_GAP／CIN_FALL／CIN_N');
  assert.strictEqual(C.HORSE_LAND_GAP, +m[1]);
  assert.strictEqual(C.HORSE_LAND_FALL, +m[2]);
  assert.strictEqual(C.HORSE_LAND_N, +m[3]);
});

test('C3 結尾的共鳴不超過錄音驗過的貼近音量（2.5 m，那時共鳴峰值比重合擊低 1.7 dB；守「共鳴不比重擊響」）', () => {
  assert.ok(A.horseBoomGain(C.HORSE_SIGNAL_REF_M) <= A.horseBoomGain(2.5));
  assert.ok(C.HORSE_SIGNAL_REF_M > 0);
});

// 搭配動作（MOVES_MODE）：docs/design/2026-11-11-companion-mechanics.md 第 7.3 節
test('屏息聽：鼓聲退 6 dB、放開後 0.3 秒內回到 99%（回復時間常數 × 5 ≤ 0.3）', () => {
  assert.strictEqual(C.LISTEN_DUCK_DB, 6);
  assert.ok(C.LISTEN_RELEASE * 5 <= 0.3 + 1e-9);
  assert.ok(C.LISTEN_WIDEN >= 1);
});

test('蹲走：腳步比站著輕（音量倍數 ≤ 0.5），衛兵吸氣的距離和規則 CROUCH_R 同值', () => {
  assert.ok(C.CROUCH_STEP_MUL > 0 && C.CROUCH_STEP_MUL <= 0.5);
  const R = require('./risset.js');
  assert.strictEqual(C.CROUCH_STARTLE_R, R.T.CROUCH_R);
});

test('跑：被蓋住的那一步比沒被蓋住的輕很多（≤ −15 dB），沒被蓋住的比走路的清楚腳步重', () => {
  const loud = C.RUN_LOUD_MUL * C.STEP_LOUD_GAIN;
  assert.ok(20 * Math.log10(C.RUN_MASKED_GAIN / loud) <= -15);
  assert.ok(C.RUN_LOUD_MUL > 1);
});

// 查看與追殺重做（MOVES_MODE）：docs/design/2026-11-11-companion-mechanics.md 第 12、13 節
test('查看／追殺中的衛兵比巡邏的更清楚，巡邏的也比開關關著時大', () => {
  assert.ok(C.MOVES_GUARD_STEP_ALERT_MUL > C.MOVES_GUARD_STEP_MUL && C.MOVES_GUARD_STEP_MUL >= 1);
  assert.ok(C.MOVES_VOICE_ALERT_MUL > C.MOVES_VOICE_MUL && C.MOVES_VOICE_MUL >= 1);
});

test('慢低音只當氣氛：查看中的衛兵貼近時比平時重，但不超過 1', () => {
  assert.ok(C.CHECK_BASS_MAX > C.BASS_BASE && C.CHECK_BASS_MAX <= 1);
  assert.ok(C.CHECK_BASS_R > 0);
});

// 新鼓聲（鼓聲換皮）：docs/design/2026-11-11-illusion-not-heard.md 第 13.3 節第一步
test('新鼓聲：規則認定踩得上的拍（規則音量 ≥ MASK_GAIN），在新聲音裡都 ≥ 最大聲那條的 0.4 倍（巡邏 4 層、追殺 5 層，掃整圈）', () => {
  const R = require('./risset.js');
  for (const hunted of [false, true]) {
    const nL = R.layerCount(hunted, R.T);
    let n = 0, worst = Infinity;
    for (let i = 0; i < 1000; i++) {
      const p = i / 1000, g = A.newDrumGains(p, nL, (k, pp) => R.layerGain(k, pp, hunted, R.T)), mx = Math.max(...g);
      for (let k = 0; k < nL; k++) {
        if (R.layerGain(k, p, hunted, R.T) < R.T.MASK_GAIN) continue;
        n++; worst = Math.min(worst, g[k + 1] / mx);
        assert.ok(g[k + 1] >= 0.4 * mx, `hunted=${hunted} p=${p} 規則第 ${k} 層：新聲音 ${g[k + 1].toFixed(3)} < 0.4 × ${mx.toFixed(3)}`);
      }
    }
    assert.ok(n > 0 && worst >= 0.4);
  }
});

test('新鼓聲：最慢那條進場、最快那條退場時 ≤ −40 dB（接縫淡到零），總和和規則一樣', () => {
  const R = require('./risset.js');
  for (const hunted of [false, true]) {
    const nL = R.layerCount(hunted, R.T), rg = (k, pp) => R.layerGain(k, pp, hunted, R.T);
    const g0 = A.newDrumGains(0, nL, rg), g1 = A.newDrumGains(1 - 1e-9, nL, rg);
    assert.ok(g0[0] / Math.max(...g0) <= 0.01, `進場 ${g0[0] / Math.max(...g0)}`);
    assert.ok(g1[nL + 1] / Math.max(...g1) <= 0.01, `退場 ${g1[nL + 1] / Math.max(...g1)}`);
    for (const p of [0, 0.3, 0.77]) {
      const s = A.newDrumGains(p, nL, rg).reduce((a, b) => a + b, 0); let sr = 0; for (let k = 0; k < nL; k++) sr += rg(k, p);
      assert.ok(Math.abs(s - sr * C.DN_SCALE) < 1e-9);
    }
  }
});

// 弓弦最小原型（docs/design/2026-11-14-style-and-input-ideas.md 第 1.1、1.3 節）
test('弓弦：張力 0 起、BOW_FULL 秒拉滿、之後維持 1，中間單調上升', () => {
  assert.strictEqual(A.bowTension(0), 0);
  assert.strictEqual(A.bowTension(-1), 0);
  assert.strictEqual(A.bowTension(C.BOW_FULL), 1);
  assert.strictEqual(A.bowTension(C.BOW_FULL * 3), 1);
  let prev = -1;
  for (let t = 0; t <= C.BOW_FULL + 1e-9; t += C.BOW_FULL / 40) { const u = A.bowTension(t); assert.ok(u >= prev, `t = ${t}`); prev = u; }
  assert.ok(A.bowTension(C.BOW_FULL / 2) > 0.5, '一開始升得快、快滿時變慢');
});

test('弓弦：上升音從 BOW_F0 到 BOW_F1、依張力等比例，壞值夾住', () => {
  assert.strictEqual(A.bowPitch(0), C.BOW_F0);
  assert.strictEqual(A.bowPitch(1), C.BOW_F1);
  assert.ok(Math.abs(A.bowPitch(0.5) - Math.sqrt(C.BOW_F0 * C.BOW_F1)) < 1e-9);
  assert.strictEqual(A.bowPitch(2), C.BOW_F1);
  assert.strictEqual(A.bowPitch(NaN), C.BOW_F0);
  assert.ok(C.BOW_CREAK_AFTER > 0 && C.BOW_PLUCK_HZ > 0);
});

// 敲暗號：同伴回應的距離衰減（agent-notes/view.md 11/14，?lab=horse）
test('敲暗號回應：貼著木馬等於 KNOCK_REPLY_GAIN、單調遞減、R 公尺外 0', () => {
  assert.strictEqual(A.knockReplyGain(0), C.KNOCK_REPLY_GAIN);
  let prev = Infinity;
  for (let d = 0; d <= C.KNOCK_REPLY_R + 1e-9; d += 0.5) { const g = A.knockReplyGain(d); assert.ok(g <= prev && g >= 0, `d = ${d}`); prev = g; }
  for (const d of [C.KNOCK_REPLY_R, C.KNOCK_REPLY_R + 1, Infinity]) assert.strictEqual(A.knockReplyGain(d), 0, `d = ${d}`);
  assert.strictEqual(A.knockReplyGain(null), C.KNOCK_REPLY_GAIN, '距離不知道：當貼著');
  assert.strictEqual(A.knockReplyGain(5, 10, 1), 0.5);
  assert.strictEqual(C.KNOCK_REPLY_R, 20, '和試驗場「20 公尺外同伴聽不到」同一個數');
});

// 催促 DRIVE（設計 2026-11-12-free-hit-schedule 第 13.2 節；試聽頁 H0～H4）
test('催促 DRIVE：0 時前 nL + 2 條和現行新鼓聲完全相同、多的三條是 0', () => {
  const R = require('./risset.js'), K = Object.assign({}, R.T, { RISSET_M: 7 }), rg = (k, pp) => R.layerGain(k, pp, false, K);
  for (const p of [0, 0.13, 0.5, 0.87]) {
    const a = A.driveDrumGains(p, 4, rg, 0, K.MASK_GAIN).g, b = A.newDrumGains(p, 4, rg);
    for (let j = 0; j < 6; j++) assert.ok(Math.abs(a[j] - b[j]) < 1e-12, `p=${p} j=${j}`);
    assert.deepStrictEqual(a.slice(6), [0, 0, 0]);
  }
});

test('催促 DRIVE：0～1 時踩得上的拍音量不動、都 ≥ 最大聲那條 0.4 倍；1 時最大聲那條快約四倍；最上面那條淡到零', () => {
  const R = require('./risset.js'), K = Object.assign({}, R.T, { RISSET_M: 7 }), rg = (k, pp) => R.layerGain(k, pp, false, K);
  for (const d of [0, 0.25, 0.5, 0.75, 1]) {
    let pos = 0;
    for (let i = 0; i < 1000; i++) {
      const p = i / 1000, g = A.driveDrumGains(p, 4, rg, d, K.MASK_GAIN).g, base = A.newDrumGains(p, 4, rg), mx = Math.max(...g);
      pos += g.indexOf(mx) + p;
      for (let k = 0; k < 4; k++) {
        if (rg(k, p) < K.MASK_GAIN) continue;
        assert.ok(Math.abs(g[k + 1] - base[k + 1]) < 1e-12, `d=${d} p=${p} 第 ${k} 層被動到`);
        assert.ok(g[k + 1] >= 0.4 * mx, `d=${d} p=${p} 第 ${k} 層 ${g[k + 1].toFixed(3)} < 0.4 × ${mx.toFixed(3)}`);
      }
    }
    if (d === 1) assert.ok(pos / 1000 > 4.8, `最大聲平均位置 ${pos / 1000}（現行約 3，多 2 層＝快四倍）`);
    const top = A.driveDrumGains(1 - 1e-9, 4, rg, d, K.MASK_GAIN).g;
    assert.ok(top[8] <= 0.01 * Math.max(...top), `d=${d} 最上面那條退場 ${top[8]}`);
  }
});

test('催促 DRIVE：追殺時（規則 5 層）也照樣疊，踩得上的拍不動、≥ 最大聲 0.4 倍', () => {
  const R = require('./risset.js'), K = Object.assign({}, R.T, { RISSET_M: 7 }), nL = R.layerCount(true, K), rg = (k, pp) => R.layerGain(k, pp, true, K);
  for (const d of [0.3, 0.6, 1]) for (let i = 0; i < 500; i++) {
    const p = i / 500, g = A.driveDrumGains(p, nL, rg, d, K.MASK_GAIN).g, base = A.newDrumGains(p, nL, rg), mx = Math.max(...g);
    assert.strictEqual(g.length, nL + 5);
    for (let k = 0; k < nL; k++) {
      if (rg(k, p) < K.MASK_GAIN) continue;
      assert.ok(Math.abs(g[k + 1] - base[k + 1]) < 1e-12 && g[k + 1] >= 0.4 * mx, `d=${d} p=${p} 第 ${k} 層`);
    }
  }
});

// 12/15 被追時無限加速（HUNT_INF_MODE 'six'）：鼓聲 6 條＋催促的三條快層
test('被追時無限加速：6 條一直循環（每條在 p→1 的音量＝上一條在 p→0）、兩端淡到 −40 dB 以下、踩得上的拍不動且 ≥ 最大聲 0.4 倍', () => {
  const R = require('./risset.js'), K = Object.assign({}, R.T, { RISSET_M: 7 }), nL = R.layerCount(true, K), rg = (k, pp) => R.layerGain(k, pp, true, K), nS = C.HUNT_INF_LINES;
  assert.strictEqual(C.HUNT_INF_MODE, 'six');
  assert.strictEqual(nS, 6);
  for (const d of [0.3, 0.6, 1]) {
    const a = A.driveDrumGains(1 - 1e-9, nL, rg, d, K.MASK_GAIN, nS).g, b = A.driveDrumGains(0, nL, rg, d, K.MASK_GAIN, nS).g;
    assert.strictEqual(a.length, nS + 3);
    for (let j = 0; j + 1 < a.length; j++) assert.ok(Math.abs(a[j] - b[j + 1]) < 0.02 * Math.max(...b), `d=${d} 第 ${j} 條接不上：${a[j]} vs ${b[j + 1]}`);
    const base0 = A.newDrumGains(0, nL, rg, nS), mx0 = Math.max(...base0);
    assert.ok(base0[0] < 0.01 * mx0, `最下面那條進場 ${base0[0]}`);
    for (let i = 0; i < 500; i++) {
      const p = i / 500, g = A.driveDrumGains(p, nL, rg, d, K.MASK_GAIN, nS).g, base = A.newDrumGains(p, nL, rg, nS), mx = Math.max(...g);
      for (let k = 0; k < nL; k++) {
        if (rg(k, p) < K.MASK_GAIN) continue;
        assert.ok(Math.abs(g[k + 1] - base[k + 1]) < 1e-12 && g[k + 1] >= 0.4 * mx, `d=${d} p=${p} 第 ${k} 層`);
      }
    }
  }
  // 沒給條數＝和以前一樣 nL + 2 條
  assert.deepStrictEqual(A.newDrumGains(0.3, nL, rg), A.newDrumGains(0.3, nL, rg, nL + 2));
});

// 區數改由關卡資料決定（規則 e31150e）：聲音的「區號 → 混音組、風、城門、教最響的一擊」改看關卡資料
test('區的聲音：現有關卡每一區和以前寫死區號的對應完全相同（混音組＝區號、風、城門＝第 4 區、第 2 區教最響的一擊）', () => {
  const R = require('./risset.js'), L = R.buildLevel();
  assert.strictEqual(L.zones.length, 5);
  for (let z = 0; z < 5; z++) {
    const a = A.zoneSound(L, z), b = A.zoneSound(null, z);   // b：沒有關卡資料＝以前的寫法
    assert.deepStrictEqual(a, b, `第 ${z} 區`);
    assert.strictEqual(a.mix, z);
  }
  assert.strictEqual(A.zoneSound(L, 2).intro, true);
  assert.strictEqual(A.zoneSound(L, 4).gate, true);
  assert.strictEqual(A.zoneSound(L, 9).mix, 4, '沒有這一區（越界）時照區號夾住，不出錯');
});

test('區的聲音：插第 6 區（城門變第 5 區）不出錯，混音照 tier 取最接近的一組、城門照舊；music、wind 可指定', () => {
  const R = require('./risset.js'), L = R.buildLevel(), zs = L.zones.slice(), gate = zs.pop();
  zs.push(Object.assign({}, zs[3], { id: 4, name: '插入的區', teach: undefined }));
  zs.push(Object.assign({}, gate, { id: 5 }));
  const L6 = Object.assign({}, L, { zones: zs });
  assert.strictEqual(R.isGateZone(L6, 5), true);
  const z4 = A.zoneSound(L6, 4), z5 = A.zoneSound(L6, 5);
  assert.strictEqual(z4.mix, 3, '插入的區 tier 3 → 窄巷那一組');
  assert.strictEqual(z4.gate, false);
  assert.ok(z4.wind && isFinite(z4.wind.x) && z4.wind.g > 0);
  assert.strictEqual(z5.mix, 4); assert.strictEqual(z5.gate, true);
  for (const [extra, want] of [[{ tier: 3.6 }, 4], [{ tier: 7 }, 4], [{ tier: -1 }, 0], [{ music: 'temple' }, 2], [{ music: 1 }, 1], [{ music: 'nope', tier: 2 }, 2]]) {
    zs[4] = Object.assign({}, zs[4], { music: undefined, tier: 3 }, extra);
    assert.strictEqual(A.zoneSound(Object.assign({}, L, { zones: zs }), 4).mix, want, JSON.stringify(extra));
  }
  zs[4] = Object.assign({}, zs[4], { wind: null }); assert.strictEqual(A.zoneSound(Object.assign({}, L, { zones: zs }), 4).wind, null);
  zs[4] = Object.assign({}, zs[4], { wind: { x: 30, z: 10 } }); assert.deepStrictEqual(A.zoneSound(Object.assign({}, L, { zones: zs }), 4).wind, { x: 30, y: 1, z: 10, g: 0.7 });
  assert.ok(A.ZONE_MIX_NAMES.length === 5);
});

// 開場跟拍校準（2026-11-24；競品審查 3.1）：calibPlan／calibTempo 是純函式，createAudio 的 calibClicks 用同一份
test('校準：拍距從規則讀（RissetCalib.BPM > T.CALIB_BPM > T.BASS_PERIOD ÷ CALIB_SUBDIV），不是本檔常數', () => {
  assert.strictEqual(A.calibTempo({ calib: { BPM: 120 }, rules: { T: { CALIB_BPM: 90, BASS_PERIOD: 2.4 } } }).interval, 0.5);
  assert.strictEqual(A.calibTempo({ calib: null, rules: { T: { CALIB_BPM: 90, BASS_PERIOD: 2.4 } } }).src, 'T.CALIB_BPM');
  const t = A.calibTempo({ calib: null, rules: { T: { BASS_PERIOD: 3.2 } } });
  assert.ok(Math.abs(t.interval - 3.2 / C.CALIB_SUBDIV) < 1e-12);
  assert.strictEqual(A.calibTempo({ calib: null, rules: { T: { BASS_PERIOD: 2.4 } }, bpm: 60 }).interval, 1, '試驗場可覆寫');
  const R = require('./risset.js');   // 真的規則檔：讀得到就不能落到備援
  assert.notStrictEqual(A.calibTempo({ calib: null, rules: R }).src, 'fallback');
});

test('校準：calibPlan(8) 先 4 下預備、再 8 下跟拍；間隔誤差 < 1 微秒、整段在 10 秒內', () => {
  const R = require('./risset.js');
  const at = 12.345, P = A.calibPlan(undefined, at, { calib: null, rules: R });
  assert.strictEqual(P.beats.length, 8);
  assert.strictEqual(P.countIn.length, C.CALIB_COUNT_IN);
  const all = P.countIn.concat(P.beats);
  assert.strictEqual(all[0], at);
  for (let i = 1; i < all.length; i++) assert.ok(Math.abs(all[i] - all[i - 1] - P.interval) < 1e-6, `第 ${i} 拍間隔 ${all[i] - all[i - 1]}`);
  assert.ok(C.CALIB_LEAD + (P.end - at) <= 10, `整段 ${P.end - at} 秒`);
  assert.strictEqual(A.calibPlan(3, 0, { calib: null, rules: R }).beats.length, 3);
});

test('校準：音色是純框鼓（跟拍）與純金屬（預備），不是兩種混在一起', () => {
  for (const x of [C.CALIB_X, C.CALIB_COUNT_X]) { const pos = x * 4 - 0.5; assert.ok(Math.abs(pos - Math.round(pos)) < 1e-9, `x = ${x}`); }
  assert.strictEqual(C.CALIB_X * 4 - 0.5, 1, '框鼓');
  assert.strictEqual(C.CALIB_COUNT_X * 4 - 0.5, 3, '金屬');
});

test('校準時鐘約定：判定的輸入時間＝ currentTime −（outputLatency || baseLatency || 0），回傳的拍點是排程時間（同一把尺）', () => {
  const fs = require('node:fs'), path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.match(html, /function pressAt\(e, ctx\) \{\s*const c = ctx \|\| actx[\s\S]{0,200}?return c\.currentTime - \(c\.outputLatency \|\| c\.baseLatency \|\| 0\)/,
    'pressAt 的算法變了');
  assert.match(html, /pend\.actAt = pressAt\(e\)/,
    'index.html 判定的輸入時間算法變了：calibClicks 的時鐘說明（audio.js、agent-notes/audio.md）要跟著改');
});

// 序：黑底一次一句、每句一段聲音（開場分析 2026-11-27 第 3 節做法甲）。名稱要和畫面角色對齊
test('序的四段聲音：名稱 cart、gate、cheer、feast 照順序，每段 3～8 秒、都有字卡那一句', () => {
  assert.deepStrictEqual(A.STORY_CUE_ORDER, ['cart', 'gate', 'cheer', 'feast']);
  let total = 0;
  for (const n of A.STORY_CUE_ORDER) {
    const c = A.STORY_CUES[n];
    assert.ok(c && c.dur >= 3 && c.dur <= 8, n + ' 的長度 ' + (c && c.dur));
    assert.ok(typeof c.text === 'string' && c.text.length > 0, n + ' 沒有那一句');
    total += c.dur;
  }
  assert.ok(total <= 30, '序要在 30 秒內聽完（分析第 3 節做法甲），四段共 ' + total + ' 秒');
  assert.ok(C.STORY_FEAST_LP > 0 && C.STORY_FEAST_LP < 1200, '祭典的鼓要隔著木板（低通）');
});

// 使用者 11/28「死亡的時候聲音太大」：被抓那一聲壓低、走限制器；遊戲各層先快退再慢慢沉（離線量測見角色筆記）
test('被抓：遊戲各層先在 0.1 秒內退至少 12 dB、再沉更低，被抓那一聲比原本低至少 6 dB、限制器門檻在 −6 dBFS 以下', () => {
  assert.ok(C.FAIL_FAST > 0 && C.FAIL_FAST <= 0.1, '第一段退音要快（已排的鼓收不回來）');
  assert.ok(C.FAIL_FAST_DB <= -12, '第一段至少退 12 dB');
  assert.ok(C.FAIL_DB < C.FAIL_FAST_DB, '之後要沉得更低，不是又變大');
  assert.ok(C.FAIL_BACK > 0 && C.FAIL_BACK <= 1, '重來後要回到原音量');
  assert.ok(C.FAIL_CUE_GAIN > 0 && 20 * Math.log10(C.FAIL_CUE_GAIN) <= -6, '被抓那一聲至少低 6 dB');
  assert.ok(C.FAIL_LIMIT_DB <= -6, '限制器門檻');
});

// 12/01 背刺定格（docs/design/2026-12-01-backstab.md 做法乙）：放倒時鼓聲悶一下（只動濾波與增益，不停鼓）
test('背刺定格：悶下去要快、回來佔 dur 的一部分；0.3 秒也來得及悶下去再回來；放倒那一聲至少壓低 12 dB', () => {
  assert.ok(C.KILL_LP > 0 && C.KILL_LP < 1200, '悶＝低通');
  assert.ok(C.KILL_DB < 0, '悶的時候要壓低');
  for (const dur of [0.6, 0.3]) {
    const tin = Math.min(C.KILL_IN, dur * 0.25), tout = dur * C.KILL_OUT_FRAC;
    assert.ok(tin + tout < dur, dur + ' 秒時悶下去加回來要比 dur 短（中間有停住的一段）');
  }
  assert.ok(C.KILL_DUR_MIN <= 0.3 && C.KILL_DUR_MAX >= 0.6, '規則的 0.6、0.3 秒都在範圍內');
  assert.ok(20 * Math.log10(C.TAKEDOWN_GAIN) <= -12, '放倒那一聲壓低');
  assert.ok(C.TAKEDOWN_LIMIT_DB <= -12, '放倒那一聲的限制器門檻');
});

// 12/02 衛兵越近鼓越急（docs/design/2026-11-28-speed-and-gears.md 做法丙，試驗場 radar-lab.html）：只把 DRIVE 往 1 推，不動拍點
test('衛兵越近鼓越急：距離對急度的對照表（NEAR 內＝1、FAR 外＝0、中間單調）', () => {
  const rows = [0, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 20].map((d) => ({ 距離m: d, 急度: +A.radarUrge(d).toFixed(3), DRIVE底線03: +A.radarDrive(0.3, A.radarUrge(d)).toFixed(3) }));
  console.table(rows);
  assert.strictEqual(A.radarUrge(0), 1);
  assert.strictEqual(A.radarUrge(C.RADAR_NEAR), 1);
  assert.strictEqual(A.radarUrge(C.RADAR_FAR), 0);
  assert.strictEqual(A.radarUrge(C.RADAR_FAR + 5), 0);
  assert.strictEqual(A.radarUrge(NaN), 0);
  let prev = Infinity;
  for (let d = 0; d <= C.RADAR_FAR + 1; d += 0.25) { const u = A.radarUrge(d); assert.ok(u <= prev + 1e-12 && u >= 0 && u <= 1, 'd = ' + d); prev = u; }
  // 曲線大於 1：中點的急度低於一半（遠處變化小、靠近才明顯）
  assert.ok(A.radarUrge((C.RADAR_NEAR + C.RADAR_FAR) / 2) < 0.5);
});

test('衛兵越近鼓越急：急度 0 時 DRIVE 不變；急度 1 時推到 1；急度取整到 RADAR_STEP', () => {
  for (const b of [0, 0.3, 0.6, 1]) {
    assert.strictEqual(A.radarDrive(b, 0), b);
    assert.ok(Math.abs(A.radarDrive(b, 1) - (b + (1 - b) * C.RADAR_MAX)) < 1e-12);
    assert.ok(A.radarDrive(b, 0.5) >= b);
  }
  assert.strictEqual(A.radarDrive(0.3, C.RADAR_STEP * 0.4), 0.3, '小於半格的急度不動 DRIVE');
  assert.ok(C.RADAR_ATK > 0 && C.RADAR_REL >= C.RADAR_ATK, '退回不比變急快（脫險後慢慢退）');
  assert.ok(C.RADAR_NEAR < C.RADAR_FAR);
});
