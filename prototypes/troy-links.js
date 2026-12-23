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

  // 12/23 兩條路線（使用者）：game() 是測試路線，帶 from=test，玩完或按返回回測試入口；show() 是展示路線，不帶 from，頁面上沒有任何測試連結。
  //   遊戲頁看不到 from=test、lab、report 等測試參數就當展示（troy-prologue/index.html 開頭）。
  function game(q) {
    q = String(q || '').replace(/^\?/, '');
    if (q && !/(^|&)from=/.test(q)) q += '&from=test';
    return link(q);
  }
  function show(q) { return link(String(q || '').replace(/^\?/, '')); }
  function link(q) {
    // 12/14：帶參數的連結（整關、試驗場）加 go=1＝載入完直接開局，不停在遊戲首頁；回遊戲首頁（沒參數）不加
    if (q && !/(^|&)go=/.test(q)) q += '&go=1';
    if (!q && bundle) q = FORMAL + '&gate=hits';   // 12/14 打包版沒參數會被導去測試入口，所以「回遊戲首頁」也帶正式設定
    if (!q) return GAME;
    return GAME + '?' + q + (bundle ? '#q=' + encodeURIComponent(q) : '');
  }
  // 整關用：正式畫面＋城門三擊（和 claude.ai 試玩頁的預設 build-troy.mjs DEFAULT_Q 一致）；試驗場只帶 FORMAL
  function formal(extra) { return game(FORMAL + '&gate=hits&keys=left' + (extra ? '&' + extra : '')); }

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
    { no: 0, name: '時鐘與輸入', what: '聲音時鐘、按鍵時間、延遲校準、Mac 按鍵', why: '全部都靠它',
      sheet: 'L0', labs: [['run', 'Mac：Shift 會不會卡鍵'], ['crouch', 'Mac：Option 蹲'], ['listen', 'Mac：空白鍵／觸控板屏息']],
      todo: ['校準單獨頁（只做「跟著敲」，顯示量到的延遲）'] },
    { no: 1, name: '節奏本體', what: '一圈多長、動態循環、最響一擊與掩護窗、DRIVE', why: '第 2～7 層的時機都靠它',
      labs: [['beat', ''], ['belly', '最響一擊好不好認、第一步能不能踩上'], ['drive', '越來越急：各段夠不夠急'], ['flash', '最響一擊照亮場景']] },
    { no: 2, name: '踩拍動作與回饋', what: '走路落拍、衝刺、跑、蹲、屏息、小衝、步子跟鼓', why: '設計題 A（走路手上要不要有事做）還沒定',
      sheet: 'L1', labs: ['walkCmp', 'beatkey', 'walkP1', 'walkP2', 'walkP0', 'listen', 'run', 'crouch'] },
    { no: 3, name: '衛兵感知', what: '感知半徑跟著節奏長大、視野、呼吸聽力、過來查看', why: '玩家知不知道為什麼被聽到',
      labs: [['check', '讓他過來查看、躲過他'], ['listen', '屏息聽方向']],
      todo: ['感知圈顯示（把衛兵此刻聽得到的範圍畫在地上）'] },
    { no: 4, name: '追殺與脫身', what: '追、搜影子、甩掉、被追時出口像牆', why: '12/11 回饋「追不上、一直被追」；設計題 C',
      labs: ['hunt'] },
    { no: 5, name: '互動機制', what: '腹中教學、背刺、城門、木馬共鳴與敲暗號、弓弦引開', why: '',
      labs: [['gate', ''], ['backstab', ''], ['horse', '11/14 回饋「不知道怎麼敲」'], ['belly', '腹中教學：四格起步學不學得會'], ['check', '按 V 彈弓弦引開']] },
    { no: 6, name: '關卡與空間', what: '七段地圖、牆與影子、區界、光影', why: '',
      sheet: 'L2', zones: true, labs: [] },
    { no: 7, name: '呈現與整關', what: '燈號、飾帶、提示、字卡、開場與終章、從序玩到終', why: '',
      full: true, labs: [] },
  ];

  // 12/22 待試清單，12/23 擴成「正在試的版本」（使用者：正在實作的各部分要能切換試玩）：還沒定案的試玩版都在這裡，測試入口排在最上面。
  //   group：歸在哪一組（TRIAL_GROUPS）。test 試什麼、what 怎麼按、look 試完要回答的問題（寫成問句）。
  //   每題直接落在最快遇到那個情況的位置；同一題的版本並排，rec 標推薦的那一版，base 標對照版（測試入口按 Enter 就在兩版間切換），各剛好一個。
  //   branch：還沒合進進度分支的版本，連到那條分支的公開預覽網址；PR 合併後把 branch 那行刪掉，就會改連同一站。
  //   picks：版本在遊戲裡按鍵切換、只需要一個連結時，另外列出可以選的版本。
  //   wait：還沒做好，只留位置不連；做好後換成 vers。試完定案的題目整筆刪掉。
  var PREVIEW = function (b) { return 'https://trojan-horse-night-git-' + b.replace(/\//g, '-') + '-andy-30c0.vercel.app/troy-prologue/index.html'; };
  var RUN = FORMAL + '&gate=hits&keys=left';   // 12/23 使用者選甲：D 左腳、F 右腳。改成預設的 PR 合併前後都要是這套，所以明寫
  var TRIAL_GROUPS = ['走法與操作', '衛兵與關卡', '畫面與聲音'];
  var TRIALS = [
    { id: 'gear', group: 0, branch: 'claude/project-thread-0zkht3', pr: 142, name: '一鍵換檔', test: '一根手指打拍就能換兩種速度', what: '按住 <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 決定往哪邊，<kbd>空白鍵</kbd> 打拍。先只踩慢的鼓，再在兩下中間多補一下就會變快；變快後踩中最響一擊＝衝刺。按住滑鼠右鍵屏息', look: '換快換慢順不順手？慢速時還會不會覺得空？比正式版好玩嗎？',
      vers: [
        { k: 'A2 拍子密一倍', q: FORMAL + '&gate=hits&startZone=2&keys=gear&gear=up', rec: true, note: '慢速時約 0.6～1.2 秒一下' },
        { k: 'A 原速', q: FORMAL + '&gate=hits&startZone=2&keys=gear', note: '慢速時約 1.3～2.3 秒一下' },
        { k: '兩指 各踩一條鼓', q: FORMAL + '&gate=hits&startZone=2&keys=layer', note: '空白鍵跟慢的鼓，W A S D 跟快的鼓' },
        { k: '正式版 左手雙腳', q: RUN + '&startZone=2', base: true, note: 'D F 輪流走，D＋F 一起按衝刺' },
      ] },
    { id: 'chasewalk', group: 0, branch: 'claude/project-thread-0zkht3', pr: 142, name: '被追時拍子管什麼', test: '被追時走路不看拍，只有小衝要對拍', what: '開場 2 秒後衛兵會來追你。按住 <kbd>D</kbd> 往右逃（換方向用 <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd>），每 2.4 秒一下低鼓，踩準按 <kbd>空白鍵</kbd> 往前衝；踩歪會頓住', look: '等下一下低鼓會不會太空？踩準甩開他爽不爽快？要不要再試「每步踩準才跑得動」的乙？',
      vers: [
        { k: '丙 只有小衝看拍', q: FORMAL + '&gate=hits&startZone=2&keys=gear&gear=up&chase=1', rec: true, note: '亂按會停在原地' },
        { k: '前一版 每步都要踩', q: FORMAL + '&gate=hits&startZone=2&keys=gear&gear=up&chase=1&layerhunt=single', base: true, note: '亂按跑得比追兵快，是已知漏洞' },
      ] },
    { id: 'jump', group: 0, branch: 'support/1222-shadow-jump', pr: 92, name: '影子跳點', test: '對準影子，在最響一擊放開，一口氣滑進去', what: '按住滑鼠左鍵，看向影子，落點會出現一個圈；圈縮到最小、最響一擊落下時放開。這版比較舊，走路還是 <kbd>F</kbd><kbd>J</kbd>，回來請按瀏覽器的上一頁', look: '按住、對準、放開的節奏順不順手？看不看得懂圈在縮？一次跳 7 公尺會不會太遠？',
      vers: [
        { k: '左鍵 按住跳', q: RUN + '&startZone=3&jump=1', rec: true },
        { k: 'F＋J 按住跳', q: RUN + '&startZone=3&jump=feet', note: '放開就跳，衝刺改用 Shift' },
        { k: '關掉 沒有跳點', q: RUN + '&startZone=3', base: true, note: '同一份舊版，關掉跳點' },
      ] },
    { id: 'ps5', group: 0, name: 'PS5 手把版', test: '用 PS5 手把玩木馬之夜', wait: '還在設計，等走法定案後才做。做好會放在這一格。' },
    { id: 'blockguard', group: 1, branch: 'claude/project-thread-243ed1', pr: 135, name: '擋路衛兵', test: '第 3、4、6 區各有一名衛兵移到必經的路上', what: '從神殿廣場一路走到城門。先只踩拍直衝一次，再看著衛兵、躲影子走一次', look: '直衝會不會被攔下？要等、要繞的地方合不合理？會不會太難？',
      vers: [
        { k: '新 衛兵在路上', q: RUN + '&startZone=3', rec: true },
        { k: '舊 原本的位置', q: RUN + '&startZone=3&guards=old', base: true, note: '和正式版相同' },
      ] },
    { id: 'solid', group: 1, branch: 'claude/project-thread-r5qfhi', pr: 143, name: '柱子、火盆會不會擋路', test: '帳篷柱、火盆、木馬的腿改成走不過去', what: '從窄巷開始，貼著布篷的柱子走，再正對柱子走一次', look: '碰到柱子是滑過去，還是整個人頂住？會不會礙事？',
      vers: [
        { k: '會擋路 窄巷', q: RUN + '&startZone=5&solid=1', rec: true, note: '柱子最多的一區' },
        { k: '廣場 也會擋路', q: RUN + '&startZone=3&solid=1', note: '看火盆；那名衛兵改走火盆北邊' },
        { k: '現況 穿得過', q: RUN + '&startZone=5', base: true },
      ] },
    { id: 'huntnav', group: 1, name: '追你的衛兵會不會繞路', pr: 116, test: '躲到建築另一側時，他被擋住還是繞過來', what: '故意踩錯拍讓衛兵追你，再繞著酒館或車子跑', look: '他頂在牆邊你會覺得笨，還是剛好有機會甩掉？會繞的那版是不是太難？',
      vers: [
        { k: '現況 不會繞', q: RUN + '&startZone=4', rec: true, base: true, note: '躲到建築後面常能甩掉他' },
        { k: '會繞', q: RUN + '&startZone=4&nav=hunt', note: '難很多，幾乎都追得到' },
      ] },
    { id: 'contactview', group: 1, branch: 'claude/project-thread-tuzmv6', pr: 132, name: '撞衛兵前的預警', test: '再走就會被抓之前先提醒你，被抓那一下看得懂是誰抓的', what: '衛兵在左前方、背對你。繞到他面前慢慢靠近；遊戲中按 <kbd>7</kbd> 換預警、<kbd>8</kbd> 換被抓畫面', look: '看不看得出「再走就會被抓」？哪一種最清楚又不礙眼？',
      vers: [
        { k: '扇形 地面扇形＋轉頭', q: RUN + '&startZone=5&cwarn=1&ccatch=1', rec: true },
        { k: '暖光 畫面邊緣＋伸手', q: RUN + '&startZone=5&cwarn=2&ccatch=2' },
        { k: '全部 一起開', q: RUN + '&startZone=5&cwarn=3&ccatch=3' },
        { k: '現況 沒有預警', q: RUN + '&startZone=5', base: true },
      ] },
    { id: 'breathedge', group: 1, branch: 'claude/project-thread-0799w8', pr: 133, name: '屏息標出畫面外的衛兵', test: '停下來屏息時，畫面邊緣標出看不到的衛兵在哪一邊', what: '走到衛兵在側面或背後時，按住 <kbd>空白鍵</kbd> 屏息，看畫面邊緣的米白色波紋：越大越近，在底部＝背後', look: '看得懂他在哪一邊、有多近嗎？會不會幫太多？',
      vers: [
        { k: '有標 邊緣波紋', q: RUN + '&startZone=3&breathedge=1', rec: true },
        { k: '現況 不標', q: RUN + '&startZone=3', base: true, note: '只能靠聽' },
      ] },
    { id: 'etipkill', group: 2, name: '背後放倒的 E 鍵', test: 'E 鍵要不要提示「現在按」的時機', what: '衛兵背對你站著。走到他背後，等最響的一擊落下按 <kbd>E</kbd>', look: '一直亮著會不會害你太早按？只在那一下才亮，來不來得及反應？',
      vers: [
        { k: '變亮 最響一擊時', q: FORMAL + '&lab=backstab&etipkill=glow', rec: true, note: '平常半透明' },
        { k: '現況 一直亮著', q: FORMAL + '&lab=backstab', base: true },
        { k: '只出現 最響一擊時', q: FORMAL + '&lab=backstab&etipkill=beat', note: '只亮約 0.6 秒' },
        { k: '舊版 沒有鍵', q: FORMAL + '&lab=backstab&etip=old' },
      ] },
    { id: 'chasefov', group: 2, name: '被追時拉寬視野', test: '被追時畫面變寬', what: '一開始就在被追。先按住 <kbd>S</kbd> 倒退，再加 <kbd>Shift</kbd> 跑，就能一直看著他追過來；被抓按 <kbd>R</kbd> 再來一次', look: '有沒有比較緊張？會不會暈？哪個寬度剛好？',
      vers: [
        { k: '88 度', q: FORMAL + '&lab=hunt&chasefov=88', rec: true },
        { k: '85 度', q: FORMAL + '&lab=hunt&chasefov=85', note: '拉寬少一點' },
        { k: '90 度', q: FORMAL + '&lab=hunt&chasefov=90', note: '拉寬多一點' },
        { k: '現況 72 度', q: FORMAL + '&lab=hunt', base: true, note: '不拉寬' },
      ] },
    { id: 'camtune', group: 2, branch: 'thread/camera-panel-1223', pr: 131, name: '鏡頭調整拉桿', test: '轉頭跟得多快、被追時拉多寬，一次調到順手', what: '玩的時候按 <kbd>1</kbd> <kbd>2</kbd> 調轉頭、<kbd>3</kbd> <kbd>4</kbd> 調視野、<kbd>5</kbd> 先看拉寬的樣子；或按 <kbd>P</kbd> 暫停後用滑鼠拉', look: '順手的數值是多少？按 P 再按「複製數值」貼回聊天',
      vers: [
        { k: '拉桿 一開始就被追', q: FORMAL + '&lab=hunt&camtune=1', rec: true, note: '看視野最快' },
        { k: '窄巷 平常走路', q: RUN + '&startZone=5&camtune=1', note: '看轉頭' },
        { k: '現況 沒有拉桿', q: FORMAL + '&lab=hunt', base: true },
      ] },
    { id: 'shortdrum', group: 2, branch: 'claude/project-thread-8t0esm', pr: 124, name: '鼓聲新做法', test: '修「玩一分鐘後畫面停住」的新鼓聲，聽起來一不一樣', what: '遊戲中按 <kbd>G</kbd> 直接切換新舊，畫面上方會寫現在是哪一種。被追時先按住 <kbd>S</kbd> 倒退、再加 <kbd>Shift</kbd> 跑，比較不會馬上被抓', look: '厚度、清脆度、大小聽得出差別嗎？可以換成新的嗎？',
      vers: [
        { k: '新 被追', q: FORMAL + '&lab=hunt&shortdrum=1', rec: true, note: '鼓最密，最容易聽出差別' },
        { k: '平常 也是新鼓聲', q: RUN + '&startZone=3&shortdrum=1' },
        { k: '舊 被追', q: FORMAL + '&lab=hunt', base: true, note: '現在的鼓聲' },
      ] },
    { id: 'caught', group: 2, branch: 'thread/caught-sound-1223', pr: 129, name: '被衛兵抓到的聲音', test: '三個新版選一個', what: '進遊戲後按 <kbd>P</kbd>，再按「試看試聽素材」，選第 17 項。切換版本會接著同一秒播，現在的聲音也在裡面', look: '哪一個最像「完了」，聽很多次也不煩？按結論後按「複製素材回饋」貼回聊天',
      vers: [{ k: '開啟', q: RUN + '&startZone=3&report=1' }] },
  ];
  function trialUrl(t, v) {
    if (!t.branch) return game(v.q);
    return PREVIEW(t.branch) + '?' + v.q + '&go=1&from=test';
  }

  g.TroyLinks = { FORMAL: FORMAL, bundle: bundle, GAME: GAME, game: game, show: show, formal: formal, LABS: LABS, labUrl: labUrl, ZONES: ZONES, LEVELS: LEVELS, MECH: MECH, TRIALS: TRIALS, TRIAL_GROUPS: TRIAL_GROUPS, trialUrl: trialUrl };
})(typeof window !== 'undefined' ? window : this);
