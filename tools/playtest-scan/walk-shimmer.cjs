// 走動閃爍：同一條路線、固定步長（每格 1/60 秒、每秒 2.2 公尺），只算場景、不含手和介面；數每個像素明暗來回的次數
// 用法：node tools/playtest-scan/walk-shimmer.cjs <起始區>,<轉幾度> old,new 60；圖存 /tmp/fl-*.jpg，綠色＝來回跳 6 次以上
const { chromium } = require('playwright');
const [z, yaw] = process.argv[2].split(',').map(Number), F = +process.argv[4] || 48;
(async () => {
  const b = await chromium.launch({ args: ['--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const look of (process.argv[3] || 'old,new').split(',')) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    p.on('pageerror', e => console.log('ERR', e.message));
    await p.addInitScript(() => { let T; window.__cap = null; const ok = () => { const R = T && T.WebGLRenderer; if (R && !R.__w) { const W = function (...a) { const r = new R(...a), f = r.render; r.render = function (s, c) { if (s.isScene && c.isPerspectiveCamera) window.__cap = { r, s, c, f }; return window.__stop ? undefined : f.call(r, s, c); }; return r; }; W.__w = 1; W.prototype = R.prototype; try { T.WebGLRenderer = W; } catch (e) { console.log(e); } } }; Object.defineProperty(window, 'THREE', { get() { ok(); return T; }, set(v) { T = v; }, configurable: true }); });
    await p.goto('file://' + require('path').resolve(__dirname, '../..') + '/prototypes/troy-prologue/index.html?map=final&art=3&mute=1&nolock=1&clean=1&a3res=full&startZone=' + z + '&look=' + look);
    await p.waitForFunction(() => window.TroyDebug, null, { timeout: 30000 }); await p.waitForTimeout(1000);
    await p.getByText('點一下開始').click({ timeout: 5000 }).catch(() => p.click('#btnStart')); await p.waitForTimeout(4000);
    const r = await p.evaluate(([yaw, F, pose]) => {
      const C = window.__cap; if (!C) return 'nocap'; window.__stop = 1;
      const { r, s, c, f } = C, T = THREE, W = 1280, H = 720, rt = new T.WebGLRenderTarget(W, H, { samples: 4 });
      c.children.forEach(o => o.visible = false);
      const P = pose || { yaw: TroyDebug.game.player.yaw, c: c.getWorldPosition(new T.Vector3()).toArray() }, cam = new T.PerspectiveCamera(72, W / H, .05, 200), Y = P.yaw + yaw * Math.PI / 180;
      const dir = new T.Vector3(-Math.sin(Y), -.12, -Math.cos(Y)), from = new T.Vector3(...P.c);
      const buf = new Uint8Array(W * H * 4); const lin=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}, LU=Array.from({length:256},(_,v)=>lin(v)), G=Array.from({length:144},()=>[]); let prev = new Float32Array(W * H), last = new Int8Array(W * H), rev = new Uint8Array(W * H), d1 = 0, big = 0, ts = [];
      for (let i = 0; i < F; i++) {
        cam.position.copy(from).addScaledVector(new T.Vector3(dir.x, 0, dir.z), i * 2.2 / 60); cam.position.y += Math.sin(i / 60 * 2 * Math.PI * 1.6) * .03; cam.lookAt(cam.position.clone().add(dir)); cam.updateMatrixWorld();
        const t = performance.now(); r.setRenderTarget(rt); f.call(r, s, cam); r.readRenderTargetPixels(rt, 0, 0, W, H, buf); ts.push(performance.now() - t);
        { const a=new Float64Array(144); for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2){const q=(y*W+x)*4;a[(y/80|0)*16+(x/80|0)]+=.2126*LU[buf[q]]+.7152*LU[buf[q+1]]+.0722*LU[buf[q+2]];} a.forEach((v,i)=>G[i].push(v/1600)); } for (let k = 0, q = 0; k < W * H; k++, q += 4) { const l = .2126 * buf[q] + .7152 * buf[q + 1] + .0722 * buf[q + 2], d = l - prev[k]; if (i) { const a = Math.abs(d); d1 += a; if (a > 20) big++; if (a > 8) { const g = d > 0 ? 1 : -1; if (last[k] && last[k] !== g) rev[k]++; last[k] = g; } } prev[k] = l; }
      }
      ts.sort((a, b) => a - b); let r3 = 0, r6 = 0, rs = 0; for (const v of rev) { rs += v; if (v >= 3) r3++; if (v >= 6) r6++; } const n = W * H;
      const cv=document.createElement('canvas');cv.width=W;cv.height=H;const im=new ImageData(W,H);for(let y=0;y<H;y++)for(let x=0;x<W;x++){const a=(y*W+x)*4,b=((H-1-y)*W+x)*4,v=rev[(H-1-y)*W+x];for(let k=0;k<3;k++)im.data[a+k]=buf[b+k];if(v>=6){im.data[a]=0;im.data[a+1]=255;im.data[a+2]=0;}im.data[a+3]=255;}cv.getContext('2d').putImageData(im,0,0);window.__png=cv.toDataURL('image/jpeg',.9); const fl=G.map(g=>{let n=0,ext=g[0],dir=0;for(const v of g){if(dir>0&&v>ext||dir<0&&v<ext){ext=v;continue;}if(!dir){if(Math.abs(v-ext)>=.1){dir=v>ext?1:-1;ext=v;n++;}continue;}if(Math.abs(v-ext)>=.1){dir=-dir;ext=v;n++;}}return n/2/(F/60);}); let mean = 0; for (const v of prev) mean += v;
      return { pose: P, '平均亮度': +(mean / n).toFixed(1), '每格平均變化': +(d1 / n / (F - 1)).toFixed(3), '大跳動像素%': +(big / n / (F - 1) * 100).toFixed(3), '來回3次以上%': +(r3 / n * 100).toFixed(3), '來回6次以上%': +(r6 / n * 100).toFixed(3), '安全閃爍_格最大每秒':+Math.max(...fl).toFixed(1),'每秒超過1次的格數/144':fl.filter(v=>v>1).length, '每格毫秒(中位)': +ts[F >> 1].toFixed(1) };
    }, [yaw, F, global.pose]); if (r.pose) { global.pose = r.pose; console.log(z,JSON.stringify(r.pose)); delete r.pose; }
    console.log('z' + z, yaw, look, JSON.stringify(r)); const u=await p.evaluate(()=>window.__png); if(u) require('fs').writeFileSync(`/tmp/fl-${z}-${yaw}-${look}.jpg`,Buffer.from(u.split(',')[1],'base64')); await p.close();
  }
  await b.close();
})();
