#!/usr/bin/env node
/* 木馬之夜離線版（發表備援）：不用網路、不用伺服器，解壓縮後雙擊就能玩
 *
 *   node tools/build-offline.mjs                      # 在 repo 根目錄跑，定版後重跑同一行就好
 *   node tools/build-offline.mjs --expo              # 班展版（12月27～29日，?pack=expo）：輸出改到 dist/trojan-expo，說明頁換成 現場看這裡.html
 *   node tools/build-offline.mjs --expo --drum 1    # 班展版固定用某一種鼓（0 現在的、1 大皮鼓、2 遠處祭鼓、3 木身鼓、4 放大的框鼓），輸出到 dist/trojan-expo-drum1，不蓋掉 --expo 那份
 *   node tools/build-offline.mjs --video 影片.mp4     # 順便放一支備援影片
 *
 * 做法：先跑現有的 tools/build-itch.sh，再從它的成品挑出木馬之夜，加上兩頁：
 *   開始玩.html（轉到發表入口的網址）、出問題看這裡.html（切換步驟、各區連結、發表前檢查）。範本在 tools/offline/。
 * 輸出：dist/trojan-offline/ 與 dist/trojan-offline.zip
 * 斷網測試：node tools/flow-smoke.mjs --only full --site dist/trojan-offline/game
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(REPO, 'dist/odyssey-series'), EXPO = process.argv.includes('--expo');
const di = process.argv.indexOf('--drum'), DRUM = di > 0 ? process.argv[di + 1] : '', DRUMS = ['現在的鼓', '大皮鼓', '遠處祭鼓', '木身鼓', '放大的框鼓'];
if (di > 0 && !(EXPO && /^[0-4]$/.test(DRUM))) { console.error('--drum 要配 --expo，後面接 0～4'); process.exit(2); }
const OUT = path.join(REPO, EXPO ? 'dist/trojan-expo' + (DRUM && '-drum' + DRUM) : 'dist/trojan-offline'), ZIP = OUT + '.zip';
const vi = process.argv.indexOf('--video'), video = vi > 0 ? process.argv[vi + 1] : '';
if (vi > 0 && !(video && fs.existsSync(video))) { console.error('找不到影片：' + video); process.exit(2); }

// 發表入口的網址參數，和 prototypes/switch.html 的「發表入口」一樣
const QUERY = EXPO ? 'pack=expo' : 'map=final&art=3&clean=1&aid=on&keys=left';
const play = (extra = '') => `game/troy-prologue/index.html?${QUERY}${extra}`.replace(/&/g, '&amp;');

execFileSync('bash', [path.join(REPO, 'tools/build-itch.sh')], { stdio: ['ignore', 'ignore', 'inherit'] });
fs.rmSync(OUT, { recursive: true, force: true }); fs.rmSync(ZIP, { force: true });

// 遊戲本體：上一層的共用檔＋troy-prologue；測試頁和只給 ?report=1 用的素材不帶
const SKIP = new Set(['audio-test.html', 'radar-lab.html', 'perf.html', 'media/review', 'vendor/make-fonts.py'].map((p) => path.join(SITE, 'troy-prologue', p)));
fs.cpSync(path.join(SITE, 'troy-prologue'), path.join(OUT, 'game/troy-prologue'), { recursive: true, filter: (f) => !SKIP.has(f) });
for (const f of ['ui-tokens.css', 'nav.js', 'beatstrip.js', 'telemetry.js']) fs.copyFileSync(path.join(SITE, f), path.join(OUT, 'game', f));

if (DRUM) {   // 只改成品裡 EXPO.drum 那一格，原始檔不動
  const f = path.join(OUT, 'game/troy-prologue/feat-pack.js'), s = fs.readFileSync(f, 'utf8'), t = s.replace("drum: ''", `drum: '${DRUM}'`);
  if (t === s) { console.error('feat-pack.js 找不到 EXPO.drum 那一格'); process.exit(1); }
  fs.writeFileSync(f, t);
}

const git = (...a) => execFileSync('git', ['-C', REPO, ...a], { encoding: 'utf8' }).trim();
const commit = git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', '--', 'prototypes') ? '（有未提交的修改）' : '');
const { zones } = createRequire(import.meta.url)(path.join(REPO, 'prototypes/troy-prologue/level-troy-final.js'));
if (video) fs.copyFileSync(video, path.join(OUT, '備援影片.mp4'));
const fill = {
  PLAY: play(), QUERY: QUERY.replace(/&/g, '&amp;'), COMMIT: commit + (DRUM && '，鼓聲：' + DRUMS[DRUM]), DATE: new Date().toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' }),
  ZONES: zones.filter((z) => z.id >= 1).map((z) => `<a class="go alt" href="${play('&startZone=' + z.id)}">第 ${z.id} 區 ${z.name}</a>`).join(''),
  VIDEO: video ? '改播 <a class="go" href="備援影片.mp4">整關影片</a>，邊播邊講。' : '改播簡報裡的整關影片，邊播邊講。',
};
for (const f of ['開始玩.html', EXPO ? '現場看這裡.html' : '出問題看這裡.html']) {
  const html = fs.readFileSync(path.join(REPO, 'tools/offline', f), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!(k in fill)) throw new Error(f + ' 有不認得的欄位 ' + k); return fill[k]; });
  fs.writeFileSync(path.join(OUT, f), html);
}

// 用 Python 壓縮：中文檔名在 Mac 解壓縮才不會變亂碼
execFileSync('python3', ['-I', '-c', `
import os, sys, zipfile
src, dst, name = sys.argv[1:]
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
    for d, _, fs in os.walk(src):
        for f in sorted(fs):
            p = os.path.join(d, f); z.write(p, os.path.join(name, os.path.relpath(p, src)))
`, OUT, ZIP, EXPO ? '木馬之夜-班展離線版' + (DRUM && `-鼓${DRUM}${DRUMS[DRUM]}`) : '木馬之夜-離線版']);
console.log(`離線版：${path.relative(REPO, ZIP)}（${(fs.statSync(ZIP).size / 1e6).toFixed(1)} MB，版本 ${commit}）`);
