// 試聽對照短音檔（12/07 第三批決定卡用）：在無頭 Chromium 用 OfflineAudioContext 離線算圖，不出聲、可重現。
// 真的規則（risset.js createLevel，含試驗場 hunt／drive／backstab 與期末地圖）每 1/60 秒推一步，照遊戲 loopFrame 的順序
// setListener → update → 盲區提示 → 規則事件（sfx → cue、freeze → killFreeze），再把輸出存成 48 kHz 立體聲 16-bit WAV。
// 不正規化：同一題的各版本音量可以直接比。
//
// 用法：node tools/listen/render-listen.mjs <輸出資料夾> [只算檔名含這段字的]
// 聲音層：讀 prototypes/troy-prologue/audio.js，只在記憶體裡把追殺時低音層的固定 0.6 換成可調的 C.HUNT_BASS_GAIN（沒設＝0.6，和遊戲相同）。
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const P = path.resolve(here, '../../prototypes/troy-prologue');
const OUT = path.resolve(process.argv[2] || 'listen-out');
const ONLY = process.argv[3] || '';
fs.mkdirSync(OUT, { recursive: true });

let audioSrc = fs.readFileSync(path.join(P, 'audio.js'), 'utf8');
const pat = 'bassGain.gain.setTargetAtTime(hu ? 0.6 :';
if (!audioSrc.includes(pat)) throw new Error('audio.js 找不到追殺低音那一行，腳本要跟著改');
audioSrc = audioSrc.replace(pat, 'bassGain.gain.setTargetAtTime(hu ? (C.HUNT_BASS_GAIN != null ? C.HUNT_BASS_GAIN : 0.6) :');

const db = (x) => Math.pow(10, x / 20);
const scale = (k) => ({ END_FAST: [0, 0.4 * k], END_BASS: [0.9 * k, 0.8 * k], END_REST: [1.9 * k, 1.1 * k], END_WIND_AT: 1.9 * k });

// 每個檔：scene（場景）、C（改的聲音常數）、master（總音量，遊戲預設 0.8）
const JOBS = [
  ['09-腹中低鼓-300Hz-現行', { scene: 'belly', C: { BELLY_DEEP_HZ: 300 } }],
  ['09-腹中低鼓-450Hz', { scene: 'belly', C: { BELLY_DEEP_HZ: 450 } }],
  ['09-腹中低鼓-600Hz', { scene: 'belly', C: { BELLY_DEEP_HZ: 600 } }],
  ['10-限制器-負1dB-現行', { scene: 'loud', C: { OUT_CEIL_DB: -1 } }],
  ['10-限制器-負2dB', { scene: 'loud', C: { OUT_CEIL_DB: -2 } }],
  ['10-限制器-拿掉', { scene: 'loud', C: { OUT_CEIL_DB: 0 } }],
  ['11-追殺-維持', { scene: 'hunt', C: {} }],
  ['11-追殺-總音量降3dB', { scene: 'hunt', C: {}, huntMaster: 0.8 * db(-3) }],
  ['11-追殺-只降低音層3dB', { scene: 'hunt', C: { HUNT_BASS_GAIN: 0.6 * db(-3) } }],
  ['12-終章退聲-3秒-現行', { scene: 'outro', C: scale(1) }],
  ['12-終章退聲-拉長5秒', { scene: 'outro', C: scale(5 / 3) }],
  ['12-終章退聲-縮短2秒', { scene: 'outro', C: scale(2 / 3) }],
  ['舊A-背刺定格-現行', { scene: 'freeze', C: {} }],
  ['舊A-背刺定格-關掉', { scene: 'freeze', C: {}, noFreeze: true }],
  ['舊B-雷達-衛兵靠近鼓變急', { scene: 'radar', C: {} }],
  ['舊B-雷達-關掉', { scene: 'radar', C: {}, noRadar: true }],
  ['舊C-DRIVE-越來越急-現行', { scene: 'drive', C: {} }],
  ['舊C-DRIVE-關掉', { scene: 'drive', C: {}, T: { DRIVE_MODE: false } }],
  // 被追時無限加速（12/16 定案＝試聽頁第 1 版組合）：舊＝衝到最快後停住、照打最響一擊；新＝6 層一直循環、不打最響一擊、催促 30 秒一路升到頂
  ['14-被追-舊-衝頂停住', { scene: 'hunt30', C: { HUNT_INF_MODE: 'old' } }],
  ['14-被追-新-6層不打最響一擊催促往上', { scene: 'hunt30', C: { HUNT_INF_MODE: 'six' } }],
  ['15-警戒-舊-搜索照被追', { scene: 'alert64', C: { ALERT_SND_MODE: 'old' } }],
  ['15-警戒-新-切斷喘氣搜索數三下', { scene: 'alert64', C: { ALERT_SND_MODE: 'mgs' } }],
  ['16-平常靠近-舊-加速感一直在', { scene: 'calm20', C: { ALERT_SND_MODE: 'old' } }],
  ['16-平常靠近-新-靠近才有加速感', { scene: 'calm20', C: { ALERT_SND_MODE: 'mgs' } }],
];

// ---------- 頁面裡跑的一段（一次算一個場景片段） ----------
async function renderSeg(page, seg) {
  return page.evaluate(async (seg) => {
    const SR = 48000, DT = 1 / 60;
    const Rules = window.RissetRules, A = window.RissetAudio;
    const C0 = {}; for (const k in seg.C) { C0[k] = A.CONST[k]; A.CONST[k] = seg.C[k]; }
    const ctx = new OfflineAudioContext(2, Math.ceil(SR * seg.dur), SR);
    const t0 = 0.1;
    const opts = Object.assign({ t0 }, seg.opts || {});
    opts.T = Object.assign({}, opts.T || {}, seg.T || {});
    if (seg.finalMap) opts.level = Rules.resolveLevel(window.TroyLevelFinal);
    const g = Rules.createLevel(opts);
    if (g.phase === 'intro' && g.start) g.start();
    const blind = typeof Rules.blindLen === 'function' ? Rules.blindLen() : undefined;
    const audio = A.createAudio(ctx, { T: g.T.CYCLE, t0, blind, autoStart: false });
    audio.setMaster(seg.master != null ? seg.master : 0.8);
    let wasBlind = false, stepping = true, n = 0;
    const evLog = [];
    function frame(t) {
      const sc = seg.script || {};
      // 場景動作（時間到就做一次）
      for (const a of sc.at || []) if (!a.done && t >= a.t) { a.done = true; act(a, t); }
      if (stepping && (g.phase === 'play' || g.phase === 'intro')) {
        const inp = inputAt(t);
        g.step(t, inp);
        if (sc.pushGuard && t < (sc.pushUntil || 1e9)) for (const q of g.guards) {   // 追殺時把追兵擋在 4 公尺外，讓追殺一直持續；loseAt 之後搬到 30 公尺外（跟丟 → 搜索 → 解除）
          if (q.active === false) continue;
          const dx = q.x - g.player.x, dz = q.z - g.player.z, d = Math.hypot(dx, dz) || 1, R = sc.loseAt != null && t >= sc.loseAt ? 30 : 4;
          if (d < R) { q.x = g.player.x + dx / d * R; q.z = g.player.z + dz / d * R; }
        }
        if (sc.approach) {   // 12/17 C1：只留一名衛兵、背對玩家，12 公尺 → 3～11 秒走近到 1.5 公尺 → 停 2 秒 → 13～18 秒退回 12 公尺
          const qi = g.guards.findIndex((o) => o.active !== false), R = radarAt(t);
          g.guards.forEach((q, i) => { if (q.active === false) return; if (i !== qi) { q.x = g.player.x + 60; q.z = g.player.z + 60; return; }
            q.yaw = 0; const dx = q.x - g.player.x, dz = q.z - g.player.z, d = Math.hypot(dx, dz) || 1; q.x = g.player.x + dx / d * R; q.z = g.player.z + dz / d * R; });
        }
        if (seg.driveRamp && g.labDriveSet) g.labDriveSet(seg.driveRamp[0] + (seg.driveRamp[1] - seg.driveRamp[0]) * Math.min(1, t / seg.driveRamp[2]));
        const Pl = g.player; if (Pl) audio.setListener({ x: Pl.x, z: Pl.z, yaw: Pl.yaw });
        audio.update(g);
        const bn = !!(g.cycle && g.cycle.blind);
        if (bn && !wasBlind && g.phase === 'play') audio.cue('blind');
        wasBlind = bn;
      } else audio.update(g);
      const out = g.out ? g.out.splice(0) : [];
      for (const e of out) {
        if (!e) continue;
        if (e.type === 'freeze' && !seg.noFreeze) audio.killFreeze(e.dur != null ? e.dur : 0.6);
        if (e.type === 'sfx') { audio.cue(e.a, e); if (/caught|takedown|hunt$|hunt_search|hunt_resume|reflex|escape/.test(String(e.a))) evLog.push([+t.toFixed(2), e.a]); }
      }
      if (seg.radar && !seg.noRadar) audio.setRadar(radarAt(t));
      if (seg.huntMaster != null) audio.setMaster(g.hunted && g.phase === 'play' ? seg.huntMaster : 0.8);
      if (g.phase !== 'play' && !stepping) {}
    }
    function inputAt(t) {
      const sc = seg.script || {};
      if (!sc.input) return {};
      if (sc.input === 'shuttle') { if (sc.loseAt != null && t >= sc.loseAt) return {}; const dir = Math.floor(t / 5) % 2 ? 1 : -1; return { mx: dir, run: true }; }
      if (sc.input === 'east') return { mx: 1 };
      if (sc.input === 'stand') return {};
      return {};
    }
    function radarAt(t) {   // 12 公尺 → 3～11 秒走近到 1.5 公尺 → 停 2 秒 → 13～18 秒退回 12 公尺
      if (t < 3) return 12; if (t < 11) return 12 - (t - 3) / 8 * 10.5; if (t < 13) return 1.5; if (t < 18) return 1.5 + (t - 13) / 5 * 10.5; return 12;
    }
    function act(a, t) {
      if (a.do === 'introStep') audio.setIntroStep(a.n);
      else if (a.do === 'takedown') { audio.cue('takedown', {}); if (!seg.noFreeze) audio.killFreeze(a.dur || 0.6); evLog.push([+t.toFixed(2), 'takedown(手動)']); }
      else if (a.do === 'stopPush') { seg.script.pushGuard = false; }
      else if (a.do === 'win') { g.phase = 'win'; g.story = 'outro'; stepping = false; evLog.push([+t.toFixed(2), 'win+outro']); }
    }
    const frames = Math.floor((seg.dur - 0.02) / DT);
    function sched(i) {
      if (i > frames) return;
      const t = i * DT;
      ctx.suspend(t).then(() => { try { frame(ctx.currentTime); } catch (e) { evLog.push(['錯誤', String(e && e.stack || e)]); } sched(i + 1); ctx.resume(); });
    }
    sched(1);
    frame(0);
    const buf = await ctx.startRendering();
    for (const k in C0) A.CONST[k] = C0[k];
    try { audio.dispose(); } catch (e) {}
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    const i16 = new Int16Array(L.length * 2);
    let pk = 0, over = 0;
    for (let i = 0; i < L.length; i++) {
      const a = L[i], b = R[i]; const m = Math.max(Math.abs(a), Math.abs(b)); if (m > pk) pk = m; if (m > 0.6) over++;
      i16[2 * i] = Math.max(-32768, Math.min(32767, Math.round(a * 32767)));
      i16[2 * i + 1] = Math.max(-32768, Math.min(32767, Math.round(b * 32767)));
    }
    // 轉 base64 傳回 Node
    const u8 = new Uint8Array(i16.buffer); let s = ''; const CH = 0x8000;
    for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return { b64: btoa(s), peak: pk, overKnee: over / L.length, ev: evLog };
  }, seg);
}

// ---------- 場景 ----------
function segsFor(job) {
  const base = { C: job.C, T: job.T, noFreeze: job.noFreeze, noRadar: job.noRadar, huntMaster: job.huntMaster };
  const S = (o) => Object.assign({}, base, o, { script: JSON.parse(JSON.stringify(o.script || {})) });
  switch (job.scene) {
    case 'belly':   // 期末地圖第 1 區（木馬腹中），腹中導覽：第 1 步 0.5～9 秒、第 2 步 9～16 秒，16 秒起第 3 步（放回隔著木板）對照
      return [S({ dur: 20, finalMap: true, opts: { startZone: 1, T: { HORSE_MODE: true } },
        script: { at: [{ t: 0.5, do: 'introStep', n: 1 }, { t: 9, do: 'introStep', n: 2 }, { t: 16, do: 'introStep', n: 3 }] } })];
    case 'loud':    // 前半：街上平常、背刺放倒（2.5、6 秒）；空 0.6 秒；後半：被追殺 6 秒後被抓
      return [S({ dur: 8.5, opts: { lab: 'backstab' }, script: { input: 'stand', at: [{ t: 2.5, do: 'takedown' }, { t: 6, do: 'takedown' }] } }),
        { gap: 0.6 },
        S({ dur: 10.5, opts: { lab: 'hunt' }, script: { input: 'shuttle', pushGuard: true, at: [{ t: 5.5, do: 'stopPush' }] } })];
    case 'hunt':    // 追殺 20 秒：來回跑，追兵擋在 4 公尺外不讓他抓到
      return [S({ dur: 20, opts: { lab: 'hunt' }, script: { input: 'shuttle', pushGuard: true } })];
    case 'alert64':  // 12/17 C1 A1 B1：補救拍沒踩準 → 被追 → 10 秒起追兵搬遠（跟丟）→ 30 秒轉搜索（一刀切斷）→ 60 秒解除
      return [S({ dur: 64, opts: { lab: 'hunt', T: { HUNT_MODE: 'mgs' } }, script: { input: 'shuttle', pushGuard: true, loseAt: 10 } })];
    case 'calm20':   // 12/17 C1：平常（沒被發現），一名衛兵背對著走近到 1.5 公尺再退開
      return [S({ dur: 20, opts: { startZone: 2, T: { HUNT_MODE: 'mgs' } }, script: { approach: true } })];
    case 'hunt30':  // 一開始就被追，追殺 40 秒（追兵擋在 4 公尺外）：催促 30 秒升到頂、之後停在最急
      return [S({ dur: 40, opts: { lab: 'hunt' }, script: { input: 'shuttle', pushGuard: true } })];
    case 'outro':   // 期末地圖城門區，站 7 秒後城門開（win＋終章字卡）
      return [S({ dur: 20, finalMap: true, opts: { startZone: 7, T: { HORSE_MODE: true } }, script: { input: 'stand', at: [{ t: 7, do: 'win' }] } })];
    case 'freeze':  // 街上平常，3、9、15 秒各放倒一次
      return [S({ dur: 19, opts: { lab: 'backstab' }, script: { input: 'stand', at: [{ t: 3, do: 'takedown' }, { t: 9, do: 'takedown' }, { t: 15, do: 'takedown', dur: 0.3 }] } })];
    case 'radar':   // 衛兵全倒的街上（DRIVE 照規則），假的衛兵距離從 12 公尺走近到 1.5 公尺再退開
      return [S({ dur: 20, opts: { lab: 'drive' }, radar: true, script: { input: 'stand' } })];
    case 'drive':   // 衛兵全倒的街上，DRIVE 從 0.30 在 18 秒內推到 1.00（關掉版＝規則 DRIVE_MODE false）
      return [S({ dur: 20, opts: { lab: 'drive' }, driveRamp: job.T && job.T.DRIVE_MODE === false ? null : [0.3, 1, 18], script: { input: 'stand' } })];
  }
  throw new Error('沒有這個場景 ' + job.scene);
}

function wav(pcm, sr = 48000) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

const b = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const page = await b.newPage();
page.on('pageerror', (e) => console.log('頁面錯誤', String(e)));
await page.goto('about:blank');
for (const f of ['level-troy.js', 'level-troy-final.js', 'risset.js']) await page.addScriptTag({ content: fs.readFileSync(path.join(P, f), 'utf8') });
await page.addScriptTag({ content: audioSrc });
const summary = [];
for (const [name, job] of JOBS) {
  if (ONLY && !name.includes(ONLY)) continue;
  const parts = [], info = { name, peakDb: -Infinity, overKnee: [], ev: [] };
  for (const seg of segsFor(job)) {
    if (seg.gap) { parts.push(Buffer.alloc(Math.round(seg.gap * 48000) * 4)); continue; }
    const r = await renderSeg(page, seg);
    parts.push(Buffer.from(r.b64, 'base64'));
    info.peakDb = Math.max(info.peakDb, 20 * Math.log10(r.peak || 1e-9));
    info.overKnee.push(+(r.overKnee * 100).toFixed(1));
    info.ev.push(r.ev);
  }
  const pcm = Buffer.concat(parts);
  fs.writeFileSync(path.join(OUT, name + '.wav'), wav(pcm));
  info.sec = +(pcm.length / 4 / 48000).toFixed(1); info.peakDb = +info.peakDb.toFixed(2);
  {   // 每 2 秒的 RMS（dBFS），比各版本整體音量用
    const n = pcm.length / 4, W = 96000, rms = [];
    for (let a = 0; a + W <= n; a += W) { let q = 0; for (let i = a; i < a + W; i++) { const l = pcm.readInt16LE(4 * i) / 32768, r = pcm.readInt16LE(4 * i + 2) / 32768; q += (l * l + r * r) / 2; } rms.push(+(10 * Math.log10(q / W + 1e-12)).toFixed(1)); }
    info.rms2s = rms;
  }
  summary.push(info);
  console.log(name, JSON.stringify({ 秒: info.sec, 峰值dB: info.peakDb, 超過膝點百分比: info.overKnee, 事件: info.ev }));
}
fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1));
await b.close();
