// 把木馬之夜打包成 claude.ai 試玩頁（Artifact）要發布的資料夾。
// 用法：node tools/claude-artifact/build-troy.mjs <輸出資料夾> [--home=autoplay.html]（--home：打開試玩頁先到哪一頁，預設測試入口 switch.html）
// 做的事（12/11 加第 4 點）：
//   1. index.html 是片段，包上 doctype 外殼，補 claude:search 說明。
//   2. ../ui-tokens.css、../nav.js、../beatstrip.js 改成同層（Artifact 沒有上一層），telemetry.js 也放同層。
//   3. 預設設定（使用者 12/09：試玩頁預設用最新進度的設定）：網址沒帶任何參數時，自動補上 DEFAULT_Q。
//      claude.ai 的試玩頁網址傳不進參數，不補的話打開就是舊美術、舊地圖。帶了任何參數（例如試驗場 ?lab=…）就照原樣。
//   4. 試玩切換台 switch.html、層級試玩清單 playtest-<日期>-L<n>.html、連結表 troy-links.js 放同層；遊戲頁的「試玩切換台」按鈕會出現。
// 發布時把輸出資料夾裡的每個檔案照相對路徑傳給 publish_files；capabilities 省略（沿用 db＋user）。
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_Q = 'map=final&art=3&gate=hits';   // 正式畫面（shared-howto.md）＋城門三擊落閂（12/08 使用者要放上試玩頁）
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const P = path.join(repo, 'prototypes/troy-prologue');
const out = path.resolve(process.argv[2] || 'dist-claude-troy');
const HOME = (process.argv.find((a) => a.startsWith('--home=')) || '--home=switch.html').slice(7);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'vendor/fonts'), { recursive: true });

const same = ['audio.js', 'calibration.js', 'risset.js', 'level-troy.js', 'level-troy-final.js', 'level-troy-demo.js',
  'bot.js', 'feet-player.js', 'autoplay-designs.js',   // 12/23 自動玩（?auto=1）才載的程式玩家與題目清單
  ...fs.readdirSync(P).filter((f) => /^feat-.*\.js$/.test(f))];
for (const f of same) fs.copyFileSync(path.join(P, f), path.join(out, f));
fs.copyFileSync(path.join(P, 'vendor/three.min.js'), path.join(out, 'vendor/three.min.js'));
for (const f of fs.readdirSync(path.join(P, 'vendor/fonts')).filter((f) => /\.(css|woff2)$/.test(f)))
  fs.copyFileSync(path.join(P, 'vendor/fonts', f), path.join(out, 'vendor/fonts', f));
if (fs.existsSync(path.join(P, 'media'))) fs.cpSync(path.join(P, 'media'), path.join(out, 'media'), { recursive: true });   // 大廳運鏡影片與六定格（feat-lobby.js 讀 media/lobby/）
for (const f of ['telemetry.js', 'ui-tokens.css', 'beatstrip.js', 'nav.js'])
  fs.copyFileSync(path.join(repo, 'prototypes', f), path.join(out, f));

let src = fs.readFileSync(path.join(P, 'index.html'), 'utf8').trim();
for (const [a, b] of [['href="../ui-tokens.css"', 'href="ui-tokens.css"'], ['<script src="../nav.js">', '<script src="nav.js">'],
  ['<script src="../beatstrip.js">', '<script src="beatstrip.js">']]) {
  if (src.split(a).length !== 2) throw new Error('找不到或不只一處：' + a);
  src = src.replace(a, b);
}
if (!src.startsWith('<title>')) throw new Error('index.html 開頭不是 <title>，外殼做法要重看');
const i = src.indexOf('</title>') + 8;
const meta = '\n<meta name="claude:search" content="《木馬之夜》是一款以聲音和節拍為主的潛行網頁遊戲：在特洛伊的夜裡，跟著鼓聲最響的那一擊移動、屏息、躲開持火把的衛兵，最後推開城門。陶瓶畫風格的 3D 夜城，附多個試驗場，可單獨練習衝刺、屏息與城門三擊落閂。">';
// 預設設定：必須在頁面任何讀 location.search 的程式之前跑。先試 replaceState（不重載）；沙盒不准就用 location.replace 重載一次
//   12/11：切換台與試玩清單頁的連結把參數另外放在 #q=…（troy-links.js）；網址的 ?參數沒傳進來時，從 #q= 補回來，沒有才用 DEFAULT_Q。
//   window.ODY_BUNDLE＝打包版（nav.js 才會顯示「試玩切換台」按鈕、在同一框架換頁）。
const BUNDLE_FLAG = '<script>window.ODY_BUNDLE=1;</script>';
//   12/14 使用者「开启首页要在全部入口」：什麼參數都沒帶（剛打開試玩頁）就先去測試入口 switch.html；要直接進遊戲的連結都帶參數（troy-links.js game()）。
const shim = BUNDLE_FLAG + `<script>(function(){if(location.search&&location.search!=='?')return;var q='?${DEFAULT_Q}';` +
  `var h=/^#q=(.+)$/.exec(location.hash||'');if(h){try{q='?'+decodeURIComponent(h[1]);}catch(e){}}` +
  `else{try{location.replace('${HOME}');return;}catch(e){}}` +
  `try{history.replaceState(history.state,'',q+location.hash);}catch(e){}` +
  `if(location.search!==q){try{location.replace(q+location.hash);}catch(e){}}})();</script>\n`;
const head = '<!DOCTYPE html>\n<html lang="zh-Hant">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
  '<style>html,body{margin:0}[hidden]{display:none!important}</style>\n' + shim + '</head>\n<body>\n';
fs.writeFileSync(path.join(out, 'index.html'), head + src.slice(0, i) + meta + src.slice(i) + '\n</body>\n</html>\n');

// 12/11：試玩切換台＋試玩清單頁（playtest-1211-*.html 起的層級清單）也放進來，連結表 troy-links.js 同層
const extra = ['switch.html', ...fs.readdirSync(path.join(repo, 'prototypes')).filter((f) => /^playtest-\d{4}-L\d\.html$/.test(f))];
fs.copyFileSync(path.join(repo, 'prototypes/troy-links.js'), path.join(out, 'troy-links.js'));
fs.copyFileSync(path.join(repo, 'prototypes/hub-cover.webp'), path.join(out, 'hub-cover.webp'));   // 12/14 測試入口（switch.html）的封面圖
for (const f of extra) {
  let h = fs.readFileSync(path.join(repo, 'prototypes', f), 'utf8');
  if (!h.includes('<head>')) throw new Error(f + ' 找不到 <head>');
  h = h.replace('<head>', '<head>\n' + BUNDLE_FLAG);
  fs.writeFileSync(path.join(out, f), h);
}

// 12/23：自動玩清單頁（程式玩給你看，可半路接手）
{
  const h = fs.readFileSync(path.join(P, 'autoplay.html'), 'utf8');
  fs.writeFileSync(path.join(out, 'autoplay.html'), h.replace('<head>', '<head>\n' + BUNDLE_FLAG));
}

// 12/14：加速感試聽頁 audio-test.html 也放進來（測試入口有連過去）；../ 開頭的共用檔改成同層
{
  let h = fs.readFileSync(path.join(P, 'audio-test.html'), 'utf8');
  for (const f of ['ui-tokens.css', 'nav.js', 'beatstrip.js']) h = h.split('../' + f).join(f);
  if (/\.\.\//.test(h.replace(/<!--[\s\S]*?-->/g, ''))) throw new Error('audio-test.html 還有 ../ 路徑，打包後會載不到');
  h = h.includes('<head>') ? h.replace('<head>', '<head>\n' + BUNDLE_FLAG) : BUNDLE_FLAG + '\n' + h;
  fs.writeFileSync(path.join(out, 'audio-test.html'), h);
}

const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(path.relative(out, p)); } })(out);
console.log(`輸出 ${out}：${files.length} 個檔案（含 ${extra.join('、')}）；沒帶參數時先看 #q=，再預設 ?${DEFAULT_Q}`);
