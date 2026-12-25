/* 大城俯瞰圖（給手機看）：讀總圖與已蓋好的區檔，輸出一頁直式網頁：一張全圖，加每區一張放大圖。
 *   node tools/city-overview.mjs 輸出.html
 * 圖上：區名與走的先後、主線與岔路、衛兵起點與巡邏路線、矮掩體、影子、屋子。區檔改了重跑一次就會更新。
 * 圖轉了 90 度（西在上、東在下），長邊才放得進直立的手機；沒有鏡射。
 */
import { createRequire } from 'node:module'; import fs from 'node:fs';
const need = createRequire(import.meta.url), M = need('../prototypes/troy-city/city-master.js'), GB = need('../prototypes/troy-city/city-greybox.js'), L = need('../prototypes/troy-city/city-loader.js'), D = need('../prototypes/troy-city/seam-check.js').loadDistricts();
const c = L.build(M, GB, D), byId = Object.fromEntries(M.districts.map((d) => [d.id, d]));
const main = M.mainRoute.map((p) => p.d).filter((d, i, a) => a.indexOf(d) === i && D[d]), ids = main.concat(Object.keys(D).filter((d) => !main.includes(d)));
const SHORT = { d01: '木馬廣場', d02: '神殿', d03: '王宮前庭', d04: '衛城坡道', d05: '慶宴大街', d06: '市集', d07: '窄巷坊', d08: '後街', d09: '城門廣場', d10: '城牆走道', d11: '蓄水池', d12: '兵營' };
const X0 = 60, Z1 = M.size.z1 ?? 300, f = (v) => +v.toFixed(2);
const P = (p) => f(Z1 - p.z) + ',' + f(p.x - X0);   // 轉 90 度：北在右、東在下
const rect = (r, cls) => `<rect class="${cls}" x="${f(Z1 - r.z1)}" y="${f(r.x0 - X0)}" width="${f(r.z1 - r.z0)}" height="${f(r.x1 - r.x0)}"/>`;
const line = (pts, cls) => `<polyline class="${cls}" points="${pts.map(P).join(' ')}"/>`;
const isLow = (w) => !!w.low, isWater = (w) => /水池|池水/.test(w.name || '');

function draw(set, k, all) {   // k＝線條與圓點的粗細（公尺）
  const o = [];
  for (const d of set) o.push(rect(byId[d].rect, 'ground' + (main.includes(d) ? '' : ' side')));
  for (const p of c.ports) if (p.open && p.corridor && set.includes(p.from)) o.push(rect(p.corridor, 'ground'));
  for (const d of set) for (const s of D[d].shadows) o.push(rect(s, 'shade'));
  for (const w of c.level.walls) if (w.name !== '崖邊' && !set.some((d) => D[d].walls.some((q) => q.x0 === w.x0 && q.z0 === w.z0 && q.x1 === w.x1 && q.z1 === w.z1)) && set.some((d) => { const r = byId[d].rect; return w.x0 < r.x1 + 1 && w.x1 > r.x0 - 1 && w.z0 < r.z1 + 1 && w.z1 > r.z0 - 1; })) o.push(rect(w, 'edge'));
  for (const low of [false, true]) for (const d of set) for (const w of D[d].walls) if (isLow(w) === low) o.push(rect(w, isWater(w) ? 'water' : low ? 'cover' : 'house'));
  if (!all) for (const d of set) for (const s of D[d].sideRoutes || []) o.push(line(s.route, 'sideway'));
  for (const d of set) for (const q of D[d].guards) if (q.route.length > 1) o.push(line(q.route, 'beat'));
  if (all) { o.push(line(main.flatMap((d) => D[d].botRoute), 'main')); for (const d of set) if (!main.includes(d)) o.push(line(D[d].botRoute, 'main alt')); }
  else for (const d of set) o.push(line(D[d].botRoute, 'main'));
  for (const d of set) for (const q of D[d].guards) { const p = P(q.route[0]).split(','); o.push(`<circle class="guard" cx="${p[0]}" cy="${p[1]}" r="${1.5 * k}"/>`); }
  const s = P(D.d01.start).split(','), g = P(M.gate.latch).split(',');
  if (set.includes('d01')) o.push(`<rect class="mark" x="${s[0] - 2 * k}" y="${s[1] - 2 * k}" width="${4 * k}" height="${4 * k}"/>`);
  if (set.includes('d09')) o.push(`<rect class="mark" x="${g[0] - 2 * k}" y="${g[1] - 2 * k}" width="${4 * k}" height="${4 * k}"/>`);
  return o.join('');
}
const svg = (box, body, k, label) => `<svg viewBox="${box.map(f).join(' ')}" style="--k:${k}" role="img" aria-label="${label}">${body}</svg>`;

// 全圖：區名放在各區旁邊的空處（單位公尺）
const rs = ids.map((d) => byId[d].rect), bx = [2, Math.min(...rs.map((r) => r.x0)) - X0 - 6, 296, 0]; bx[3] = Math.max(...rs.map((r) => r.x1)) - X0 + 34 - bx[1];
const num = (d) => (main.includes(d) ? main.indexOf(d) + 1 : ids.length > main.length && ids.indexOf(d) + 1);
const tag = (d, x, y, a) => `<text x="${x}" y="${y}" text-anchor="${a}">${num(d)} ${SHORT[d]}</text>`;
const names = ids.map((d) => { const r = byId[d].rect, p = { d01: [Z1 - (r.z0 + r.z1) / 2, r.x0 - X0 + 9], d09: [Z1 - 150, r.x1 - X0 + 26], d10: [Z1 - 60, r.x1 - X0 + 14] }[d] || [Z1 - (r.z0 + r.z1) / 2, (r.x0 + r.x1) / 2 - X0]; return tag(d, ...p, 'middle'); }).join('');
const pointer = `<path class="lead" d="M${Z1 - 150} ${410 - X0 - 3}V${410 - X0 + 15}"/>`;
const count = (d) => `${D[d].guards.length} 名衛兵、${D[d].walls.filter((w) => isLow(w) && !isWater(w)).length} 個矮掩體、${D[d].shadows.length} 塊影子`;
const NOTE = { d02: '爬上大階梯，沿柱廊走過神殿門前，再從東半邊下來。', d03: '沿王宮柱廊走，柱子間有兩段月光照亮的縫，各有人盯著；盡頭是水道口。', d06: '攤棚排成格子，每格一名衛兵繞圈，換一格等一次。', d11: '從王宮水道跳下來，回不去。看準衛兵剛走過，跟在後面過橋。', d12: '在兩排營帳之間南北換道，最後貼著馬廄出去。', d01: '從木馬肚子下來，貼著屋簷的影子往東門走。', d04: '之字坡道往下，一名衛兵來回巡。', d05: '四排長桌輪流伸出來，切成四個缺口，每個缺口有人守。', d07: '又窄又彎，轉角會遇到衛兵；盡頭上城牆。', d10: '八公尺高的牆頂，左右木棚交錯，和衛兵錯身。圖橫著看，右邊是北。', d09: '繞過屋子到門閂前，最響的那一擊落下時敲三次開門。', d08: '另一條路，整區沒有火，靠聲音找路。' };
const card = (d) => { const r = byId[d].rect, m = 3, b = [Z1 - r.z1 - m, r.x0 - X0 - m, r.z1 - r.z0 + 2 * m, r.x1 - r.x0 + 2 * m];
  // 城牆走道又窄又長，切成四截
  const parts = d === 'd10' ? [['北段，靠烽火塔（主線）', 20, 76], ['北段，靠城門（主線）', 76, 132], ['南段，靠城門（只能從後街上來）', 168, 224], ['南段，靠南', 224, 280]].map(([t, a, z]) => `<h3>${t}</h3>` + svg([Z1 - z, b[1], z - a, b[3]], draw([d], 0.45), 0.45, SHORT[d] + t)) : [svg(b, draw([d], d === 'd05' || d === 'd07' || d === 'd08' || d === 'd09' ? 0.6 : 0.5), 0.55, SHORT[d] + '放大圖')];
  return `<section id="${d}"><h2>${num(d)} ${SHORT[d]}</h2><p>${NOTE[d] || byId[d].focus}</p><p class="n">${count(d)}${main.includes(d) ? '' : '；不在主線上'}</p>${parts.join('')}</section>`; };
const css = `:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0B0F1A;color:#F2ECDD;font:17px/1.6 -apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif}main{max-width:620px;margin:auto;padding:16px 12px 40px}h1{font-size:24px;margin:4px 0 6px}h2{font-size:22px;margin:36px 0 2px}h3{font-size:16px;margin:12px 0 4px}p{margin:4px 0 8px}.n{color:#B9B29C;font-size:15px}
svg{display:block;width:100%;height:auto;background:#070A12;border:1px solid #2A3042}.ground{fill:#232A3C}.ground.side{fill:#1B2030}.shade{fill:#2F6F8F;opacity:.75}.edge{fill:#4A5268}.house{fill:#59617A}.cover{fill:#E9C46A}.water{fill:#17508A}polyline{fill:none;stroke-linejoin:round;stroke-linecap:round}.main{stroke:#F2ECDD;stroke-width:calc(1.1px*var(--k))}.main.alt,.sideway{stroke:#F2ECDD;stroke-width:calc(.8px*var(--k));stroke-dasharray:calc(2.4px*var(--k)) calc(2px*var(--k));opacity:.75}.beat{stroke:#FF7A4A;stroke-width:calc(.6px*var(--k))}.guard{fill:#FF5A33;stroke:#0B0F1A;stroke-width:calc(.4px*var(--k))}.mark{fill:#6FE0C4;stroke:#0B0F1A;stroke-width:calc(.5px*var(--k))}
text{fill:#F2ECDD;font-size:13px;font-weight:700;dominant-baseline:middle;paint-order:stroke;stroke:#070A12;stroke-width:3px}.lead{stroke:#F2ECDD;stroke-width:.8;fill:none}
.key{display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;padding:0;margin:10px 0;list-style:none;font-size:15px}.key i{display:inline-block;width:20px;height:12px;margin-right:8px;vertical-align:-1px}.key .l{height:0;border-top:3px solid #F2ECDD;vertical-align:4px}.key .d{border-top-style:dashed}.key .o{border-top-color:#FF7A4A}nav{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}nav a{color:#F2ECDD;border:1px solid #59617A;padding:8px 12px;text-decoration:none;min-height:44px}`;
const key = `<ul class="key"><li><i class="l"></i>主線</li><li><i class="l d"></i>岔路</li><li><i style="background:#FF5A33;border-radius:50%;width:12px"></i>衛兵起點</li><li><i class="l o"></i>衛兵走的路</li><li><i style="background:#E9C46A"></i>矮掩體（蹲著躲）</li><li><i style="background:#2F6F8F"></i>影子（站進去躲）</li><li><i style="background:#59617A"></i>屋子、高牆</li><li><i style="background:#17508A"></i>水池（走不過去）</li><li><i style="background:#6FE0C4;width:12px"></i>起點、城門</li></ul>`;
const out = process.argv[2] || 'city-overview.html';
fs.writeFileSync(out, `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>大城俯瞰圖</title><style>${css}</style></head><body><main><header id="whole"><h1>大城俯瞰圖：蓋好的 ${ids.length} 區</h1><p>由上往下走：上面是木馬，下面是城門。主線走 1～6；右邊的神殿、王宮、蓄水池和左邊的兵營、市集、後街是另外兩條路，也通到城門。上方是西，右邊是北。</p>${svg(bx, draw(ids, 1.5, true) + pointer + names, 1.5, '全圖')}${key}</header><nav>${ids.map((d) => `<a href="#${d}">${num(d)} ${SHORT[d]}</a>`).join('')}</nav>${ids.map(card).join('')}<p class="n">衛兵位置是起點，實際會沿橘線來回走。新四區（窄巷坊、城牆走道、城門廣場、後街）是還沒定案的草稿。</p></main></body></html>`);
console.log(out, fs.statSync(out).size);
