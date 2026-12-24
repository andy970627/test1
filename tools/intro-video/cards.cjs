// 字卡：用遊戲自己的黑體特粗（Noto Sans TC 900）排成透明 PNG。node cards.cjs 輸出資料夾
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), out = process.argv[2] || 'cards';
// 遊戲的字體檔只收遊戲用到的字，缺片尾的人名。用 npm 的 @fontsource/noto-sans-tc（同一套字、OFL 授權）補：第二個參數給它的 900.css
const V = path.resolve(__dirname, '../../prototypes/troy-prologue/vendor/fonts'), css = process.argv[3] ? [path.resolve(process.argv[3])] : [V + '/fonts.css', V + '/fonts-ui2.css'];
// 字高至少畫面高的十二分之一（90）；句子是分鏡文件的草稿，使用者還沒逐句確認
const L = (t, s = 100) => `<div style="font-size:${s}px">${t}</div>`, TOP = 'top:86px;', MID = 'top:0;bottom:0;justify-content:center;';
const cards = {
  t1: [TOP, L('鼓響的時候，才走。')], t2: [TOP, L('踩在鼓上，他聽不見。')], t3: [TOP, L('踩在空檔，他聽見了。')],
  title: [TOP, L('木馬之夜', 190) + L('一款用耳朵玩的潛行遊戲', 92)],
  t4: [TOP, L('三千多年前，') + L('一座城收下了一匹木馬。')], t5: [TOP, L('你在木馬肚子裡。')], t6: [TOP, L('背後，他只聽得見。')],
  t7: [TOP, L('正面，他看得見。')], t8: [TOP, L('最響的一擊，蓋得住奔跑。')],
  end: [MID, L('木馬之夜', 200) + L('製作：陳宏恩', 92) + L('可玩網址（待填）', 92) + `<div style="font-size:34px;margin-top:70px;opacity:.75">拍點線為影片說明用，遊戲中沒有這條線。</div>`],
};
for (const [k, t] of Object.entries({ c1: '占位｜城門鐵件還會改色', s08: '占位｜石柱、衛兵路線還會改', s10: '占位｜石柱還會改', n3: '占位｜城門鐵件還會改色' })) cards['ph_' + k] = ['left:60px;right:auto;bottom:70px;', `<div style="font-size:38px;background:#160a05;padding:10px 24px;border:3px solid #efe3c8">${t}</div>`];
(async () => { fs.mkdirSync(out, { recursive: true }); const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  fs.writeFileSync(out + '/_.html', `${css.map(f => `<link rel=stylesheet href="file://${f}">`).join('')}<style>body{margin:0;background:transparent}#c{position:absolute;left:0;right:0;display:flex;flex-direction:column;align-items:center;gap:14px;font-family:"Noto Sans TC";font-weight:900;color:#f6ecd4;line-height:1.22;letter-spacing:.03em;text-shadow:0 0 26px #120602,0 0 12px #120602,0 4px 8px #120602;white-space:nowrap}</style><div id=c></div>`);
  await p.goto('file://' + path.resolve(out, '_.html'));
  for (const k in cards) { const [pos, h] = cards[k];
    const miss = await p.evaluate(async ([pos, h]) => { const c = document.getElementById('c'); c.style.cssText = pos; c.innerHTML = h; const t = c.textContent; await document.fonts.load('900 90px "Noto Sans TC"', t); await document.fonts.ready;
      const R = [...document.fonts].filter(f => /Noto Sans TC/.test(f.family) && +f.weight === 900).flatMap(f => f.unicodeRange.split(',').map(r => r.trim().slice(2).split('-').map(v => parseInt(v, 16))));
      return [...new Set(t)].filter(ch => /\S/.test(ch) && !R.some(([a, z = a]) => ch.codePointAt(0) >= a && ch.codePointAt(0) <= z)).join(''); }, [pos, h]);
    if (miss) console.log(k, '字體缺字：', miss); await p.screenshot({ path: `${out}/${k}.png`, omitBackground: true }); }
  await b.close(); })();
