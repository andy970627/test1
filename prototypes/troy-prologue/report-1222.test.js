// 12/22 支援：試玩紀錄與問題標記（feat-report.js）的純函式檢查：zip 格式、CRC、文字摘要；以及只在 ?report=1 才開
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
globalThis.window = globalThis.window || {};
const R = require('./feat-report.js'), { crc32, zip, mmss, summaryText } = R._t;

test('CRC32 和標準值一致', () => {
  assert.strictEqual(crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
});
test('zip：檔頭、中央目錄、結尾都在，大小對得上', () => {
  const parts = zip([{ name: '試玩回報.txt', data: 'abc' }, { name: 'a.bin', data: new Uint8Array([1, 2, 3, 4]) }]);
  const u8 = Buffer.concat(parts.map(p => Buffer.from(p)));
  assert.strictEqual(u8.readUInt32LE(0), 0x04034b50);
  const end = u8.length - 22;
  assert.strictEqual(u8.readUInt32LE(end), 0x06054b50);
  assert.strictEqual(u8.readUInt16LE(end + 10), 2);
  const cdOff = u8.readUInt32LE(end + 16), cdSize = u8.readUInt32LE(end + 12);
  assert.strictEqual(cdOff + cdSize, end);
  assert.strictEqual(u8.readUInt32LE(cdOff), 0x02014b50);
  assert.strictEqual(u8.readUInt32LE(cdOff + 16), crc32(new TextEncoder().encode('abc')));
});
test('文字摘要：各區數字、標記、時間軸都寫進去', () => {
  const t = summaryText([{ started: Date.UTC(2026, 11, 21, 18, 0), span: 300, query: '?report=1', video: 'video/s1.webm',
    zones: { 1: { label: '01 木馬腹中', sec: 75, enters: 1, hunts: 2, caught: 1, fails: 1, takedowns: 0, stuck: 1 } },
    marks: [{ cat: '操作手感', note: '換腳太慢', zone: 1, zoneLabel: '01 木馬腹中', gt: 61.5, vt: 70, hunted: true, pt: [.5, .25], img: 'marks/s1-1.jpg' }],
    log: [{ k: 'zone', first: true, zone: 1, zoneLabel: '01 木馬腹中', gt: 0, vt: 2 }, { k: 'fail', why: '被抓到', zone: 1, zoneLabel: '01 木馬腹中', gt: 50, vt: 55 }] }]);
  assert.match(t, /01 木馬腹中：1 分 15 秒/);
  assert.match(t, /\[操作手感\] 01 木馬腹中｜遊戲 1:01｜影片 1:10：換腳太慢｜被追中/);
  assert.match(t, /影片 0:55：失敗（被抓到）/);
  assert.strictEqual(mmss(125), '2:05');
});
test('沒帶 ?report=1 時不開（回傳空的鉤子）', () => {
  assert.deepStrictEqual(R.init({ query: new URLSearchParams('') }), {});
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.ok(html.includes('<script src="feat-report.js"></script>'));
});
