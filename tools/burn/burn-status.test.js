// burn-status.mjs 的測試（各專案自行派工第 1 階段，12/08）。跑法：node --test tools/burn/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.join(__dirname, 'burn-status.mjs');
const load = () => import(SCRIPT);
const NOW = Date.parse('2026-12-08T12:00:00Z');

const contract = {
  project: '測試專案',
  defaults: { A: { model: 'Sonnet', effort: 'medium' }, B: { model: 'Opus', effort: 'medium' }, C: { model: 'Opus', effort: 'high' } },
  environment: { knowledge: [
    { id: 'k1', topic: '主題一', fact: '第一句。第二句' },
    { id: 'k2', topic: '主題二', fact: '二' },
    { id: 'k3', topic: '主題三', fact: '三' },
    { id: 'k4', topic: '主題四', fact: '四' },
  ] },
};
const item = (o) => ({ grade: 'B', status: 'runnable', machine: 'any', goal: '目標' + o.id, ...o });
const queue = { items: [
  item({ id: 'b-any' }),
  item({ id: 'a-mac', grade: 'A', machine: 'mac', model: 'Sonnet', effort: 'low' }),
  item({ id: 'b-pc', machine: 'pc' }),
  item({ id: 'b-pc2', machine: 'pc' }),
  item({ id: 'b-claimed', claimed_by: 'pc-對話', claimed_at: '2026-12-08T11:30:00Z' }),
  item({ id: 'b-stale', claimed_by: 'mac-對話', claimed_at: '2026-12-08T08:00:00Z' }),
  item({ id: 'b-cand', status: 'candidate' }),
  item({ id: 'b-done', status: 'done' }),
  item({ id: 'c1', grade: 'C', status: 'candidate' }),
  item({ id: 'c2', grade: 'C', status: 'candidate', machine: 'pc' }),
  item({ id: 'c-done', grade: 'C', status: 'adopted' }),
] };

test('環境判斷：雲端變數優先，darwin→mac、win32→pc，沒有 orchestration 的 linux→cloud', async () => {
  const { detectEnv } = await load();
  assert.strictEqual(detectEnv({ platform: 'darwin', env: {}, home: '/h', exists: () => true }), 'mac');
  assert.strictEqual(detectEnv({ platform: 'win32', env: {}, home: 'C:\\h', exists: () => true }), 'pc');
  assert.strictEqual(detectEnv({ platform: 'darwin', env: { CLAUDE_CODE_REMOTE: 'true' }, home: '/h', exists: () => true }), 'cloud');
  assert.strictEqual(detectEnv({ platform: 'linux', env: {}, home: '/root', exists: () => false }), 'cloud');
  assert.strictEqual(detectEnv({ platform: 'linux', env: {}, home: '/h', exists: () => true }), 'other');
  assert.strictEqual(detectEnv({ platform: 'darwin', env: { BURN_ENV: 'pc' } }), 'pc');
});

test('mac：列 any 與 mac 項目，不列 pc；已認領不列、超過 2 小時的認領視為放棄', async () => {
  const { buildSummary } = await load();
  const lines = buildSummary({ contract, queue, env: 'mac', now: NOW });
  assert.ok(lines.length <= 6);
  assert.match(lines[0], /這台：Mac｜可認領 A×1、B×2（另有 1 項待總控挑）/);
  assert.match(lines[1], /b-any/);
  assert.match(lines[1], /a-mac/);
  assert.match(lines[1], /b-stale/);
  assert.doesNotMatch(lines.join('\n'), /b-claimed|b-pc|b-done/);
  assert.match(lines[3], /pc 項目 3 項要回恩PC/);
});

test('pc：列 pc 項目，mac 項目要換機器', async () => {
  const { buildSummary } = await load();
  const lines = buildSummary({ contract, queue, env: 'pc', now: NOW });
  assert.match(lines[0], /這台：恩PC｜可認領 A×0、B×4/);
  assert.match(lines[1], /b-any.*b-pc.*b-pc2/);
  assert.match(lines.join('\n'), /mac 項目 1 項要回Mac/);
});

test('雲端：只列 any，mac 與 pc 都要換機器', async () => {
  const { buildSummary } = await load();
  const lines = buildSummary({ contract, queue, env: 'cloud', now: NOW });
  assert.match(lines[0], /這台：雲端｜可認領 A×0、B×2/);
  assert.match(lines.join('\n'), /mac 項目 1 項要回Mac、pc 項目 3 項要回恩PC|pc 項目 3 項要回恩PC、mac 項目 1 項要回Mac/);
});

test('C 項計數只算還沒結案的', async () => {
  const { buildSummary } = await load();
  const lines = buildSummary({ contract, queue, env: 'mac', now: NOW });
  assert.match(lines[2], /C×2/);
});

test('model/effort：項目有寫就用，缺欄位時用契約 defaults，契約也沒有就用內建預設', async () => {
  const { buildSummary, modelOf } = await load();
  const l = buildSummary({ contract, queue, env: 'mac', now: NOW })[1];
  assert.match(l, /a-mac［A｜Sonnet\/low］/);
  assert.match(l, /b-any［B｜Opus\/medium］/);
  assert.strictEqual(modelOf({ grade: 'A' }, contract), 'Sonnet/medium');
  assert.strictEqual(modelOf({ grade: 'C' }, { defaults: { C: { model: 'Fable', effort: 'high' } } }), 'Fable/high');
  assert.strictEqual(modelOf({ grade: 'B', effort: 'high' }, {}), 'Opus/high');
});

test('陷阱：有 top_traps 用它（id 會換成主題），沒有就取前 3 條', async () => {
  const { buildSummary } = await load();
  let t = buildSummary({ contract, queue, env: 'mac', now: NOW }).find((l) => l.startsWith('陷阱'));
  assert.match(t, /1\) 主題一：第一句 2\) 主題二：二 3\) 主題三：三$/);
  t = buildSummary({ contract: { ...contract, top_traps: ['k4', '自訂短句'] }, queue, env: 'mac', now: NOW }).find((l) => l.startsWith('陷阱'));
  assert.match(t, /1\) 主題四：四 2\) 自訂短句$/);
});

test('用量快照：新的顯示時間，超過 30 分鐘標舊，沒有快照就不印', async () => {
  const { buildSummary } = await load();
  const snap = (at) => ({ updated_at: at, rate_limits: { five_hour: { used_percentage: 42.4 }, seven_day: { used_percentage: 61 } } });
  let lines = buildSummary({ contract, queue, env: 'mac', now: NOW, snapshot: snap(new Date(NOW - 5 * 60e3).toISOString()) });
  let u = lines.find((l) => l.startsWith('用量'));
  assert.match(u, /5 小時窗 42%｜每週 61%/);
  assert.doesNotMatch(u, /舊/);
  lines = buildSummary({ contract, queue, env: 'mac', now: NOW, snapshot: snap((NOW - 45 * 60e3) / 1000) });
  assert.match(lines.find((l) => l.startsWith('用量')), /（舊）/);
  lines = buildSummary({ contract, queue, env: 'mac', now: NOW });
  assert.ok(!lines.some((l) => l.startsWith('用量')));
  assert.ok(lines.length <= 6);
});

function tmpRepo(files) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'burn-'));
  fs.mkdirSync(path.join(d, '.claude'));
  for (const [k, v] of Object.entries(files)) fs.writeFileSync(path.join(d, '.claude', k), v);
  return d;
}
function cli(root, extraEnv = {}) {
  return spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: root, BURN_SNAPSHOT: path.join(root, 'none.json'), BURN_ENV: 'mac', ...extraEnv } });
}

test('缺檔：只印一行、結束碼 0', () => {
  const r = cli(tmpRepo({ 'burn.json': JSON.stringify(contract) }));
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout.trim().split('\n').length, 1);
  assert.match(r.stdout, /找不到 .*burn-queue\.json/);
});

test('壞 JSON：只印一行、結束碼 0', () => {
  const r = cli(tmpRepo({ 'burn.json': '{壞掉', 'burn-queue.json': '{}' }));
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout.trim().split('\n').length, 1);
  assert.match(r.stdout, /burn\.json 不是正確的 JSON/);
});

test('正常執行：最多 6 行、在 10,000 字元內、結束碼 0（含快照檔）', () => {
  const root = tmpRepo({ 'burn.json': JSON.stringify(contract), 'burn-queue.json': JSON.stringify(queue) });
  const snap = path.join(root, 'snap.json');
  fs.writeFileSync(snap, JSON.stringify({ updated_at: new Date().toISOString(), rate_limits: { five_hour: { used_percentage: 10 }, seven_day: { used_percentage: 20 } } }));
  const r = cli(root, { BURN_SNAPSHOT: snap });
  assert.strictEqual(r.status, 0);
  const lines = r.stdout.trim().split('\n');
  assert.ok(lines.length <= 6, r.stdout);
  assert.ok(r.stdout.length < 10000);
  assert.match(r.stdout, /用量：5 小時窗 10%/);
});

test('repo 真正的契約與佇列能讀，輸出在限制內', () => {
  const root = path.resolve(__dirname, '..', '..');
  const r = cli(root);
  assert.strictEqual(r.status, 0);
  assert.ok(r.stdout.trim().split('\n').length <= 6);
  assert.ok(r.stdout.length < 10000);
  assert.match(r.stdout, /^【背景派工】/);
  assert.doesNotMatch(r.stdout, /不是正確的 JSON|找不到/);
});

test('先做：A 先於 B，同等級照佇列順序', async () => {
  const { buildSummary } = await load();
  const q = { items: [item({ id: 'b1' }), item({ id: 'b2' }), item({ id: 'a1', grade: 'A' }), item({ id: 'a2', grade: 'A' })] };
  const l = buildSummary({ contract, queue: q, env: 'mac', now: NOW })[1];
  assert.match(l, /^先做：a1.*；a2.*；b1/);
  assert.doesNotMatch(l, /b2/);
});

test('running 且認領超過 2 小時列成「逾時認領」，未逾時的不列', async () => {
  const { buildSummary } = await load();
  const q = { items: [
    item({ id: 'b1' }),
    item({ id: 'run-old', status: 'running', claimed_by: 'x', claimed_at: '2026-12-08T09:00:00Z' }),
    item({ id: 'run-new', status: 'running', claimed_by: 'y', claimed_at: '2026-12-08T11:30:00Z' }),
  ] };
  const text = buildSummary({ contract, queue: q, env: 'mac', now: NOW }).join('\n');
  assert.match(text, /逾時認領：run-old/);
  assert.doesNotMatch(text, /run-new/);
  assert.ok(buildSummary({ contract, queue: q, env: 'mac', now: NOW }).length <= 6);
});
