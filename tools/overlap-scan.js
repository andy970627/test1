/* 畫面文字有沒有疊在一起、跑出畫面（12/25，給 flow-smoke 的 full 項加 --overlap 用）。
 * 在頁面裡執行：回傳 [{ k: '甲 × 乙'（或 '超出畫面 甲'）, d: 兩段文字與重疊大小 }]。
 * 字卡（.storyCard）和過關畫面是整片不透明的，蓋住底下的字是正常的，那時不看。 */
'use strict';
const SEL = '#whisper,#zone,#msgs>div,#hint,#stepRing span,#gateBar,#breath,#feetKeys,#teachBox,#lockHint,.fr,.bs-card,.et,.feat-alertdir>div,#packBar';
/** 還沒決定要不要改的疊字：照報，但不算失敗。決定後從這裡拿掉。 */
const KNOWN = { '#stepRing span × .et': '暗門旁左鍵圖示蓋住「下一步 N 秒」，等使用者決定（auto-run-2026-12-25.md 的 E）' };

function overlaps(sel) {
  const seen = (e) => { for (let p = e; p && p !== document.documentElement; p = p.parentElement) { const c = getComputedStyle(p); if (p.hidden || c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.25) return false; } return true; };
  if ([...document.querySelectorAll('.storyCard,#win')].some(seen)) return [];
  const boxes = [];
  for (const s of sel.split(',')) for (const e of document.querySelectorAll(s)) {
    const text = (e.innerText || '').trim();
    if (!seen(e) || (!text && s !== '#gateBar')) continue;
    // 沒有底色的字只算字本身的範圍，有底色的算整塊
    const range = document.createRange(); range.selectNodeContents(e);
    let r = getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)' ? range.getBoundingClientRect() : e.getBoundingClientRect();
    if (r.width < 2) r = e.getBoundingClientRect();
    if (r.width >= 2) boxes.push({ e, s, r, text: text.slice(0, 30).replace(/\n/g, '／') });
  }
  const out = [];
  boxes.forEach((a, i) => {
    if (a.r.left < -1 || a.r.top < -1 || a.r.right > innerWidth + 1 || a.r.bottom > innerHeight + 1) out.push({ k: '超出畫面 ' + a.s, d: a.text });
    for (const b of boxes.slice(i + 1)) {
      if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w > 3 && h > 3) out.push({ k: a.s + ' × ' + b.s, d: `「${a.text}」和「${b.text}」${Math.round(w)}×${Math.round(h)} 像素` });
    }
  });
  return out;
}
module.exports = { SEL, KNOWN, overlaps };
