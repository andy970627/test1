// 木馬之夜：試玩切換台與試玩清單頁共用的連結表（12/11 量測角色，底層試玩路線 A）。
// 做兩件事：
//   1. 試驗場與整關入口的清單，照試玩層級 L0～L4 排；每一項記「能不能開正式畫面（map=final&art=3）」。
//      12/11 實測：hunt、check、walk、backstab 四個試驗場的場景寫死在舊地圖的座標與衛兵 g2b，配 map=final 會沒有衛兵。
//      12/14 規則改成沒有 g2b 的地圖搬到正式地圖第 3 區神殿廣場（risset.js LAB_SCENES_ALT），全部試驗場都開正式畫面。
//   1b. 12/14 切換台改照底層機制八層（docs/design/2026-12-13-mechanism-layers.md）分類：MECH，越底層越優先、排越上面；
//      每層裡的試驗場也照急迫度排（設計沒定、沒有真人紀錄的排前面）。
//   2. 產生連結：本機（repo 或本機伺服器）連 troy-prologue/index.html?…；claude.ai 試玩頁（打包時設 window.ODY_BUNDLE）
//      遊戲在同一層 index.html，另外把參數放在 #q=…：萬一試玩頁網址傳不進 ?參數，打包外殼會從 #q= 補回來（build-troy.mjs）。
(function (g) {
  'use strict';
  var FORMAL = 'map=final&art=3';
  var bundle = !!g.ODY_BUNDLE;
  var GAME = bundle ? 'index.html' : 'troy-prologue/index.html';

  function game(q) {
    q = String(q || '').replace(/^\?/, '');
    // 12/14：帶參數的連結（整關、試驗場）加 go=1＝載入完直接開局，不停在遊戲首頁；回遊戲首頁（沒參數）不加
    if (q && !/(^|&)go=/.test(q)) q += '&go=1';
    if (!q && bundle) q = FORMAL + '&gate=hits';   // 12/14 打包版沒參數會被導去測試入口，所以「回遊戲首頁」也帶正式設定
    if (!q) return GAME;
    return GAME + '?' + q + (bundle ? '#q=' + encodeURIComponent(q) : '');
  }
  // 整關用：正式畫面＋城門三擊（和 claude.ai 試玩頁的預設 build-troy.mjs DEFAULT_Q 一致）；試驗場只帶 FORMAL
  function formal(extra) { return game(FORMAL + '&gate=hits' + (extra ? '&' + extra : '')); }

  // final：true＝配正式畫面；false＝場景綁舊地圖，只能舊美術開
  var LABS = {
    belly:    { name: '腹中練習', final: true, q: 'lab=belly', what: '站定後的第一步有沒有踩在鼓點上', test: '站定後的第一步有沒有踩在鼓點上', look: '「踩準 n / 4」和每一步離鼓點幾毫秒' },
    run:      { name: '跑', final: true, q: 'lab=run', what: '<kbd>Shift</kbd> 按住跑：只有最響的一擊蓋得住', test: '跑很吵，只有最響的一擊蓋得住', look: '腳下波紋（淡＝沒人聽到、橘＝被聽到）' },
    crouch:   { name: '蹲', final: true, q: 'lab=crouch', what: '<kbd>Alt</kbd>（Mac：<kbd>⌥ Option</kbd>）按住蹲：慢但輕', test: '蹲走慢但輕；水缸、貨堆擋得住視線', look: '「蹲走的步：合拍／出聲」' },
    beatkey:  { name: '節拍鍵（小衝）', final: true, q: 'lab=beatkey', what: '<kbd>空白鍵</kbd> 點一下＝踩拍往前滑、按住＝屏息；<kbd>2</kbd> 切跑的踩拍', test: '點一下小衝、按住屏息，會不會按錯', look: '面板「離拍幾毫秒」「踩準／踩歪」' },
    flash:    { name: '最響一擊照亮場景', final: true, q: 'lab=flash', what: '那一擊照出衛兵輪廓', test: '最響一擊照出衛兵輪廓，你會不會等那一擊看路', look: '「這一次照出 n 名衛兵」' },
    listen:   { name: '屏息聽', final: true, q: 'lab=listen', what: '<kbd>空白鍵</kbd> 按住：聽衛兵從哪個方向來', test: '屏息時聽不聽得出衛兵從哪個方向來', look: '先閉眼說方向，再對照面板「前／後／左／右」' },
    horse:    { name: '木馬共鳴＋敲暗號', final: true, q: 'lab=horse', what: '<kbd>T</kbd> 跟著拍敲，三下＝引開、兩下＝現在', test: '敲暗號叫同伴引開衛兵', look: '敲完跳出的「準／太早／太晚」' },
    drive:    { name: '越來越急（DRIVE）', final: true, q: 'lab=drive', what: '<kbd>0</kbd>～<kbd>8</kbd> 切段、<kbd>K</kbd> 假裝追殺', test: '聽不聽得出鼓越來越急', look: '面板「急度」數字與長條' },
    hunt:     { name: '追殺', final: true, q: 'lab=hunt', what: '聽追兵的腳步，躲開他的搜索', test: '被追時能不能躲開追兵的搜索', look: '追兵「離你 n 公尺」、腳下圈有沒有變紅' },
    check:    { name: '查看', final: true, q: 'lab=check', what: '<kbd>N</kbd>／<kbd>M</kbd> 製造聲響、<kbd>V</kbd> 彈弓弦，讓查看的衛兵找不到你', test: '讓過來查看的衛兵找不到你、走回去', look: '「衛兵：查看・」哪一段、「疑心 n%」' },
    backstab: { name: '背刺', final: true, q: 'lab=backstab', what: '繞到衛兵背後，最響的一擊按 <kbd>E</kbd> 放倒；<kbd>B</kbd> 讓衛兵站回去', test: '背後扇形看不看得出「站對了」', look: '扇形亮兩階、面板「ready」' },
    beat:     { name: '節拍試驗場', final: true, q: 'lab=beat', what: '只有鼓。<kbd>1</kbd> 切一圈固定／跟衛兵距離・<kbd>,</kbd> <kbd>.</kbd> 假衛兵距離・<kbd>空白鍵</kbd> 跟著鼓點一下・走動、躲影子會換處境', test: '一圈長度固定好，還是跟衛兵距離變好？哪一種聽久了不煩、又抓得到最響一擊？', look: '「一圈 n 秒」「下一次最響一擊 n 秒」、處境與急度、每一下離拍幾毫秒' },
    walkCmp:  { name: '走法對照', final: true, q: 'lab=walk&step=glide', what: '同一條街、同一名衛兵，<kbd>1</kbd>～<kbd>4</kbd> 切 現行按住走／小衝／P1 步子跟鼓／P2 圈內自己踩（切了從起點重來）', test: '四種走法裡，哪一種走過衛兵時最好玩、又不會太忙？', look: '面板最上面【】框起來的是現在的走法；各踩準幾步、出聲幾步' },
    walkP0:   { name: '走法 P0 現狀', final: true, q: 'lab=walk&step=glide', what: '按住滑著走', test: '現行走法：按住就滑著走', look: '「按住走的步」踩準幾步、出聲幾步' },
    walkP1:   { name: '走法 P1 步子跟著鼓', final: true, q: 'lab=walk&step=stride', what: '按住走，一步落在一個鼓點', test: '步子跟著鼓，手感比現行好嗎', look: '「按住走的步」踩準幾步、出聲幾步' },
    walkP2:   { name: '走法 P2 圈內自己踩', final: true, q: 'lab=walk&step=manual', what: '靠近衛兵時一步按一下', test: '靠近衛兵時自己一步按一下，會不會太忙', look: '「圈內自己踩的步」踩準幾步' },
    gate:     { name: '城門三擊落閂', final: true, q: 'lab=gate', what: '<kbd>E</kbd> 在拍上敲三下落閂；加 gate=hold 對照舊的按住推', test: '最響一擊按 E，三下推開城門', look: '門閂刻痕亮到第幾個、「已推 n / 3」' },
  };
  function labUrl(id, extra) {
    var L = LABS[id]; if (!L) return '';
    var q = (L.final ? FORMAL + '&' : '') + L.q + (extra ? '&' + extra : '');
    return game(q);
  }

  // 整關七段（map=final 的區號）
  var ZONES = ['開場', '木馬腹中', '木馬下', '神殿廣場', '慶宴的街', '城牆下的窄巷', '沒有火的後街', '城門'];

  // 試玩層級：每層一頁試玩清單，過了才往上
  var LEVELS = [
    { id: 'L0', name: 'Mac 操作', what: '按鍵、觸控板、瀏覽器會不會搶鍵或卡鍵', labs: ['run', 'crouch', 'listen'] },
    { id: 'L1', name: '移動與碰撞', what: '走、跑、蹲、貼牆、過區界的關口', labs: ['belly', 'run', 'crouch', 'beatkey'] },
    { id: 'L2', name: '光影', what: '牆看不看得到、走到角落會不會整片跳亮', labs: ['flash'] },
    { id: 'L3', name: '敵人追逐', what: '被發現、被追、甩掉、查看與背刺', labs: ['listen', 'hunt', 'check', 'backstab', 'horse', 'drive', 'walkP0', 'walkP1', 'walkP2'] },
    { id: 'L4', name: '整關', what: '從序玩到終、城門、發表入口', labs: ['gate'] },
  ];

  // 12/14 底層機制八層（越底層越優先，切換台由上往下排）。labs 照這層裡的急迫度排；note 可以覆寫試驗場在這層要看什麼。
  //   todo：這層缺、還沒做的試驗場（只列出來，不連）；sheet：這層的試玩清單頁；zones：整關從某區開始的連結。
  var MECH = [
    { no: 0, name: '時鐘與輸入', what: '聲音時鐘、按鍵時間、延遲校準、Mac 按鍵', why: 'Mac 操作 12/14 確認沒問題，這層只剩校準要補',
      labs: [], todo: ['校準單獨頁（只做「跟著敲」，顯示量到的延遲）'] },
    { no: 1, name: '節奏本體', what: '一圈多長、動態循環、最響一擊與掩護窗、DRIVE', why: '第 2～7 層的時機都靠它',
      labs: [['beat', '新節奏（四階漸變）抓不抓得到下一擊'], ['drive', '整關七段各自的急度沒人從頭聽完評過'], ['flash', '照亮場景版要不要留']] },
    { no: 2, name: '踩拍動作與回饋', what: '走路落拍、衝刺、跑、小衝、步子跟鼓', why: '設計題 A（走路手上要不要有事做）還沒定',
      labs: ['walkCmp', 'beatkey', ['run', '跑的數字全是假設']] },
    { no: 3, name: '衛兵感知', what: '感知半徑跟著節奏長大、視野、呼吸聽力、過來查看', why: '玩家知不知道為什麼被聽到',
      labs: [['check', '讓他過來查看、躲過他；按 V 試弓弦引開'], ['listen', '屏息時聽得出方向嗎']],
      todo: ['感知圈顯示（把衛兵此刻聽得到的範圍畫在地上）'] },
    { no: 4, name: '追殺與脫身', what: '追、搜影子、甩掉、被追時出口像牆', why: '12/11 回饋「追不上、一直被追」；設計題 C',
      labs: ['hunt'] },
    { no: 5, name: '互動機制', what: '背刺、城門、木馬共鳴與敲暗號', why: '',
      labs: [['gate', ''], ['backstab', ''], ['horse', '11/14 回饋「不知道怎麼敲」']] },
    { no: 6, name: '關卡與空間', what: '七段地圖、牆與影子、區界、光影', why: '',
      sheet: 'L1', zones: true, labs: [] },
    { no: 7, name: '呈現與整關', what: '燈號、飾帶、提示、字卡、開場與終章、從序玩到終', why: '',
      full: true, labs: [] },
  ];
  // 12/14 使用者「很基础，基本不会错的就不用问了」：不放進測試卡，只在測試入口最下面「其他試驗場」留連結（理由寫給之後的人看）
  var BASIC = { belly: '腹中起步：11/11 已聽過「很好認」', crouch: '蹲：基本操作', walkP0: '走法 P0：就是現行走法', walkP1: '走法 P1：走法對照裡按數字鍵就能切', walkP2: '走法 P2：走法對照裡按數字鍵就能切' };

  g.TroyLinks = { FORMAL: FORMAL, bundle: bundle, GAME: GAME, game: game, formal: formal, LABS: LABS, labUrl: labUrl, ZONES: ZONES, LEVELS: LEVELS, MECH: MECH, BASIC: BASIC };
})(typeof window !== 'undefined' ? window : this);
