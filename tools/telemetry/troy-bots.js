// 木馬之夜程式玩家（整夜批次驗證用；Node 直接跑規則層 prototypes/troy-prologue/risset.js，不開瀏覽器）
//
// 程式玩家本體（makeBot、activeNow、makeForwardBot、forBotLevel）在 prototypes/troy-prologue/bot.js，和規則測試共用同一份（12/08 合成，不再照搬）。
// 本檔只放整夜驗證自己的部分：BOTS 清單（加 σ 0.25）、runGame 多記死因代號、每區停留時間、進高度警覺次數（sfx 'alerted'）、兩把尺的 N1。
'use strict';
const path = require('node:path');

const RULES_PATH = path.resolve(__dirname, '../../prototypes/troy-prologue/risset.js');
const R = require(RULES_PATH);
const DT = 1 / 60;

const Bot = require('../../prototypes/troy-prologue/bot.js');
// 12/08：makeBot、activeNow、makeForwardBot、forBotLevel 合成一份，搬到 prototypes/troy-prologue/bot.js（規則測試共用），這裡轉匯出。
const { makeBot, makeForwardBot, activeNow, forBotLevel } = Bot;

/** 玩家清單。make(cover, seed)；舊版（cover = false）沒有踩拍走，「完美」就是完美時機的固定策略。 */
const BOTS = {
  forward: { name: '只按前進', make: () => makeForwardBot() },
  perfect: { name: '完美踩拍', make: (cover) => makeBot({ cover }) },
  sigma12: { name: 'σ 0.12 起步誤差', make: (cover, seed) => makeBot({ cover, sigma: 0.12, seed }) },
  sigma25: { name: 'σ 0.25 起步誤差', make: (cover, seed) => makeBot({ cover, sigma: 0.25, seed }) }
};

/**
 * 一局（和規則測試 runGame 同樣的 t0、幀率抖動取法；一條命：第一次 fail 就結束），最多 maxT 秒。
 * 回傳 {win, t, n1, n1c, zone, cause, zoneTime, alerted}：n1＝自己規則的 N1、n1c＝同一把尺（新版量法）、alerted＝進高度警覺次數。
 */
function runGame(cover, seed, bot, opts = {}) {
  const maxT = opts.maxT || 420;
  const t0 = (seed * 1.37) % 10, jitter = seed % 2 === 1;
  const g = R.createLevel({ t0, seed, T: Object.assign({ COVER_MODE: cover }, opts.T || {}) });
  const jr = R.mulberry32(seed * 7 + 3);
  let t = 2, act = 0, actC = 0, all = 0, alerted = 0;
  const zoneTime = {};
  g.step(t, {}); g.step(t, { start: true });
  while (g.phase === 'play' || g.phase === 'intro') {
    if (t > maxT) break;
    const dt = jitter ? 1 / 144 + jr() * (1 / 30 - 1 / 144) : DT;
    t += dt;
    g.step(t, bot(g));
    for (const e of g.drain()) if (e.type === 'sfx' && e.a === 'alerted') alerted++;
    if (g.phase === 'play') {
      all += dt; if (activeNow(g)) act += dt; if (activeNow(g, 'cover')) actC += dt;
      zoneTime[g.zone] = (zoneTime[g.zone] || 0) + dt;
    }
  }
  const win = g.phase === 'win';
  const cause = win ? null : g.phase === 'fail' ? (g.failCode || 'unknown') : 'timeout';
  return { win, t: t - 2, n1: all > 0 ? act / all : 0, n1c: all > 0 ? actC / all : 0, zone: g.zone, cause, zoneTime, alerted };
}

/** 常態分布亂數（Box–Muller，和規則測試同式），給測試驗抽樣。 */
function gauss(rnd) { let u = 0; while (u === 0) u = rnd(); const v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

module.exports = { forBotLevel,  R, RULES_PATH, makeBot, makeForwardBot, activeNow, runGame, BOTS, gauss };
