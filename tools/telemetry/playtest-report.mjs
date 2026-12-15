#!/usr/bin/env node
/* 試玩報告頁（量測與驗收，11/30）：每次試玩（自己或別人）匯出後，一行指令整理成「一次試玩一份」，之後做簡報、期末報告直接拿來用。
 *
 *   node tools/telemetry/playtest-report.mjs <匯出數據.json> --who P1 [--video 錄影檔] [--note 備註.txt | --note-text "一段話"] [--map final|demo|default] [--out-root docs/process/playtests] [--run latest|第幾局|runId]
 *     匯出檔有多局時預設寫最新的一局，--run 可改
 *   node tools/telemetry/playtest-report.mjs --demo        # 程式玩家跑一局當示範（同 playtest-summary.mjs --demo）
 *
 * 輸出到 <out-root>/<日期>-<代號>/（同日同代號已有別局的報告就用 -2、-3…，不覆蓋；同一局重跑寫回原資料夾；沒有 run 標籤的舊報告按內容認，認不出就另存並在 summary.md 註明）：
 *   summary.md   各段時間、被抓幾次與原因、在哪被抓、可能迷路、走出木馬花幾秒、和程式玩家基準比較、值得錄機器玩家對照的段落
 *   zones.svg    各段時間長條（灰＝程式玩家基準）
 *   catches.svg  被抓位置散點（玩家座標；舊資料或程式玩家退回衛兵座標近似，實心＝玩家、空心＝衛兵）
 *   備註原文附在 summary.md 末段；影片只寫路徑與時間點，不複製進 git。
 *   注意：同一局重跑、寫回舊資料夾會整份重寫 summary.md，手動加的註解、備註與影片行不會保留；要留的內容請另存，或重跑時用 --note、--video 帶進來。
 * 並在 <out-root>/README.md 總表追加一行（同一資料夾重跑會換掉那一行，不重複）。
 * 試玩者一律用代號（--who P1）；代號看起來像真名（含中文或空白）就拒絕。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { summarize, simRun, baseline, posNote, pickRun } from './playtest-summary.mjs';
const require = createRequire(import.meta.url);
const R = require('./troy-bots.js').R;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const fmt = (s) => s >= 60 ? `${Math.floor(s / 60)} 分 ${Math.round(s % 60)} 秒` : `${Math.round(s)} 秒`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const HORSE_ZONE = 1;   // 「木馬腹中」；走出木馬＝第一次離開這一區

export function checkCode(who) {
  if (!/^[A-Za-z][A-Za-z0-9_-]{0,11}$/.test(who || '')) throw new Error(`試玩者代號「${who}」不行：只能用英數代號（例如 P1、bot），不要放真名`);
  return who;
}

/** 值得錄機器玩家影片對照的段落：被抓 ≥ 3 次，或停留超過基準 3 倍且多 30 秒。 */
export function recordFlags(S) {
  return S.rows.filter((r) => r.fails.length >= 3 || (r.base != null && r.time > 3 * r.base && r.time - r.base > 30))
    .map((r) => ({ z: r.z, name: r.name, why: r.fails.length >= 3 ? `被抓 ${r.fails.length} 次` : `停留 ${Math.round(r.time)} 秒，基準約 ${Math.round(r.base)} 秒` }));
}

export function zonesSvg(S) {
  const rows = S.rows, W = 360, bh = 14, gap = 22, top = 24, lx = 110;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.time, r.base || 0)));
  const sx = (v) => (v / max) * (W - lx - 46);
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${top + rows.length * gap + 8}" font-family="sans-serif" font-size="11">`,
    `<rect width="100%" height="100%" fill="#fff"/><text x="4" y="14" font-size="12" font-weight="bold">各段時間（秒）　灰＝程式玩家基準</text>`];
  rows.forEach((r, i) => {
    const y = top + i * gap;
    out.push(`<text x="${lx - 4}" y="${y + 11}" text-anchor="end">${esc(r.z + '. ' + r.name)}</text>`);
    if (r.base != null) out.push(`<rect x="${lx}" y="${y + bh - 4}" width="${sx(r.base).toFixed(1)}" height="4" fill="#bbb"/>`);
    out.push(`<rect x="${lx}" y="${y}" width="${sx(r.time).toFixed(1)}" height="${bh - 5}" fill="${r.fails.length ? '#c0392b' : '#2e6da4'}"/>`);
    out.push(`<text x="${lx + sx(r.time) + 4}" y="${y + 9}">${Math.round(r.time)}${r.fails.length ? '・抓' + r.fails.length : ''}</text>`);
  });
  return out.concat('</svg>').join('\n');
}

export function catchesSvg(S) {
  const pts = S.rows.flatMap((r) => r.fails.filter((f) => f.x != null).map((f) => ({ ...f, zone: r.z })));
  const W = 360, H = 260, pad = 30;
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="sans-serif" font-size="11"><rect width="100%" height="100%" fill="#fff"/><text x="4" y="14" font-size="12" font-weight="bold">被抓位置（x, z 公尺；數字＝第幾段；實心＝玩家、空心＝衛兵近似）</text>`;
  if (!pts.length) return head + `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#888">這次沒有可定位的被抓紀錄</text></svg>`;
  const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
  const x0 = Math.min(...xs) - 5, x1 = Math.max(...xs) + 5, z0 = Math.min(...zs) - 5, z1 = Math.max(...zs) + 5;
  const px = (x) => pad + ((x - x0) / (x1 - x0)) * (W - 2 * pad), pz = (z) => pad + ((z - z0) / (z1 - z0)) * (H - 2 * pad);
  const out = [head, `<rect x="${pad}" y="${pad}" width="${W - 2 * pad}" height="${H - 2 * pad}" fill="none" stroke="#ccc"/>`,
    `<text x="${pad}" y="${H - 8}" fill="#888">x ${x0.toFixed(0)}～${x1.toFixed(0)}　z ${z0.toFixed(0)}～${z1.toFixed(0)}</text>`];
  for (const p of pts) out.push(`<circle cx="${px(p.x).toFixed(1)}" cy="${pz(p.z).toFixed(1)}" r="6" ${p.src === 'player' ? 'fill="#c0392b" fill-opacity="0.7"' : 'fill="none" stroke="#c0392b" stroke-width="2"'}/><text x="${(px(p.x) + 8).toFixed(1)}" y="${(pz(p.z) + 4).toFixed(1)}">${p.zone}</text>`);
  return out.concat('</svg>').join('\n');
}

/** 走出木馬：從開局到第一次離開「木馬腹中」的秒數；沒進過或沒出來回 null。 */
export function horseExit(run) {
  let inT = null;
  for (const e of run.events || []) if (e.name === 'zone' && e.data) {
    if (e.data.to === HORSE_ZONE && inT == null) inT = e.gt;
    else if (inT != null && e.data.from === HORSE_ZONE) return { total: e.gt, inside: e.gt - inT };
  }
  return null;
}

export function reportMd(S, o) {
  const fails = S.rows.reduce((n, r) => n + r.fails.length, 0), flags = recordFlags(S), hx = horseExit(o.run);
  const L = [`# 試玩紀錄 ${o.date}｜${o.who}`, '',
    `- 版本：${o.version}；地圖：${o.map}`,
    `- 結果：${S.outcome === 'win' ? '通關' : S.outcome || '未結束'}，總共 ${fmt(S.total)}；被抓 ${fails} 次`,
    `- 走出木馬：${hx ? `開局後 ${fmt(hx.total)}（在木馬腹中 ${fmt(hx.inside)}）` : '這局沒有離開木馬腹中'}`,
    `- 可能迷路：${S.rows.filter((r) => r.lost.length).map((r) => r.name).join('、') || '沒有'}`,
    `- 值得錄機器玩家對照：${flags.length ? flags.map((f) => `${f.name}（${f.why}）`).join('、') : '沒有'}`,
    ...(o.droppedRuns > 0 ? [`- ⚠️ 存檔丟局：匯出前這台電腦已丟掉 ${o.droppedRuns} 局最舊的紀錄（空間不夠或超過 20 局），那幾局沒有數據`] : []),
    ...(o.unknown && o.unknown.length ? [`- ⚠️ 另存說明：同日同代號已有舊版報告 ${o.unknown.join('、')}（沒有局的標記，內容也認不出是不是這一局），所以這份另存不覆蓋；確定是同一局可以刪掉舊資料夾和總表那一行`] : []), '',
    '![各段時間](zones.svg)', '', '![被抓位置](catches.svg)', '', '## 各段', ''];
  for (const r of S.rows) {
    const cmp = r.base != null ? `，基準約 ${fmt(r.base)}（${(r.time / Math.max(r.base, 0.1)).toFixed(1)} 倍）` : '';
    L.push(`**${r.z}. ${r.name}**　${fmt(r.time)}${cmp}${r.fails.length ? `，被抓 ${r.fails.length} 次` : ''}${r.lost.length ? '，⚠️可能迷路' : ''}${flags.some((f) => f.z === r.z) ? '，🎥值得錄對照' : ''}`);
    for (const f of r.fails) L.push(`- 開局第 ${fmt(f.gt)}：${f.code}（${f.near}）${o.video ? `→ 影片約 ${fmt(f.gt)}` : ''}`);
    for (const l of r.lost) L.push(`- 迷路線索：${l}`);
    L.push('');
  }
  if (o.video) L.push('## 影片', '', `- 檔案：\`${o.video}\`（不進 git）`, '- 上面「影片約」的時間點假設錄影和這局同時開始；錄影晚開要自己往前扣。', '');
  if (o.note) L.push('## 備註（原文）', '', ...o.note.trim().split('\n').map((s) => '> ' + s), '');
  L.push(`<sub>${posNote(S)}迷路只按時間判斷；基準＝程式玩家完美踩拍 9 局的中位。</sub>`);
  return L.join('\n') + '\n';
}

const HEAD = ['# 試玩紀錄總表', '', '每次試玩一行，由 `tools/telemetry/playtest-report.mjs` 自動追加。試玩者只用代號。', '',
  '| 日期 | 誰 | 版本 | 總時間 | 被抓 | 報告 |', '|---|---|---|---|---|---|'];
export function updateIndex(root, row) {
  const f = path.join(root, 'README.md');
  let lines = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trimEnd().split('\n') : HEAD.slice();
  const link = `[${row.dir}](${row.dir}/summary.md)`;
  lines = lines.filter((l) => !l.includes(`](${row.dir}/summary.md)`));
  lines.push(`| ${row.date} | ${row.who} | ${row.version} | ${fmt(row.total)} | ${row.fails} | ${link} |`);
  fs.writeFileSync(f, lines.join('\n') + '\n');
}

/** 這局的識別：runId，沒有就用開始時間。寫在 summary.md 第一行的註解裡，用來判斷資料夾是不是同一局。 */
const runKey = (run) => String(run.runId || run.startedAt || '');
const RUN_TAG = /^<!-- run: (.*) -->/;
/** summary.md 裡只由這局事件決定的幾行（結果與總時間、走出木馬、各段時間、被抓時間與原因），用來認沒有 run 標籤的舊報告；找不到「結果」那行回傳 null（認不出）。
 *  版本、基準、座標寫法、影片、備註都不算，那些換版本會變。 */
export function runPrint(md) {
  const out = [];
  for (const l of md.split('\n')) {
    if (/^- (結果|走出木馬)：/.test(l)) out.push(l.trim());
    else if (/^\*\*\d+\. .*?\*\*　/.test(l)) out.push(l.split('，')[0].trim());
    else if (/^- 開局第 /.test(l)) out.push(l.split('（')[0].trim());
  }
  return out.some((l) => l.startsWith('- 結果：')) ? out.join('\n') : null;
}
/** 挑資料夾名：<日期>-<代號>，已被別局用掉就 -2、-3…；同一局重跑回到原資料夾（12/08 #24：以前同日同代號直接覆蓋）。
 *  #24 之前的舊資料夾沒有 run 標籤：傳入這局的 summary 內文 md，內容對得上就當同一局寫回；認不出的資料夾名放進 unknown，照樣另存（12/08 #24 審查後）。 */
export function reportDir(root, date, who, run, md, unknown = []) {
  const key = runKey(run), mine = md ? runPrint(md) : null;
  for (let n = 1; ; n++) {
    const dir = n === 1 ? `${date}-${who}` : `${date}-${who}-${n}`;
    const f = path.join(root, dir, 'summary.md');
    if (!fs.existsSync(path.join(root, dir))) return dir;
    const text = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    const m = text.match(RUN_TAG);
    if (m) { if (key && m[1] === key) return dir; continue; }
    const old = runPrint(text);
    if (old == null || mine == null) { unknown.push(dir); continue; }
    if (old === mine) return dir;
  }
}

export function writeReport({ run, who, map = 'final', level, video, note, root, version, droppedRuns = 0 }) {
  checkCode(who);
  const names = (level || R.buildLevel()).zones.map((z) => z.name);
  const S = summarize(run, names, baseline(level));
  const date = (run.startedAt || new Date().toISOString()).slice(0, 10);
  const o = { run, who, date, map, version, video, note, droppedRuns }, unknown = [];
  const dir = reportDir(root, date, who, run, reportMd(S, o), unknown), out = path.join(root, dir);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'summary.md'), `<!-- run: ${runKey(run).replace(/-->/g, '')} -->\n` + reportMd(S, Object.assign(o, { unknown })));
  fs.writeFileSync(path.join(out, 'zones.svg'), zonesSvg(S));
  fs.writeFileSync(path.join(out, 'catches.svg'), catchesSvg(S));
  updateIndex(root, { date, who, version, total: S.total, fails: S.rows.reduce((n, r) => n + r.fails.length, 0), dir });
  return { dir: out, S };
}

function main(argv) {
  const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
  const map = opt('map', 'final');
  const level = map === 'default' ? null : R.resolveLevel(require(path.join(REPO, 'prototypes/troy-prologue', map === 'demo' ? 'level-troy-demo.js' : 'level-troy-final.js')));
  const root = path.resolve(REPO, opt('out-root', 'docs/process/playtests'));
  let gitv = 'unknown'; try { gitv = execSync('git rev-parse --short HEAD', { cwd: REPO }).toString().trim(); } catch (e) { /* 沒有 git */ }
  let run, who = opt('who'), droppedRuns = 0;
  if (argv.includes('--demo')) {
    let r = null;
    for (let seed = 1; seed <= 20 && !(r && r.phase === 'win' && r.run.events.some((e) => e.name === 'fail')); seed++) r = simRun(level, { sigma: 0.5, seed, retry: true, record: true, bumpZone: 3 });
    run = Object.assign({}, r.run, { startedAt: new Date().toISOString() }); who = who || 'bot';   // 模擬的時鐘是假的，示範用今天日期
  } else {
    const valued = new Set(['--who', '--video', '--note', '--note-text', '--map', '--out-root', '--run'].map((k) => argv.indexOf(k) + 1).filter((i) => i > 0));
    const f = argv.find((a, i) => !a.startsWith('--') && !valued.has(i));
    if (!f || !who) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]); return 1; }
    const J = JSON.parse(fs.readFileSync(f, 'utf8')), runs = Array.isArray(J.runs) ? J.runs : [J];
    run = pickRun(runs, opt('run'));
    droppedRuns = Number(J.droppedRuns) || 0;   // 匯出檔帶的丟局數（12/08 #23）
  }
  const note = opt('note') ? fs.readFileSync(opt('note'), 'utf8') : opt('note-text');
  const version = run.version && run.version !== 'dev' && run.version !== 'sim' ? run.version : gitv;
  const { dir, S } = writeReport({ run, who, map, level, video: opt('video'), note, root, version, droppedRuns });
  console.log(`寫好 ${path.relative(REPO, dir)}：總共 ${fmt(S.total)}，被抓 ${S.rows.reduce((n, r) => n + r.fails.length, 0)} 次`);
  return 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
