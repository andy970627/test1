// 新功能檔：第一次玩最容易卡住的五個地方（試玩版，12/25）。約定：docs/process/architecture.md 第 6 節。
//   來源：新手卡關檢查「班展前先修的五項」。只在 ?newbie=1 開；沒帶＝什麼都不做。字句都還沒經使用者確認，清單在 docs/design/2026-12-25-新手卡關試玩版.md。
//   (1) 練習沒做完，暗門不會自己打開；清單做完也由玩家自己按鍵下去。
//   (2) 走到衛兵背後，分兩步教：先蹲著等；鼓快起來才憋氣、站起來、鍵變亮就按（太早憋會撐不到最響一擊）。
//   (3) 剛落地幾秒不收「爬回木馬」那一下，牌子把動作寫出來；爬回去只重做練習清單，不重播最前面的四步。
//   (4) 區名下面一行寫這一區要去哪；路不在眼前、或連著幾步頂著牆，就說往哪邊轉。
//   (5) 走到門閂旁才說怎麼推；推早了、推慢了分開講。
//   前五項都在畫面層：暗門用規則原本就有的 bellyHold，沒有動玩法數值。
//   (6) 按鍵下木馬時，同伴等下一次最響一擊才開門（規則 BELLY_HAND_WAIT，主檔開），這裡說一句在等什麼；?dropwait=0 退回立刻開。
(function () {
  'use strict';
  // 每一區要去哪：照關卡資料的出口寫（第 1 區在木馬裡，由練習清單帶）
  const GOALS = { 2: '沿著牆，走到神殿廣場', 3: '穿過廣場，走到慶宴的街', 4: '穿過街上，走進城牆下的窄巷', 5: '走到窄巷的另一頭', 6: '摸黑走到城門', 7: '推開門閂，打開城門' };
  const TXT = {
    crouch: '先按住 Alt 蹲著等，鼓快起來再屏息', hold: '按住 空白鍵 屏息，放開 Alt 站起來，E 變亮就按',
    latch: '等最響一擊落下，按 E 推門閂', early: '太早了，等最響一擊落下再按', late: '慢了一點，等下一次最響一擊',
    skip: '想先走也行：走到前端的暗門，按 E 爬下去', done: '都會了。走到前端的暗門，按 E 爬下去。', horse: '爬回木馬',
    wait: '同伴握住木栓了，等最響一擊落下就開',
  };
  const LAND_S = 4;                                  // 落地後這麼久，左鍵不會把人送回木馬
  const SKIP_S = 40;                                 // 練習做這麼久還沒做完，說一次可以先走
  const SIDE = .9, BACK = 2.3;                       // 路偏離正前方多少算「在旁邊」「在後面」（弧度，約 50 度、130 度）
  const REACH = 2.2;                                 // 離路上的轉角這麼近，就換看下一個
  const BUMP_STEPS = 3, BUMP_M = .2;                 // 連著幾步、每步移動不到這麼多，當作頂著牆
  const HOLD_P = .5;                                 // 鼓速到這裡才叫人憋氣：離最響一擊約 6 秒，留約 2 秒反應；再早會憋不住，再晚會先被聽見
  const LATE_S = .8;                                 // 最響一擊過去這麼久以內才按＝慢了；再久＝按早了下一次

  /** 目標在玩家的哪邊。yaw 照規則的約定（前方＝(−sin, −cos)）；回傳 '左邊'｜'右邊'｜'後面'，就在前面＝null */
  function sideOf(p, yaw, to) {
    const want = Math.atan2(-(to.x - p.x), -(to.z - p.z)), d = Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw));   // 正＝往左
    return Math.abs(d) < SIDE ? null : Math.abs(d) > BACK ? '後面' : d > 0 ? '左邊' : '右邊';
  }
  /** 沿著關卡資料的路，走到第幾個轉角了（只往前，不回頭） */
  function advance(route, i, p) {
    for (let k = route.length - 1; k >= i; k--) if (Math.hypot(route[k].x - p.x, route[k].z - p.z) < REACH) return Math.min(k + 1, route.length - 1);
    return i;
  }
  /** 頂著牆踩了幾步：每踩一步叫一次，回傳這一步是不是剛好湊滿 */
  function makeBump() {
    let at = null, n = 0;
    return { step(p) { const stuck = at && Math.hypot(p.x - at.x, p.z - at.z) < BUMP_M; at = { x: p.x, z: p.z }; n = stuck ? n + 1 : 0; return n > 0 && n % BUMP_STEPS === 0; }, reset() { at = null; n = 0; } };
  }
  /** 在衛兵背後該說哪一步：crouch 蹲著等｜hold 憋氣站起來。最響一擊當下不換句 */
  const killStep = (p, blind, last) => (blind ? last : p > HOLD_P ? 'hold' : 'crouch');
  const missText = sinceBlind => (sinceBlind >= 0 && sinceBlind <= LATE_S ? TXT.late : TXT.early);

  if (typeof module !== 'undefined' && module.exports) { module.exports = { GOALS, TXT, LAND_S, BUMP_STEPS, sideOf, advance, makeBump, missText, HOLD_P, killStep }; return; }

  const TF = window.TroyFeatures = window.TroyFeatures || {};
  TF.newbie = {
    api: null,                                       // 開著時主檔與 feat-etip.js 讀：doneText、horseText、holdDoor()、again()、mutes()、landed()
    init(host) {
      if (host.query.get('newbie') !== '1') return {};
      const READ = window.TroyRead;
      const css = document.createElement('style');
      css.textContent = '#zone .nbGoal { display: block; max-width: 16em; width: max-content; margin-top: .3em; padding: .15em .5em; color: #f2ecdd; background: rgba(12, 6, 4, .78); font-size: max(14px, 2.6vh); font-style: normal; font-weight: 700; letter-spacing: 0; text-shadow: none; }\n#zone .nbGoal:empty { display: none; }';
      document.head.appendChild(css);
      const goal = document.createElement('i'); goal.className = 'nbGoal'; host.$('zone').appendChild(goal);

      const cur = {}, ids = [];
      /** 同一組只留最新的一句（「太早了」還在畫面上時按慢了，就換成「慢了一點」） */
      function say(group, text, valid, now) {   // now＝腹中的開場節奏也不等，馬上換上去
        cur[group] = text; if (!ids.includes(text)) ids.push(text);
        const id = String(ids.indexOf(text)), h = host.hint.state(), hold = !!(READ && READ.hold);
        if (hold) READ.URGENT.add('feat-newbie-' + id);                 // 停久一點開著時：直接換上去，不排在教學句後面
        if (h.cur !== text && !h.queue.includes(text)) host.hint.say(text, g => cur[group] === text && valid(g), now || !hold, id);
      }
      const bump = makeBump();
      let landAt = null, listT = 0, skipSaid = false, zone = null, way = 0, lookT = 0, steps = null, blindEnd = -9, wasBlind = false, kills = 0, last = '';
      const reset = () => { landAt = null; listT = 0; skipSaid = false; zone = null; way = 0; lookT = 0; steps = null; blindEnd = -9; wasBlind = false; last = ''; bump.reset(); goal.textContent = ''; };
      const route = g => (g.level.zones[g.zone] && g.level.zones[g.zone].botRoute) || [];
      const yaw = () => { const v = host.view(), d = v.camera.getWorldDirection(new v.THREE.Vector3()); return Math.atan2(-d.x, -d.z); };
      const near = () => { const e = window.TroyEtip; return e ? e.kind : null; };

      TF.newbie.api = {
        doneText: TXT.done, horseText: TXT.horse,
        /** 練習時暗門不會自己開（規則的 bellyHold）；站到暗門旁按鍵照樣能下去 */
        holdDoor: () => { const g = host.game(); return !!(g && g.player && g.player.inBelly && g.belly && !g.belly.open); },
        /** 是不是爬回木馬再練（下過木馬才算）：再練就不重播最前面的四步 */
        again: () => landAt != null,
        /** 這幾種規則提示由這個檔接手：城門做法走到門閂旁才說；腹中的「亮滿 4 格」不適用（格子不會累積，改成自己走到暗門） */
        mutes: key => key === 'gate' || key === 'latch' || key === 'belly',
        /** 剛落地：這幾秒按鍵不會爬回木馬 */
        landed: () => { const g = host.game(); return !!(g && landAt != null && g.time - landAt < LAND_S && typeof g.canReturnHorse === 'function' && g.canReturnHorse()); },
      };

      /** 路在旁邊或後面就說一句；wall＝頂著牆 */
      function tellWay(g, wall) {
        const to = route(g)[way]; if (!to) return;
        const side = sideOf(g.player, yaw(), to); if (!side) return;
        const z = g.zone, text = (wall ? '前面是牆，' : '') + '路在' + side + (host.query.get('tips') === 'all' ? '，用滑鼠轉過去' : '');
        say('way', text, q => q.zone === z && !q.hunted && !!sideOf(q.player, yaw(), route(q)[way] || to));
      }

      return {
        start: reset, menu() { reset(); kills = 0; },
        event(e) {
          if (!e || e.type !== 'sfx') return;
          const g = host.game();
          if (e.a === 'trapdoor') landAt = g.time;
          else if (e.a === 'horse_return') { landAt = null; listT = 0; }
          else if (e.a === 'belly_ready' && e.hand) say('skip', TXT.wait, q => q.player.inBelly && !(q.belly && q.belly.open), true);   // 按了要等幾秒，不說會像沒反應
          else if (e.a === 'takedown') kills++;
          else if (e.a === 'latch' && near() === 'latch') { say('miss', missText(g.time - blindEnd), q => near() === 'latch' && !(q.gate && q.gate.open)); }
        },
        frame({ dt, playing }) {
          const g = host.game(); if (!playing || !g || g.phase !== 'play' || !g.player) return;
          const P = g.player, blind = (host.heard ? host.heard().blind : !!(g.cycle && g.cycle.blind));
          if (wasBlind && !blind) blindEnd = g.time; wasBlind = blind;
          if (P.inBelly) {                                             // 木馬裡：練習清單開著太久，說一次可以先走
            goal.textContent = '';
            const box = host.$('teachBox');
            if (box && !box.hidden && (listT += dt) > SKIP_S && !skipSaid) { skipSaid = true; if (!box.querySelector('.ok')) say('skip', TXT.skip, q => q.player.inBelly); }
            return;
          }
          if (g.zone !== zone) { zone = g.zone; way = 0; lookT = 0; bump.reset(); goal.textContent = GOALS[zone] || ''; }
          way = advance(route(g), way, P);
          if (g.hunted) { bump.reset(); return; }
          if (lookT >= 0 && (lookT += dt) > 1.2) { lookT = -1; tellWay(g, false); }   // 進區先讓人看一眼，再說路在哪邊
          const n = g.feet && g.feet.n;
          if (n != null && n !== steps) { steps = n; if (bump.step(P)) tellWay(g, true); }

          const k = near(), behind = q => near() === 'kill' || (q.player.crouching && host.rules.hintSignals(q).guards.some(o => o.inZone));
          const now = k === 'latch' ? k : behind(g) ? killStep(g.cycle.p, blind, last) : '';
          if (now && now !== last && !(now !== 'latch' && kills >= 2)) {             // 放倒過兩次就會了，不再說
            if (now === 'crouch' || now === 'hold') say('kill', TXT[now], behind, true);
            if (now === 'latch') say('latch', TXT.latch, q => near() === 'latch' && !(q.gate && q.gate.open));
          }
          last = now;
        },
      };
    },
  };
})();
