#!/usr/bin/env node
// 背景派工摘要（各專案自行派工第 1 階段，12/08）。
// 由 .claude/settings.json 的 SessionStart hook 執行，stdout 會進對話上下文（官方上限每段 10,000 字元）。
// 讀 .claude/burn.json（契約）與 .claude/burn-queue.json（佇列），最多印 6 行。
// 只用 node 內建模組，不依賴 ~/.claude，恩PC、Mac、雲端都能跑。
// 任何錯誤（缺檔、JSON 壞掉）只印一行提示、結束碼 0，不能擋住對話。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STALE_CLAIM_MS = 2 * 60 * 60 * 1000; // 認領超過 2 小時沒推視為放棄（CLAUDE.md「背景用量」）
const STALE_SNAPSHOT_MS = 30 * 60 * 1000;   // 用量快照超過 30 分鐘標「舊」
const LINE_MAX = 300;
const OPEN = new Set(['candidate', 'runnable', 'running']);
const BUILTIN_DEFAULTS = { A: { model: 'Sonnet', effort: 'medium' }, B: { model: 'Opus', effort: 'medium' }, C: { model: 'Opus', effort: 'high' } };
const ENV_NAME = { mac: 'Mac', pc: '恩PC', cloud: '雲端', other: '未知環境' };

// 判斷所在環境。依據：
// - 雲端：官方文件 code.claude.com/docs/en/cloud-environments.md（12/08 查）的 SessionStart 範例用
//   `CLAUDE_CODE_REMOTE` 等於 "true" 判斷是不是雲端對話，這是首選。
// - 保守備案：不是 darwin／win32，而且家目錄下沒有 ~/.claude/orchestration（只有本機兩台有）也視為雲端。
// - darwin→mac、win32→pc。BURN_ENV 可手動指定（測試與除錯用）。
export function detectEnv({ platform = process.platform, env = process.env, home = os.homedir(), exists = fs.existsSync } = {}) {
  if (env.BURN_ENV && ENV_NAME[env.BURN_ENV]) return env.BURN_ENV;
  if (env.CLAUDE_CODE_REMOTE === 'true') return 'cloud';
  if (platform === 'darwin') return 'mac';
  if (platform === 'win32') return 'pc';
  if (!home || !exists(path.join(home, '.claude', 'orchestration'))) return 'cloud';
  return 'other';
}

function toMs(t) {
  if (t == null || t === '') return NaN;
  if (typeof t === 'number') return t < 1e12 ? t * 1000 : t;
  const n = Number(t);
  if (!Number.isNaN(n)) return toMs(n);
  return Date.parse(t);
}

export function isClaimed(item, now = Date.now()) {
  if (!item.claimed_by) return false;
  const at = toMs(item.claimed_at);
  if (Number.isNaN(at)) return true; // 有人認領但沒寫時間：保守當作還在做
  return now - at < STALE_CLAIM_MS;
}

export function modelOf(item, contract) {
  const d = (contract && contract.defaults && contract.defaults[item.grade]) || BUILTIN_DEFAULTS[item.grade] || {};
  return `${item.model || d.model || '?'}/${item.effort || d.effort || '?'}`;
}

const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const pct = (v) => (typeof v === 'number' ? `${Math.round(v)}%` : '?');

function snapshotLine(snap, now) {
  if (!snap || typeof snap !== 'object') return null;
  const rl = snap.rate_limits || snap;
  const five = rl.five_hour && rl.five_hour.used_percentage;
  const week = rl.seven_day && rl.seven_day.used_percentage;
  const t = toMs(snap.updated_at ?? snap.captured_at ?? snap.ts ?? snap.time);
  let when = '時間不明';
  if (!Number.isNaN(t)) {
    const d = new Date(t);
    const hhmm = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    when = now - t > STALE_SNAPSHOT_MS ? `${hhmm}（舊）` : hhmm;
  } else when = '時間不明（舊）';
  return `用量：5 小時窗 ${pct(five)}｜每週 ${pct(week)}｜資料 ${when}`;
}

// 主邏輯：回傳要印的行（最多 6 行）。
export function buildSummary({ contract, queue, env, snapshot = null, now = Date.now() }) {
  const items = Array.isArray(queue) ? queue : (queue && Array.isArray(queue.items) ? queue.items : []);
  const fits = (m) => m === 'any' || !m || m === env;
  const open = items.filter((i) => OPEN.has(i.status));
  // 先做的順序：A 先於 B，同等級照佇列順序（12/08 試跑：只照佇列順序時 A 項排在 B 後面看不到）
  const runnable = open.filter((i) => (i.grade === 'A' || i.grade === 'B') && i.status === 'runnable' && fits(i.machine) && !isClaimed(i, now))
    .map((i, n) => [i, n]).sort((x, y) => (x[0].grade === y[0].grade ? x[1] - y[1] : x[0].grade < y[0].grade ? -1 : 1)).map((x) => x[0]);
  // 逾時認領：status 是 running、認領超過 2 小時沒推，視為放棄，別人可以接
  const overdue = open.filter((i) => i.status === 'running' && i.claimed_by && fits(i.machine) && !isClaimed(i, now));
  const candidates = open.filter((i) => (i.grade === 'A' || i.grade === 'B') && i.status === 'candidate' && fits(i.machine));
  const cOpen = open.filter((i) => i.grade === 'C');
  const elsewhere = open.filter((i) => !fits(i.machine));
  const lines = [];
  const nA = runnable.filter((i) => i.grade === 'A').length, nB = runnable.length - nA;
  lines.push(`【背景派工】${contract.project || '本專案'}｜這台：${ENV_NAME[env] || env}｜可認領 A×${nA}、B×${nB}` + (candidates.length ? `（另有 ${candidates.length} 項待總控挑）` : ''));
  if (runnable.length) {
    lines.push('先做：' + runnable.slice(0, 3).map((i) => `${i.id}［${i.grade}｜${modelOf(i, contract)}］${cut(i.goal || i.title, 28)}`).join('；'));
  } else {
    lines.push('先做：目前沒有可認領的項目（佇列 status 要是 runnable 才算）');
  }
  if (overdue.length) lines[lines.length - 1] += `；逾時認領：${overdue.slice(0, 3).map((i) => `${i.id}（${i.claimed_by}）`).join('、')}${overdue.length > 3 ? ` 等 ${overdue.length} 項` : ''}，可接手`;
  lines.push(`等作者判斷：C×${cOpen.length}（只列不做，交給寫的角色）`);
  if (elsewhere.length) {
    const by = {};
    for (const i of elsewhere) by[i.machine] = (by[i.machine] || 0) + 1;
    lines.push('要換機器：' + Object.entries(by).map(([m, n]) => `${m} 項目 ${n} 項要回${ENV_NAME[m] || m}`).join('、'));
  }
  const know = (contract.environment && Array.isArray(contract.environment.knowledge)) ? contract.environment.knowledge : [];
  let traps = [];
  if (Array.isArray(contract.top_traps) && contract.top_traps.length) {
    traps = contract.top_traps.slice(0, 3).map((t) => {
      if (typeof t !== 'string') return t && (t.topic || t.fact);
      const k = know.find((x) => x.id === t);
      return k ? `${k.topic}：${firstSentence(k.fact)}` : t;
    });
  } else {
    traps = know.slice(0, 3).map((k) => `${k.topic}：${firstSentence(k.fact)}`);
  }
  traps = traps.filter(Boolean);
  if (traps.length) lines.push('陷阱：' + traps.map((t, n) => `${n + 1}) ${cut(t, 80)}`).join(' '));
  const s = snapshotLine(snapshot, now);
  if (s) lines.push(s);
  return lines.slice(0, 6).map((l) => cut(l, LINE_MAX));
}

function firstSentence(s) {
  s = String(s || '');
  const m = s.match(/^[^。；]*/);
  return m ? m[0] : s;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function run({ root, snapshotPath, env, now = Date.now(), out = (s) => process.stdout.write(s + '\n') } = {}) {
  const c = path.join(root, '.claude', 'burn.json');
  const q = path.join(root, '.claude', 'burn-queue.json');
  try {
    for (const f of [c, q]) if (!fs.existsSync(f)) { out(`【背景派工】找不到 ${path.relative(root, f)}，略過摘要`); return 0; }
    let contract, queue;
    try { contract = readJson(c); } catch { out('【背景派工】.claude/burn.json 不是正確的 JSON，略過摘要'); return 0; }
    try { queue = readJson(q); } catch { out('【背景派工】.claude/burn-queue.json 不是正確的 JSON，略過摘要'); return 0; }
    let snapshot = null;
    if (snapshotPath && fs.existsSync(snapshotPath)) { try { snapshot = readJson(snapshotPath); } catch { snapshot = null; } }
    const text = buildSummary({ contract, queue, env: env || detectEnv(), snapshot, now }).join('\n');
    out(text.slice(0, 9000));
  } catch (e) {
    out(`【背景派工】摘要失敗（${cut(e && e.message, 80)}），略過`);
  }
  return 0;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const root = process.env.CLAUDE_PROJECT_DIR || path.resolve(here, '..', '..');
  const snapshotPath = process.env.BURN_SNAPSHOT || path.join(os.homedir(), '.claude', 'orchestration', 'usage-snapshot.json');
  run({ root, snapshotPath });
  process.exitCode = 0;
}
