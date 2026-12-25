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
 *   前面加 h- ＝像真人的版本（12/25，human-player.js）：h-skilled、h-normal、h-nokill。踩拍誤差、會不會避人都一樣，只多了轉頭速度、反應時間、屏息最短按住、看不到就不知道衛兵在哪。
 * 每局另外記一份行為（human-range.js），--report 會印行為表；超出真人做得到的範圍，過關率前面標「不可用」。
 * blind 和 --idle 是「找洞」用的，不是真人，另外印一張表，不叫過關率。
 * 一局一條命，過了這一區就算過；180 秒沒過算逾時。
 * --hum '{"TURN_V":1000}' 只改 h- 玩家的參數（human-player.js 的 H0），拆開看哪一項影響最大；一樣要配 --tag 或另一個 --out。
 * h-mash 每秒亂按 3 下、不避人；h-mash-avoid 亂按但會避人（12/25，看踩拍有沒有用）。
 * --beat soft｜road 開踩拍試玩版（road＝soft 加出口前的衛兵，feat-roadguard.js）；--road 只換衛兵。都要配 --tag 或另一個 --out。
 * --wait 10 開始前先憋氣站 0～10 秒（每局不同），衛兵走到哪就不固定，比較接近第一次玩的人。
 * --set '{"guards":{"g6a":{"route":[...]}},"T":{"CONTACT_MODE":null}}' 只在記憶體裡試改（配 --tag 名稱），不動檔案。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Bots = require('./troy-bots.js'), R = Bots.R;
const { makeFeetWorld, PAGE_T } = require('./feet-player.js');   // 左右腳程式玩家：和整關流程檢查（tools/flow-full.mjs）共用
const { makeHumanWorld } = require('./human-player.js');
const { makeAudit, summarize, judge, LABELS } = require('./human-range.js');
const LEVEL_SRC = require('../../prototypes/troy-prologue/level-troy-final.js');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] === undefined || /^--/.test(process.argv[i + 1]) ? true : process.argv[i + 1]); };
const OUT = arg('out', null), N = +arg('n', 200), TAG = arg('tag', ''), SET = JSON.parse(arg('set', '{}'));
const [SH, SHN] = String(arg('shard', '0/1')).split('/').map(Number);
const ZONES = String(arg('zones', '1,2,3,4,5,6,7')).split(',').map(Number);
const PLAYERS = { skilled: { sigma: 0.05, avoid: true, kill: true, waitP: +arg('waitp', 0.6) }, normal: { sigma: 0.12, avoid: true, kill: true, waitP: +arg('waitp', 0.6) }, nokill: { sigma: 0.12, avoid: true, waitP: +arg('waitp', 0.6) }, blind: { sigma: 0.12, avoid: false } };
for (const k of ['skilled', 'normal', 'nokill']) PLAYERS['h-' + k] = { ...PLAYERS[k], human: JSON.parse(arg('hum', 'true')) };
PLAYERS['h-mash'] = { sigma: 0.12, hz: 3, human: PLAYERS['h-normal'].human };   // 慢慢亂按：每秒 3 下、不聽鼓、不避人
PLAYERS['h-mash-avoid'] = { ...PLAYERS['h-normal'], hz: 3 };                      // 同上，但會避人
const HOLE = new Set(['blind', 'h-mash']);   // 找洞用的玩家
const USE = String(arg('players', 'skilled,normal,nokill,blind')).split(',');
if (!OUT) { console.error('要給 --out <資料夾>'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });

// 正式整關的開關（index.html newGame() 沒帶網址參數時的樣子）
const BEAT = arg('beat', ''), ROAD = BEAT === 'road' || !!arg('road'), WAIT = +arg('wait', 0);
if (BEAT && !['soft', 'road'].includes(BEAT)) { console.error('--beat 只認 soft、road'); process.exit(1); }
const T = Object.assign({}, PAGE_T, BEAT ? { FLOW_MODE: true, FAR_MODE: true, ...require('../../prototypes/troy-prologue/feat-beatflow.js').SOFT } : {}, SET.T || {});
const src = JSON.parse(JSON.stringify(LEVEL_SRC));
for (const [id, o] of Object.entries(SET.guards || {})) { const q = src.guards.find((g) => g.id === id); if (!q) throw new Error('沒有衛兵 ' + id); Object.assign(q, o); }
for (const [name, o] of Object.entries(SET.shadows || {})) { const s = src.shadows.find((x) => x.name === name); if (!s) throw new Error('沒有影子 ' + name); Object.assign(s, o); }
for (const [id, o] of Object.entries(SET.zones || {})) Object.assign(src.zones.find((z) => z.id === +id), o);
const level = ROAD ? require('../../prototypes/troy-prologue/feat-roadguard.js').apply(R.resolveLevel(src)) : R.resolveLevel(src), BO = Bots.forBotLevel(level);
const makePlayer = makeFeetWorld(R, Bots.makeBot, level, BO), makeHuman = makeHumanWorld(R, level, makePlayer);
function runOne(zone, seed, P, idle) {
  const jit = seed % 2 === 1, jr = R.mulberry32(seed * 7 + 3), t0 = (seed * 1.37) % 10;
  const g = R.createLevel({ t0, seed, level, T, startZone: zone });
  const player = idle ? () => ({}) : (P.human ? makeHuman : makePlayer)(seed, P), audit = idle ? null : makeAudit(level, makeHuman.sees);
  const hold = idle ? 0 : WAIT * R.mulberry32(seed * 31 + 5)(), near = () => g.guards.some((q) => q.active && Math.hypot(q.x - g.player.x, q.z - g.player.z) < 8);
  let t = 2, hunts = 0, checks = 0, first = null; g.step(t, {}); if (g.phase === 'intro') g.step(t, { start: true });
  const lim = idle ? 92 : 182;
  while (g.phase === 'play' && t < lim && g.zone <= zone) {
    t += jit ? 1 / 144 + jr() * (1 / 30 - 1 / 144) : 1 / 60;
    const inp = t - 2 < hold ? { breath: near() && g.player.breathT < g.T.BREATH_MAX - 0.4 } : player(g); if (audit && t - 2 >= hold) audit.frame(g, inp, player.know ? player.know() : null);
    g.step(t, inp);
    for (const e of g.drain()) if (e.type === 'sfx') {
      if (e.a === 'hunt') { hunts++; if (!first) first = [+g.player.x.toFixed(1), +g.player.z.toFixed(1)]; } else if (e.a === 'check_start') checks++;
    }
  }
  const pass = !idle && (g.phase === 'win' || (g.phase === 'play' && g.zone > zone)), pl = g.player;
  let near = null, nd = 1e9; for (const q of g.guards) if (q.active) { const d = Math.hypot(q.x - pl.x, q.z - pl.z); if (d < nd) { nd = d; near = q.id; } }
  return { s: seed, pass, t: +(t - 2).toFixed(1), end: pass ? 'pass' : g.phase === 'fail' ? g.failCause || g.failCode : idle ? 'safe' : 'timeout', code: g.failCode || null,
    x: +pl.x.toFixed(1), z: +pl.z.toFixed(1), zone: g.zone, near, hunts, checks, first, hid: !!pl.hidden, b: audit ? audit.result() : undefined };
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
  const groups = [['甲　真人模擬（過關率；和真人的落差還沒校正）', (p) => !p.idle && !HOLE.has(p.who)], ['乙　找洞（不是真人；看有幾成鑽得過或站得住）', (p) => p.idle || HOLE.has(p.who)]];
  for (const [title, want] of groups) {
  const list = cases.filter(([name, , , idle]) => want({ idle, who: name.replace(/^z\d+-/, '') })); if (!list.some(([name]) => load(name).length)) continue;
  console.log('\n' + title + '\n\n| 情況 | 局 | ' + (title[0] === '甲' ? '過關率' : '鑽得過') + '（95% 範圍） | 過的人中位秒數 | 被追過 | 失敗原因 | 失敗位置（2 公尺格） | 最近的衛兵 |\n|---|---|---|---|---|---|---|---|');
  for (const [name, , , idle] of list) {
    const r = load(name), n = r.length; if (!n) continue;
    const ok = r.filter((x) => idle ? x.end === 'safe' : x.pass), bad = r.filter((x) => !ok.includes(x)), p = ok.length / n, z = 1.96, d = 1 + z * z / n;
    const c = (p + z * z / 2 / n) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / 4 / n / n) / d;
    const j = !idle && title[0] === '甲' && r[0].b ? judge(summarize(r.map((x) => x.b))) : [];
    console.log(`| ${name} | ${n} | ${j.length ? '**不可用** ' : ''}${(p * 100).toFixed(1)}%（${((c - h) * 100).toFixed(0)}～${((c + h) * 100).toFixed(0)}） | ${idle ? '—' : med(ok.map((x) => x.t))} | ${(r.filter((x) => x.hunts).length / n * 100).toFixed(0)}% | ${top(bad.map((x) => x.end), 5)} | ${top(bad.map((x) => `(${2 * Math.floor(x.x / 2)},${2 * Math.floor(x.z / 2)})`), 4)} | ${top(bad.map((x) => x.near))} |`);
  }
  }
  // 行為表：每一項都要落在真人做得到的範圍；粗體＝超出
  const keys = Object.keys(LABELS), rows = cases.filter((c) => !c[3] && !HOLE.has(c[0].replace(/^z\d+-/, ''))).map(([name]) => [name, load(name).filter((x) => x.b).map((x) => x.b)]).filter(([, b]) => b.length);
  if (rows.length) {
    console.log('\n行為表（粗體＝超出真人範圍）\n\n| 情況 | ' + keys.map((k) => LABELS[k].text).join(' | ') + ' |\n|---|' + keys.map(() => '---|').join(''));
    for (const [name, b] of rows) { const s = summarize(b), bad = new Set(judge(s)); console.log('| ' + name + ' | ' + keys.map((k) => (s[k] == null ? '—' : bad.has(k) ? '**' + s[k] + '**' : s[k])).join(' | ') + ' |'); }
  }
}
