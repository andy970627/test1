// 原型：畫面兩側漸層（取代方向弧）。之後搬進 feat-alertdir.js 的「1 方向提示」那一段，資料照舊讀 hintSignals(game).alertDirs。
// 固定色號（12/17 老師：主色寫成色號）：血紅 #B02A1E＝設計系統 --blood；火把亮黃 #E8C440＝12/15 起疑火把定案。
const EDGE = {
  BLOOD: [176, 42, 30], YELLOW: [232, 196, 64],
  WIDTH: 0.17,                 // 漸層帶寬＝畫面寬的 17%
  A: { 1: 0.42, 2: 0.82 },     // 最邊緣的不透明度：起疑、被追
  INK: 0.8, INK_COL: '14,8,6',  // 墨色底：不透明度＝色的 0.8 倍
  FLOOR: 0.18,                 // 分左右時，另一側保留的最低強度（正前方也看得到一點）
  SLEW: 0.45,                  // 秒：強度從 0 到 1 最快要這麼久（快速甩滑鼠也不會左右交替閃）
};
// dirs: [{ang（右正左負，±π 正後）, level 1 起疑／2 被追}]；回傳左右兩側各自的 {a 不透明度, col}
function edgeTargets(dirs, variant) {
  const out = { L: { a: 0, col: EDGE.BLOOD }, R: { a: 0, col: EDGE.BLOOD } };
  for (const d of dirs) {
    const A = EDGE.A[d.level], col = variant === 'c' && d.level === 1 ? EDGE.YELLOW : EDGE.BLOOD;
    let wL = 1, wR = 1;
    if (variant !== 'b') {                       // 甲、丙：分左右。正後方＝兩側一起亮
      const s = Math.sin(d.ang), back = Math.max(0, -Math.cos(d.ang));
      wR = Math.min(1, Math.max(EDGE.FLOOR, Math.max(0, s) + back * back));
      wL = Math.min(1, Math.max(EDGE.FLOOR, Math.max(0, -s) + back * back));
    }
    if (A * wL > out.L.a) out.L = { a: A * wL, col };
    if (A * wR > out.R.a) out.R = { a: A * wR, col };
  }
  return out;
}
function drawEdge(ctx, W, H, t) {
  const w = W * EDGE.WIDTH;
  for (const side of ['L', 'R']) {
    const { a, col } = t[side]; if (a < 0.01) continue;
    const x0 = side === 'L' ? 0 : W, x1 = side === 'L' ? w : W - w;
    // 先墊一層墨色（陶瓶畫的黑），亮牆前紅色才顯得出來；再疊色
    const k = ctx.createLinearGradient(x0, 0, x1, 0), ka = Math.min(0.75, a * EDGE.INK);
    k.addColorStop(0, `rgba(${EDGE.INK_COL},${ka.toFixed(3)})`); k.addColorStop(0.6, `rgba(${EDGE.INK_COL},${(ka * 0.35).toFixed(3)})`); k.addColorStop(1, `rgba(${EDGE.INK_COL},0)`);
    ctx.fillStyle = k; ctx.fillRect(Math.min(x0, x1), 0, w, H);
    const g = ctx.createLinearGradient(x0, 0, x1, 0), c = col.join(',');
    g.addColorStop(0, `rgba(${c},${a.toFixed(3)})`); g.addColorStop(0.35, `rgba(${c},${(a * 0.5).toFixed(3)})`);
    g.addColorStop(0.7, `rgba(${c},${(a * 0.14).toFixed(3)})`); g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g; ctx.fillRect(Math.min(x0, x1), 0, w, H);
  }
}
