// 試玩報告頁（playtest-report.mjs）的檢查：代號擋真名、對照標記、走出木馬、輸出檔與總表追加不重複。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('試玩報告：代號、標記、走出木馬、輸出與總表', async () => {
  const M = await import('./playtest-report.mjs');
  assert.throws(() => M.checkCode('王小明'));
  assert.throws(() => M.checkCode('Amy Chen'));
  assert.strictEqual(M.checkCode('P1'), 'P1');

  const S = { outcome: 'win', total: 300, rows: [
    { z: 1, name: '木馬腹中', time: 20, base: 15, fails: [], lost: [] },
    { z: 3, name: '神殿廣場', time: 200, base: 30, fails: [{ gt: 100, code: 'seen', near: 'x', x: 1, z: 2 }], lost: ['久'] },
    { z: 4, name: '慶宴的街', time: 40, base: 35, fails: [1, 2, 3].map((i) => ({ gt: 200 + i, code: 'seen', near: 'x', x: i, z: i })), lost: [] }] };
  assert.deepStrictEqual(M.recordFlags(S).map((f) => f.z), [3, 4]);
  assert.match(M.catchesSvg(S), /<circle/);
  assert.match(M.zonesSvg(S), /神殿廣場/);

  const run = { startedAt: '2026-12-03T10:00:00Z', result: { outcome: 'win' }, events: [
    { name: 'zone', gt: 2, data: { from: null, to: 0 } }, { name: 'zone', gt: 10, data: { from: 0, to: 1 } },
    { name: 'zone', gt: 34, data: { from: 1, to: 2 } }, { name: 'win', gt: 60, data: {} }] };
  assert.deepStrictEqual(M.horseExit(run), { total: 34, inside: 24 });

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptr-'));
  for (let k = 0; k < 2; k++) M.writeReport({ run, who: 'P1', map: 'default', level: null, root, version: 'abc1234', note: '第一題選甲', video: 'rec-2026-12-03-1.webm' });
  M.writeReport({ run, who: 'P2', map: 'default', level: null, root, version: 'abc1234' });
  const d = path.join(root, '2026-12-03-P1');
  for (const f of ['summary.md', 'zones.svg', 'catches.svg']) assert.ok(fs.existsSync(path.join(d, f)), f);
  const md = fs.readFileSync(path.join(d, 'summary.md'), 'utf8');
  assert.match(md, /走出木馬：開局後 34 秒/);
  assert.match(md, /> 第一題選甲/);
  assert.match(md, /rec-2026-12-03-1\.webm/);
  const idx = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.strictEqual((idx.match(/2026-12-03-P1\/summary\.md/g) || []).length, 1, '同一份重跑不重複');
  assert.match(idx, /2026-12-03-P2/);
  fs.rmSync(root, { recursive: true, force: true });
});

test('被抓位置：有玩家座標就用玩家的，沒有才退回衛兵近似', async () => {
  const { summarize, posNote } = await import('./playtest-summary.mjs');
  const ev = (name, gt, data) => ({ name, gt, data });
  const run = { result: { outcome: 'win' }, events: [ev('zone', 0, { to: 3 }),
    ev('out', 5, { type: 'sfx', a: 'check_start', x: 20, z: 9 }), ev('fail', 6, { reason: '被看見', x: 12.3, z: -4.5 }),
    ev('out', 15, { type: 'sfx', a: 'hunt_call', x: 30, z: 1 }), ev('fail', 16, { reason: '被追上' }), ev('win', 20, {})] };
  const S = summarize(run, [], null), f = S.rows[0].fails;
  assert.deepStrictEqual([f[0].src, f[0].x, f[0].z], ['player', 12.3, -4.5]);
  assert.match(f[0].near, /你在 \(12, -4\)|你在 \(12, -5\)/);
  assert.deepStrictEqual([f[1].src, f[1].x], ['guard', 30]);
  assert.match(posNote(S), /你在.*衛兵在/);
  assert.match(posNote({ rows: [{ fails: [{ src: 'player' }] }] }), /^位置是玩家被抓時的座標/);
});

// ---------- 12/08 #24：多局時挑最新的一局（不是事件最多的）；同日同代號不覆蓋前一份 ----------
const mkRun = (id, startedAt, nEvents) => ({ runId: id, startedAt, result: { outcome: 'win' },
  events: [{ name: 'zone', gt: 0, data: { to: 1 } }, ...Array.from({ length: nEvents }, (_, i) => ({ name: 'out', gt: 1 + i, data: { type: 'sfx' } })), { name: 'win', gt: nEvents + 2, data: {} }] });

test('12/08 #24：pickRun 預設挑最新的一局；--run 可指定第幾局或 runId', async () => {
  const { pickRun } = await import('./playtest-summary.mjs');
  const old = mkRun('aaa', '2026-12-03T09:00:00Z', 50), mid = mkRun('bbb', '2026-12-03T10:00:00Z', 5), late = mkRun('ccc', '2026-12-03T11:00:00Z', 2);
  const runs = [mid, old, late, { runId: 'empty', startedAt: '2026-12-03T12:00:00Z' }];
  assert.strictEqual(pickRun(runs).runId, 'ccc', '要挑最新那局，不是事件最多的');
  assert.strictEqual(pickRun(runs, 'latest').runId, 'ccc');
  assert.strictEqual(pickRun(runs, '1').runId, 'bbb', '第 1 局＝匯出檔裡的第 1 筆');
  assert.strictEqual(pickRun(runs, 'aaa').runId, 'aaa');
  assert.throws(() => pickRun(runs, 'zzz'), /找不到/);
  assert.throws(() => pickRun([], undefined), /沒有/);
});

test('12/08 #24：同日同代號、不同局各寫一份，不覆蓋；同一局重跑仍只有一份', async () => {
  const M = await import('./playtest-report.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptr24-'));
  const a = mkRun('run-a', '2026-12-05T09:00:00Z', 3), b = mkRun('run-b', '2026-12-05T15:00:00Z', 4);
  const r1 = M.writeReport({ run: a, who: 'P1', map: 'default', level: null, root, version: 'v' });
  const r2 = M.writeReport({ run: b, who: 'P1', map: 'default', level: null, root, version: 'v' });
  const r3 = M.writeReport({ run: b, who: 'P1', map: 'default', level: null, root, version: 'v' });
  assert.notStrictEqual(r1.dir, r2.dir, '第二局不能蓋掉第一局');
  assert.strictEqual(r2.dir, r3.dir, '同一局重跑寫回同一份');
  assert.ok(fs.existsSync(path.join(r1.dir, 'summary.md')) && fs.existsSync(path.join(r2.dir, 'summary.md')));
  const idx = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.strictEqual(idx.split('\n').filter((l) => l.includes('/summary.md)')).length, 2, '總表兩局各一行');
  fs.rmSync(root, { recursive: true, force: true });
});

test('12/08 #24：指令列多局匯出檔預設寫最新那局，--run 可改', async () => {
  const { execFileSync } = require('node:child_process');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ptr24cli-'));
  const f = path.join(tmp, 'export.json');
  fs.writeFileSync(f, JSON.stringify({ runs: [mkRun('long-old', '2026-12-06T09:00:00Z', 40), mkRun('short-new', '2026-12-06T11:00:00Z', 2)] }));
  const run = (...extra) => execFileSync(process.execPath, [path.join(__dirname, 'playtest-report.mjs'), f, '--who', 'P3', '--map', 'default', '--out-root', path.join(tmp, 'out'), ...extra], { encoding: 'utf8' });
  run();
  const dirs = () => fs.readdirSync(path.join(tmp, 'out')).filter((d) => d.startsWith('2026-12-06'));
  const md0 = fs.readFileSync(path.join(tmp, 'out', dirs()[0], 'summary.md'), 'utf8');
  assert.match(md0, /short-new/, '預設要寫最新那局');
  run('--run', 'long-old');
  assert.strictEqual(dirs().length, 2, '--run 指定另一局，另寫一份');
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ---------- 12/08 #23：匯出檔帶的丟局數要寫進試玩報告 ----------
test('12/08 #23：匯出時已丟掉舊局，報告寫出丟了幾局；沒丟就不寫', async () => {
  const M = await import('./playtest-report.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptr23-'));
  const run = mkRun('a', '2026-12-08T10:00:00Z', 2);
  const md = (r) => fs.readFileSync(path.join(r.dir, 'summary.md'), 'utf8');
  assert.match(md(M.writeReport({ run, who: 'P1', map: 'default', level: null, root, version: 'v', droppedRuns: 3 })), /丟掉 3 局/);
  assert.doesNotMatch(md(M.writeReport({ run: mkRun('b', '2026-12-08T11:00:00Z', 2), who: 'P2', map: 'default', level: null, root, version: 'v' })), /丟掉/);
  fs.rmSync(root, { recursive: true, force: true });
});

// ---------- 12/08 #24 審查後：#24 之前產生的舊資料夾 summary.md 沒有 run 標籤 ----------
// 舊資料夾的內容若對得上這一局（結果、總時間、走出木馬、各段時間、被抓時間與原因）就寫回原資料夾；認不出就另存並在報告裡說明。
const stripTag = (dir) => { const f = path.join(dir, 'summary.md'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/^<!-- run: .* -->\n/, '')); };
const rows = (root) => fs.readFileSync(path.join(root, 'README.md'), 'utf8').split('\n').filter((l) => l.includes('/summary.md)'));

test('12/08 #24 審查後：沒有 run 標籤的舊資料夾，內容是同一局就寫回原資料夾', async () => {
  const M = await import('./playtest-report.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptr24old-'));
  const a = mkRun('run-a', '2026-12-05T09:00:00Z', 3);
  const r1 = M.writeReport({ run: a, who: 'P1', map: 'default', level: null, root, version: 'old' });
  stripTag(r1.dir);   // 模擬 #24 之前的舊報告
  const r2 = M.writeReport({ run: a, who: 'P1', map: 'default', level: null, root, version: 'new' });
  assert.strictEqual(r2.dir, r1.dir, '同一局重跑要寫回舊資料夾，不能多出 -2');
  assert.match(fs.readFileSync(path.join(r2.dir, 'summary.md'), 'utf8'), /^<!-- run: run-a -->/, '寫回後補上 run 標籤');
  assert.strictEqual(rows(root).length, 1, '總表只有一行');
  fs.rmSync(root, { recursive: true, force: true });
});

test('12/08 #24 審查後：沒有 run 標籤的舊資料夾，內容是別局就另存 -2（不覆蓋）', async () => {
  const M = await import('./playtest-report.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptr24oth-'));
  const a = mkRun('run-a', '2026-12-05T09:00:00Z', 3), b = mkRun('run-b', '2026-12-05T15:00:00Z', 40);
  const r1 = M.writeReport({ run: a, who: 'P1', map: 'default', level: null, root, version: 'v' });
  stripTag(r1.dir);
  const r2 = M.writeReport({ run: b, who: 'P1', map: 'default', level: null, root, version: 'v' });
  assert.notStrictEqual(r2.dir, r1.dir, '別局不能蓋掉舊報告');
  assert.ok(r2.dir.endsWith('-2'));
  assert.doesNotMatch(fs.readFileSync(path.join(r2.dir, 'summary.md'), 'utf8'), /認不出/, '確定是別局就不必另外說明');
  fs.rmSync(root, { recursive: true, force: true });
});

test('12/08 #24 審查後：舊資料夾沒有標籤、內容也認不出是哪一局，另存並在報告說明', async () => {
  const M = await import('./playtest-report.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ptr24unk-'));
  const old = path.join(root, '2026-12-05-P1');
  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'summary.md'), '# 手寫的筆記\n\n沒有結果那一行\n');
  const a = mkRun('run-a', '2026-12-05T09:00:00Z', 3);
  const r = M.writeReport({ run: a, who: 'P1', map: 'default', level: null, root, version: 'v' });
  assert.strictEqual(path.basename(r.dir), '2026-12-05-P1-2', '認不出就另存');
  assert.strictEqual(fs.readFileSync(path.join(old, 'summary.md'), 'utf8'), '# 手寫的筆記\n\n沒有結果那一行\n', '舊的不動');
  const md = fs.readFileSync(path.join(r.dir, 'summary.md'), 'utf8');
  assert.match(md, /2026-12-05-P1（.*認不出/, '報告要說明為什麼另存、和哪個資料夾可能是同一局');
  fs.rmSync(root, { recursive: true, force: true });
});

test('12/15 report-rewrite-doc：--help 說明寫回舊資料夾會整份重寫 summary.md，手動加的內容不會保留', () => {
  const { spawnSync } = require('node:child_process');
  const r = spawnSync(process.execPath, [path.join(__dirname, 'playtest-report.mjs'), '--help'], { encoding: 'utf8' });
  const out = r.stdout + r.stderr;
  assert.ok(out.includes('寫回舊資料夾會整份重寫 summary.md'), '--help 要說明寫回舊資料夾會重寫 summary.md');
  assert.ok(out.includes('手動加的註解、備註與影片行不會保留'), '--help 要說明手動加的註解、備註與影片行不會保留');
});
