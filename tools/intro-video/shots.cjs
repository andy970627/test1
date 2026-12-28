// 1月8日 介紹影片（75 秒字卡版）的鏡頭。錄影台沿用 ../promo-v1；鏡頭寫法也相同。
//   全部用預設走法（左右腳踩拍）。q 參數、setup、until、drive 的意思見 ../promo-v1/shots.cjs。
//   hold：成片會用到的長度；len：實際錄的長度（頭尾各留 1.5 秒，另外多 3 秒給之後的旁白版）。
//   draft：還會改，只錄低解析度占位。
const old = require('../promo-v1/shots.cjs').shots;

// 踩一步：on＝等鼓響那一刻踩；off＝踩在兩下鼓的正中間。S.n 踩了幾步，S.last 上一步的時間。
const H = `
window.step1=(g,dir,o={})=>{const S=window.S,R=window.RissetRules,now=g.time+1/60,r={mx:0,mz:0,run:false};
  if(now-(S.last==null?-9:S.last)<(o.gap||.7))return S.n?{...r,mx:dir.mx,mz:dir.mz}:r;
  let hit=false;
  if(o.off){const b=R.beatsBetween(now-.6,now+.6,g,{minGain:g.T.MASK_GAIN}).map(x=>x.t);const p=Math.max(...b.filter(x=>x<=now)),n=Math.min(...b.filter(x=>x>now));hit=Number.isFinite(p)&&Number.isFinite(n)&&now>=(p+n)/2&&now-(p+n)/2<1/30;}
  else{const b=R.beatsBetween(now-1/60,now+1e-6,g,{minGain:g.T.MASK_GAIN});hit=b.length>0;}
  if(hit){S.last=now;S.n=(S.n||0)+1;S.f=S.f==='L'?'R':'L';r.foot=S.f;r.footAt=now;}
  if(hit||S.n){r.mx=dir.mx;r.mz=dir.mz;}
  return r;};
// n1、n2 同一個起點、同一名衛兵、同一個鏡頭；只差第二步起有沒有踩在鼓上
window.behind=(g,D,off)=>{if (!window.__rec) return {};
  const q = Q(g, 'g5a'), s = sec();
  if (s < .02) { put(g, 53.6, 21.34, null); D.V.yaw = lookAt(g, q.x, q.z); D.V.pitch = -.12; }
  turn(lookAt(g, q.x, q.z), .04); pitch(-.12);
  const m = go(g, q.x, q.z), n = S.n || 0;
  if (s < 1 || n >= 4 || q.state !== 'patrol') return { breath: true };
  return step1(g, m, { gap: .7, off: off && n >= 1 });
};
window.flee=(g,t,at,pts)=>{const S=window.S;
  if(!window.__rec){const q=Q(g,'g4b');TroyDebug.V.yaw=lookAt(g,q.x,q.z);if(!g.hunted&&Math.round(t*60)%9===0){S.f=S.f==='L'?'R':'L';return{foot:S.f,footAt:g.time+1/60};}return{};}
  if(!S.go){S.go=1;put(g,at[0],at[1],null);TroyDebug.V.yaw=lookAt(g,pts[0][0],pts[0][1]);}
  pitch(-.06);return feet(g,path(g,pts,{ahead:1.6,k:.09}),t);};
window.sec=()=>{const S=window.S;S.k=(S.k||0)+1;return S.k/60;};`;

const chase = z => ({ q: 'startZone=' + z, setup: g => { put(g, 45.4, 13.6, 0); }, until: g => { S.h = g.hunted ? (S.h || 0) + 1 : 0; return S.h > 50; } });
const atG5 = { q: 'startZone=5', setup: g => { put(g, 47, 19.8, -1.57); }, until: g => g.cycle.p > .44 && g.cycle.p < .46 };

const gate = (g, D) => { const S = window.S, L = { x: 88.6, z: 15 }; turn(lookAt(g, 89.8, 15), .1); pitch(-.02);
  if (g.gate.open) return {};
  if (g.time < (S.t0 = S.t0 || g.time + 3)) { S.was = g.cycle.blind; return {}; }   // 剛進場那一下不敲，第一擊才拍得到
  const hit = g.cycle.blind && !S.was; S.was = g.cycle.blind;
  return { takedown: hit, breath: g.cycle.p > .45 }; };

module.exports = { H, shots: {
  // 低頭看腳：從一輪鼓的開頭錄起，每隔一下鼓走一步，看得清楚「鼓響、落腳」
  i04: { q: 'startZone=4', hold: 8, len: 12.5, setup: g => { put(g, 44.5, 2.6, -1); }, until: g => g.time > 2 && g.cycle.p > .06 && g.cycle.p < .09, drive: (g, D) => { if (!window.__rec) return {}; if (!S.go) { S.go = 1; put(g, 38.6, 17.2, -1); D.V.pitch = -.95; } const r = path(g, [[43, 14.9], [47.2, 16.4], [47.9, 19.8], [51.5, 20], [54, 22]], { ahead: 1.2, k: .04 }); pitch(-.95, .2); return sec() < .9 ? { breath: true } : step1(g, r, { gap: .6 }); } },
  n1: { ...atG5, hold: 6, len: 9, drive: (g, D) => behind(g, D, false) },
  n2: { ...atG5, hold: 6, len: 9, drive: (g, D) => behind(g, D, true) },
  // 左右並排用的慢動作：同一段時間，n1 踩準、n2 踩歪
  n1s: { ...atG5, from: 1.6, len: 1.5, slow: 1, drive: (g, D) => behind(g, D, false) },
  n2s: { ...atG5, from: 1.6, len: 1.5, slow: 1, drive: (g, D) => behind(g, D, true) },
  // 正面：每一步都踩在鼓上，還是被看見
  n4: { q: 'startZone=4', hold: 5, len: 11, setup: g => { put(g, 44.5, 2.6, 0); }, until: g => { const q = Q(g, 'g4a'), ok = g.cycle.p > .3 && g.cycle.p < .42 && q.x > 40 && q.x < 45 && S.px > q.x; S.px = q.x; return ok; },
    drive: (g, D) => { if (!window.__rec) return {}; const q = Q(g, 'g4b'), s = sec();
      if (s < .02) { put(g, 45.7, 1.7, null); D.V.yaw = lookAt(g, q.x, q.z); D.V.pitch = -.06; }
      turn(lookAt(g, q.x, q.z), .06); pitch(-.06);
      if (s < .8 || q.state !== 'patrol') return {}; return step1(g, go(g, q.x, q.z), { gap: .45 }); } },
  s06: { ...old.s06, q: 'startZone=1', hold: 5, len: 11 },
  s09: { ...old.s09, q: 'startZone=4', hold: 4, len: 10 },
  // 被追：開拍前先在衛兵旁邊亂踩，讓規則真的進入追殺；開拍後每一下鼓都踩著逃
  s12: { ...chase(4), hold: 2, len: 6, drive: (g, D, t) => flee(g, t, [36.8, 19.6], [[38.2, 17.4], [43, 15], [47.4, 16.2], [48.2, 19.7], [53, 20]]) },
  s13: { ...chase(4), hold: 1.5, len: 5, drive: (g, D, t) => flee(g, t, [47.6, 17.2], [[48, 19.8], [51.4, 20], [54, 22.2], [57, 21.2], [62, 22.4]]) },
  // 最響一擊：不踩拍直接跑過空地
  s14r: { q: 'startZone=6', hold: 6, len: 10, setup: g => { put(g, 67, 13.9, -2.2); }, until: g => g.cycle.p > .8 && g.cycle.p < .82, drive: (g, D) => { turn(lookAt(g, 74, 16.4), .05); pitch(-.05); if (!window.__rec) return {}; const m = go(g, 71, 16.6); return g.cycle.blind && !S.d ? (S.d = 1, { mx: m.mx, mz: m.mz, dash: true }) : g.cycle.blind ? { mx: m.mx, mz: m.mz, run: true } : { breath: true }; } },
  c2: { ...old.c2, hold: 5, len: 11 },
  // 城門三擊：只有最響那一下敲門閂才不會被聽見，一輪鼓敲一下。gN＝第 N 下（前幾下在開拍前先敲好）
  ...Object.fromEntries([1, 2, 3].map(N => ['n3' + 'abc'[N - 1], { q: 'startZone=7&gate=hits', draft: '節奏還沒定', hold: N < 3 ? 1.5 : 5, len: N < 3 ? 4 : 9, nth: N,
    setup: g => { put(g, 87.08, 15.25, -1.5708); },
    until: 'g => g.gate.hits === ' + (N - 1) + ' && g.cycle.p > .86 && g.cycle.p < .9', drive: gate, ...(N === 3 ? { view: (c, g) => { const k = Math.min(1, Math.max(0, (window.__t - (window.S.t9 = window.S.t9 || window.__t)) / 8)); c.position.set(84.6 + .9 * k, 1.8, 15.6 - .3 * k); c.lookAt(89.9, 2.1, 15); } } : {}) }])),
  // 石柱、台座與城門鐵件用 A1 定案版（feat-stone.js）
  c1: { ...old.c1, hold: 5, len: 8 },
  // 跟在火把衛兵背後：每一步都踩在鼓上，離他 3 公尺以上，整段不被發現
  s08: { ...old.s08, q: 'startZone=3', hold: 5, len: 8, drive: (g, D) => { const q = Q(g, 'g3a'); S.px = S.cx; S.cx = q.x; if (!window.__rec) return {};
    turn(lookAt(g, q.x + .3, q.z), .05); pitch(-.03); const m = go(g, 32, 9.9); return q.x - g.player.x > 3 ? step1(g, m, { gap: .5 }) : { breath: true }; } },
  // 站在衛兵背後，一秒多後踩歪一步：衛兵當下轉頭（鼓夠急的時候，一步出聲就會被發現）
  s10: { ...old.s10, hold: 2, len: 5, until: g => { const q = Q(g, 'g3b'), ok = q.x < 30.5 && q.x > 28 && S.px > q.x && g.cycle.p > .55 && g.cycle.p < .62; S.px = q.x; return ok; }, drive: (g, D) => { const q = Q(g, 'g3b'); S.px = S.cx; S.cx = q.x; if (!window.__rec) return {}; const s = sec();
    if (s < .02) { put(g, q.x + 1.8, 20, null); D.V.yaw = lookAt(g, q.x, q.z); }
    turn(lookAt(g, q.x, q.z), .1); pitch(-.03);
    return s < 1.5 || q.state !== 'patrol' ? { breath: true } : step1(g, go(g, q.x, q.z), { gap: .5, off: true }); } },
} };
