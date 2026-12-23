// 查「量順暢度」結果裡的版本（build.id）是哪個提交。
//   node tools/perf-version.mjs                    印出目前檔案的版本
//   node tools/perf-version.mjs <提交或分支> …      印出那幾個版本
//   node tools/perf-version.mjs --find 1a2b3c4d     在最近 60 個提交裡找
// 算法和 prototypes/troy-prologue/perf.html 相同：遊戲頁自己的程式加上它載入的本站 .js，依序串起來算 FNV-1a 32 位元。
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DIR = 'prototypes/troy-prologue/', ROOT = fileURLToPath(new URL('../', import.meta.url));
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });

export function versionOf(read) {
  const parts = [];
  for (const m of read('index.html').matchAll(/<script(?: src="([^":?]+\.js)")?>([\s\S]*?)<\/script>/g)) parts.push(m[1] ? read(m[1]) : m[2]);
  const t = parts.join('\n').replace(/\r/g, '');
  let a = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) a = Math.imul(a ^ t.charCodeAt(i), 0x01000193);
  return (a >>> 0).toString(16).padStart(8, '0');
}
export const fromDisk = () => versionOf((f) => readFileSync(new URL(f, new URL('../' + DIR, import.meta.url)), 'utf8'));
export const fromGit = (ref) => versionOf((f) => git('show', ref + ':' + new URL(f, 'http://x/' + DIR).pathname.slice(1)));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  if (!a.length) console.log(fromDisk(), '目前檔案');
  else if (a[0] === '--find') {
    const hits = git('log', '-60', '--format=%h %cs %s').trim().split('\n').filter((l) => { try { return fromGit(l.split(' ')[0]) === a[1]; } catch { return false; } });
    console.log(hits.length ? hits.join('\n') : '最近 60 個提交裡沒有這個版本');
  } else for (const r of a) console.log(fromGit(r), r);
}
