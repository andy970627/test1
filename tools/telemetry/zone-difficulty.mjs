#!/usr/bin/env node
/* 各區難度量測（只量，不改規則）：正式整關的設定，每區從區起點單獨跑很多局。
 *
 *   node tools/telemetry/zone-difficulty.mjs --out <資料夾> [--n 200] [--zones 1,2,3] [--players ...] [--shard 0/4]
 *   node tools/telemetry/zone-difficulty.mjs --out <資料夾> --idle            # 各區起點站著不動 90 秒
 *   node tools/telemetry/zone-difficulty.mjs --out <資料夾> --report          # 只印彙整表
 *
 * 分段存檔：每局一行寫進 <out>/<情況>.jsonl，重跑會跳過已經有的種子，中途停了直接重下同一個指令。
 * 程式玩家（左右腳交替，一下＝一步）：對準每個踩得到的鼓點按，按的時刻加上高斯誤差。
 *   skilled 踩拍誤差 0.05 秒、會避人、會下手；normal 0.12 秒、其餘相同；
 *   nokill 同 normal，但不知道第 5 區可以從背後下手；blind 0.12 秒、不避人（照路線直走，等於最差情況）。
 *   「會避人」＝下一步會走進衛兵當下看得到的範圍或身體 1.1 公尺內就停下、衛兵靠近就往空的方向退、火把顯示起疑過半就停下憋氣。
 * 一局一條命，過了這一區就算過；180 秒沒過算逾時。
 * --set '{"guards":{"g6a":{"route":[...]}},"T":{"CONTACT_MODE":null}}' 只在記憶體裡試改（配 --tag 名稱），不動檔案。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Bots = require('./troy-bots.js'), R = Bots.R;
const LEVEL_SRC = require('../../prototypes/troy-prologue/level-troy-final.js');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] === undefined || /^--/.test(process.argv[i + 1]) ? true : process.argv[i + 1]); };
const OUT = arg('out', null), N = +arg('n', 200), TAG = arg('tag', ''), SET = JSON.parse(arg('set', '{}'));
const [SH, SHN] = String(arg('shard', '0/1')).split('/').map(Number);
const ZONES = String(arg('zones', '1,2,3,4,5,6,7')).split(',').map(Number);
const PLAYERS = { skilled: { sigma: 0.05, avoid: true, kill: true, waitP: +arg('waitp', 0.6) }, normal: { sigma: 0.12, avoid: true, kill: true, waitP: +arg('waitp', 0.6) }, nokill: { sigma: 0.12, avoid: true, waitP: +arg('waitp', 0.6) }, blind: { sigma: 0.12, avoid: false } };
const USE = String(arg('players', 'skilled,normal,nokill,blind')).split(',');
if (!OUT) { console.error('要給 --out <資料夾>'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });

// 正式整關的開關（index.html newGame() 沒帶網址參數時的樣子）
const T = Object.assign({ COVER_MODE: true, GATE_MODE: 'hits', TERRAIN_MODE: 'open', STEP_MODE: 'manual', MANUAL_TRIGGER: 'light', HUNT_MODE: 'mgs', HOP_MODE: true, HOP_HUNT_ONLY: true,
  HUNT_NO_RUN: true, MANUAL_MASH: true, HUNT_HOLD_WALK: true, CONTACT_MODE: 'mix', FEET_MODE: true, HORSE_MODE: true }, SET.T || {});
const src = JSON.parse(JSON.stringify(LEVEL_SRC));
for (const [id, o] of Object.entries(SET.guards || {})) { const q = src.guards.find((g) => g.id === id); if (!q) throw new Error('沒有衛兵 ' + id); Object.assign(q, o); }
for (const [name, o] of Object.entries(SET.shadows || {})) { const s = src.shadows.find((x) => x.name === name); if (!s) throw new Error('沒有影子 ' + name); Object.assign(s, o); }
for (const [id, o] of Object.entries(SET.zones || {})) Object.assign(src.zones.find((z) => z.id === +id), o);
const level = R.resolveLevel(src), BO = Bots.forBotLevel(level);
const solids = level.walls.flatMap((w) => w.walkCore || [w]);
const blocked = (x, z) => x < 0.3 || z < 0.3 || x > level.size.w - 0.3 || z > level.size.h - 0.3 || solids.some((w) => x > w.x0 - 0.3 && x < w.x1 + 0.3 && z > w.z0 - 0.3 && z < w.z1 + 0.3);
const hidden = (x, z) => level.shadows.some((s) => x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1);

const clear = (ax, az, bx, bz) => { const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25)); for (let k = 1; k <= n; k++) if (blocked(ax + (bx - ax) * k / n, az + (bz - az) * k / n)) return false; return true; };

// 走的路線：botRoute 的最後一點換成「缺口前 1 公尺」和「缺口後 1.6 公尺」兩點，才會先對準缺口再穿過去
const ROUTES = level.zones.map((z) => {
  const w = (z.botRoute || []).slice(), e = z.exit;
  if (!e || e.kind !== 'rect') return w;
  const gz = (e.rect.z0 + e.rect.z1) / 2, wx = e.rect.x0 + 0.5;
  return w.filter((q) => q.x < wx - 0.8).concat([{ x: wx - 1, z: gz }, { x: wx + 1.6, z: gz }]);
});

// 找路：每個路線點一張「走到那裡還有多遠」的格子圖（0.25 公尺一格），不管人在哪都知道往哪走，不會頂著牆或在兩點間來回
const GS = 0.25, GW = Math.ceil(level.size.w / GS), GH = Math.ceil(level.size.h / GS), WALL = new Uint8Array(GW * GH), FIELD = new Map();
for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) WALL[j * GW + i] = blocked((i + 0.5) * GS, (j + 0.5) * GS) ? 1 : 0;
const cell = (x, z) => Math.min(GH - 1, Math.max(0, Math.floor(z / GS))) * GW + Math.min(GW - 1, Math.max(0, Math.floor(x / GS)));
function field(x, z) {
  const key = x + ',' + z; if (FIELD.has(key)) return FIELD.get(key);
  const D = new Float32Array(GW * GH).fill(1e9), B = [[cell(x, z)]]; D[B[0][0]] = 0;
  for (let b = 0; b < B.length; b++) for (const c of B[b] || []) {   // 分桶的最短路（一桶一格）
    if (Math.floor(D[c]) !== b) continue;
    const i = c % GW, j = (c - i) / GW;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj || i + di < 0 || j + dj < 0 || i + di >= GW || j + dj >= GH) continue;
      const n = c + dj * GW + di; if (WALL[n] || (di && dj && (WALL[c + di] || WALL[c + dj * GW]))) continue;
      const d = D[c] + (di && dj ? Math.SQRT2 : 1); if (d < D[n] - 1e-4) { D[n] = d; (B[Math.floor(d)] = B[Math.floor(d)] || []).push(n); }
    }
  }
  FIELD.set(key, D); return D;
}
// 往目標走時現在該朝哪：沿最短路往前看，取 3 公尺內直線走得到的最遠一點
function toward(x, z, w) {
  if (clear(x, z, w.x, w.z)) return [w.x - x, w.z - z];
  const D = field(w.x, w.z); let c = cell(x, z), best = null;
  for (let k = 0; k < 14; k++) {
    let n = c; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const q = c + dj * GW + di; if (D[q] < D[n]) n = q; }
    if (n === c) break; c = n;
    const cx = (c % GW + 0.5) * GS, cz = (Math.floor(c / GW) + 0.5) * GS;
    if (!best || clear(x, z, cx, cz)) best = [cx - x, cz - z];
  }
  return best || [w.x - x, w.z - z];
}

const TK = BO.takedown || BO.tk || null;

/* 平常：照關卡的 botRoute 走，每一步對準下一個踩得到的鼓點（人聽得出節奏，會預先對），加上誤差；
 *   等待時若衛兵在聽得到呼吸的距離就屏息，最響一擊的掩護窗裡路夠長就衝一次。
 * 被查看、被追、起疑安撫、補救拍：交給規則測試共用的程式玩家（bot.js makeBot），它想踏步時一樣要經過腳鍵和誤差。
 * 不用 makeBot 走平常那一段，因為它在衛兵背後 2.5 公尺內就不敢踩拍、只會站著憋氣到被聽見，人不會這樣玩。 */
function makePlayer(seed, P) {
  const bot = Bots.makeBot(Object.assign({ cover: true }, BO));
  const rng = R.mulberry32(seed * 131 + 17);
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, rng()))) * Math.cos(2 * Math.PI * rng());
  let foot = 'R', press = null, src = '', lastPress = -9, lat = null, bd = 1, wi = 0, zone = -1, dashT = -9, hitT = -9, wary = false, src2 = '';
  const aimRoute = (g, t) => {
    if (g.cycle.blind) return Math.max(t, lastPress + 0.3);
    let a = null; const from = Math.max(t, lastPress + 0.4);
    for (let u = from; u < from + 1.5; u += 0.02) {
      const ok = R.stepMasked(u, g);
      if (ok && a == null) a = u;
      if (a != null && (!ok || u - a > 0.4)) return Math.max(t, (a + u) / 2 + gauss() * P.sigma);
    }
    return a == null ? null : Math.max(t, a + gauss() * P.sigma);
  };
  return (g) => {
    const t = g.time, pl = g.player, K = g.T;
    if (pl.inBelly) {   // 腹中：前後走到同伴開門，再走到暗門
      if (g.belly && !g.belly.open && !g.belly.ready) { if (pl.x > 9.6) bd = -1; if (pl.x < 7) bd = 1; lat = { mx: bd, mz: 0 }; }
      else { const d = 11 - pl.x; lat = Math.abs(d) > 0.3 ? { mx: Math.sign(d), mz: 0 } : null; }
      if (!lat) return {};
      if (press == null) press = aimRoute(g, t);
      return fire(g, t, { mx: lat.mx, mz: 0 });
    }
    const act = g.guards.filter((q) => q.active && q.state !== 'down');
    if (g.zone !== zone) { zone = g.zone; const w = ROUTES[zone]; wi = 0; if (pl.x > level.zones[zone].start.x + 2) wi = w.length - 1; }   // 被趕回上一區時已在出口旁，直接再走出口
    const b = bot(g);   // 每幀都問，讓它自己的狀態跟得上
    if (g.hunted || g.panic.active || g.reflex || act.some((q) => q.state !== 'patrol')) {
      if (src !== 'bot') { src = 'bot'; press = null; }
      if (b.mx || b.mz) { lat = { mx: b.mx, mz: b.mz }; if (press == null && t - lastPress >= 0.28) press = g.cycle.blind || g.hunted ? t : t + K.STEP_WIN + Math.abs(gauss()) * P.sigma; }
      return fire(g, t, b);
    }
    if (src !== 'route') { src = 'route'; press = null; }
    const W = ROUTES[zone], gate = zone === level.zones.length - 1;
    const near = Math.min(1e9, ...act.map((q) => Math.hypot(q.x - pl.x, q.z - pl.z)));
    const breath = () => (pl.breathT < K.BREATH_MAX - 0.4 && t - lastPress > 0.6 && act.some((q) => Math.hypot(q.x - pl.x, q.z - pl.z) <= R.radiusAt(Math.min(1, g.cycle.p + 0.05), false, K) * K.BREATH_HEAR + 0.8));
    // 一步約 0.9 公尺，踩不到正中間：離路線點 1.1 公尺內就算到了（門閂那點要到 0.8 公尺內）
    while (wi < W.length - 1 && Math.hypot(W[wi].x - pl.x, W[wi].z - pl.z) < 1.1) wi++;
    if (gate && wi === W.length - 1 && Math.hypot(W[wi].x - pl.x, W[wi].z - pl.z) < 0.8) wi = W.length;
    if (wi >= W.length) {   // 門閂旁：每個最響一擊推一下，其他時候等
      if (g.cycle.blind && t - hitT > 1.2) { hitT = t; return { takedown: true }; }
      press = null; return { breath: breath() };
    }
    let [dx, dz] = toward(pl.x, pl.z, W[wi]);
    let m = Math.hypot(dx, dz) || 1; dx /= m; dz /= m;
    // 第 5 區教「致命一擊」：會玩的人在站崗衛兵背後 4.2 公尺等最響一擊，一響就衝過去下手（不避人的那種直接走過去）
    const tg = P.kill && TK && TK.zone === zone ? act.find((q) => q.id === TK.id) : null;
    if (tg && tg.x > pl.x - 1) {
      const d = Math.hypot(tg.x - pl.x, tg.z - pl.z), ux = (tg.x - pl.x) / d, uz = (tg.z - pl.z) / d;
      if (g.cycle.blind && d < 5) {
        if (d <= K.TAKEDOWN_R) { press = null; return { takedown: true }; }
        if (d >= 3.8 && t - dashT > 3 && clear(pl.x, pl.z, tg.x - ux, tg.z - uz)) { dashT = t; lastPress = t; press = null; return { mx: ux, mz: uz, dash: true }; }
        lat = { mx: ux, mz: uz }; if (press == null || src2 !== 'kill') { src2 = 'kill'; press = Math.max(t, lastPress + 0.3); }
        return fire(g, t, {});
      }
      src2 = '';
      if (d < 4.7) { press = null; return { breath: breath() }; }
    }
    if (P.avoid) {
      // 看火把燈號：有人起疑過半就停下憋氣，等他降回兩成五再走（掩護窗裡照走）
      const su = Math.max(0, ...act.map((q) => q.susp)); if (su > 0.5) wary = true; else if (su < 0.25) wary = false;
      if (wary && !g.cycle.blind) { press = null; return { breath: pl.breathT < K.BREATH_MAX - 0.4 }; }
      const see = Math.max(2.6, R.radiusAt(Math.min(1, g.cycle.p + 0.05), false, K) + 0.6);   // 衛兵現在看得到多遠（畫面上的圈），再留 0.6 公尺
      const bad = (x, z) => act.some((q) => {
        const d = Math.hypot(q.x - x, q.z - z); if (d < 1.1) return true; if (d > see || hidden(x, z)) return false;
        const f = R.forward(q.yaw); return R.angDiff(Math.atan2(x - q.x, z - q.z), Math.atan2(f.x, f.z)) < K.FOV + 0.15;
      });
      if (bad(pl.x, pl.z)) {   // 已經太近：往最空的方向退
        let best = null, bs = -1e9;
        for (let k = 0; k < 12; k++) {
          const a = k * Math.PI / 6, x = pl.x + Math.sin(a) * 1.2, z = pl.z + Math.cos(a) * 1.2;
          if (!clear(pl.x, pl.z, x, z)) continue;
          const v = Math.min(...act.map((q) => Math.hypot(q.x - x, q.z - z))) + (hidden(x, z) ? 0.8 : 0) - (bad(x, z) ? 1 : 0);
          if (v > bs) { bs = v; best = [Math.sin(a), Math.cos(a)]; }
        }
        if (best) { dx = best[0]; dz = best[1]; m = 1.2; }
      } else if (near < see + 2 && [0.7, 1.4].some((k) => bad(pl.x + dx * k, pl.z + dz * k))) { press = null; return { breath: breath() }; }   // 前面會被看到：等他走開
    }
    if (P.avoid && !g.cycle.blind && g.cycle.p > P.waitP && near < 5) { press = null; return { breath: breath() }; }   // 節奏快到衛兵耳朵最尖、附近又有人：站住憋氣，等最響一擊
    if (g.cycle.blind && m > 3.2 && t - dashT > 3 && clear(pl.x, pl.z, pl.x + dx * 3, pl.z + dz * 3) &&
      act.every((q) => [1, 2, 3].every((k) => Math.hypot(q.x - pl.x - dx * k, q.z - pl.z - dz * k) > (P.avoid ? 2 : 0)))) { dashT = t; lastPress = t; press = null; return { mx: dx, mz: dz, dash: true }; }
    lat = { mx: dx, mz: dz };
    if (press == null) press = aimRoute(g, t);
    return fire(g, t, { mx: 0, mz: 0, breath: press != null && press - t > 0.15 && breath() });
  };
  function fire(g, t, inp) {
    if (press != null && lat && t >= press) {   // 決定要踏了就踏下去；當下若正在屏息就放開
      foot = foot === 'L' ? 'R' : 'L'; inp.mx = lat.mx; inp.mz = lat.mz; inp.breath = false;
      if (!inp.dash) { inp.foot = foot; inp.footAt = t; }
      lastPress = t; press = null;
    }
    return inp;
  }
}
function runOne(zone, seed, P, idle) {
  const jit = seed % 2 === 1, jr = R.mulberry32(seed * 7 + 3), t0 = (seed * 1.37) % 10;
  const g = R.createLevel({ t0, seed, level, T, startZone: zone });
  const player = idle ? () => ({}) : makePlayer(seed, P);
  let t = 2, hunts = 0, checks = 0, first = null; g.step(t, {}); if (g.phase === 'intro') g.step(t, { start: true });
  const lim = idle ? 92 : 182;
  while (g.phase === 'play' && t < lim && g.zone <= zone) {
    t += jit ? 1 / 144 + jr() * (1 / 30 - 1 / 144) : 1 / 60;
    g.step(t, player(g));
    for (const e of g.drain()) if (e.type === 'sfx') {
      if (e.a === 'hunt') { hunts++; if (!first) first = [+g.player.x.toFixed(1), +g.player.z.toFixed(1)]; } else if (e.a === 'check_start') checks++;
    }
  }
  const pass = !idle && (g.phase === 'win' || (g.phase === 'play' && g.zone > zone)), pl = g.player;
  let near = null, nd = 1e9; for (const q of g.guards) if (q.active) { const d = Math.hypot(q.x - pl.x, q.z - pl.z); if (d < nd) { nd = d; near = q.id; } }
  return { s: seed, pass, t: +(t - 2).toFixed(1), end: pass ? 'pass' : g.phase === 'fail' ? g.failCause || g.failCode : idle ? 'safe' : 'timeout', code: g.failCode || null,
    x: +pl.x.toFixed(1), z: +pl.z.toFixed(1), zone: g.zone, near, hunts, checks, first, hid: !!pl.hidden };
}

const file = (name) => path.join(OUT, (TAG ? TAG + '_' : '') + name);
const load = (name) => fs.readdirSync(OUT).filter((f) => f.startsWith((TAG ? TAG + '_' : '') + name + '.')).flatMap((f) => fs.readFileSync(path.join(OUT, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const cases = arg('idle') ? ZONES.map((z) => ['z' + z + '-idle', z, null, true]) : ZONES.flatMap((z) => USE.map((p) => ['z' + z + '-' + p, z, PLAYERS[p], false]));

if (!arg('report')) for (const [name, z, P, idle] of cases) {
  const done = new Set(load(name).map((r) => r.s)), f = file(name + '.' + SH + '.jsonl');
  for (let s = 1; s <= N; s++) if (s % SHN === SH && !done.has(s)) fs.appendFileSync(f, JSON.stringify(runOne(z, s, P, idle)) + '\n');
}
else {
  const top = (a, n = 3) => { const c = {}; for (const k of a) c[k] = (c[k] || 0) + 1; return Object.entries(c).sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => k + ' ×' + v).join('、') || '—'; };
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  console.log('| 情況 | 局 | 過關率（95% 範圍） | 過的人中位秒數 | 被追過 | 失敗原因 | 失敗位置（2 公尺格） | 最近的衛兵 |\n|---|---|---|---|---|---|---|---|');
  for (const [name, , , idle] of cases) {
    const r = load(name), n = r.length; if (!n) continue;
    const ok = r.filter((x) => idle ? x.end === 'safe' : x.pass), bad = r.filter((x) => !ok.includes(x)), p = ok.length / n, z = 1.96, d = 1 + z * z / n;
    const c = (p + z * z / 2 / n) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / 4 / n / n) / d;
    console.log(`| ${name} | ${n} | ${(p * 100).toFixed(1)}%（${((c - h) * 100).toFixed(0)}～${((c + h) * 100).toFixed(0)}） | ${idle ? '—' : med(ok.map((x) => x.t))} | ${(r.filter((x) => x.hunts).length / n * 100).toFixed(0)}% | ${top(bad.map((x) => x.end), 5)} | ${top(bad.map((x) => `(${2 * Math.floor(x.x / 2)},${2 * Math.floor(x.z / 2)})`), 4)} | ${top(bad.map((x) => x.near))} |`);
  }
}
