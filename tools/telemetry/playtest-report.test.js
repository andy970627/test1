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
