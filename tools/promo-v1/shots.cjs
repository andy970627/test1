const OLD = '&ctl=old&walk=old&huntrun=old';
// 路徑走法：S.i 目前第幾點；look 先看前方再平滑轉
const H = `window.path=(g,pts,o={})=>{const S=window.S;S.i=S.i||0;while(S.i<pts.length&&Math.hypot(pts[S.i][0]-g.player.x,pts[S.i][1]-g.player.z)<(o.r||.5))S.i++;if(S.i>=pts.length)return{};const m=go(g,...pts[S.i]);const a=pts[Math.min(pts.length-1,S.i+(m.d<(o.ahead||1.2)?1:0))];turn(lookAt(g,a[0],a[1]),o.k||.07);return{mx:m.mx,mz:m.mz,run:!!o.run};};
window.put=(g,x,z,y)=>{g.player.x=x;g.player.z=z;if(y!=null){TroyDebug.V.yaw=y;}TroyDebug.V.snap=true;};window.Q=(g,id)=>g.guards.find(q=>q.id===id);
window.feet=(g,r,t)=>{const S=window.S;r.run=false;if((r.mx||r.mz)&&t-(S.last||0)>.3&&RissetRules.stepMasked(g.time+1/60,g)){S.last=t;S.f=S.f==='L'?'R':'L';r.foot=S.f;r.footAt=g.time+1/60;}return r;};window.pitch=(v,k)=>{const V=TroyDebug.V;V.pitch+=(v-V.pitch)*(k||.05);};`;
module.exports = { H, shots: {
  s06: { q: 'startZone=1' + OLD, pre: 2.5, len: 6, drive: (g, D, t) => { D.V.yaw = -1.5708 + .16 * Math.sin((t - 2.5) * .55); D.V.pitch = -.06 + .1 * Math.min(1, Math.max(0, (t - 2.5) / 6)); return {}; } },
  s08: { q: 'startZone=3' + OLD, setup: g => { put(g, 20.6, 9.8, -1.5708); }, until: g => { const q = Q(g, 'g3a'); return q.z < 12.3 && q.x > 23.2 && q.x < 24 && S.px < q.x; }, len: 9,
      drive: (g, D, t) => { const q = Q(g, 'g3a'); S.px = S.cx; S.cx = q.x; if (!window.__rec) return {}; const m = go(g, 32, 9.9); turn(lookAt(g, q.x + .3, q.z), .05); pitch(-.03); const v = q.x - g.player.x > 2.6; return v ? { mx: m.mx, mz: m.mz } : {}; } },
  s09: { q: 'startZone=4' + OLD, setup: g => { put(g, 44.5, 2.6, Math.PI); }, until: g => { const q = Q(g, 'g4a'); return q.x > 39.6 && q.x < 40.2 && S.px < q.x; }, len: 9,
      drive: (g, D, t) => { const q = Q(g, 'g4a'); S.px = S.cx; S.cx = q.x; turn(lookAt(g, 44.5 + (q.x - 44.5) * .75, q.z), .05); pitch(-.03); return { breath: !!window.__rec && q.x > 40.6 && q.x < 46 }; } },
  s12: { q: 'startZone=4' + OLD, setup: g => { put(g, 36.6, 20.5, 0); }, pre: .4, len: 7, drive: g => { pitch(-.06); return path(g, [[38.2, 17.4], [43, 15], [47.4, 16.2], [48.2, 19.7], [53, 20]], { run: true, ahead: 2 }); } },
  s13: { q: 'startZone=5' + OLD, setup: g => { put(g, 46.9, 16.2, -2.6); }, pre: .3, len: 7, drive: g => { pitch(-.05); return path(g, [[47.9, 19.8], [51.4, 20], [54, 22.2], [57, 21.2], [62, 22.4], [64, 24]], { run: true, ahead: 1.6, k: .1 }); } },
  s15: { q: 'startZone=7' + OLD, setup: g => { put(g, 79.6, 7.2, -2.2); }, pre: .3, len: 6, drive: g => { pitch(.02); return path(g, [[82.2, 10.6], [85, 12.6], [87.6, 14.9], [88.3, 15]], { run: true, ahead: 1.5, r: .4 }); } },

  // 左右腳踩拍走（預設操作）：每一下都落在鼓點上
  s07a: { q: 'startZone=2', setup: g => { put(g, 13.4, 20.6, 1.2); }, pre: 1.2, len: 9, drive: (g, D, t) => { const r = path(g, [[10.6, 21.2], [6, 20.4], [3.4, 18], [2.6, 12]], { ahead: 1.6, k: .04 }); pitch(.02, .03); return feet(g, r, t); } },
  s07b: { q: 'startZone=2', setup: g => { put(g, 15.8, 6.4, 0); }, pre: 5.2, len: 8, drive: (g, D, t) => { const r = path(g, [[16.2, 4], [19, 3.75], [21.2, 6], [21.2, 9.4], [26, 9.4]], { ahead: 1.6, k: .05 }); pitch(-.03); return t < 5 ? {} : feet(g, r, t); } },
  s10: { q: 'startZone=3', setup: g => { put(g, 22.7, 9.2, 0); }, until: g => { const q = Q(g, 'g3b'); return q.x < 29.4 && q.x > 28.6 && S.px > q.x; }, len: 9,
      drive: (g, D, t) => { const q = Q(g, 'g3b'); S.px = S.cx; S.cx = q.x; if (!window.__rec) return {}; if (!S.put) { S.put = 1; put(g, 32.6, 20.6, lookAt(g, q.x, q.z)); D.V.yaw = lookAt(g, q.x, q.z); }
        S.n = (S.n || 0) + 1; turn(lookAt(g, q.x, q.z), .1); pitch(-.03); const m = go(g, q.x, q.z);
        if (g.hunted) { S.h = (S.h || 0) + 1; if (S.h > 95) { turn(lookAt(g, 34.5, 12), .16); const e = go(g, 33, 12); return feet(g, { mx: e.mx, mz: e.mz }, t); } return feet(g, { mx: -m.mx, mz: -m.mz }, t); }
        const side = m.d < 4.4, X = side ? { mx: -m.mz, mz: m.mx } : { mx: m.mx, mz: m.mz };
        if (q.state === 'patrol') { if (S.n > 45 && S.n % 13 === 0) { S.f = S.f === 'L' ? 'R' : 'L'; return { ...X, foot: S.f, footAt: g.time }; } return X; }
        S.c = (S.c || 0) + 1; return S.c > 75 ? { mx: -m.mz, mz: m.mx, run: true, foot: S.c % 10 === 0 ? (S.c % 20 ? 'L' : 'R') : null, footAt: g.time } : {}; } },
  s14: { q: 'startZone=6' + OLD, setup: g => { put(g, 67, 14, -2.6); }, until: g => g.cycle.p > .86 , len: 4.5, drive: g => { const q = Q(g, 'g6b'); turn(lookAt(g, 73, 22), .03); pitch(.02); return { breath: g.cycle.p > .8 || g.cycle.p < .06 }; } },
  s14b: { q: 'startZone=6' + OLD, setup: g => { put(g, 74, 2.6, 0); }, until: g => g.cycle.p > .86 , len: 4.5, drive: g => { turn(lookAt(g, 72.5, 16), .05); pitch(.02); return {}; } },
  i04: { q: 'startZone=4', setup: g => { put(g, 38.6, 17.2, -1); }, pre: .3, len: 5, drive: (g, D, t) => { const r = path(g, [[43, 14.9], [47.2, 16.4], [47.6, 20]], { ahead: 1.2, k: .04 }); pitch(-.95, .2); return feet(g, r, t); } },
  i01: { like: 's10', len: 9, view: (c, g) => { const q = Q(g, 'g3b'), S = window.S; if (S.vx == null || q.state === 'patrol') { S.vx = q.x; S.vz = q.z; } c.position.set(S.vx + 2.1, 1.75, S.vz + 1.0); c.lookAt(q.x, 1.75, q.z); } },
  // 電影鏡位（遊戲開場鏡頭模式：沒有手、沒有介面）
  c1: { cine: 1, q: '', sec: k => .5 + 3 * k, len: 5.2, cam: (k, c, g) => { const e = k * k * (3 - 2 * k), d = 24 - 9 * e; c.position.set(89.9 + d, 2.4, 15 + .6 * (1 - k)); c.lookAt(89.9, 2.4, 15); } },
  c2: { cine: 1, q: '', sec: k => 2.8, len: 5, cam: (k, c, g) => { const dx = 4.5, dz = 3.5, n = Math.hypot(dx, dz), r = 8.4 - 1.2 * k, a = .1 - .16 * k, x = dx / n, z = dz / n; c.position.set(8.5 + (x * Math.cos(a) - z * Math.sin(a)) * r, .7 + .15 * k, 15 + (x * Math.sin(a) + z * Math.cos(a)) * r); c.lookAt(8.5, 3.2, 15); } },
  c3: { cine: 1, q: '', sec: k => 12, len: 5.5, cam: (k, c, g) => { const q = Q(g, 'g5a'); c.position.set(q.x - 4 + .9 * k, 1.75, q.z + .9); c.lookAt(q.x + 2, 1.35, q.z); } },
  c4: { cine: 1, q: '', sec: k => 19.8, len: 5.5, cam: (k, c, g) => { c.position.set(84.4 + 1.2 * k, 1.9 + .1 * k, 15.5 - .3 * k); c.lookAt(89.9, 3.2 - .5 * k, 15); } },
  i02: { cine: 1, q: '', sec: k => 25, len: 4, cam: (k, c, g) => { const q = Q(g, 'g2'); c.position.set(3 + .8 * k, 1.6, 7.6 + .3 * k); c.lookAt(q.x, 1.4, q.z); } },
  i03: { cine: 1, q: '', sec: k => 25, len: 4, cam: (k, c, g) => { c.position.set(86.6 + .9 * k, 1.9, 15.2); c.lookAt(89.8, 2.05, 15); } },
  i05: { cine: 1, q: '', sec: k => 25, len: 4, cam: (k, c, g) => { c.position.set(15.6 - .9 * k, .9, 18.6 - .5 * k); c.lookAt(9.5, 3.6, 15); } },
  i06: { cine: 1, q: '', sec: k => 25, len: 4, cam: (k, c, g) => { c.position.set(21 + .6 * k, 2.1, 8 - .5 * k); c.lookAt(22.85, 2.5, 6.5); } },
} };

for (const k in module.exports.shots) { const s = module.exports.shots[k]; if (s.like) module.exports.shots[k] = { ...module.exports.shots[s.like], ...s }; }
