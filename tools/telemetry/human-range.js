// 「像不像真人」的檢查（12/25，規劃見 PR 151）：每一幀看玩家的輸入，記下轉頭、屏息、連按、知道什麼；任何一項超出真人做得到的範圍，過關率就標「不可用」。
//   makeAudit(level, sees) → { frame(g, inp, know), result() }：一局一份；know＝玩家現在以為的衛兵（沒給＝直接讀規則，等於全都知道）
//   summarize([每局的 result]) → 一組數字；judge(數字) → 超出範圍的項目名稱
// 範圍是「做得到的上限」，不是平均；沒有真人數據以前都是暫定值。
'use strict';
const DEG = 180 / Math.PI, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const LABELS = {
  turnMax: { text: '轉頭最快（度／秒）', max: 500 },          // 量 0.1 秒內的平均；沒查到現成的最高值，先取半圈 0.36 秒
  snap: { text: '瞬間大轉（次／分）', max: 0 },               // 0.15 秒內轉 90 度以上（每秒 600 度）
  shake: { text: '左右甩頭（次／分）', max: 15 },             // 轉 20 度以上又在 0.7 秒內轉回 20 度以上
  breath: { text: '屏息開關（次／分）', max: 30 },
  breathShort: { text: '屏息按不到 0.4 秒（次／分）', max: 1 },
  wall: { text: '知道看不到的衛兵在哪（秒／分）', max: 0.5 },
  react: { text: '衛兵變臉到知道（最快秒數）', min: 0.2 },
  press: { text: '一秒最多按幾下', max: 10 },
  wait: { text: '最久站著不動（秒，95% 的局以內）', max: 45 }
};
function makeAudit(level, sees) {
  let yaw = null, un = 0, t0 = null, t = 0, brPrev = false, brAt = 0, still = null;
  const hist = [], S = { turnMax: 0, snap: 0, shake: 0, br: 0, brShort: 0, wall: 0, react: null, press: 0, wait: 0 };
  let snapAt = -9, ext = { v: 0, t: 0 }, dir = 0, swing = null, presses = [];
  const G = new Map();
  return {
    frame(g, inp, know) {
      const now = g.time, dt = t0 == null ? 0 : now - t, pl = g.player; if (t0 == null) { t0 = now; still = now; } t = now;
      // 鏡頭：玩家有給 yaw 就用；沒給就是整關流程檢查的做法——往哪走就把鏡頭直接設成那個方向
      const y = inp.yaw != null ? inp.yaw : inp.mx || inp.mz ? Math.atan2(-inp.mx, -inp.mz) : yaw != null ? yaw : pl.yaw || 0;
      if (yaw == null) yaw = pl.yaw || 0;
      un += wrap(y - yaw); yaw = y; hist.push([now, un]);
      while (hist.length > 2 && hist[1][0] <= now - 0.15) hist.shift();
      const back = (win) => { let k = hist.length - 1; while (k > 0 && hist[k][0] > now - win) k--; return hist[k]; }, turned = (win) => Math.abs(un - back(win)[1]);
      if (hist[0][0] <= now - 0.1) S.turnMax = Math.max(S.turnMax, turned(0.1) * DEG / (now - back(0.1)[0]));
      if (turned(0.15) * DEG >= 90 && now - snapAt > 0.15) { S.snap++; snapAt = now; }
      // 甩頭：找轉折點，前後兩段都夠大、夠快才算
      const d = un - ext.v;
      if (dir === 0) { if (Math.abs(d) * DEG >= 20) { dir = Math.sign(d); ext = { v: un, t: now }; swing = now; } }
      else if (d * dir >= 0) { if (d !== 0) ext = { v: un, t: now }; }
      else if (Math.abs(d) * DEG >= 20) { if (now - ext.t <= 0.7 && swing != null && ext.t - swing <= 0.7) S.shake++; swing = ext.t; dir = -dir; ext = { v: un, t: now }; }
      // 屏息
      const br = !!inp.breath; if (br !== brPrev) { S.br++; if (br) brAt = now; else if (now - brAt < 0.4) S.brShort++; brPrev = br; }
      // 按鍵
      const n = (inp.foot ? 1 : 0) + (inp.dash ? 2 : 0) + (inp.takedown ? 1 : 0) + (inp.calm ? 1 : 0); for (let k = 0; k < n; k++) presses.push(now);
      while (presses.length && presses[0] <= now - 1) presses.shift(); S.press = Math.max(S.press, presses.length);
      if (inp.mx || inp.mz) still = now; S.wait = Math.max(S.wait, now - still);
      // 知道什麼：22 公尺內有任何一名「看不到、卻知道他現在確切在哪」的衛兵，這一段時間就算
      let peek = false;
      for (const q of g.guards) {
        if (!q.active || q.state === 'down') { G.delete(q.id); continue; }
        let o = G.get(q.id); const vis = sees(pl, yaw, q);
        if (!o) G.set(q.id, o = { seen: false, x: q.x, z: q.z, mv: -9, state: q.state, ch: null });
        if (Math.hypot(q.x - o.x, q.z - o.z) > 1e-4) o.mv = now; o.x = q.x; o.z = q.z;
        if (vis) o.seen = true;
        const k = know ? know.find((m) => m.id === q.id) : q;
        if (k && !vis && !pl.inBelly && Math.hypot(q.x - pl.x, q.z - pl.z) <= 22 && Math.hypot(k.x - q.x, k.z - q.z) < 0.02 && (!o.seen || now - o.mv < 0.3)) peek = true;
        if (q.state !== o.state) { if (o.state === 'patrol' && !(know && k && k.state !== 'patrol')) o.ch = now; o.state = q.state; }
        if (o.ch != null && k && k.state === q.state) { const r = now - o.ch; if (S.react == null || r < S.react) S.react = r; o.ch = null; }
        if (q.state === 'patrol') o.ch = null;
      }
      if (peek) S.wall += dt;
    },
    result() { const o = { sec: +(t - t0).toFixed(2) }; for (const k in S) o[k] = S[k] == null ? null : +S[k].toFixed(2); return o; }
  };
}
function summarize(list) {
  const min = list.reduce((a, r) => a + r.sec, 0) / 60, per = (k) => +(list.reduce((a, r) => a + r[k], 0) / min).toFixed(1), max = (k) => Math.max(...list.map((r) => r[k]));
  const re = list.map((r) => r.react).filter((v) => v != null), w = list.map((r) => r.wait).sort((a, b) => a - b);
  return { turnMax: Math.round(max('turnMax')), snap: per('snap'), shake: per('shake'), breath: per('br'), breathShort: per('brShort'), wall: per('wall'),
    react: re.length ? Math.min(...re) : null, press: max('press'), wait: +w[Math.min(w.length - 1, Math.floor(w.length * 0.95))].toFixed(1) };
}
const judge = (s) => Object.keys(LABELS).filter((k) => s[k] != null && (LABELS[k].max != null && s[k] > LABELS[k].max || LABELS[k].min != null && s[k] < LABELS[k].min));
module.exports = { makeAudit, summarize, judge, LABELS };
