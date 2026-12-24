// 大廳面板要蓋住火把（12/24 使用者回報火把浮在展開的面板上）：場景自成一層，面板疊在它上面。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.join(__dirname, 'feat-lobby.js'), 'utf8');

/** 取某個選擇器那一行樣式裡的 z-index；沒寫回 null。 */
function zOf(selector) {
  const line = css.split('\n').find((l) => l.startsWith(selector + '{'));
  assert.ok(line, '找不到樣式 ' + selector);
  const m = line.slice(0, line.indexOf('}')).match(/z-index:(-?\d+)/);
  return m ? Number(m[1]) : null;
}

test('大廳場景有自己的 z-index，火把的疊放不會跑到場景外面', () => {
  assert.strictEqual(zOf('.feat-lobby .lbScene'), 0);
});

test('展開的面板疊在場景上面', () => {
  assert.ok(zOf('.feat-lobby .lbPanel') > zOf('.feat-lobby .lbScene'));
});
