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
    illu:     { name: '無限錯覺：穩鼓與動靜', final: true, q: 'lab=illu', what: '<kbd>D</kbd> <kbd>F</kbd> 踩步、滑鼠管方向。<kbd>7</kbd> 回到你的速度・<kbd>6</kbd> 小節制・<kbd>1</kbd>～<kbd>4</kbd> 舊的四種・<kbd>8</kbd> 固定 16／8／4 拍・<kbd>5</kbd> 衛兵走開／回來・<kbd>,</kbd> <kbd>.</kbd> 穩鼓放慢／加快', test: '鼓越來越急時，你守不守得住自己的步子？加速該跟著衛兵，還是跟著你自己的動靜？', look: '上方拍點條：上排是踩得到的拍、下排是加速的鼓；下面那條是現在多急、為什麼' },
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
      labs: [['beat', ''], ['illu', ''], ['belly', '最響一擊好不好認、第一步能不能踩上'], ['drive', '越來越急：各段夠不夠急'], ['flash', '最響一擊照亮場景']] },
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

  // 12/22 待試清單（使用者：「各個測試部分直接到要測試的各個部分」）：等使用者試完選版本的題目，測試入口排在最上面「今晚待試」。
  //   每題直接落在最快遇到那個情況的位置；同一題的版本並排、可以互相切換，rec 標推薦的那一版。
  //   branch：還沒合進進度分支的版本，連到那條分支的公開預覽網址；PR 合併後把 branch 那行刪掉，就會改連同一站。
  //   picks：版本在遊戲裡按鍵切換、只需要一個連結時，另外列出可以選的版本。
  //   wait：還沒做好，只留位置不連；做好後換成 vers。試完定案的題目整筆刪掉。
  var PREVIEW = function (b) { return 'https://trojan-horse-night-git-' + b.replace(/\//g, '-') + '-andy-30c0.vercel.app/troy-prologue/index.html'; };
  var RUN = FORMAL + '&gate=hits&keys=left';   // 12/23 使用者選甲：D 左腳、F 右腳。改成預設的 PR 合併前後都要是這套，所以明寫
  var TRIALS = [
    { id: 'look', name: '牆和地：素面加紋帶（1月2日）', branch: 'thread/tryout-0101', test: '牆和地換了畫法之後，衛兵、腳下的圈和腳印有沒有更好認', what: '第 3 區沿著神殿牆走一段，看牆上的花紋帶和地板；再到第 6 區暗街走一段', look: '走動時花紋會不會閃、晃眼；顏色會不會太淡或太髒；暗處還分不分得出牆在哪',
      vers: [
        { k: '素面加紋帶', q: RUN + '&startZone=3', rec: true, note: '牆腳一條深色帶、頭頂一圈回紋，地板大石板' },
        { k: '暗街', q: RUN + '&startZone=6', note: '同一版，直接到沒有火的後街' },
        { k: '原本的樣子', q: RUN + '&startZone=3&look=old', note: '小磚縫鋪滿牆、地板粗黑方格' },
      ] },
    { id: 'ehands', name: '按 E 的手部動作，手改粗壯（1月2日）', branch: 'thread/tryout-0101', test: '按下去之前，看手就知道現在能做什麼；做不了時，看手就知道為什麼', what: '走到衛兵背後，先看手有沒有擺好，再按 <kbd>E</kbd>。接著故意試做不了的：沒等最響一擊就按、蹲著按、離遠一點按。城門也照樣各試一次', look: '手和衛兵像不像同一套畫；手會不會擋到衛兵或門閂；哪一種做不了的動作看不懂',
      vers: [
        { k: '背刺', q: RUN + '&startZone=3', rec: true, note: '從第 3 區開始，找落單的衛兵' },
        { k: '城門', q: RUN + '&startZone=7', note: '直接到最後一區，走到門閂前' },
        { k: '昨天的方塊手', q: RUN + '&startZone=3&handlook=box', note: '1月1日 的手，動作一樣，比較粗細和形狀' },
        { k: '原本的手', q: RUN + '&startZone=3&hands=0', note: '改之前的樣子，按 E 手不會動' },
      ] },
    { id: 'scroll', name: '回紋帶：一格一拍', branch: 'thread/tryout-0101', test: '看著上下的回紋，知不知道再幾步就是最響一擊', what: '先站著看兩圈：每一拍走一格，花走進正中央的框就是最響一擊。再邊走邊用眼角看；靠近衛兵、被追各一次，看花有沒有變密。按 <kbd>T</kbd> 切回原本的樣子比較', look: '鼓打下去時格子是不是剛好到位；會不會頭暈，會不會讓你分心不看衛兵',
      vers: [
        { k: '一格一拍', q: RUN + '&startZone=3', rec: true, note: '平常花隔 16 格，衛兵近 8 格，被追 4 格' },
        { k: '原本的樣子', q: RUN + '&startZone=3&scroll=old', note: '回紋不動，亮格往右走' },
      ] },
    { id: 'illu', name: '無限錯覺：穩鼓與動靜', branch: 'claude/project-thread-oxd57u', test: '鼓越來越急該當干擾嗎？加速要跟衛兵，還是跟你自己的動靜？', what: '先試第 7 種：按 <kbd>5</kbd> 讓衛兵走開，不看格子，只聽穩鼓數到下一次最響一擊，聽那一下旁邊的鼓有沒有回到你的速度；再按 <kbd>8</kbd> 聽 16、8、4 拍，按 <kbd>6</kbd> 比較。接著按 <kbd>2</kbd>：照鼓踩十步，再故意亂按五下，聽鼓有沒有急起來；然後踩準，或躲進右手邊的影子，把它壓下去。遊戲裡按 <kbd>1</kbd>～<kbd>4</kbd> 隨時換；2、4 一開始沒有衛兵，按 <kbd>5</kbd> 叫他回來', look: '哪一種最像在穩住自己？鼓急起來時，你知不知道為什麼',
      vers: [
        { k: '7 整關，回到你的速度', q: RUN + '&startZone=2&illu=7', rec: true, note: '1月1日 新做，先試這個：最響一擊時，旁邊的鼓剛好回到你守著的速度；遊戲裡按 1、6、7 切換' },
        { k: '7 試驗場', q: FORMAL + '&lab=illu&illu=7', note: '同一種，上方有拍點條和一格一拍' },
        { k: '6 小節制', q: FORMAL + '&lab=illu&illu=6', note: '穩鼓不變速，最響一擊每 16／8／4 拍落在穩鼓上' },
        { k: '2 動靜推動加速', q: FORMAL + '&lab=illu&illu=2', note: '你越吵，鼓越急' },
        { k: '4 穩鼓＋動靜', q: FORMAL + '&lab=illu&illu=4', note: '只能踩那條不變速的鼓，你越吵，旁邊的鼓越急' },
        { k: '3 只踩穩鼓', q: FORMAL + '&lab=illu&illu=3', note: '只能踩不變速的鼓，衛兵越近越急' },
        { k: '1 現況', q: FORMAL + '&lab=illu&illu=1', note: '所有鼓都能踩，衛兵越近越急' },
      ] },
    { id: 'accel', name: '加速拉長（1月1日，暫選 24 秒）', branch: 'thread/tryout-0101', test: '時間拉長以後，有沒有「一直在變快、卻沒有盡頭」的感覺；被追時還夠不夠急', what: '從第 2 區開始，先站著聽半分鐘，再讓衛兵追你一次，撐 15 秒。遊戲裡按 <kbd>9</kbd> 輪流換 24 秒、48 秒、以前', look: '聽旁邊的鼓，不看數字：你會不會還顧得到自己的步子',
      vers: [
        { k: 'A 24 秒快一倍', q: 'pack=jan8&startZone=2&accel=24', rec: true, note: '被追最密約每秒 8 下' },
        { k: 'B 48 秒快一倍', q: 'pack=jan8&startZone=2&accel=48', note: '更慢，被追最密約每秒 9 下' },
        { k: '以前', q: 'pack=jan8&startZone=2&accel=old', note: '跟著最響一擊，被追 3 秒快一倍，最密每秒 52 下' }
      ] },
    { id: 'midring', name: '中間的圈：跟著鼓（1月1日）', branch: 'thread/tryout-0101', test: '只看中間的圈，踩不踩得準', what: '從第 3 區開始，外圈縮到小圓就踩；故意踩早、踩晚各幾下，看留下的那圈離小圓多遠', look: '圈會不會擋到前面的衛兵',
      vers: [
        { k: '跟著鼓', q: 'pack=jan8&startZone=3', rec: true, note: '按鍵不會讓圈重來，只留一圈記號' },
        { k: '以前', q: 'pack=jan8&startZone=3&mid=old', note: '按下去圈才從頭縮' }
      ] },
    { id: 'calfast', name: '教學跟鼓：不用等、鼓更清楚（1月1日）', test: '敲滿八下會不會馬上往下走、鼓點夠不夠明顯、還有沒有別的聲音混進來', what: '從木馬裡開始，跟著同伴敲。再玩一次，故意亂敲，看沒跟上之後多快能重來', look: '預備的兩下就跟著敲也算；覺得太大聲或太趕，記下來告訴我',
      vers: [
        { k: '照平常', q: 'pack=jan8&startZone=1', rec: true, note: '教學時只聽得到同伴敲的鼓' }
      ] },
    { id: 'chaos', name: '起疑和被追時的叮叮聲（1月1日）', test: '拿掉以後，聽不聽得到腳步、慢鼓和衛兵，被追還夠不夠急', what: '從第 2 區開始，故意讓衛兵起疑、再被追一次；切到「以前」做同樣的事', look: '被追時會不會太安靜；哪些聲音現在才聽得到',
      vers: [
        { k: '拿掉', q: 'pack=jan8&startZone=2', rec: true, note: '只剩照拍子走的鼓' },
        { k: '小聲的低鼓', q: 'pack=jan8&startZone=2&chaos=2', note: '留一點亂，但沒有指鈸' },
        { k: '以前', q: 'pack=jan8&startZone=2&chaos=1', note: '不照鼓點的手拍和指鈸' }
      ] },
    { id: 'calgate', name: '校準：亂敲和延遲太大（1月1日）', test: '亂敲還會不會過、正常敲會不會被擋、延遲太大的提醒看不看得懂', what: '從木馬裡開始。同伴敲木板時先亂敲一次，再好好跟著敲；之後切到「假裝延遲 250 毫秒」再敲一次', look: '好好敲卻沒過的話，記下來告訴我敲了幾次；暫停頁的「重新校準」也可以試',
      vers: [
        { k: '照平常', q: 'pack=jan8&startZone=1', rec: true, note: '亂敲會請你再敲一次' },
        { k: '假裝延遲 250 毫秒', q: 'pack=jan8&startZone=1&callag=250', note: '不用真的有藍牙耳機，會出現提醒' }
      ] },
    { id: 'tips', name: '提示只留這款特有的（1月1日）', test: '沒寫滑鼠轉頭、左右移動，還知不知道怎麼玩', what: '從木馬裡開始，做完練習、走到第 2 區', look: '想往旁邊走時，左下角那行「A S 側移」夠不夠',
      vers: [
        { k: '只留特有的', q: 'pack=jan8&startZone=1', rec: true, note: '引導從左腳開始，練習少一項' },
        { k: '改以前', q: 'pack=jan8&startZone=1&tips=all', note: '共通操作的提示全部叫回來' }
      ] },
    { id: 'sync', name: '節奏對準（1月1日）', test: '圈縮到底的那一刻，和你耳朵聽到的鼓是不是同一下', what: '照著圈踩十步；再切到「改以前」踩十步比較。踩歪時看圈下面寫太早還是太晚。中途按 Esc，按「重新校準」敲一次', look: '右下角的「聲音延遲」幾毫秒，請記下來告訴我；戴藍牙耳機和用喇叭各看一次最好',
      vers: [
        { k: '對準後', q: 'pack=jan8&startZone=2&sync=show', rec: true, note: '圈、回紋帶、火把都等到你聽到鼓才動；右下角的數字只有這個試玩連結才有' },
        { k: '改以前（圈比鼓聲早）', q: 'pack=jan8&startZone=2&sync=old', note: '只有畫面的時間退回舊的，其他都一樣' }
      ] },
    { id: 'jan8', name: '1月8日 交件候選版', test: '拿來當最後交的版本，還缺什麼、哪裡不順', what: '從這一區玩到過關一次', look: '第 3、5 區的石柱；放著不動不會自己回大廳',
      vers: [
        { k: '候選版', q: 'pack=jan8&startZone=3', rec: true, note: '這裡直接從第 3 區開始，要從大廳開始就開同一站的 jan8.html；班展版加上直溝石柱，沒有「沒人玩自動回大廳」' },
        { k: '同一版，石柱用以前的', q: 'pack=jan8&stone=old&startZone=3', note: '只差石柱、台座和城門鐵件' }
      ] },
    { id: 'expo', name: '班展版（12月27～29日）', test: '現場直接能玩：手把和鍵盤都行，沒人玩會自己回大廳', what: '玩一輪；手把和鍵盤交替用，看提示有沒有跟著換；放著 70 秒看會不會回大廳', look: '每個畫面的鍵名都和你手上用的一樣；第二位從頭教起',
      vers: [
        { k: '班展版（正式設定）', q: 'pack=expo&startZone=1', rec: true, note: '這裡直接從木馬裡開始；現場用的固定連結是同一站的 expo.html，會從大廳開始；第一次要先點一下滑鼠，聲音才會開' },
        { k: '同一版，15 秒就回大廳', q: 'pack=expo&idle=5&startZone=3', note: '方便試閒置' }
      ] },
    { id: 'newbie', name: '新手最容易卡住的五處', test: '第一次玩的人知不知道現在要做什麼', what: '從木馬裡開始：故意踩歪幾下，看練習沒做完會不會掉下去；再走到衛兵背後、走到城門門閂旁各試一次', look: '背後那兩句「先蹲著等」「憋氣、站起來」來不來得及照做；區名下面的目標和「路在左邊」會不會太囉嗦',
      vers: [
        { k: '改過的 從木馬開始', q: FORMAL + '&gate=hits&pack=all&read=1&newbie=1&startZone=1', rec: true, note: '練習沒做完，暗門不會自己開；按了會等最響一擊才下去' },
        { k: '改過的 衛兵背後', q: FORMAL + '&gate=hits&pack=all&read=1&newbie=1&startZone=5', note: '衛兵在左前方，背對你' },
        { k: '改過的 城門', q: FORMAL + '&gate=hits&pack=all&read=1&newbie=1&startZone=7', note: '走到門閂旁才說怎麼推' },
        { k: '現在的版本', q: FORMAL + '&gate=hits&pack=all&read=1&startZone=1', note: '踩歪幾次或等一陣子就掉下去' },
      ] },
    { id: 'lowdrum', name: '鼓聲改低沉', test: '哪一種鼓最像神殿前守夜的祭鼓，低沉、不像日本小鼓', what: '走著走著按 <kbd>G</kbd> 換鼓，畫面上方會寫現在是哪一種；按 <kbd>L</kbd> 換撥弦。建議戴耳機，再用筆電喇叭聽一次', look: '聽起來像哪個地方、哪個年代的聲音；拍子還跟不跟得上',
      vers: [
        { k: '大皮鼓', q: RUN + '&startZone=3&drum=1', rec: true, note: '低沉、拍點仍清楚；按 G 輪流換四種和現在的鼓' },
        { k: '遠處祭鼓', q: RUN + '&startZone=3&drum=2', note: '最沉、餘音最長' },
        { k: '木身鼓', q: RUN + '&startZone=3&drum=3', note: '最短促，拍點最清楚' },
        { k: '放大的框鼓', q: RUN + '&startZone=3&drum=4', note: '和現在最接近，只是降低' },
        { k: '現在的鼓', q: RUN + '&startZone=3&drum=0', note: '老師聽成日本小鼓的那版' },
      ] },
    { id: 'startfar', name: '第 2 區起點停下看字', test: '在起點站著不動，會不會莫名其妙被抓', what: '開始後先不按任何鍵，站 40 秒左右看衛兵走動，再照平常的方式走過這一區', look: '站著看字安不安心；衛兵走遠一點後，這一區會不會太輕鬆',
      vers: [
        { k: '衛兵走遠一點', q: FORMAL + '&gate=hits&startZone=2&startfar=1', rec: true, note: '早 4 公尺回頭' },
        { k: '現在的版本', q: FORMAL + '&gate=hits&startZone=2', note: '站著約 40 秒後可能被聽見呼吸' },
      ] },
    { id: 'startfarb', name: '第 6 區起點停下看字', test: '在起點站著不動，會不會莫名其妙被抓', what: '開始後先不按任何鍵，站 30 秒左右，再照平常的方式走過這一區', look: '站著看字安不安心；這一區會不會太輕鬆',
      vers: [
        { k: '衛兵走遠一點', q: FORMAL + '&gate=hits&startZone=6&startfar=1', rec: true, note: '牆外的衛兵早 2.5 公尺回頭' },
        { k: '現在的版本', q: FORMAL + '&gate=hits&startZone=6', note: '站著約 30 秒後可能被抓' },
      ] },
    { id: 'read', name: '提示字放大', test: '提示看不看得清楚、來不來得及讀完，知不知道正面會被看見', what: '從第 3 區開始往前走，看到衛兵後停一下看右邊的小圖；再故意走到他正面、繞到他背後各一次', look: '坐遠一點還讀得到嗎；字會不會擋住路；小圖看一次懂不懂',
      vers: [
        { k: '字放大、停久、加小圖', q: FORMAL + '&gate=hits&pack=all&startZone=3&read=1', rec: true, note: '右側小圖標出他看得見的範圍' },
        { k: '現在的版本', q: FORMAL + '&gate=hits&pack=all&startZone=3', note: '字較小，沒有小圖' },
      ] },
    { id: 'huntcap', name: '被追時連按', test: '被追時 D、F 按很快，還會不會跑贏追兵', what: '開始兩秒後就有人追。先用滑鼠往右轉四分之一圈，<kbd>D</kbd>、<kbd>F</kbd> 輪流按到最快往前跑；再試一次照平常的速度踩', look: '左上角兩個數字：你和追兵誰快；正常踩的時候腳步有沒有變怪',
      vers: [
        { k: '上限 2.5', q: RUN + '&startZone=3&chase=1&huntcap=2.5', rec: true, note: '按再快也跑不贏' },
        { k: '現在的版本', q: RUN + '&startZone=3&chase=1&huntcap=0', note: '每秒按 6 下以上就跑贏' },
      ] },
    { id: 'ringfit', name: '大圈的長度', test: '大圈還在的時候，大衝是不是都按得出來', what: '站著等最響一擊，腳下冒出大圈後 <kbd>D</kbd>＋<kbd>F</kbd> 一起按；早一點、晚一點各試幾次', look: '圈還看得到時按，有沒有衝出去',
      vers: [
        { k: '圈和時機一樣長', q: RUN + '&startZone=2&ring=fit', rec: true, note: '0.6 秒擴完就消失' },
        { k: '現在的版本', q: RUN + '&startZone=2', note: '圈亮 1.5 秒，後 0.9 秒按了沒反應' },
      ] },
    { id: 'fit', name: 'D、F 手位配順', test: '雙腳還是 D、F，把背刺、側移、蹲改到不跟雙腳搶手指的鍵', what: '從第 2 區開始走一小段，繞到衛兵背後出手；左下角寫著這套的按鍵', look: '踩拍中用滑鼠左鍵背刺順不順；A、S 側移用不用得上；Z 蹲按不按得到',
      vers: [
        { k: '新 配順版', q: FORMAL + '&gate=hits&startZone=2&keys=fit', rec: true, note: '左鍵＝背刺、門閂、上下馬（E 也可以）；A S 側移、X 後退、Z 蹲' },
        { k: '現在的預設', q: RUN + '&startZone=2', note: 'E 背刺、Alt 蹲、不能側移' },
      ] },
    { id: 'hands', name: '雙手踩拍', test: '兩隻手都參與打拍，有沒有更像音樂遊戲', what: '直接從第 2 區開始，照鼓點走一小段；每一套左下角都寫著這套的按鍵', look: '兩隻手一起打拍順不順、累不累；轉頭還跟不跟得上',
      vers: [
        { k: '丁 雙手輪流', q: FORMAL + '&gate=hits&startZone=2&keys=duo', rec: true, note: 'F 左腳、滑鼠左鍵右腳' },
        { k: '己 右手打重拍', q: FORMAL + '&gate=hits&startZone=2&keys=hit', note: 'D F 走路，最響一擊時點滑鼠左鍵衝刺' },
        { k: '戊 空白鍵＋F', q: FORMAL + '&gate=hits&startZone=2&keys=thumb', note: '左手空白鍵左腳、F 右腳；屏息改按住右鍵' },
        { k: '甲 現在的預設', q: RUN + '&startZone=2', note: 'D F 走路，D＋F 一起按衝刺' },
      ] },
    { id: 'shortdrum', name: '鼓聲新做法', test: '新舊鼓聲聽起來一不一樣；新做法是為了修玩一分鐘後畫面停住', what: '走著走著按 <kbd>G</kbd> 切換新舊，畫面上方會寫現在是哪一種。被追那版先按住 <kbd>S</kbd> 倒退、再加 <kbd>Shift</kbd> 跑，比較不會馬上被抓', look: '鼓聲的厚度、清脆度、大小有沒有變；被追時鼓最密，最容易聽出差別',
      vers: [
        { k: '平常走路', q: RUN + '&startZone=3&shortdrum=1' },
        { k: '被追', q: FORMAL + '&lab=hunt&shortdrum=1', rec: true, note: '鼓最密' },
      ] },
    { id: 'contact', name: '撞到衛兵', test: '已選丙、整關預設開著；確認撞到的後果順不順，其他版留著比較', what: '衛兵在左前方 7 公尺、背對你。對準他，<kbd>D</kbd>＋<kbd>F</kbd> 一起按，衝三下左右就撞到', look: '撞到那一刻：當場被抓、開始追你，還是沒反應',
      vers: [
        { k: '丙 正面被抓、背後被追', q: RUN + '&startZone=5&contact=mix', rec: true, note: '已選定' },
        { k: '甲 當場被抓', q: RUN + '&startZone=5&contact=fail' },
        { k: '乙 立刻被追', q: RUN + '&startZone=5&contact=hunt' },
        { k: '舊版', q: RUN + '&startZone=5&contact=off', note: '撞到沒有特別反應' },
      ] },
    { id: 'chasefov', name: '被追時拉寬視野', test: '被追時畫面變寬，有沒有比較緊張、會不會暈', what: '一開始就在被追。先按住 <kbd>S</kbd> 倒退，再加 <kbd>Shift</kbd> 跑，就能一直看著他追過來；被抓按 <kbd>R</kbd> 再來一次', look: '開始約一秒內畫面往外拉開',
      vers: [
        { k: '88 度', q: FORMAL + '&lab=hunt&chasefov=88', rec: true },
        { k: '85 度', q: FORMAL + '&lab=hunt&chasefov=85', note: '拉寬少一點' },
        { k: '90 度', q: FORMAL + '&lab=hunt&chasefov=90', note: '拉寬多一點' },
        { k: '現況 72 度', q: FORMAL + '&lab=hunt', note: '不拉寬' },
      ] },
    { id: 'report', name: '暫停時試看試聽', pr: 106, test: '暫停時播宣傳片、聽新舊警戒聲、寫回饋，順不順手', what: '進遊戲後按 <kbd>P</kbd>，再按「試看試聽素材」', look: '新舊版切換時接著同一秒播；寫完按「複製素材回饋」',
      vers: [{ k: '開啟', q: RUN + '&startZone=3&report=1' }] },
    { id: 'solid', name: '柱子、火盆會不會擋路', test: '帳篷柱、火盆、木馬的腿改成會擋路，走起來順不順、會不會礙事', what: '從窄巷開始，貼著布篷的柱子走，再正對柱子走一次；想看火盆就按「廣場」那版', look: '碰到柱子會從旁邊滑過去，不會穿過去，也不該整個人頂住',
      vers: [
        { k: '會擋路 窄巷', q: RUN + '&startZone=5&solid=1', rec: true, note: '柱子最多的一區' },
        { k: '會擋路 廣場', q: RUN + '&startZone=3&solid=1', note: '廣場那名衛兵改走火盆北邊' },
        { k: '現況 穿得過', q: RUN + '&startZone=5' },
      ] },
    { id: 'soundviz', name: '踩歪的聲音傳多遠', pr: 152, test: '地面格線亮起往外傳，看不看得懂聲音傳到哪裡', what: '從廣場開始，故意不照拍子踩一步，再照拍子踩一步比較', look: '看得出聲音有沒有傳到衛兵腳下嗎？會不會太搶眼',
      vers: [
        { k: '有格子傳聲', q: RUN + '&startZone=3', rec: true, note: '現在的預設' },
        { k: '原本 沒有', q: RUN + '&startZone=3&sv=0' },
      ] },
    { id: 'huntnav', name: '追你的衛兵會不會繞路', pr: 116, test: '躲到建築另一側時，追你的衛兵該被擋住，還是繞過來', what: '故意踩錯拍讓衛兵追你，再繞著酒館或車子跑', look: '他頂在牆邊，還是從旁邊繞過來',
      vers: [
        { k: '原本 不會繞', q: RUN + '&startZone=4&nav=patrol', note: '躲到東西後面，他會頂著牆走不過來' },
        { k: '會繞，繞路時慢一點', q: RUN + '&startZone=4', rec: true, note: '現在的預設；不會再卡牆；躲進影子還是甩得掉' },
        { k: '會繞，全速', q: RUN + '&startZone=4&nav=hunt', note: '同樣會繞，追得再緊一點' },
      ] },
  ];
  function trialUrl(t, v) {
    if (!t.branch) return game(v.q);
    return PREVIEW(t.branch) + '?' + v.q + '&go=1&from=test';
  }

  g.TroyLinks = { FORMAL: FORMAL, bundle: bundle, GAME: GAME, game: game, show: show, formal: formal, LABS: LABS, labUrl: labUrl, ZONES: ZONES, LEVELS: LEVELS, MECH: MECH, TRIALS: TRIALS, trialUrl: trialUrl };
})(typeof window !== 'undefined' ? window : this);
