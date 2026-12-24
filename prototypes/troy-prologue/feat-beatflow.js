// 新功能檔：踩拍影響過關的試玩輔助（12/25，規則串）。約定：docs/process/architecture.md 第 6 節。
//   規則在 risset.js 的 FLOW_MODE（合拍層）、FAR_MODE（踩歪傳遠）；index.html 讀 ?beat=flow｜far｜both｜soft 轉給規則，沒帶＝照舊。
//   這裡只讀規則，兩個都沒開時什麼都不做：
//   1. 踩歪傳遠開著時，超過平常距離的那一段聲音畫成地上一圈往外走的橘線，走到真的傳得到的地方就淡掉（平常那一段由格子傳聲畫）。
//   2. 試驗場 ?lab=flow 的面板文字（api.lines）：層數、這一步離拍幾秒、步長、聲音傳幾公尺、最近的平均速度。
(function () {
  'use strict';
  const ROOT = typeof window !== 'undefined' ? window : globalThis;
  const TF = ROOT.TroyFeatures = ROOT.TroyFeatures || {};
  const WAVE_V = 6, FADE = 0.7, SPAN = 4;   // 橘線每秒走幾公尺（和格子傳聲同速）、到了之後幾秒淡掉、平均速度取最近幾秒
  // 較寬容版（?beat=soft，12/25 第二輪）：兩個都開，踩歪那步 0.6 → 0.8 倍，連續踩歪前兩步照平常的 4 公尺、第三步起才傳遠
  const SOFT = { FLOW_MISS_LEN: 0.8, FAR_R: [4, 4, 7, 10, 13] };
  const on = T => !!(T && (T.FLOW_MODE || T.FAR_MODE));
  /** 離 at 最近的可聽拍差幾秒（正＝踩早、負＝踩晚）；前後 0.6 秒內沒有拍回 null。 */
  function offBeat(R, g, at) {
    let best = null;
    for (const b of R.beatsBetween(at - 0.6, at + 0.6, g, { minGain: g.T.MASK_GAIN })) if (best == null || Math.abs(b.t - at) < Math.abs(best)) best = b.t - at;
    return best;
  }
  /** 腳步事件 → 要補畫的橘線 {from 從幾公尺接著畫, to 傳到幾公尺}；沒有超過平常距離回 null。 */
  function farRing(e, T) {
    if (!e || e.type !== 'sfx' || e.a !== 'step_loud' || !(e.r > 0)) return null;
    const ck = e.crouch ? T.CROUCH_R / T.MOVES_STEP_R : 1, from = Math.max(T.MANUAL_STEP_R, e.mash ? T.MANUAL_MASH_R : 0) * ck;
    return e.r > from + 1e-6 ? { from, to: e.r } : null;
  }
  const api = { lines: () => [] };
  TF.beatflow = {
    api, SOFT, _t: { offBeat, farRing },
    init(host) {
      let rings = [], steps = [], last = null, warned = 0;
      const clear = () => { for (const r of rings) { host.group.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); } rings = []; };
      const addRing = (x, z, f) => {
        const { THREE } = host.view(); if (!THREE) return;
        const geo = new THREE.RingGeometry(0.985, 1, 96); geo.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xf08a4a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
        m.position.set(x, 0.07, z); m.renderOrder = 4; host.group.add(m);
        rings.push({ m, from: f.from, to: f.to, age: 0 });
      };
      api.lines = () => {
        const g = host.game(), out = ['踩拍影響過關試驗場（?lab=flow）']; if (!g || !g.T) return out;
        const T = g.T, F = g.feet || {}, q = (g.guards || []).find(o => o.id === g.labGuard);
        out.push('現在開著：' + ([T.FLOW_MODE ? '合拍層' : '', T.FAR_MODE ? '踩歪傳遠' : ''].filter(Boolean).join('＋') || '都沒開（現在的正式版）') + (T.ONE_MODE ? '＋一聲鼓只算一步' : '') + (on(T) && T.FLOW_MISS_LEN === SOFT.FLOW_MISS_LEN ? '（較寬容）' : ''));
        if (T.FLOW_MODE) out.push('合拍層 ' + g.flow + ' / ' + T.FLOW_MAX + '  ' + '■'.repeat(g.flow) + '□'.repeat(T.FLOW_MAX - g.flow) + '（步長 ' + T.FLOW_LEN[g.flow] + ' 倍）');
        if (T.FAR_MODE) out.push('連續踩歪 ' + g.missRun + ' 步');
        out.push('上一步：' + (last ? (last.ok ? '踩準' : last.dup ? '亂按（同一聲鼓踩了兩步）' : last.mash ? '亂按' : '踩歪') + '，' + (last.off == null ? '附近沒有拍' : (Math.abs(last.off) < 0.005 ? '正中' : (last.off > 0 ? '早 ' : '晚 ') + Math.abs(last.off).toFixed(2) + ' 秒')) : '還沒踩'));
        out.push('這一步走 ' + (last ? last.len.toFixed(2) : '—') + ' 公尺・聲音傳 ' + (!last ? '—' : last.ok ? '0（被鼓聲蓋住）' : last.r + ' 公尺'));
        const now = g.time || 0; steps = steps.filter(s => now - s.t <= SPAN && s.t <= now);
        out.push('最近 ' + SPAN + ' 秒平均每秒走 ' + (steps.reduce((a, s) => a + s.len, 0) / SPAN).toFixed(2) + ' 公尺');
        out.push('共 ' + (F.n || 0) + ' 步・踩準 ' + (F.ok || 0) + '｜衛兵起疑或過來 ' + warned + ' 次');
        if (q) out.push('衛兵：' + ({ patrol: '站崗', suspicious: '起疑', alerted: '高度警覺', checking: '過來查看', hunted: '追你' }[q.state] || q.state) + '・離你 ' + Math.hypot(q.x - g.player.x, q.z - g.player.z).toFixed(1) + ' 公尺');
        return out;
      };
      return {
        start() { clear(); steps = []; last = null; warned = 0; },
        menu() { clear(); },
        event(e) {
          const g = host.game(); if (!g || !on(g.T) || !e || e.type !== 'sfx') return;
          if (e.a === 'alerted' || e.a === 'check_start') warned++;
          if (e.a !== 'step_loud' && e.a !== 'step_masked') return;
          const at = g.feet && g.feet.at != null ? g.feet.at : g.time;
          last = { ok: e.a === 'step_masked', mash: !!e.mash, dup: !!(g.feet && g.feet.dup), off: offBeat(host.rules, g, at), len: e.len || 0, r: Math.round((e.r != null ? e.r : e.mash ? g.T.MANUAL_MASH_R : g.T.MANUAL_STEP_R) * 10) / 10 };
          steps.push({ t: g.time, len: last.len });
          const f = farRing(e, g.T); if (f) addRing(e.x, e.z, f);
        },
        frame({ dt }) {
          if (!rings.length) return;
          for (const r of rings) {
            r.age += Math.min(0.1, Math.max(0, dt || 0));
            const d = r.age * WAVE_V, over = Math.max(0, r.age - r.to / WAVE_V);   // 從腳下出發，過了平常那一段才看得到，和格子傳聲接起來
            r.m.scale.setScalar(Math.max(0.01, Math.min(d, r.to)));
            r.m.material.opacity = d < r.from ? 0 : 0.8 * Math.max(0, 1 - over / FADE);
            r.done = over >= FADE;
          }
          for (const r of rings.filter(o => o.done)) { host.group.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); }
          rings = rings.filter(o => !o.done);
        },
      };
    },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = TF.beatflow;
})();
