// 功能登記表（12/23 設計串；規格 docs/design/2026-12-23-提示引導甲-實作規格.md 第 3、4 節；使用者 12/22 選甲）。
// 純資料：不讀規則、不讀畫面，目前也還沒有人讀它（步 1）。之後三個地方讀同一份：
//   遊戲內引導小卡（feat-guide.js，步 2）、試玩紀錄摘要（feat-report.js，步 3）、測試入口頁的「新功能清單」（步 4）。
// 約定：之後任何串加 feat-*.js、或把一個規則開關改成整關預設，同一個 PR 要在這裡補一筆；
//   玩家提示填不出來就寫 hint: null，feature-list.test.js 會把它列出來。漏登記測試會紅。
// 一筆的欄位：
//   id 代號｜name 白話名稱（6 字內）｜since 進整關的日期 MM-DD｜status：test 要測、ok 使用者確認過（不再跳小卡）、off 還沒上線
//   on：什麼算「它發生了」。{ event: 規則的 sfx 事件名 } 或 { probe: 下面 PROBES 裡的探針名 }
//   hint：玩家提示代號（index.html HINT_SHORT 的鍵）｜'world' 本身就是世界內暗示｜'msg' 只有上方旁白｜null 缺
//   hintPlan：hint 是 null 時，打算補的代號（規格第 5 節）
//   do 測試時做什麼｜look 看哪裡、怎樣算對｜off 關掉對照的網址參數｜zone 最快遇到它的區號｜files 對應的 feat-*.js
// 文字裡的腳鍵不能寫死，用佔位字 {L} {R} {pair} {chord} {breath}，顯示前用 fill() 換成鍵名（鍵名表在 index.html 的 KL）。
(function (root, make) {
  const FL = make();
  if (typeof module === 'object' && module.exports) module.exports = FL;
  if (root) root.TroyFeatureList = FL;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  // 入口頁沒有 KL：入口頁的連結固定帶 keys=left，所以用同一組預設值（測試檢查它和 index.html 的 left 那一列相同）
  const KEYS_DEFAULT = { L: 'D', R: 'F', pair: 'D F', chord: 'D＋F', breath: '空白鍵／右鍵' };

  // 探針：feat-guide.js 每幀看遊戲狀態的小函式（game => true／false），這裡先登記名字和意思，步 2 實作
  const PROBES = {
    firstStep: '開局後踩出第一步',
    inBelly: '人在木馬腹中',
    bellyTalk: '腹中按了 E、同伴開始說話',
    nearTrapdoor: '站到暗門木板旁',
    firstBlind: '第一次最響一擊落下（cycle.blind 由關轉開）',
    alertDir: 'hintSignals().alertDirs 不是空的（有衛兵起疑或在追）',
    bumped: '這次追殺或失敗的原因是撞上衛兵（bump）',
    faceSeen: '這次追殺的原因是正面貼臉被認出',
    searching: '有衛兵在搜索（失去玩家位置後）',
    guardNear: '5 公尺內有巡邏中的衛兵',
    guardSeen: '離開木馬後第一次看到衛兵',
  };

  // 不是玩法、不用登記的功能檔
  const EXEMPT = ['feat-look.js', 'feat-stone.js', 'feat-lobby.js', 'feat-frieze.js', 'feat-stills.js', 'feat-report.js', 'feat-review.js', 'feat-guide.js',
    'feat-pack.js', 'feat-shortdrum.js', 'feat-lowdrum.js', 'feat-chasetest.js', 'feat-read.js', 'feat-pad.js', 'feat-padhint.js', 'feat-booth.js', 'feat-quiet.js', 'feat-illu.js', 'feat-scroll.js', 'feat-snd.js'];   // 換版按鈕、鼓聲新舊對照、低沉鼓聲試聽、試玩輔助、提示字大小與停留、手把、提示換鍵名、展場模式、回紋帶畫法

  const LIST = [
    { id: 'feet', name: '左右腳', since: '12-22', status: 'test', on: { probe: 'firstStep' }, hint: 'step',
      do: '{L}、{R} 輪流按，每一下踩在鼓點上', look: '腳印左右交替；踩歪的腳印帶橘、會出聲', off: 'ctl=old', zone: 2, files: [] },
    { id: 'bellylist', name: '腹中練習清單', since: '12-20', status: 'test', on: { probe: 'inBelly' }, hint: 'belly',
      do: '照清單做三件事', look: '做到一項打一個勾，三項做完同伴開門', zone: 0, files: [] },
    { id: 'bellytalk', name: '聽同伴說', since: '12-18', status: 'test', on: { probe: 'bellyTalk' }, hint: 'world',
      do: '腹中等鼓時按 E', look: '三句話依序出現，不擋教學', off: 'bellytalk=0', zone: 0, files: ['feat-bellytalk.js'] },
    { id: 'trapdoor', name: '暗門月光圈', since: '12-20', status: 'test', on: { probe: 'nearTrapdoor' }, hint: 'trapdoor',
      do: '走到木板旁按 E', look: '月光圈看得到，按 E 就地爬下去', zone: 0, files: [] },
    { id: 'hands', name: '按 E 的雙手', since: '01-01', status: 'test', on: { event: 'takedown' }, hint: 'world',
      do: '衛兵背後先看手、再按 E；再故意太早、蹲著、離遠按', look: '按之前手先擺好；做不了時每種原因手勢不同', off: 'hands=0', zone: 2, files: ['feat-hands.js'] },
    { id: 'ground', name: '腳印與聲圈', since: '12-15', status: 'test', on: { probe: 'firstBlind' }, hint: 'world',
      do: '站著看一圈', look: '聲圈擴到 8 公尺粗縫；格子一格一步', off: 'ground=0', zone: 2, files: ['feat-ground.js'] },
    { id: 'alertdir', name: '兩側方向提示', since: '12-22', status: 'test', on: { probe: 'alertDir' }, hint: 'world',
      do: '讓一名衛兵起疑，轉頭', look: '紅色在他那一側；他在背後時兩側都紅', off: 'alertdir=arc', zone: 3, files: ['feat-alertdir.js'] },
    { id: 'reflex', name: '補救拍', since: '12-15', status: 'test', on: { event: 'reflex_open' }, hint: null, hintPlan: 'reflex',
      do: '剛被認出時，下一下低鼓踩一步', look: '踩準：他走回去。踩歪：開始追', off: 'hunt=old', zone: 3, files: [] },
    { id: 'reflexok', name: '踩準後 3 秒', since: '12-23', status: 'test', on: { event: 'reflex_ok' }, hint: null, hintPlan: 'reflexOk',
      do: '踩準後馬上走開', look: '3 秒內他不會再起疑；賴著不走才會再被追', off: 'hunt=old', zone: 3, files: [] },
    { id: 'bump', name: '撞衛兵', since: '12-22', status: 'test', on: { probe: 'bumped' }, hint: 'msg',
      do: '從背後、從正面各撞一次', look: '背後：他轉身追，有一小段空檔可跑開。正面：當場被抓', off: 'contact=off', zone: 5, files: [] },
    { id: 'face', name: '貼臉被認出', since: '12-22', status: 'test', on: { probe: 'faceSeen' }, hint: 'msg',
      do: '從正面走到衛兵 2 公尺內', look: '不經過查看，直接追；站在影子裡認不出來', off: 'facer=0', zone: 5, files: [] },
    { id: 'hunt', name: '被追：小衝與躲', since: '12-20', status: 'test', on: { event: 'hunt' }, hint: 'hunted',
      do: '被追時 空白鍵 小衝，躲進暗處', look: '落腳處浮出回紋石板；鼓越來越急', off: 'hop=old', zone: 3, files: ['feat-hop.js'] },
    { id: 'search', name: '搜索與倒數', since: '12-15', status: 'test', on: { probe: 'searching' }, hint: 'huntSearch',
      do: '躲在暗處，他走近就按住 {breath} 屏息', look: '撐過幾圈後他回去巡邏', off: 'hunt=old', zone: 3, files: [] },
    { id: 'guardhear', name: '衛兵腳步聲', since: '12-23', status: 'test', on: { probe: 'guardNear' }, hint: 'listen',
      do: '閉眼聽他在哪一邊，再睜眼對照', look: '聽得出左右和遠近；不蓋過鼓', off: 'hear=1', zone: 3, files: ['feat-hear.js'] },
    { id: 'gate', name: '城門三擊', since: '12-18', status: 'test', on: { event: 'latch_hit' }, hint: 'gate',
      do: '最響一擊落下時按 E，三次', look: '門閂刻痕亮到第三格；其他時候按會響', off: 'gate=hold', zone: 7, files: [] },
    { id: 'basics', name: '基本操作引導', since: '12-24', status: 'test', on: { probe: 'inBelly' }, hint: 'world',
      do: '照畫面一次做一個動作：轉頭、左腳、右腳、跟鼓走四步', look: '做到就打勾、換下一個；按 Enter 全部略過', off: 'basics=0', zone: 0, files: ['feat-basics.js'] },
    { id: 'etip', name: '互動鍵貼物件', since: '12-23', status: 'test', on: { probe: 'nearTrapdoor' }, hint: 'world',
      do: '走近暗門、門閂或衛兵背後', look: '按鍵貼在那個東西旁邊，句子在底部', off: 'etip=old', zone: 0, files: ['feat-etip.js'] },
    { id: 'soundviz', name: '格子傳聲', since: '12-24', status: 'test', on: { event: 'step_loud' }, hint: 'world',
      do: '在木馬外故意踩歪一步', look: '腳下格子亮橘色，亮到哪聲音就傳到哪', off: 'sv=0', zone: 2, files: ['feat-soundviz.js'] },
    { id: 'front', name: '正面易被發現', since: '12-24', status: 'test', on: { probe: 'guardSeen' }, hint: 'world',
      do: '第一次看到衛兵時，繞著他走半圈', look: '右側小圖裡你的點跟著移動；走進扇形，下面那句就變', off: 'front=0', zone: 2, files: ['feat-front.js'] },
    // 只有帶網址參數才開，還沒進整關
    { id: 'solid', name: '柱子會擋路', since: null, status: 'off', on: null, hint: null, do: '', look: '', files: ['feat-solid.js'] },
    { id: 'newbie', name: '新手卡關試玩', since: null, status: 'off', on: null, hint: null, do: '', look: '', files: ['feat-newbie.js'] },
    { id: 'startfar', name: '起點衛兵讓遠', since: null, status: 'off', on: null, hint: null, do: '', look: '', files: ['feat-startfar.js'] },
    // 還沒上線：PR 92（?jump=1、jump=feet）合併時由那條串把欄位補齊、status 改 test
    { id: 'jump', name: '影子跳點', since: null, status: 'off', on: null, hint: null, do: '', look: '', files: [] },
  ];

  /** 把佔位字換成鍵名；keys 沒給就用入口頁的預設值。 */
  function fill(text, keys) {
    const k = Object.assign({}, KEYS_DEFAULT, keys || {});
    return String(text == null ? '' : text).replace(/\{(L|R|pair|chord|breath)\}/g, (m, name) => k[name]);
  }
  const byId = (id) => LIST.find((f) => f.id === id) || null;
  /** 要測的功能（小卡會跳、入口頁會列的那些）。 */
  const toTest = () => LIST.filter((f) => f.status === 'test');

  return { LIST, PROBES, EXEMPT, KEYS_DEFAULT, fill, byId, toTest };
});
