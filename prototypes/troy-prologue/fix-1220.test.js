// 12/20 支援：Andy 試玩回報的三個問題＋Esc 叫不出暫停（jerry 代 Andy 回報）。
//   1. 穿牆：城牆畫得比擋路範圍厚（往城內多 0.8 公尺）、城門門板與塔凸進城內，貼牆時鏡頭進到牆裡、整片亮色塊。
//   2. 一個衛兵發現你時其他衛兵站著不動：地形甲下別區的衛兵沒醒，走到旁邊也是定格。
//   3. 被追時跑得贏衛兵：跑 5.2 公尺／秒比追兵 3 公尺／秒快。HUNT_NO_RUN 開著時被追不能跑。
//   4. Esc：claude.ai 試玩頁的 Esc 可能被外面的頁面拿走，多一個 P 鍵暫停。
// index.html 沒有 node 能跑的畫面，抽出純函式跑（cityWallVis、camClear），其餘做靜態檢查；實際畫面要在 Mac 看。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('./risset.js');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const body = (name) => {
  const i = html.indexOf('function ' + name + '(');
  assert.ok(i >= 0, '找不到 ' + name);
  let d = 0;
  for (let k = html.indexOf('{', i); k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); }
  throw new Error(name + ' 沒有結尾');
};
const TH = +html.match(/const CITY_WALL_TH = ([\d.]+);/)[1];
const GATE_OUT = +html.match(/const GATE_OUT = ([\d.]+);/)[1];
const CAM_PAD = +html.match(/const CAM_PAD = ([\d.]+);/)[1];
// eslint-disable-next-line no-new-func
const cityWallVis = new Function('CITY_WALL_TH', body('cityWallVis') + '; return cityWallVis;')(TH);
// eslint-disable-next-line no-new-func
const camClear = new Function('CAM_PAD', body('camClear') + '; return camClear;')(CAM_PAD);
const LEVELS = { final: require('./level-troy-final.js'), base: require('./level-troy.js'), demo: require('./level-troy-demo.js') };
const BODY_R = R.T.BODY_R;
const NEW = { TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', HOP_MODE: true, HOP_HUNT_ONLY: true, MANUAL_MASH: true, GATE_MODE: 'hits' };
const run = (g, t0, secs, inp) => { let t = t0; for (let i = 0, n = Math.round(secs * 60); i < n; i++) { t += 1 / 60; g.step(t, typeof inp === 'function' ? inp(t) : inp); } return t; };

test('穿牆：每面城牆畫出來的範圍，城內那一面和規則擋路的那一面切齊（不往城內加厚）', () => {
  assert.match(body('build'), /cityWallVis\(seg, w, sz\)/, '蓋城牆要用 cityWallVis');
  for (const [name, L] of Object.entries(LEVELS)) {
    const sz = L.size || { w: 60, h: 30 }, gate = L.gate;
    for (const w of L.walls.filter((o) => /界|城門牆/.test(o.name || ''))) {
      const segs = /城門牆/.test(w.name) && gate ? [[w.x0, w.z0, w.x1, gate.z0], [w.x0, gate.z1, w.x1, w.z1]] : [[w.x0, w.z0, w.x1, w.z1]];
      for (const s of segs) {
        const v = cityWallVis(s, w, sz);
        // 城內的點＝地圖範圍裡、離這面牆最近的一點；畫出來的範圍不能比規則矩形更靠城內
        if (w.z1 <= 0) assert.equal(v.z1, w.z1, name + ' ' + w.name);
        else if (w.z0 >= sz.h) assert.equal(v.z0, w.z0, name + ' ' + w.name);
        else if (w.x1 <= 0) assert.equal(v.x1, w.x1, name + ' ' + w.name);
        else if (w.x0 >= sz.w) assert.equal(v.x0, w.x0, name + ' ' + w.name);
        assert.ok(v.x1 - v.x0 >= s[2] - s[0] && v.z1 - v.z0 >= s[3] - s[1], '只會變大，不會比擋路範圍小（不然看得穿）');
        if (gate && /城門牆/.test(w.name)) assert.ok(v.z1 <= gate.z0 + 1e-9 || v.z0 >= gate.z1 - 1e-9, '城門缺口那一端不伸進門洞');
      }
    }
  }
});

test('穿牆：城門門板、釘頭和塔都在你站得到的地方之外（留 0.15 公尺以上給鏡頭）', () => {
  const L = LEVELS.final, gate = L.gate, wall = L.walls.find((w) => w.name === '城門牆');
  const stand = wall.x0 - BODY_R;                               // 玩家最靠城門能站到的 x
  const center = (gate.x0 + gate.x1) / 2 + GATE_OUT;            // 門往城外推 GATE_OUT
  const innermost = center - 0.33;                              // 門板內側鐵箍、釘頭最多往城內凸 0.33 公尺（buildGate）
  assert.ok(innermost - stand >= 0.15 - 1e-9, '門最凸處離你 ' + (innermost - stand).toFixed(2) + ' 公尺');
  assert.match(html, /const gx = gate\.x1 \+ 1\.75, gz0/, '塔中心往外 1.75（寬 3.4，城內那一面不凸進城牆）');
  assert.ok(gate.x1 + 1.75 - 3.4 / 2 >= wall.x0 - 1e-9);
});

test('穿牆的保險：鏡頭位置落進牆（外擴 CAM_PAD）就推到邊上；你站得到的地方都不推', () => {
  assert.ok(CAM_PAD < BODY_R, 'CAM_PAD 要小於身體半徑，平常站的地方才不會被推');
  const rects = LEVELS.final.walls.map((w) => ({ x0: w.x0, z0: w.z0, x1: w.x1, z1: w.z1 }));
  const inside = (x, z) => rects.some((r) => x > r.x0 - CAM_PAD + 1e-9 && x < r.x1 + CAM_PAD - 1e-9 && z > r.z0 - CAM_PAD + 1e-9 && z < r.z1 + CAM_PAD - 1e-9);
  let pushed = 0;
  // 你站得到的地方（離每面牆至少 BODY_R），鏡頭因為平滑追、晃動偏離 0.4 公尺以內：推完都不在牆裡
  const hits = (x, z, r) => rects.some((o) => { const cx = Math.max(o.x0, Math.min(x, o.x1)), cz = Math.max(o.z0, Math.min(z, o.z1)); return Math.hypot(x - cx, z - cz) < r; });
  for (let x = 0.05; x < 90; x += 0.37) for (let z = 0.05; z < 30; z += 0.41) {
    if (hits(x, z, BODY_R)) continue;
    for (const [ox, oz] of [[.4, 0], [-.4, 0], [0, .4], [0, -.4], [.28, .28], [-.28, .28], [.28, -.28], [-.28, -.28]]) {
      const c = camClear(x + ox, z + oz, rects);
      assert.ok(!inside(c.x, c.z), '推完不在牆裡：' + (x + ox).toFixed(2) + ',' + (z + oz).toFixed(2));
      if (c.x !== x + ox || c.z !== z + oz) pushed++;
    }
  }
  assert.ok(pushed > 0);
  // 規則讓你站的地方（離所有牆至少 BODY_R）不會被推
  const g = R.createLevel({ level: R.resolveLevel(LEVELS.final), startZone: 3, T: NEW }); g.step(0, {});
  const w = LEVELS.final.walls.find((o) => o.name === '城門牆');
  for (const [x, z] of [[w.x0 - BODY_R, 15], [w.x0 - BODY_R, 5], [1 + BODY_R - 1, 0 + BODY_R]]) {
    const c = camClear(x, z, rects); assert.equal(c.x, x); assert.equal(c.z, z);
  }
  assert.match(body('sync'), /camClear\(V\.dx, V\.dz, camRects\(L\)\)/, '每幀鏡頭位置過一次 camClear');
});

test('衛兵定住：地形甲下了木馬後，別區的衛兵也照常巡邏、偵測；腹中時照舊只有本區', () => {
  const lv = R.resolveLevel(LEVELS.final);
  const g = R.createLevel({ level: lv, startZone: 3, T: NEW }); g.step(0, {});
  const far = g.guards.find((q) => q.zone === 5 && q.route.length > 1);
  assert.ok(far.active, '第 3 區時第 5 區的衛兵也醒著');
  const x0 = far.x, z0 = far.z;
  run(g, 0, 8, {});
  assert.ok(Math.hypot(far.x - x0, far.z - z0) > 1, '他照常巡邏');
  // 關掉 OPEN_ALL_ACTIVE：回到舊行為（別區定住）
  const g2 = R.createLevel({ level: lv, startZone: 3, T: Object.assign({}, NEW, { OPEN_ALL_ACTIVE: false }) }); g2.step(0, {});
  assert.ok(!g2.guards.find((q) => q.id === far.id).active);
  // 腹中：只有本區（木馬下的衛兵等你下馬才動，教學 C 的節奏不變）
  const gb = R.createLevel({ level: lv, startZone: 1, T: Object.assign({ HORSE_MODE: true }, NEW) }); gb.step(0, {});
  assert.ok(gb.guards.every((q) => !q.active), '腹中時沒有衛兵醒著');
});

test('衛兵定住：被追時，隔壁區的衛兵照常巡邏（修前站著不動，等你走進他那一區才醒）', () => {
  const lv = R.resolveLevel(LEVELS.final);
  const moved = (all) => {
    const g = R.createLevel({ level: lv, startZone: 4, T: Object.assign({}, NEW, { REFLEX_MAX: 0, OPEN_ALL_ACTIVE: all }) }); g.step(0, {});
    g.forceHunt('g4a');
    const o = g.guards.find((q) => q.zone === 5 && q.route.length > 1), x0 = o.x, z0 = o.z;
    run(g, 0, 6, {});
    return Math.hypot(o.x - x0, o.z - z0);
  };
  assert.ok(moved(false) < 1e-6, '修前：定住');
  assert.ok(moved(true) > 1, '修後：照常走');
});

test('跑贏衛兵：HUNT_NO_RUN 開著時，被追按住 Shift 也不會跑；沒被追照舊能跑', () => {
  const lv = R.resolveLevel(LEVELS.final);
  for (const hunted of [false, true]) {
    const g = R.createLevel({ level: lv, startZone: 4, T: Object.assign({}, NEW, { HUNT_NO_RUN: true, REFLEX_MAX: 0 }) }); g.step(0, {});
    for (const q of g.guards) if (!hunted || q.id !== 'g4a') { q.state = 'down'; q.active = false; }
    g.player.x = 38; g.player.z = 12;
    if (hunted) g.forceHunt('g4a');
    let ran = false;
    run(g, 0, 1.5, () => { if (g.player.running) ran = true; return { mx: 1, mz: 0, run: true }; });
    assert.equal(ran, !hunted, hunted ? '被追時不能跑' : '沒被追能跑');
  }
  assert.match(html, /if \(URLQ\.get\('huntrun'\) !== 'old'\) opts\.T\.HUNT_NO_RUN = true;/, '整關預設開，?huntrun=old 退回');
});

test('跑贏衛兵：空曠的街上追兵在背後 2 公尺，按住 Shift 一路跑——修前 12 秒內甩開 50 公尺，修後被抓', () => {
  const L = JSON.parse(JSON.stringify(LEVELS.final));
  L.walls = L.walls.filter((w) => /界|城門牆/.test(w.name)); L.shadows = []; L.guards = L.guards.filter((q) => q.id === 'g4a');
  const lv = R.resolveLevel(L);
  const flee = (noRun) => {
    const g = R.createLevel({ seed: 1, level: lv, startZone: 4, T: Object.assign({}, NEW, { REFLEX_MAX: 0, HUNT_NO_RUN: noRun }) }); g.step(0, {});
    const q = g.guards.find((o) => o.id === 'g4a');
    g.player.x = 20; g.player.z = 15; q.x = 18; q.z = 15; q.route = [{ x: 18, z: 15 }];
    g.forceHunt('g4a');
    let t = 0, gap = 0;
    while (t < 12 && g.phase === 'play' && g.player.x < 84) { t += 1 / 60; g.step(t, { mx: 1, mz: 0, run: true }); if (t > 1.2) gap = Math.max(gap, Math.hypot(q.x - g.player.x, q.z - g.player.z)); }
    return { caught: g.phase === 'fail', gap };
  };
  const before = flee(false), after = flee(true);
  assert.ok(!before.caught && before.gap > 30, '修前跑贏：拉開 ' + before.gap.toFixed(1));
  assert.ok(after.caught && after.gap < 3, '修後被抓：最遠 ' + after.gap.toFixed(1));
});

test('跑贏衛兵：被追時的提示改教小衝，不再叫你按 Shift 跑', () => {
  const g = R.createLevel({ level: R.resolveLevel(LEVELS.final), startZone: 3, T: Object.assign({}, NEW, { HUNT_NO_RUN: true }) });
  assert.ok(!/Shift 跑開/.test(JSON.stringify(g.hintText ? g.hintText : '')));
  assert.match(html, /hunted: \(\) => K\(\)\.HUNT_NO_RUN \? \['被追了：空白鍵 小衝，躲進暗處'/);
});

test('Esc 叫不出暫停：P 鍵也能暫停／繼續，按鍵說明寫 Esc 或 P', () => {
  assert.match(html, /if \(e\.code === 'Escape' \|\| \(e\.code === 'KeyP' && !e\.repeat\)\) \{ if \(paused/);
  assert.match(html, /<kbd>Esc<\/kbd> 或 <kbd>P<\/kbd><\/dt><dd>暫停/);
});
