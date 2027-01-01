/*
 * 序章《特洛伊的迴響》木馬之夜：規則模組（純邏輯）
 *
 * 不碰 DOM、不碰 Web Audio，只有數字進、數字出，之後可以一對一翻成 C#（Unity，用 dspTime 推進）。
 * 瀏覽器：全域 RissetRules；Node：module.exports。
 * 規格：docs/design/2026-11-06-risset-troy-prologue.md 第 2、6、8 節（6.3、8.4 是介面）。
 *
 * 座標（公尺、秒、弧度）：
 *   地面是 x（向右，0…60）× z（向下／向南，0…30），y 向上。整關由西（木馬）往東（城門）走。
 *   朝向 yaw：正前方 forward(yaw) = (−sin yaw, −cos yaw)，和 three.js 物件 rotation.y、相機一致
 *   （yaw = 0 面向 −z）。yawTo(dx, dz) 是反函數。
 *   輸入 mx、mz 是「世界座標」的移動方向（−1…1，長度超過 1 會被壓成 1）；畫面層自己依鏡頭轉換。
 *
 * 時間：一律用音訊時鐘的絕對時間（AudioContext.currentTime）。step() 內部自己算 dt，最多 0.1 秒
 *   （只限制移動與規則；循環時鐘照實際經過的音訊時間推進，分段做平滑，和聲音保持同步）。
 *   越危險越快（第 8.1 節）：目標循環長度 targetT 依最近衛兵距離、警戒、追殺、區域決定，
 *   實際長度 T 每秒最多改變 CYCLE_RATE（20%）逼近 targetT；相位累加 p += dt ÷ T，p ≥ 1 時跳回 0、index + 1。
 *   盲區 = 相位跳回 0 之後的 BLIND_LEN（0.6）秒（以秒計，不隨 T 變）；
 *   警戒（起疑、還沒追殺）時暫停這個盲區，改成「兩個低音拍之間正中央的 0.6 秒」。
 *   game.cycle.anchor = {t, p, T, index, start}：本幀的音訊時間、相位、長度；
 *   聲音層用 p(t) = anchor.p + (t − anchor.t) ÷ anchor.T 外推排程（beatsBetween 也是這樣算）。
 *   T.DYNAMIC = false 時固定 T = CYCLE（舊規則，測試用）。
 *   盲區前 PRE_BLIND 秒發一次 sfx 'pre_blind'（預告，給聲音做很輕的預備音；只在一般盲區前發）。
 *   假驟降（第 8.5 節）：從 FAKE_FROM_ZONE 區起，每次相位跳回 0 時用 rng 抽「下一次交接」是否為假
 *   （機率 1 ÷ (FAKE_EVERY − 1)，平均約每 FAKE_EVERY 個循環 1 次；這一次是假的，下一次一定是真的，不會連續）。
 *   cycle.fake = 這一輪開頭的交接是假驟降（沒有盲區、感知照常）；cycle.nextFake = 下一次交接是假驟降
 *   （提早一整個循環決定，聲音才來得及不排靜音、不發 pre_blind）。警戒、追殺中不抽；追殺開始時取消已抽中的。
 *   11/09 4A：高頻亂動／大聲先進「高度警覺」再追殺；追殺中可用盲區衝刺與連續合拍甩追兵；火光亮度公式與 blindWindows
 *   匯出，讓聲音層、畫面層與規則判定共用同一份盲區時段。
 *   Risset 拍點公式（從聲音層移過來，兩邊共用）：第 k 層第 n 拍在 p = log2(1 + n ÷ (M·2^k))，
 *   n = 0 .. M·2^k − 1；音量 = 鐘形曲線 bell((k + p) ÷ 層數)，平常 4 層、追殺 5 層（σ 按層距等比例縮），
 *   沒有固定底限，所以交接連續、各層音量和恆定，追殺時 Risset 錯覺照樣成立。
 *   腳步（第 8.3 節，跟著鼓走）：起步那一步照 stepMasked 判（拍點 ±STEP_WIN 秒內、音量 ≥ MASK_GAIN → 'step_masked'，
 *   否則 'step_loud'）；之後每一步對齊 nextStepAt 預測的下一個可聽拍（STEP_GAP × STEP_GAP_MIN 之後第一拍，被蓋過），
 *   STEP_GAP × STEP_GAP_MAX 內沒拍就照時間落一步（出聲）。'step_loud' 時半徑 STEP_R 內的衛兵疑心 + SUSP_STEP。
 *   盲區前沿：真盲區開始前 BLIND_LEAD_GRACE 秒內，移動、衝刺、暗殺照盲區規則（聽到預告就動不會被冤枉）；假驟降前沒有。
 *   按鍵時間：衝刺、暗殺、門閂、安撫用 input.actAt（按鍵當下的音訊時間，畫面層給），沒有才用幀時間。
 *   低音拍點：anchor + k × BASS_PERIOD（k 為整數）。平常 anchor = t0；
 *   每次「新的一次起疑」開始時，anchor 重設為「當下 + BASS_LEAD」，讓第一拍在 1.5 秒後響
 *   （先讓玩家讀完提示）；CALM_TIMEOUT 12 秒內有 5 拍，對準 4 拍就成功，可以漏一拍。
 *   起疑那一幀 bass.nextBeat 就會更新。聲音模組每幀讀 bass.nextBeat／bass.anchor 排程即可。
 *   安撫判定時間：有 input.calmAt（按鍵當下的音訊時間減輸出延遲）就用它，沒有才用幀時間。
 *
 *   事件附帶欄位：step_* 帶 {x, z, beatT（對齊到的拍時間，沒有 = null）}；calm_ok／calm_bad 帶 index；latch_step 帶 index（0～7）。
 *
 * 暗示階梯（設計文件 2026-11-07-hint-guidance.md 第 1、2.1 節）：game.hints[key] = {fails, level, lastFail}，
 *   key：breath 屏息（喘氣、最快時站著被聽到）｜blind 驟降（最快時亂動被發現）｜radius 感知範圍（慢時在火光圈裡走到起疑）｜
 *   step 腳步太吵｜calm 安撫失敗｜takedown 暗殺失手｜fake 假驟降時動了｜listen 被背後的衛兵發現｜latch 推門閂太吵。
 *   同一種失敗 HINT_FAIL_GAP 秒內只算一次；第 2 次發 {type:'hint', a: 提示文字, key, level: 2}，第 3 次起 level 3（文字＋按鍵說明）；
 *   成功一次（屏息時衛兵就在身邊、盲區裡走動或衝刺、火光圈外安全走、合拍腳步、安撫完成、暗殺成功、假驟降沒動、轉身面對背後的人、
 *   低頻推進門閂）就退回第 1 階。重來不清除。第 1 階只靠世界內暗示：hintSignals(game) 給畫面層與聲音層共用的訊號。
 *
 * 出處（CLAUDE.md：大眾熟知的經典段落為主、自由改編、電影輔助）：
 *   木馬、特洛伊陷落之夜、從木馬裡出來打開城門【經典】（電影的演法與配樂〈Troy〉當參考，細節待確認）
 *   越危險越快、腳步合拍掩護、門閂奏主題、視覺輔助【改編：第 8 節】
 *   Risset 節奏驅動衛兵感知、屏息、盲區、衝刺、恐慌共振、低音安撫【改編：交接包】
 *   致命一擊只在特洛伊戰場允許【改編：專案決定】
 *   木馬暗門、城門門閂、陰影區、衛兵巡邏路線【改編】
 *
 * 簡化（原型階段）：
 *   聽覺與視覺都不被牆擋（只算距離與視角）；木馬腹中的玩家高度 BELLY_Y，距離用 3D 算。
 *   在木馬腹中被發現（進入追殺）＝立刻失敗（衛兵爬不上來，但會叫人）。
 *   追殺中不能離開這一區，要先擺脫。
 */
(function (root, factory) {
  // 關卡資料（11/17 抽出）：Node 讀同目錄的 level-troy.js；瀏覽器讀 window.TroyLevelData（level-troy.js 要在本檔之前載入）
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./level-troy.js'));
  else root.RissetRules = factory(root.TroyLevelData);
})(typeof self !== 'undefined' ? self : this, function (LEVEL_DATA) {
  'use strict';

  // ---------- 常數（第 6.2 節，全部可調） ----------
  const T = Object.freeze({
    // 11/10 核心方向甲「殘響掩護」（docs/design/2026-11-10-core-direction-illusion.md 第 1 節）：
    // true ＝鼓聲不中斷，交接那一下的重合擊與殘響當掩護；false ＝舊的盲區版（對照、測試用）。
    // 兩版的時間窗（cycle.blind／blindWindows＝coverWindows、BLIND_LEN、BLIND_LEAD_GRACE）完全一樣，差別只有三條：
    //   1. 不抽假驟降（cycle.fake、nextFake 恆為 false）；
    //   2. p > HIGH_P 時，踩在可聽拍上的腳步（step_masked）不算被聽見，出聲的腳步（step_loud）才進高度警覺；被看見照舊；
    //   3. 掩護窗內感知仍為 0（和盲區一樣）。另外火光改讀實際速度 danger，FIRE_BLIND 不用。
    COVER_MODE: true,
    // 11/11 木馬第 1 批（docs/design/2026-11-11-trojan-horse-directions.md 第 1、3、4.1、6 節）：木馬新內容全部藏在這個開關後面；
    // 關著時所有路徑和 11/11 報告版（c1d4aa3）完全一樣。網址 ?horse=1 開；createLevel({lab: 'belly'}) 自己開。
    HORSE_MODE: false,
    BELLY_STEPS_NEED: 4,  // 木馬腹中練習：亮滿幾格，同伴才在下一個掩護窗替你拉開暗門。只有「起步」算數（第 1.1 節）【假設，待量】
    // 12/20 教學 A（Andy 決定：教學不封太久、可以直接下馬、之後能回木馬重走）：
    //   BELLY_OPEN_AFTER 從腹中第一次起步算起幾秒，同伴照樣替你開門（保底）；BELLY_OPEN_MISSES 起步踩歪幾次，同伴也照樣開門。
    //   畫面送 inp.bellyOpen（Esc 略過）＝同伴立刻拉開木栓，不用等掩護窗。0 或不是數字＝關掉那一條
    BELLY_OPEN_AFTER: 20,
    BELLY_OPEN_MISSES: 3,
    // 12/25 自己按鍵開暗門時，等下一次最響一擊才拉開木栓（試玩版，頁面 ?newbie=1 開）。false＝按了立刻開（原本）
    //   原因：落地那一刻衛兵附近、鼓又快時，約 1 秒就會過來查看；自動開門本來就會等那一擊。Enter 略過（inp.bellyOpen）照舊立刻開。
    BELLY_HAND_WAIT: false,
    // 下馬後站在木馬底下（落地點 HORSE_RETURN_R 公尺內）、沒被追、沒有衛兵在查看時，按 E 爬回腹中重走一次教學（安全地）
    HORSE_RETURN_R: 2.5,
    // 12/20 支援（衛兵定住修正）：地形甲（TERRAIN_MODE 'open'）下了木馬後，所有區的衛兵都醒著（巡邏、偵測）。false＝回到只有本區和查看／追殺中的醒著
    OPEN_ALL_ACTIVE: true,
    // 12/23 衛兵繞路：直線被牆或東西擋住時，沿著牆角繞過去，不再頂著牆走。
    //   GUARD_NAV 管巡邏、查看、走回崗位（規則檔預設關、逐幀照舊；遊戲頁面一律打開，?nav=old 退回）；
    //   HUNT_NAV 管追殺與搜索，會讓追兵更難甩（規則檔預設關；遊戲頁面 12/24 起打開、繞路時慢四分之一，?nav=patrol 退回、?nav=hunt 全速）
    GUARD_NAV: false,
    HUNT_NAV: false,
    HUNT_NAV_MUL: 1,      // 追殺中繞路時的速度倍率（直線走得到時照原速）；1＝繞路也全速
    HUNT_NAV_STALE: 0.5,  // 你移動不到幾公尺，追兵就沿用原本那條繞路，不重找
    // 12/20 支援（跑贏衛兵修正）：true＝被追時不能跑（Shift 按住只當走），被追時的移動只有走、踩低鼓小衝（HOP）、最響一擊衝刺（DASH_HUNT）。
    //   規則預設 false（舊測試照舊）；整關頁面打開（?huntrun=old 退回）
    HUNT_NO_RUN: false,
    // 12/20 jerry：下馬不用按 Enter，走到木馬前端的暗門木板上按 E 就拉開木栓爬下去（TRAPDOOR_OPEN_R 公尺內）
    TRAPDOOR_OPEN_R: 1.5,
    BELLY_MISS_COST: 1,   // 木馬腹中練習：起步踩歪扣幾格（最少扣到 0）【第 1.1 節；0、1、4 實測後取三條驗收都過的最小值】
    // 11/11 搭配動作（docs/design/2026-11-11-companion-mechanics.md 第 7 節）：跑（按住 Shift）、蹲走（按住 Alt；11/15 由 C 改）。
    // 預設開（和木馬不同）；網址 ?moves=0 關。關著時所有路徑和報告版（c1d4aa3）完全一樣。新常數都是假設值。
    MOVES_MODE: true,
    RUN_HOLD: 0.2,        // 按住 Shift 超過這麼多秒才算跑（點一下仍是衝刺）
    RUN_SPEED_MUL: 2,     // 跑的速度 = WALK × 2
    RUN_R: 8,             // 掩護窗外跑的每一步，這麼遠內的衛兵進高度警覺（已警覺的轉追殺）
    RUN_STEP_GAP: 0.3,    // 跑步的步距秒數（規格沒寫，規則角色暫擬）
    CROUCH_SPEED_MUL: 0.5, // 蹲走速度 = WALK × 0.5
    CROUCH_STEP_WIN: 0.16, // 蹲走時起步判定寬度（取代 STEP_WIN）
    CROUCH_R: 1.2,        // 蹲走離拍的腳步聲傳多遠（約站著走 STEP_R 的一半；第 8 節：跟 MOVES_STEP_R 等比例）
    // 搭配動作第 12 節（追殺重做，只在 MOVES_MODE 開時）
    SEARCH_PAUSE: 0.8,    // 追兵搜影子：每到一點（消失點、影子中心、最遠端）停幾秒環顧
    SEARCH_BREATH_R: 2.5, // 追兵幾公尺內聽得到你沒屏住的呼吸
    SEARCH_STEP_R: 5,     // 追殺中踩歪的腳步傳多遠（他正在專心聽；蹲著照 CROUCH_R ÷ MOVES_STEP_R 等比例縮）
    RUN_PANT_AFTER: 1.5,  // 連續跑超過幾秒，停下後會喘
    RUN_PANT_DUR: 2.5,    // 喘幾秒：不能屏息、呼吸聲傳 RUN_PANT_MUL 倍遠
    RUN_PANT_MUL: 1.6,    // 喘的時候呼吸聲的距離倍率
    HUNT_CALL_R: 12,      // 追殺開始時那一聲喊，幾公尺內巡邏的衛兵進高度警覺
    CALM_MEMORY: 30,      // 同一名衛兵幾秒內……
    CALM_MEMORY_N: 3,     // ……第幾次被注意到就不再查看，直接追殺（第 13 節；第 12 節原本是「不能安撫、直接高度警覺」）
    // 搭配動作第 13 節：拿掉安撫，改成衛兵過來查看（checking 取代起疑與高度警覺；只在 MOVES_MODE 開時）
    CHECK_TURN: 0.5,      // 查看：先轉向引起注意的位置，幾秒（這段不判定；第 15 節：規則角色可在 0.5～0.8 內調）
    CHECK_WALK: 5,        // 查看：朝那個位置最多走幾公尺（巡邏速度）
    CHECK_LISTEN: 4,      // 查看：到了停幾秒，左右轉頭聽
    // 第 15 節：查看有一條慢慢滿的疑心（q.check.susp，同步到 q.susp 給火把顏色），滿了才追殺
    CHECK_SUSP0: 0.4,     // 進入查看時的疑心
    CHECK_SEE_TIME: 1.5,  // 看到你時，3 公尺內從 CHECK_SUSP0 升到滿要幾秒（8 公尺約兩倍，中間線性；規則角色可在 1.5～2.5 內調）
    CHECK_STEP_SUSP: 0.3, // 聽到踩歪的腳步：疑心 +0.3，改朝聲音的位置走
    CHECK_BREATH_RATE: 0.3, // 聽到沒屏住的呼吸（SEARCH_BREATH_R 內）：疑心每秒 +0.3，朝你走
    CHECK_DECAY: 0.1,     // 沒看到、沒聽到時疑心每秒退多少
    CHECK_STOP_R: 2.5,    // 第 17.2 節：查看離目標這麼近就停下張望（改目標時也一樣）；規則角色可在 2～3 內調
    // 11/15 期末版企劃第 3 節：DRIVE（快鼓的推力，0.30～1.00）。規則只算、放 game.drive，任何判定都不讀它；聲音讀它定快鼓音量，畫面可讀它做氣氛。
    DRIVE_MODE: true,      // 關掉（網址 ?drive=0，由畫面層轉成 T.DRIVE_MODE = false）時 game.drive = null
    DRIVE_MIN: 0.3,        // 範圍下限（起點不放 0；0.30 是假設，要聽）
    DRIVE_MAX: 1,
    // 企劃第 2 節表格：段 0 序～8 終，每段 [起, 止, 目標時長（秒）]；序、終不能操作，值固定
    DRIVE_SEGS: [[0.3, 0.3, 30], [0.3, 0.35, 60], [0.35, 0.45, 40], [0.45, 0.6, 80], [0.6, 0.7, 80], [0.7, 0.8, 70], [0.8, 0.9, 80], [0.9, 1, 70], [1, 1, 30]],
    DRIVE_RISE_MUL: 1.5,   // 花該段目標時長的 1.5 倍升到「止」，到了就停
    DRIVE_ENTER_SLIDE: 4,  // 換段時低於該段「起」：這麼多秒滑上去
    DRIVE_HUNT_RISE: 2,    // 追殺：這麼多秒升到 DRIVE_MAX
    DRIVE_HUNT_FALL: 4,    // 甩掉：這麼多秒滑回
    // 區對段：11/17 起寫在關卡資料每一區的 driveSeg（level-troy.js），不再是常數
    FAIL_HOW_FAILS: 2,    // 11/28 做法乙：同一種失誤（同一個 failCause）在這一區被抓這麼多次，失敗畫面才多一行做法（g.failHowLine）；再多一次加上按鍵。和 HINT_RECALL_FAILS 同值，畫面提示叫回的那一次文字做法也出現
    HINT_RECALL_FAILS: 2, // 11/28 期末企劃第 4 節：同一區連續被抓這麼多次，這一區的畫面提示回到完整（g.hintLevel）；過了這一區照原本的分區
    // 12/14 新節奏（使用者 12/14 在決定卡選「確定的直接進整關」）：速度平常偏低、依處境四階漸變（降比升慢）、高區間只留給指定時刻、不動不變急。
    //   低＝躲好或離衛兵遠且不動｜中＝前進中（一圈照衛兵距離，但不短於 PACE_CYCLE_MID_MIN）｜高＝起疑、城門門閂前｜頂＝追殺。
    //   不動又沒躲好：一圈長度與急度都停在原值。關卡段落（driveSeg）只當中階急度的上限。數字全是假設，等使用者試。
    PACE_MODE: 'tier',         // 'old'＝12/14 以前（一圈跟衛兵距離 ×區倍率、DRIVE 跟時間只升不降）；只留給舊測試與 beat 以外的試驗場，不開網址（要退回用 git revert）
    PACE_DRIVE: { low: 0.3, mid: 0.5, high: 0.8, top: 1 },
    PACE_CYCLE_MID_MIN: 5.5,   // 中階一圈最短秒數（高區間＝一圈 < 5 秒、DRIVE ≥ 0.7，平常不進）
    PACE_CYCLE_HIGH: 4.5,      // 城門門閂前的一圈秒數（起疑照 CYCLE_ALERT、追殺照 CYCLE_HUNT，照舊立刻換）
    PACE_FAR: 15,              // 最近衛兵 ≥ 這麼多公尺算「遠」
    PACE_DRIVE_UP: 0.15,       // DRIVE 每秒最多升（追殺 PACE_DRIVE_HUNT_UP）
    PACE_DRIVE_HUNT_UP: 0.35,
    PACE_DRIVE_DOWN: 0.04,     // DRIVE 每秒最多降（降比升慢）
    PACE_CYCLE_FAST: 2,        // 一圈每秒最多縮短幾秒
    PACE_CYCLE_SLOW: 0.6,      // 一圈每秒最多拉長幾秒
    NOISE_R: 8,           // 11/15 弓弦引開 g.noise：沒被蓋住時，這麼近的衛兵（取最近一名）會來查看【假設】；比腳步兩倍（5）大，?lab=check 的衛兵在 6 公尺
    HUNT_START_DELAY: 0.8, // 第 17.2 節：疑心滿、追殺開始時先喊一聲（hunt_call），這段時間追兵站著不動；規則角色可在 0.6～1.0 內調
    CALL_LOOK_ONLY: false, // 第 16.1 節方向 (a)：追殺開始的喊聲叫來的衛兵只轉頭看、不走過來（查看的「走過去」跳過）
    // 走法試驗場（第 11.4 節，?lab=walk；不進預設版）：'glide' 現狀（按住就滑）｜'stride' P1 步子跟著鼓｜'manual' P1＋P2 火光圈內自己踩
    STEP_MODE: 'glide',
    STRIDE_LEN: 0.9,      // P1：每一步前進幾公尺（蹲著 × CROUCH_SPEED_MUL）
    STRIDE_SLIDE: 0.18,   // P1：一步花幾秒滑過去，其餘時間腳是停的
    MANUAL_STEP_R: 4,     // 第 16.4 節：STEP_MODE 'manual' 時，巡邏中的衛兵聽得到踩歪腳步的固定半徑（不再「快的時候整個 r(p) 都聽得到」）；也是 P2 圈的半徑
    MOVES_STEP_R: 2.5,    // 第 8 節：開關開著時，出聲的腳步傳多遠（取代 STEP_R；關著照舊 STEP_R 2.5）。2.5／4／5／6 實測後取值
    COVER_EAR_P: 0,      // 殘響掩護：相位高於它才適用「踩在鼓點上聽不見」；0 ＝全程（設計席 7.1）；設 0.6 就回到 11/10 晚的行為
    CYCLE: 10,            // 固定模式（DYNAMIC = false）的循環秒數；也是舊函式 phaseAt 等的預設週期
    DYNAMIC: true,        // 越危險越快（第 8.1 節）；false = 固定 CYCLE 秒
    CYCLE_FAR: 12,        // 附近沒有衛兵時的目標循環長度
    CYCLE_NEAR: 6,        // 衛兵很近時最短
    CYCLE_ALERT: 4,       // 警戒（起疑）時
    CYCLE_HUNT: 3,        // 追殺時
    DIST_FAR: 20,         // 最近衛兵 ≥ 20 m（感知範圍最大值 r(1) = 10 m 的兩倍）→ CYCLE_FAR
    DIST_NEAR: 4,         // 最近衛兵 ≤ 4 m → CYCLE_NEAR；中間線性
    ZONE_MUL: 0.9,        // 每往城門一區（區 1 起算），巡邏時的目標長度 ×0.9（警戒、追殺不乘）
    CYCLE_RATE: 0.2,      // 實際長度每秒最多改變 20%
    CLOCK_MAX_GAP: 30,    // 兩幀相隔超過這麼多秒（分頁休眠）就不分段平滑，直接接上
    RISSET_LAYERS: 4,     // Risset 打擊層數（聲音層同值）
    RISSET_M: 7,          // 最慢層每循環拍數
    BELL_SIGMA: 0.22,     // 層音量鐘形曲線寬度（4 層時；追殺 5 層時按層距等比例縮成 0.22 × 4/5）
    BEAT_MIN_GAIN: 0.02,  // 低於這個音量的拍不排、不算
    HUNT_LAYERS: 5,       // 追殺時的層數（多一層 k = 4 純金屬）；5 層都走鐘形曲線，沒有固定底限，交接才連續（修 R1）
    FAKE_TAIL_GAIN: 0.035, // 假驟降交接處的金屬尾音音量（約 −29 dB），beatsBetween({includeFakeTail}) 回傳 tail 拍用
    STEP_GAP: 0.45,       // 腳步的基準間隔（秒）：腳步跟著鼓走，實際落在下一個可聽拍上
    STEP_GAP_MIN: 0.6,    // 下一步最早在 STEP_GAP × 0.6 之後（不會因為拍很密而變成小跑）
    STEP_GAP_MAX: 1.6,    // STEP_GAP × 1.6 內沒有可聽拍，就在那時落一步（這一步沒拍可蓋，會出聲）
    STEP_WIN: 0.08,       // 腳步落在拍點 ±0.08 秒內就被蓋過
    MASK_GAIN: 0.3,       // 只有音量 ≥ 0.3 的拍點蓋得住腳步
    STEP_R: 2.5,          // 不合拍腳步聲傳多遠
    // 12/28 無限錯覺試驗場（?lab=illu；docs/design/2026-12-27-無限加速能不能當玩法.md 第 10 節）。兩個開關都預設關，關著時逐幀照舊；數值全是【假設】，使用者試過再定。
    //   STEADY_MODE 腳步認哪些拍：false＝全部層（照舊）；true＝只認一條不變速的穩鼓，間隔 BASS_PERIOD ÷ STEADY_DIV，不管一圈多長、起疑也不重新起算。
    STEADY_MODE: false,
    STEADY_DIV: 4,        // 4＝0.6 秒一拍（3＝0.8 秒、5＝0.48 秒）。用低鼓週期的整數分之一，低鼓永遠落在穩鼓上
    //   PACE_BY 加速跟什麼走：'dist'＝衛兵距離（照舊）；'stir'＝你的動靜 g.stir.v（0～1），一圈 CYCLE_FAR → STIR_CYCLE_MIN、DRIVE 下限 → 1。被追照舊到頂。
    PACE_BY: 'dist',
    STIR_CYCLE_MIN: 4.5,  // 動靜最大時一圈幾秒（和起疑、門閂前同一級，不到追殺的 3 秒）
    STIR_MISS: 0.16,      // 踩歪一步加多少
    STIR_MASH: 0.24,      // 亂按、同一腳連踩一步加多少
    STIR_DASH: 0.3,       // 衝刺一次加多少
    STIR_RUN: 0.25,       // 跑：每秒加多少
    STIR_HIT: 0.08,       // 踩準一步降多少（踩準約三分之二以上才壓得下來）
    STIR_HIDE: 0.35,      // 躲在影子裡：每秒降多少
    STIR_BREATH: 0.25,    // 屏息：每秒降多少
    STIR_FAST: 4,         // 一圈每秒最多縮短幾秒（聲音要跟得上手，比平常的 PACE_CYCLE_FAST 快）
    STIR_SLOW: 2,         // 一圈每秒最多拉長幾秒
    STIR_DRIVE_UP: 0.5,   // DRIVE 每秒最多升
    STIR_DRIVE_DOWN: 0.25, // DRIVE 每秒最多降
    // 1/1 小節制（?lab=illu&illu=6；docs/design/2026-12-28-節奏核心.md 第 2 節甲案，使用者 1/1 選定做試玩版）。預設關，關著時逐幀照舊。
    //   穩鼓固定 BAR_BEAT 秒一拍；一圈＝整數拍，最響一擊就是每圈第 1 拍；只在最響一擊那一下換檔（pickBar）。開著時 STEADY_MODE 一併打開、STEADY_DIV 不用，低鼓維持 BASS_PERIOD。
    BAR_MODE: false,
    BAR_BEAT: 0.75,       // 穩鼓幾秒一拍
    BAR_FAR: 16,          // 平常：一圈幾拍（12 秒）
    BAR_NEAR: 8,          // 衛兵近：6 秒
    BAR_HUNT: 4,          // 被追：3 秒
    BAR_ALERT: 8,         // 起疑（衛兵來查看、搜索）：【暫選】設計串先定 8，不是使用者定的；另一個候選是 4
    //   BAR_RETURN（使用者 1/1 說的玩法「最響一擊重置後，剛好變回自己一直守著的速度」）：加速那組鼓每圈 BAR_RETURN_M × 2^k 拍，
    //   速度從 1 倍直線升到 2 倍（原本是指數），所以一圈 16／8／4 拍時，都有一層在最響一擊那一刻剛好和穩鼓同速，其他層是它的整數倍；換圈照樣接得上。
    BAR_RETURN: false,
    BAR_RETURN_M: 6,      // ＝4 × 1.5：直線升兩倍時，一圈的拍數是開頭速度的 1.5 倍
    //   BAR_ACCEL（使用者 1/1：「應該把整個時間長度拉長，才會真正能體驗到無限加速的感受」）：加速那組鼓自己一圈幾拍，固定不變，從 c.t0 數，不跟最響一擊走。
    //     32 拍＝24 秒快一倍【暫選】；64＝48 秒；0＝以前的樣子（跟著最響一擊，12／6／3 秒快一倍）。最響一擊、掩護窗、感知半徑都照舊讀 cycle.p，不讀這個。
    //     只在 BAR_RETURN 開著時有用。開著時 DRIVE 最高只到 BAR_DRIVE_TOP，被追時每秒升 BAR_DRIVE_UP（約 8 秒到頂就停）。
    BAR_ACCEL: 32,
    BAR_DRIVE_TOP: 0.5,
    BAR_DRIVE_UP: 0.025,
    BAR_NEAR_M: 12,       // 衛兵多近算近（公尺）：【暫選】現行連續版在 12 公尺時一圈剛好 9 秒，是 12 與 6 的中點
    SUSP_STEP: 0.2,       // 聽到一次不合拍腳步增加的疑心
    BLIND_LEN: 0.6,       // 盲區秒數（感知 = 0）：相位跳回 0 之後；警戒時是兩個低音拍正中央
    BLIND: 0.6,           // 舊名，等於 BLIND_LEN（畫面、聲音還在讀）；只改 BLIND_LEN 時會跟著改
    BLIND_LEAD_GRACE: 0.15, // 真盲區開始前這麼多秒內，移動、衝刺、暗殺都照盲區規則處理（聽到預告就動的人不會被判 move_high）；假驟降前沒有寬限
    PRE_BLIND: 0.4,       // 盲區前幾秒發出 sfx 'pre_blind'（預告）
    FAKE: true,           // 假驟降（第 8.5 節）；false = 關掉。COVER_MODE 下一律不抽（每次交接都無縫）
    FAKE_FROM_ZONE: 3,    // 從難度階 3（窄巷）起才會出現（11/17 起比的是區的 tier，不是區號）
    FAKE_EVERY: 4,        // 平均每幾個循環 1 次：每次交接以 1 ÷ (FAKE_EVERY − 1) 的機率抽，抽中後下一次一定是真的
    R_BASE: 3,            // 感知半徑 r(p) = R_BASE + R_GAIN × p²（11/09 4A：感知放遠）
    R_GAIN: 10,           // 感知半徑 r(p) = R_BASE + R_GAIN × p²（11/09 4A：感知放遠）
    ALERT_MUL: 1.3,       // 警戒（起疑）與追殺時感知 ×1.3
    FOV: Math.PI / 3,     // 視野半角 ±60°
    HIGH_P: 0.6,          // p > 0.6：範圍內移動／大聲先進高度警覺；再犯才追殺（11/09 4A）
    BREATH_HEAR: 0.6,     // 沒屏息、站著不動的呼吸聲，在 r × 0.6 內聽得到
    BREATH_MAX: 6,        // 屏息上限秒數，超過 = 喘氣（大聲）
    BREATH_RECOVER: 1.2,  // 不屏息時，屏息計量每秒恢復幾秒
    LOUD_R: 8,            // 大聲（喘氣、門閂聲）傳多遠（至少這麼遠，或 r 較大時用 r）
    WALK: 2.6,            // 潛行速度 m/s
    DASH: 3,              // 衝刺距離 m（只在盲區，每個盲區一次；平常）
    DASH_HUNT: 6,         // 追殺中在盲區衝刺的距離 m（11/09 4A：追殺生路）
    BODY_R: 0.3,          // 玩家與衛兵的碰撞半徑
    SUSP_MOVE: 0.9,       // p ≤ 0.6 時，範圍內移動每秒增加的疑心
    SUSP_SEEN_HIGH: 1.5,  // 站著被看到／聽到呼吸：p > 0.6 時每秒疑心
    SUSP_SEEN_LOW: 0.4,   //                       p ≤ 0.6 時每秒疑心
    SUSP_DECAY: 0.2,      // 沒察覺時每秒退的疑心
    TAKEDOWN_R: 1.5,      // 致命一擊：背後 1.5 m 內
    TAKEDOWN_ANG: Math.PI / 2, // 12/1 背刺做法甲：背後扇形的半角（從衛兵正後方量起，左右各這麼多弧度）。π/2＝整個背後半邊，就是原本的「behind」，數字沒改（設計席提的 ±50° 先不採用）
    BACK_EAR_MUL: 0.3,    // 12/2 背後聽得比較近（2026-12-01-backstab.md 第 6 節）：玩家蹲在衛兵背後扇形裡時，移動聲與呼吸聲的察覺距離 × 這個倍數（1＝不縮）。0.3：背後 1.5 公尺內只有節奏快的那段要屏息（約 3 秒），不會喘；0.15 完全不必屏息、0.5 和沒改差不多
    BACK_EAR_ANG: Math.PI / 2, // 背後扇形半角（從衛兵正後方量起）；預設整個背後半邊，和 TAKEDOWN_ANG 同值但分開調
    BACK_EAR_CROUCH: true, // 只有蹲著時才縮；站著走、站著等照舊整個 r(p)
    // 12/2 節拍鍵（docs/design/2026-12-02-beatkey-contract.md 第 5 節）：空白鍵點一下＝踩拍、按住＝屏息。兩個開關都關著時，規則不讀新的輸入欄位，和之前逐幀相同
    HOP_MODE: false,      // 小衝開關
    HOP_HUNT_ONLY: false, // 12/15 使用者定：小衝只在被追時能用（開著時，沒被追的空白鍵照舊是屏息，不先當「點」）
    HOP_DIV: 1,           // 小衝踩低鼓的幾分之一拍（1＝2.4 秒一拍，2＝1.2 秒）
    HOP_WIN: 0.12,        // 小衝判定寬度（秒，拍點前後各這麼多）
    HOP_LEN: 1.5,         // 踩準滑幾公尺
    HOP_LEN_MISS: 0.6,    // 踩歪滑幾公尺（出聲，等於一步離拍的腳步）
    HOP_SLIDE: 0.15,      // 滑完要幾秒
    TAP_MAX: 0.18,        // 空白鍵按住超過這麼久算屏息、不算點（右鍵 inp.breathNow 立刻屏息）
    RUN_BIND_MODE: 'off', // 跑的踩拍：'off' 照舊；'mask' 踩準一下，到下一個拍點窗結束前跑步不出聲；'need' 再加上沒踩準時速度 × RUN_MISS_MUL
    RUN_DIV: 2,           // 跑踩低鼓的幾分之一拍（2＝1.2 秒一拍）
    RUN_WIN: 0.1,         // 跑的判定寬度（秒）
    RUN_MISS_MUL: 0.6,    // 'need' 沒踩準時的速度倍率
    TAKEDOWN_FREEZE: [0.6, 0.6, 0.3], // 12/1 背刺做法乙：第 1、2、3 次放倒成功的定格秒數，第 3 次起都用最後一個（0.6 秒本來就是最響一擊的掩護窗，不另給保護時間）
    BASS_PERIOD: 2.4,     // 底層低音週期
    BASS_WIN: 0.15,       // 拍點容許 ±0.15 秒
    LATENCY_GRACE: 0.05,  // 偏晚那側多給的秒數（按鍵到判定的延遲），晚按容許 +0.20
    BASS_LEAD: 1.5,       // 起疑後第一拍在幾秒後（先讓玩家讀提示）
    CALM_GAP: 1.0,        // 兩次安撫間隔小於 1 秒 = 太急 → 追殺
    CALM_NEED: 4,         // 累積幾次對拍回到巡邏（漏拍不歸零，只有按錯或太急才失敗）
    CALM_TIMEOUT: 12,     // 幾秒內沒安撫完 → 追殺
    CALM_GRACE: 3,        // 安撫或擺脫後，衛兵幾秒內不累積疑心
    HUNT_SPEED: 3.0,      // 追殺時衛兵速度
    HUNT_STEP_ESCAPE: 3,  // 追殺中連續幾步踩在鼓點上（step_masked）就讓追兵減速
    HUNT_SLOW_MUL: 0.6,   // 追兵減速倍率：HUNT_SPEED × HUNT_SLOW_MUL
    HUNT_SLOW_DUR: 3,     // 追兵減速持續秒數
    CATCH_R: 1.0,         // 被追到 1 m 內 = 失敗
    ESCAPE_STILL: 6,      // 躲在陰影裡不動多少秒擺脫（11/09 4A：追殺生路；提示文字由這個常數生成）
    ALERTED_DURATION: 10, // 高度警覺持續秒數（期間再犯就轉追殺）
    ALERTED_SUSP: 0.8,    // 進入高度警覺時，疑心直接設成這個值
    PATROL_SPEED: 1.2,    // 巡邏速度
    PATROL_PAUSE: 1.0,    // 到路線點停多久（×0.8～1.2 隨機）
    SEARCH_TURN: 2.0,     // 追到最後位置後原地張望的轉速 rad/s
    GATE_LOW_P: 0.5,      // 城門：p ≤ 0.5 時推門閂才安靜
    GATE_NEED: 7,         // 需要累積的低頻推門秒數（每 1/8 發一次 latch_step）；城門區循環約 4.4 秒、每循環可推一半，約 3 個循環
    LATCH_R: 1.6,         // 離門閂多近才推得到
    LATCH_NOISE_GAP: 0.5, // 高頻時按住，每隔幾秒響一次門閂聲
    // 12/08 城門甲「三擊落閂」（使用者 12/08 選定；gate-design-1207.md 第 7 節）。'hold'＝現行（按住推、累積 GATE_NEED 秒），逐幀照舊；
    // 'hits'＝最響的一擊落下的掩護窗裡按一下 E（判定同暗殺：blindLike，含前沿寬限），推 GATE_HITS 次、最後一擊城門打開；
    // 窗外按門閂會響（同 hold 的 latch：loud、8 公尺內衛兵聽到）；被追殺時推不動，要先甩掉追兵。
    GATE_MODE: 'hold',
    GATE_HITS: 3,         // hits：推幾次城門開
    GATE_HIT_GAP: 1.0,    // hits：上一次推成功後這麼多秒內再按不算（同一個掩護窗只算一次，也不會響）
    // 12/15 箱庭地形甲（使用者 12/15 定，docs/decisions/2026-12-15-設計方向確認六項.md 第 5 項）。
    //   'zones'＝現行：缺口把人擺到下一區起點、區號只進不退、被追時缺口上鎖、只啟用玩家所在區的衛兵。
    //   'open'＝邊界打通：區號跟著玩家位置（zone.area 的 x 範圍），可以走回上一區；被追時缺口不上鎖；
    //     查看中、追殺中的衛兵跨區照樣動（追兵會穿過缺口追）；牆擋衛兵的視線（矮掩體照舊只在蹲著時擋）；
    //     牆的 walkCore 取代原本整塊的碰撞（神殿台階、柱廊能走），walkSteps 給鏡頭高度（g.player.floorY，規則判定不讀）；
    //     存檔點 g.checkpoint 只在沒被追時往前推，重來從存檔點那一區開始；教學、區名只在第一次往前踏進時出。
    TERRAIN_MODE: 'zones',
    // 12/15 走法（題 A）：STEP_MODE 'manual' 時什麼時候切成自己一步一步踩。
    //   'circle'＝走法試驗場的圈（衛兵聽得到踩歪腳步的距離內）；
    //   'light'＝看燈號（使用者 12/15 定）：任一衛兵火把亮（起疑、查看、高度警覺、追殺）就自己踩；燈全熄後第 MANUAL_OFF_BEATS 下低鼓才切回；
    //     背刺範圍（衛兵背後扇形 MANUAL_BACKSTAB_R 內）一律自己踩。追殺中按住 Shift 仍可跑（跑本來就大聲）。
    MANUAL_TRIGGER: 'circle',
    // 12/18 手感「踩拍最安靜、亂按最吵」（支援提案 12/17，原帳號 12/18 選「照提案：變慢又變吵」，數值暫定、Mac 實測再定）：
    //   自己踩時，離上一步不到 MANUAL_MASH_GAP 秒、又沒踩在拍上的一步＝亂按：步長 × MANUAL_MASH_LEN_MUL，聲音傳 MANUAL_MASH_R 公尺，
    //   巡邏的衛兵任何相位都聽得到（不看 p > HIGH_P）；查看、追殺中的衛兵也用 max(SEARCH_STEP_R, MANUAL_MASH_R)。蹲著照 CROUCH_R ÷ MOVES_STEP_R 等比例縮。
    //   踩在拍上的步一律不算亂按（被蓋住，照舊最安靜）；單次踩歪照舊。腳步事件多帶 mash: true（聲音層加大一點）。
    MANUAL_MASH: false,   // 規則預設關，整關由頁面打開（?mash=old 退回）
    MANUAL_MASH_GAP: 0.27, // ＝STEP_GAP 0.45 × STEP_GAP_MIN 0.6，和自動走最密的一步一樣；比這更快就不是跟鼓【暫定】
    MANUAL_MASH_LEN_MUL: 0.5, // 亂按那一步的步長倍數（0.9 → 0.45 公尺）【暫定】
    MANUAL_MASH_R: 6,     // 亂按那一步的聲音半徑：比單次踩歪（巡邏 4、查看 5）遠、比跑（RUN_R 8）近【暫定】
    MANUAL_OFF_BEATS: 2,  // 燈熄後第幾下低鼓切回自動走（2＝多等一到兩拍）【暫定】
    MANUAL_BACKSTAB_R: 3.2, // 背刺強制自己踩的距離（＝HINT_KILL_R，可暗殺提示開始的距離）
    // 12/21 支援（Andy 回報「被衛兵發現後不能動」）：燈號自己踩（MANUAL_TRIGGER 'light'）＋被追不能跑（HUNT_NO_RUN）疊在一起時，
    //   被追＝燈亮＝每按一下方向鍵才一步，按住 W 兩秒只走 0.9 公尺，像定住。true＝被追時按住方向鍵照拍子自動走（腳步本來就出聲，追兵知道你在哪）；
    //   跑照舊不行，所以仍跑不贏追兵（走路 2.6 公尺／秒以下，追兵 3）。規則預設關，整關由頁面打開（?huntwalk=old 退回）。
    HUNT_HOLD_WALK: false,
    // 12/21 操作方案 A「左右腳」（Andy 12/21 選，操作形式樹 A3＋C2＋D2＋E6）：FEET_MODE 開著時，步子只由兩個腳鍵打出（inp.foot 'L'／'R'），
    //   方向鍵（或畫面給的滑鼠朝向）只管方向，按住方向鍵不會自己走。每一下都照起步判定（拍點 ±STEP_WIN、可聽拍）：
    //   1. 同一腳連踩（離上一步不到 FEET_RESET 秒）＝踩錯腳：當亂按（步長 × MANUAL_MASH_LEN_MUL、聲音傳 MANUAL_MASH_R），踩在拍上也一樣；
    //   2. 步長看離上一步多久（D2 自選層）：每拍都踩是碎步、隔拍踩是大步，L = STRIDE_LEN × clamp(√(間隔 ÷ FEET_REF_GAP), FEET_LEN_MIN, FEET_LEN_MAX)；
    //      停超過 FEET_RESET 秒再起步照 STRIDE_LEN。兩鍵一起按＝衝刺（畫面層轉成 dash，規則不另處理）。網址 ?ctl=feet 開。數值都是假設，要 Mac 實測。
    FEET_MODE: false,
    FEET_RESET: 1.2,      // 停多久算重新起步（同一腳也不算踩錯、步長回到 STRIDE_LEN）【假設】
    FEET_REF_GAP: 0.5,    // 間隔這麼長時步長＝STRIDE_LEN【假設】
    FEET_LEN_MIN: 0.65,   // 最碎的步（間隔約 0.21 秒以下）× STRIDE_LEN【假設】
    FEET_LEN_MAX: 1.5,    // 最大的步 × STRIDE_LEN【假設】
    // 12/24 被追時連按（使用者 12/24 要修）：每一步最少有 STRIDE_LEN × FEET_LEN_MIN 那麼長，踩在拍上又不算亂按，
    //   所以 D、F 每秒按 8 下會比追兵快；空白鍵踩歪的小衝也一樣。> 0 時，被追中的踩步與踩歪的小衝合起來每秒最多這麼多公尺：
    //   這一下的長度 ≤ 上限 × 離上一下的秒數。按得再快只是步子變碎，不吃掉按鍵。踩準的小衝、最響一擊的大衝不受限。
    //   0＝關（規則預設，逐幀照舊）；頁面 ?huntcap= 開。數值要使用者試過才定。
    HUNT_MASH_CAP: 0,
    // 12/15 追殺脫身（題 C，參考《潛龍諜影 V》四點）：'old'＝現行；'mgs'＝四點全開：
    //   1 方向提示：hintSignals().alertDirs 給每名燈亮衛兵相對玩家的方向（畫面畫邊緣弧形）；
    //   2 補救拍：第一次被發現時不立刻追，下一下低鼓（至少 REFLEX_LEAD 秒後）前後 REFLEX_WIN 秒內踩一步或點空白鍵＝壓下騷動；
    //   3 追最後位置：追兵只在看到或聽到時才更新你的位置（拿掉「不在影子裡就永遠知道」）；
    //   4 警報倒數：失去你的位置後撐過 HUNT_LOSE_CYCLES 圈轉搜索、再 SEARCH_CYCLES 圈回平常（取代 ESCAPE_STILL）；中途又被發現從頭數。
    HUNT_MODE: 'old',
    REFLEX_WIN: 0.12,     // 補救拍判定：前後幾秒【暫定：0.1 秒多】
    REFLEX_LEAD: 0.3,     // 補救拍那一下低鼓至少在被發現後幾秒（太近來不及反應就用再下一下）
    REFLEX_MAX: 1,        // 補救拍每次重來給幾次【暫定只給一次】
    HUNT_LOSE_CYCLES: 3,  // 警報倒數：追兵失去你的位置後撐過幾圈轉搜索【暫定】
    SEARCH_CYCLES: 3,     // 搜索再撐幾圈回平常【暫定】
    SEARCH_WANDER_R: 6,   // 搜索階段：搜完影子後在最後位置附近幾公尺內隨機走看
    // 12/22 貼身例外（使用者 12/22：走到衛兵旁邊、穿過他、大衝衝過他身邊都不會出事，應該跳出潛行流程、直接危險；docs/design/2026-12-22-貼身例外-靠太近或撞到衛兵.md）。
    //   平常的察覺要走完「疑心滿 → 查看 → 追殺」，最快也要 3～5 秒；衛兵的身體又沒有碰撞，最響一擊時感知是 0，一次大衝 3 公尺可以直接穿過去。
    //   'off'＝現行，逐幀照舊。其餘三種都會開兩個圈與「大衝穿不過人」：
    //   碰到圈（CONTACT_R，任何角度；最響一擊、躲在影子裡、蹲著都照算，因為這是身體碰到、不是看到聽到）：
    //     'fail'＝當場被抓｜'hunt'＝他立刻追（沒有補救拍；照舊先喊 HUNT_START_DELAY 秒，這段時間還沒抓，喊完還在 CATCH_R 內就被抓）｜'mix'＝正面半邊碰到當場被抓、背後半邊碰到立刻追。
    //   貼臉圈（CONTACT_FACE_R，要他看得到你：視野 ±FOV 內、不在影子裡、沒被牆或矮掩體擋住、不是最響一擊）：跳過疑心與查看，直接追（補救拍照舊）。
    //     補救拍踩準或剛被安撫後的 CALM_GRACE 秒內貼臉圈不認（12/23 修），碰到圈照算。
    //   大衝（含被追時的大衝）掃到碰到圈就停在那裡，不會穿過去；背後 TAKEDOWN_R 內的暗殺先結算，放倒了就不算碰到。
    //   正在追你的衛兵照舊用 CATCH_R。規則預設關，整關由頁面用 ?contact=mix｜fail｜hunt 打開。數值都是暫定，要 Mac 實測。
    CONTACT_MODE: 'off',
    CONTACT_R: 0.75,      // 碰到圈：兩個身體（BODY_R × 2 ＝ 0.6）再多 0.15 公尺；比暗殺距離 TAKEDOWN_R 1.5 小，背後還留 0.75 公尺的出手空間【暫定】
    CONTACT_FACE_R: 2,    // 貼臉圈：正面幾公尺內一眼認出（0＝不開）；比最小感知半徑 R_BASE 3 小【暫定】
    TRAPDOOR_R: 0.6,      // 木馬暗門觸發半徑
    BELLY_Y: 2.5,         // 木馬腹中離地高度
    DESYNC_P: 0.8,        // p > 0.8：畫面刻意延遲加雜訊
    DESYNC_LAG: 0.15,
    HINT_GAP: 4,          // 開場屏息提示之後，至少隔幾秒才出盲區提示
    HINT_FAIL_GAP: 2,     // 暗示階梯：同一種失敗，間隔不到幾秒只算一次（例如連續幾步都太吵）
    HINT_WARN_LEAD: 0.25, // 世界內暗示 hintSignals：屏息警告看「再過一會兒」的感知半徑，p 往上看這麼多
    HINT_BACK_R: 8,       //   背後有人：幾公尺內
    HINT_BACK_ANG: 1.9,   //   背後有人：和玩家正前方夾角超過幾弧度（約 110°）
    HINT_KILL_R: 3.2,     //   可暗殺：背後幾公尺內就開始提示（真正出手要 TAKEDOWN_R 內）
    FIRE_BASE: 0.35,      // 火光亮度基準（0～1）
    FIRE_P_GAIN: 0.65,    // 火光亮度隨危險度 danger 增加的量（danger = 1，即循環縮到 CYCLE_HUNT 時到 1.0）；名稱沿用 4A
    FIRE_BLIND: 0.15,     // 盲區時的火光亮度（只有舊模式 COVER_MODE = false 用；殘響掩護版不壓暗）
    MAX_DT: 0.1           // step 每次最多推進 0.1 秒
  });

  // ---------- 純函式 ----------
  const per = (K) => (typeof K === 'number' ? K : (K || T).CYCLE);
  const pmod = (a, b) => ((a % b) + b) % b;

  /** 循環相位 p（0…1）。K 可以是常數物件或週期秒數。 */
  function phaseAt(t, t0, K) { const P = per(K); return pmod(t - t0, P) / P; }
  /** 第幾個循環（整數，可為負）。 */
  function cycleIndex(t, t0, K) { return Math.floor((t - t0) / per(K)); }
  /** 盲區長度（秒）：BLIND_LEN，沒有才用舊名 BLIND。 */
  function blindLen(K) {
    if (typeof K !== 'object' || !K) return T.BLIND_LEN;
    return K.BLIND_LEN != null ? K.BLIND_LEN : (K.BLIND != null ? K.BLIND : T.BLIND_LEN);
  }
  /** 是否在盲區（每個循環開頭 BLIND_LEN 秒）。 */
  function inBlind(t, t0, K) {
    const P = per(K), b = blindLen(K);
    return pmod(t - t0, P) < b;
  }
  /** 感知半徑 r(p)，alert 為真時 ×ALERT_MUL。 */
  function radiusAt(p, alert, K) {
    K = K || T;
    return (K.R_BASE + K.R_GAIN * p * p) * (alert ? K.ALERT_MUL : 1);
  }
  /**
   * 離 t 最近的低音拍點：{beat, off（t − beat，正 = 晚按）, ok, next（≥ t 的下一拍）}。
   * ok：−win ≤ off ≤ win + late（late = 偏晚那側多給的秒數，預設 0）。
   */
  function bassBeatNear(t, anchor, period, win, late) {
    period = period || T.BASS_PERIOD; win = win == null ? T.BASS_WIN : win; late = late || 0;
    const k = Math.round((t - anchor) / period);
    const beat = anchor + k * period;
    const off = t - beat;
    const next = anchor + Math.ceil((t - anchor) / period - 1e-9) * period;
    return { beat, off, ok: off >= -win - 1e-9 && off <= win + late + 1e-9, next };
  }
  /**
   * 12/2 節拍鍵：低鼓的 div 分之一拍那一層，t 前後兩個拍點 {prev, next, period}（prev ≤ t < next）。
   * 起點用低鼓同一個 anchor（g.bass.anchor），間隔＝BASS_PERIOD ÷ div；鼓聲變急（DRIVE）、現在聽得到哪些鼓都不影響。
   */
  function beatGrid(t, g, div) {
    const K = (g && g.T) || T;
    const anchor = g && g.bass ? g.bass.anchor : 0;
    const period = K.BASS_PERIOD / Math.max(1, div || 1);
    const prev = anchor + Math.floor((t - anchor) / period + 1e-9) * period;
    return { prev, next: prev + period, period };
  }
  /** 12/2 節拍鍵：按下時間 tapAt 對到最近的拍點 {ok, beatT, err}；err＝beatT − tapAt（正＝早按），ok＝|err| ≤ win。 */
  function tapJudge(tapAt, g, div, win) {
    const G = beatGrid(tapAt, g, div), anchor = g && g.bass ? g.bass.anchor : 0;
    // 拍點一律寫成 anchor + k × period（和 beatGrid 的 prev 同一種算法），「同一拍只算一次」才能直接比相等
    const beatT = anchor + Math.round((tapAt - anchor) / G.period) * G.period;
    const err = beatT - tapAt;
    return { ok: Math.abs(err) <= win + 1e-9, beatT, err };
  }
  // ---------- DRIVE（期末版企劃 2026-11-15-final-gdd.md 第 3 節） ----------
  /**
   * 純函式：這一刻的 DRIVE 值（DRIVE_MIN～DRIVE_MAX）。任何判定都不讀它。
   *   seg：段號 0～8（K.DRIVE_SEGS 的索引），或直接給 {from, to, dur}；segT：該段經過秒數（重來歸零）；
   *   hunted：是否追殺中；preHunt：追殺開始那一刻的值（沒有就當 DRIVE_MIN）。
   *   o（選填）：enter＝進這一段那一刻的值（低於「起」就 DRIVE_ENTER_SLIDE 秒滑上去；高於「起」就不往下掉）；
   *     huntT＝追殺已經幾秒（沒給＝已到頂）；endT＝甩掉後幾秒、endFrom＝甩掉那一刻的值（endT < DRIVE_HUNT_FALL 時從 endFrom 滑回）。
   * 段內：from + (to − from) × min(1, segT ÷ (dur × DRIVE_RISE_MUL))，到「止」就停。
   * 追殺：preHunt 起 DRIVE_HUNT_RISE 秒直線升到 DRIVE_MAX。甩掉：DRIVE_HUNT_FALL 秒滑回「沒被追殺時這一刻該有的值」
   *   （段內時間在追殺中照走，所以滑回的值 ≥ 追殺前的值）。只有甩掉和重來（segT 歸零、不給 enter）會往下。
   */
  function driveFor(seg, segT, hunted, preHunt, o, K) {
    K = K || T; o = o || {};
    const lo = K.DRIVE_MIN, hi = K.DRIVE_MAX;
    const clamp = (v) => Math.max(lo, Math.min(hi, v));
    const S = typeof seg === 'object' && seg ? seg : (() => { const r = K.DRIVE_SEGS[Math.max(0, Math.min(K.DRIVE_SEGS.length - 1, seg | 0))]; return { from: r[0], to: r[1], dur: r[2] }; })();
    const st = Math.max(0, segT || 0);
    const span = S.dur * K.DRIVE_RISE_MUL;
    let v = S.from + (S.to - S.from) * (span > 0 ? Math.min(1, st / span) : 1);
    if (o.enter != null) {
      if (o.enter < S.from) v = o.enter + (v - o.enter) * Math.min(1, st / K.DRIVE_ENTER_SLIDE);   // 兩個因子都只增 → 整段只增、開頭不跳
      else v = Math.max(v, o.enter);
    }
    v = clamp(v);
    if (hunted) {
      const p = clamp(preHunt == null ? lo : preHunt);
      return o.huntT == null ? hi : clamp(p + (hi - p) * Math.min(1, Math.max(0, o.huntT) / K.DRIVE_HUNT_RISE));
    }
    if (o.endT != null && o.endFrom != null && o.endT < K.DRIVE_HUNT_FALL) {
      return clamp(o.endFrom + (v - o.endFrom) * Math.max(0, o.endT) / K.DRIVE_HUNT_FALL);
    }
    return v;
  }
  // ---------- 越危險越快（第 8.1 節） ----------
  /** 區域基準倍率：區 1 = 1，每往城門一區 ×ZONE_MUL。 */
  function zoneMul(zone, K) { K = K || T; return Math.pow(K.ZONE_MUL, Math.max(0, (zone | 0) - 1)); }
  /**
   * 目標循環長度。s = {dist（最近衛兵距離，沒有 = Infinity）, alert, hunted, zone}。
   * 追殺 > 警戒 > 依距離（再乘區域基準）。DYNAMIC = false 時固定 CYCLE。
   */
  function cycleTargetFor(s, K) {
    K = K || T; s = s || {};
    if (!K.DYNAMIC) return K.CYCLE;
    if (s.hunted) return K.CYCLE_HUNT;
    if (s.alert) return K.CYCLE_ALERT;
    const d = s.dist == null ? Infinity : s.dist;
    const f = Math.max(0, Math.min(1, (d - K.DIST_NEAR) / (K.DIST_FAR - K.DIST_NEAR)));
    return (K.CYCLE_NEAR + (K.CYCLE_FAR - K.CYCLE_NEAR) * f) * zoneMul(s.zone, K);
  }

  // ---------- Risset 拍點公式（從 audio.js 移來，規則是節拍的唯一來源） ----------
  const log2 = (v) => Math.log(v) / Math.LN2;
  /** 第 k 層每循環的拍數 M·2^k。 */
  /** 加速拉長：一圈幾拍只收 16 的倍數（拍數才是整數、換圈接得上），其他當 0（跟著最響一擊）。 */
  function accelBeats(n) { return n > 0 && n % 16 === 0 ? +n : 0; }
  function accelOn(K) { return !!(K.BAR_MODE && K.BAR_RETURN && K.BAR_ACCEL > 0); }
  /** 最慢層一圈幾拍：圈拉長幾倍就多幾倍，起始速度才不會變慢。 */
  function returnM(K) { return K.BAR_ACCEL > 0 ? K.BAR_RETURN_M * K.BAR_ACCEL / 16 : K.BAR_RETURN_M; }
  function layerBeats(k, K) { return (K || T).RISSET_M * Math.pow(2, k); }
  /**
   * 第 k 層第 n 拍的相位 log2(1 + n ÷ (M·2^k))；不給 n 就回傳這一層整個循環的相位陣列。
   * （速度 f(p) = f0·2^(k+p)，積分後拍數 = M·2^k·(2^p − 1)：每層每循環整數拍，p = 1 時和下一層 p = 0 接上）
   */
  /** 一層走完一圈的 f（0～1）拍數時，相位在哪；beatFrac 是反過來。平常速度照 2^p，BAR_RETURN 照 1 + p（頭尾一樣是 1 倍與 2 倍）。 */
  function beatPh(f, K) { return (K || T).BAR_RETURN ? Math.sqrt(1 + 3 * f) - 1 : log2(1 + f); }
  function beatFrac(p, K) { return (K || T).BAR_RETURN ? (p + p * p / 2) / 1.5 : Math.pow(2, p) - 1; }
  function beatPhases(k, n, K) {
    const Mk = layerBeats(k, K);
    if (n != null) return beatPh(n / Mk, K);
    const out = [];
    for (let i = 0; i < Mk; i++) out.push(beatPh(i / Mk, K));
    return out;
  }
  /** 目前的 Risset 層數：平常 RISSET_LAYERS（4），追殺 HUNT_LAYERS（5）。 */
  function layerCount(hunted, K) { K = K || T; return hunted ? (K.HUNT_LAYERS || K.RISSET_LAYERS + 1) : K.RISSET_LAYERS; }
  /**
   * 第 k 層在相位 p 的音量：bell((k + p) ÷ 層數)，σ 按層距等比例（BELL_SIGMA × RISSET_LAYERS ÷ 層數），
   * 所以 4 層與 5 層的「層距 ÷ σ」一樣：各層音量和幾乎恆定（起伏 < 1%）、追殺開始時總音量不跳，
   * 而且 p → 1 的第 k 層等於 p → 0 的第 k + 1 層（交接連續，Risset 錯覺在追殺時也成立）。
   * 超出層數的層（平常的 k = 4）回 0。
   */
  function layerGain(k, p, hunted, K) {
    K = K || T;
    const L = layerCount(hunted, K);
    if (k >= L || k < 0) return 0;
    const sigma = K.BELL_SIGMA * K.RISSET_LAYERS / L;
    const d = ((k + p) / L - 0.5) / sigma;
    return Math.exp(-d * d);
  }
  /** 警戒時的盲區：低音第一拍之後，每兩拍正中央 BLIND_LEN 秒。回傳 {blind, k, from, to}（from/to 是目前或下一段）。 */
  function alertBlindAt(t, anchor, period, K) {
    K = K || T; period = period || K.BASS_PERIOD;
    const half = blindLen(K) / 2;
    let k = Math.max(0, Math.floor((t - anchor) / period));
    let mid = anchor + (k + 0.5) * period;
    if (t > mid + half) { k++; mid += period; }
    const blind = t >= anchor && Math.abs(t - mid) <= half + 1e-12;
    return { blind, k, from: mid - half, to: mid + half };
  }
  /**
   * 危險度：跟「實際速度」（目前循環長度 cycle.T）走，不跟相位 p 走——跟 p 走會每個循環掉回去一次，等於用眼睛指出交接點。
   * danger = (CYCLE_FAR − T) ÷ (CYCLE_FAR − CYCLE_HUNT)，夾在 0～1：附近沒人 12 秒一圈 = 0，追殺 3 秒一圈 = 1。
   */
  function dangerOf(game) {
    const K = (game && game.T) || T;
    const c = (game && game.cycle) || {};
    const len = Number.isFinite(c.T) ? c.T : K.CYCLE;
    const span = K.CYCLE_FAR - K.CYCLE_HUNT;
    return span > 0 ? Math.max(0, Math.min(1, (K.CYCLE_FAR - len) / span)) : 0;
  }
  /**
   * 火光亮度（11/10 甲版改讀 game）：FIRE_BASE + FIRE_P_GAIN × danger，夾在 0～1。
   * 只有舊模式（COVER_MODE = false）在盲區內壓暗到 FIRE_BLIND；殘響掩護版不壓暗。
   */
  function fireBrightness(game) {
    const K = (game && game.T) || T;
    const blind = !!(game && game.cycle && game.cycle.blind);
    const v = (!K.COVER_MODE && blind) ? K.FIRE_BLIND : (K.FIRE_BASE + K.FIRE_P_GAIN * dangerOf(game));
    return Math.max(0, Math.min(1, v));
  }
  /**
   * [a, b) 內的盲區時段：[{from, to, kind}]。
   * kind = 'blind'（一般：循環開頭 BLIND_LEN 秒）或 'alert'（警戒：兩個低音拍正中央 BLIND_LEN 秒）。
   * 一般盲區用 cycle.anchor 外推，並遵守 nextFake：下一次交接是假驟降時，該次沒有盲區。
   */
  const WIN_CAP = 4096;   // 12/19 blindWindows 一次最多算幾個窗（正常呼叫只看幾秒到 40 秒，用不到；防壞輸入卡死）
  function blindWindows(a, b, game) {
    if (!(b > a) || !game) return [];
    const K = game.T || T;
    const BL = blindLen(K);
    const out = [];

    const hunted = !!game.hunted;
    const alert = !!(game.panic && game.panic.active) && !hunted;

    if (alert) {
      const bass = game.bass || {};
      // 12/19 blindwindows-loop：period ≤ 0、NaN、Infinity 一律當沒給（用 BASS_PERIOD）；迴圈最多 WIN_CAP 圈，b = Infinity 或 period 極小也不會卡死整頁
      const period = bass.period > 0 && Number.isFinite(bass.period) ? bass.period : K.BASS_PERIOD;
      const anchor = Number.isFinite(bass.anchor) ? bass.anchor : 0;
      const half = BL / 2;
      let k = Math.max(0, Math.floor((a - anchor - half) / period));
      for (let guard = 0; guard < WIN_CAP; guard++) {
        const mid = anchor + (k + 0.5) * period;
        const from = mid - half;
        const to = mid + half;
        if (from >= b) break;
        if (to > a) {
          out.push({ from, to, kind: 'alert' });
        }
        k++;
      }
      out.sort((x, y) => x.from - y.from);
      return out;
    }

    const c = game.cycle || {};
    const an = c.anchor || { t: game.time || 0, p: c.p || 0, T: c.T || K.CYCLE, index: c.index || 0, start: c.start };
    const aIdx = an.index != null ? an.index : (c.index || 0);
    const u0 = aIdx + (an.p || 0);
    const ua = u0 + (a - an.t) / an.T;
    const ub = u0 + (b - an.t) / an.T;

    const fakeCyc = (cyc) => (cyc === aIdx && !!c.fake) || (cyc === aIdx + 1 && !!c.nextFake);
    const startOf = (cyc) => (cyc === aIdx && Number.isFinite(an.start)) ? an.start : an.t + (cyc - u0) * an.T;

    const minCyc = Math.floor(ua) - 1;
    // 12/19 blindwindows-loop：循環長度 0 或 b = Infinity 時 ua／ub 不是有限值，迴圈會跑不完；回空陣列，範圍最多 WIN_CAP 圈
    if (!Number.isFinite(minCyc) || !Number.isFinite(ub)) return out;
    const maxCyc = Math.min(Math.ceil(ub) + 1, minCyc + WIN_CAP);

    for (let cyc = minCyc; cyc <= maxCyc; cyc++) {
      if (fakeCyc(cyc)) continue;
      const from = startOf(cyc);
      const to = from + BL;
      if (to <= a || from >= b) continue;
      out.push({ from, to, kind: 'blind' });
    }
    out.sort((x, y) => x.from - y.from);
    return out;
  }
  /**
   * [a, b) 內的 Risset 拍點（依 game.cycle.anchor 外推），照時間排序。
   * 每個 {t（音訊時間）, k（層）, n, cycle（第幾個循環）, p（相位）, x（音色位置 (k+p)/LAYERS）, gain}。
   * 預設略過音量 < BEAT_MIN_GAIN 的拍，以及落在盲區的拍（一般：循環開頭 BLIND_LEN 秒；警戒：低音拍正中央）。
   * 盲區用「時間落在哪一段 [開始, 開始 + BLIND_LEN)」判：本輪的開始取 anchor.start（和 updateClock 同一個基準；修 R2），
   * 其他輪用外推的 p = 0 時刻。T 在循環內變過時，上一輪尾端外推出來、卻已經落進本輪盲區的拍，也照盲區略過。
   * opts：{includeBlind, includeQuiet, minGain, includeFakeTail}。
   *   includeFakeTail：標記為假驟降的循環，另外回傳交接處的金屬尾音 2 拍
   *   {t（交接時刻）, k: 3 與 4, n, cycle, p, x, gain: FAKE_TAIL_GAIN, tail: true}（聲音層排尾音、錄音工具當期望拍）。
   * game 只需要 {T, cycle:{anchor, fake, nextFake}, bass, panic, hunted}。
   */
  function beatsBetween(a, b, game, opts) {
    opts = opts || {};
    const K = (game && game.T) || T, c = game.cycle;
    const ac = c.accel;   // 加速拉長（BAR_ACCEL）：拍點照它自己的週期，掩護窗仍照最響一擊
    const an = ac || c.anchor || { t: game.time || 0, p: c.p || 0, T: c.T || K.CYCLE, index: c.index || 0, start: c.start };
    const u0 = (an.index != null ? an.index : (c.index || 0)) + an.p;
    const ua = u0 + (a - an.t) / an.T, ub = u0 + (b - an.t) / an.T;
    const hunted = !!game.hunted;
    const alert = !!(game.panic && game.panic.active) && !hunted;
    const nL = layerCount(hunted, K);
    const BL = blindLen(K);
    const aIdx = an.index != null ? an.index : (c.index || 0);
    const fakeCyc = (cyc) => (cyc === aIdx && !!c.fake) || (cyc === aIdx + 1 && !!c.nextFake);
    /** 第 cyc 輪 p = 0 的音訊時間：本輪用 anchor.start，其他輪外推。 */
    const startOf = (cyc) => (cyc === aIdx && Number.isFinite(an.start)) ? an.start : an.t + (cyc - u0) * an.T;
    const curStart = startOf(aIdx);
    /** 時間 t（屬於第 cyc 輪的拍）是否落在一般盲區（含假驟降例外）。 */
    const wins = ac && !alert && !opts.includeBlind ? blindWindows(a - BL, b, game) : [];
    const inBlindAt = (t, cyc) => {
      if (ac) return wins.some((w) => t >= w.from - 1e-9 && t < w.to);
      if (t >= curStart - 1e-9 && t - curStart < BL) return !fakeCyc(aIdx);          // 本輪的真盲區（updateClock 同一個算法）
      if (cyc !== aIdx && t - startOf(cyc) < BL) return !fakeCyc(cyc);              // 其他輪：外推的開頭
      return false;
    };
    const minGain = opts.minGain != null ? opts.minGain : (opts.includeQuiet ? 0 : K.BEAT_MIN_GAIN);
    const out = [];
    if (!(ub > ua)) return out;
    for (let cyc = Math.floor(ua); cyc <= Math.floor(ub); cyc++) {
      const pa = Math.max(0, Math.min(1, ua - cyc)), pb = Math.max(0, Math.min(1, ub - cyc));
      if (pb <= pa) continue;
      const t0c = startOf(cyc);
      for (let k = 0; k < nL; k++) {
        const Mk = layerBeats(k, K);
        const nA = Math.max(0, Math.floor(Mk * beatFrac(pa, K)) - 1);
        const nB = Math.min(Mk - 1, Math.ceil(Mk * beatFrac(pb, K)) + 1);
        for (let n = nA; n <= nB; n++) {
          const ph = beatPh(n / Mk, K);
          const t = an.t + (cyc + ph - u0) * an.T;
          if (t < a || t >= b) continue;
          const gain = layerGain(k, ph, hunted, K);
          if (gain < minGain) continue;
          if (!opts.includeBlind) {
            if (alert) { if (game.bass && alertBlindAt(t, game.bass.anchor, game.bass.period, K).blind) continue; }
            else if (inBlindAt(t, cyc)) continue;   // 假驟降：交接照常，開頭的拍照響
          }
          out.push({ t, k, n, cycle: cyc, p: ph, x: (k + ph) / nL, gain });
        }
      }
      // 假驟降的金屬尾音：交接處 k = 3（上一輪最高層收尾）與 k = 4（新一輪的金屬餘韻）各一拍
      if (opts.includeFakeTail && !alert && fakeCyc(cyc) && t0c >= a && t0c < b) {
        const tails = [
          { t: t0c, k: K.RISSET_LAYERS - 1, n: layerBeats(K.RISSET_LAYERS - 1, K), cycle: cyc - 1, p: 1 },
          { t: t0c, k: K.RISSET_LAYERS, n: 0, cycle: cyc, p: 0 }
        ];
        for (const tl of tails) out.push(Object.assign(tl, { x: (tl.k + tl.p) / (K.RISSET_LAYERS + 1), gain: K.FAKE_TAIL_GAIN, tail: true }));
      }
    }
    out.sort((x, y) => x.t - y.t || x.k - y.k);
    return out;
  }
  /**
   * 本局校準偏差換成秒（11/24 開場跟拍校準）：game.inputOffsetMs ÷ 1000，夾在 ±0.15 秒；沒設、不是有限數字就是 0。
   * 判定按鍵時間＝actAt − inputOffsetSec(game)。畫面若自己判定（例如敲暗號），也用這個扣，和規則一致。
   */
  function inputOffsetSec(game) {
    const v = game && game.inputOffsetMs;
    if (typeof v !== 'number' || !Number.isFinite(v) || v === 0) return 0;
    return Math.max(-150, Math.min(150, v)) / 1000;
  }
  /**
   * 12/28 穩鼓：[a, b) 內的拍 {t, n, strong, gain: 1, k: 0, steady: true}。純粹照時間排，不讀 cycle（一圈多長、哪一段都不影響）。
   * strong＝和低鼓同時落下的那一拍；小節制（BAR_MODE）時間隔改 BAR_BEAT，strong＝最響一擊那一拍。聲音、畫面、判定都從這裡拿，換成外部鼓檔時也只要對這個時鐘。
   */
  function steadyBeats(a, b, game) {
    const K = (game && game.T) || T, div = Math.max(1, Math.round(K.STEADY_DIV) || 1), bar = !!(K.BAR_MODE && game && game.cycle && game.cycle.bar), per = bar ? K.BAR_BEAT : K.BASS_PERIOD / div;
    const an = game && game.cycle && Number.isFinite(game.cycle.t0) ? game.cycle.t0 : 0, out = [];
    if (!(b > a) || !(per > 0) || !Number.isFinite(a) || !Number.isFinite(b)) return out;
    for (let n = Math.ceil((a - an) / per - 1e-9), i = 0; i < WIN_CAP; n++, i++) {
      const t = an + n * per;
      if (t >= b) break;
      out.push({ t, n, k: 0, gain: 1, steady: true, strong: bar ? barInfo(t, game).beat === 1 : ((n % div) + div) % div === 0 });
    }
    return out;
  }
  /**
   * 1/1 小節制：時間 t 在一圈裡的哪裡。沒開 BAR_MODE 回 null。畫面要傳「玩家聽到的時間」（扣掉輸出延遲），剛換圈時會正確落在上一圈的最後一拍。
   * {beat 現在第幾拍（1 起算）, len 這一圈幾拍, hit 最響一擊在第幾拍（固定 1）, left 還有幾拍到下一次最響一擊, frac 這一拍走了多少 0～1,
   *  start 這一圈開始、next 下一次最響一擊（音訊秒）, period 一拍幾秒}。下一圈之後的長度還沒決定，先當和這一圈一樣。
   */
  function barInfo(t, game) {
    const K = (game && game.T) || T, c = game && game.cycle, B = c && c.bar;
    if (!K.BAR_MODE || !B || !Number.isFinite(t)) return null;
    const u = (t - c.t0) / K.BAR_BEAT, n = Math.floor(u + 1e-6);
    let from = B.from, len = B.len;
    if (n < from && B.prev) { from = B.prev.from; len = B.prev.len; }
    from += Math.floor((n - from) / len) * len;
    return { beat: n - from + 1, len, hit: 1, left: from + len - n, frac: Math.max(0, Math.min(1, u - n)),
      start: c.t0 + from * K.BAR_BEAT, next: c.t0 + (from + len) * K.BAR_BEAT, period: K.BAR_BEAT };
  }
  /** 蓋得住腳步的拍：STEADY_MODE 開著時只有穩鼓，否則是音量 ≥ MASK_GAIN 的所有拍（照舊）。 */
  function maskBeats(a, b, game) {
    const K = (game && game.T) || T;
    return K.STEADY_MODE ? steadyBeats(a, b, game) : beatsBetween(a, b, game, { minGain: K.MASK_GAIN });
  }
  /** 時間 t 的腳步是否被鼓聲蓋過：±STEP_WIN 秒內有音量 ≥ MASK_GAIN 的拍點。 */
  function stepMasked(t, game, win) {
    const K = (game && game.T) || T;
    const w = win == null ? K.STEP_WIN : win;   // 蹲走時傳 CROUCH_STEP_WIN
    return maskBeats(t - w - 1e-9, t + w + 1e-9, game).length > 0;
  }
  /**
   * 腳步跟著鼓走（審議 A 席：腳步掩護方向要對）。上一步在 lastT，下一步落在哪：
   * 回傳 {t, beatT}：lastT + STEP_GAP × STEP_GAP_MIN 之後第一個可聽拍（音量 ≥ MASK_GAIN、不在盲區）；
   * 到 lastT + STEP_GAP × STEP_GAP_MAX（再多 STEP_WIN 的餘裕）都沒有拍，就在 MAX 那時落一步（beatT = null，這一步會出聲）。
   */
  function nextStepAt(lastT, game) {
    const K = (game && game.T) || T;
    const lo = lastT + K.STEP_GAP * K.STEP_GAP_MIN, hi = lastT + K.STEP_GAP * K.STEP_GAP_MAX;
    const bs = maskBeats(lo, hi + K.STEP_WIN, game);
    return bs.length ? { t: bs[0].t, beatT: bs[0].t } : { t: hi, beatT: null };
  }
  /** 時間 t 附近（±STEP_WIN）最近的可聽拍時間，沒有 = null（起步那一步的 beatT）。 */
  function nearestMaskBeat(t, game, win) {
    const K = (game && game.T) || T;
    const w = win == null ? K.STEP_WIN : win;
    const bs = maskBeats(t - w - 1e-9, t + w + 1e-9, game);
    if (!bs.length) return null;
    let best = bs[0];
    for (const b of bs) if (Math.abs(b.t - t) < Math.abs(best.t - t)) best = b;
    return best.t;
  }
  /** 只留最響那一層的鼓點（增益 ≥ 這段最大值的 frac；同一時間附近兩層一起響只算一下，兩拍至少隔 0.2 秒）。準星的圈和下面 stepOffOf 用同一份。 */
  function loudestBeats(bs, frac) {
    let gm = 0; for (const b of bs) gm = Math.max(gm, b.gain || 0);
    if (!(gm > 0)) return bs;
    const out = []; let last = -Infinity;
    for (const b of bs) if ((b.gain || 0) >= gm * (frac == null ? 0.8 : frac) && b.t - last > 0.2) { out.push(b); last = b.t; }
    return out;
  }
  /** 1/1 踩歪了多少：t − 最近的響拍（秒，正＝晚、負＝早）；STEP_OFF_MAX 秒內沒有響拍＝null。只給畫面寫「太早／太晚」，不影響判定。 */
  const STEP_OFF_MAX = 0.35;
  function stepOffOf(t, game) {
    const K = (game && game.T) || T, w = STEP_OFF_MAX + 0.25;
    let off = null;
    for (const b of loudestBeats(maskBeats(t - w, t + w, game))) if (off == null || Math.abs(t - b.t) < Math.abs(off)) off = t - b.t;
    return off != null && Math.abs(off) <= STEP_OFF_MAX ? off : null;
  }
  /**
   * 視覺輔助強度（畫面的輔助與聲音的木魚預告都讀它）：'on' = 1，'off' = 0，數字照用；'auto' 依區：
   *   舊盲區版：區 0、1 = 1，區 2 = 0.5，其後 0。
   *   殘響掩護版（設計席 7.9：教完的下一區才開始拿掉；最響的一擊在區 2 才教）：區 0～2 = 1，區 3 = 0.5，區 4 = 0。
   * K 不給時用預設常數（COVER_MODE = true）。
   */
  function visualAidFor(zone, mode, K) {
    K = K || T;
    if (mode === 'on') return 1;
    if (mode === 'off') return 0;
    if (typeof mode === 'number' && Number.isFinite(mode)) return Math.max(0, Math.min(1, mode));
    if (K.COVER_MODE) return zone <= 2 ? 1 : zone === 3 ? 0.5 : 0;
    return zone <= 1 ? 1 : zone === 2 ? 0.5 : 0;
  }

  function forward(yaw) { return { x: -Math.sin(yaw), z: -Math.cos(yaw) }; }
  /**
   * 12/1 背刺做法甲：點 (px, pz) 在不在衛兵 q 背後的扇形角度內（不看距離、不看時機）。
   * TAKEDOWN_ANG 是 π/2 時照舊用「面向向量點積 < 0」判，和原本的 behind 逐位元相同。
   */
  /** 12/2 背後聽得比較近：玩家在衛兵背後扇形（BACK_EAR_ANG）裡時的察覺倍數；BACK_EAR_CROUCH 開時只有蹲著才算，其餘一律 1。 */
  function backEarMul(q, px, pz, crouching, K) {
    K = K || T;
    const m = K.BACK_EAR_MUL;
    if (m == null || m === 1) return 1;
    if (K.BACK_EAR_CROUCH && !crouching) return 1;
    return inBackArc(q, px, pz, K, K.BACK_EAR_ANG) ? m : 1;
  }
  function inBackArc(q, px, pz, K, ang) {
    K = K || T;
    const f = forward(q.yaw || 0), rx = px - q.x, rz = pz - q.z, dot = f.x * rx + f.z * rz;
    const a = ang != null ? ang : K.TAKEDOWN_ANG;
    if (Math.abs(a - Math.PI / 2) < 1e-12) return dot < 0;
    return -dot > Math.hypot(rx, rz) * Math.cos(a);
  }
  /** 12/1 背刺：玩家方向和衛兵正後方的夾角（弧度，0＝正後方，π＝正前方）。 */
  function backAngle(q, px, pz) {
    const f = forward(q.yaw || 0), rx = px - q.x, rz = pz - q.z, d = Math.hypot(rx, rz);
    if (d < 1e-9) return 0;
    return Math.acos(Math.max(-1, Math.min(1, -(f.x * rx + f.z * rz) / d)));
  }
  /** 12/1 背刺做法乙：第 n 次（從 1 起算）放倒成功的定格秒數。 */
  function freezeFor(n, K) {
    const A = (K || T).TAKEDOWN_FREEZE;
    return A[Math.max(0, Math.min(A.length - 1, (n | 0) - 1))];
  }
  function yawTo(dx, dz) { return Math.atan2(-dx, -dz); }
  function angDiff(a, b) { return Math.abs(pmod(a - b + Math.PI, 2 * Math.PI) - Math.PI); }
  function inRect(x, z, r) { return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1; }
  function circleHitsRect(x, z, rad, r) {
    const cx = Math.max(r.x0, Math.min(x, r.x1)), cz = Math.max(r.z0, Math.min(z, r.z1));
    return (x - cx) * (x - cx) + (z - cz) * (z - cz) < rad * rad;
  }
  /** 預設亂數（固定種子，結果可重現）。 */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- 提示（每個機制第一次出現時一行；畫面層可以覆寫 HINTS 改按鍵說法） ----------
  // 文字裡的數字一律從常數生成（hintsFor(K)），改常數提示跟著變，不會「說一套做一套」（修 R3、審議 1.5 節第 2 項）。
  /** 秒數的寫法：整數照印，小數去掉尾零（0.6、2.4、1.5）。 */
  const num = (v) => (Number.isInteger(v) ? String(v) : String(+v.toFixed(2)));
  /** 速度倍率的說法（由常數生成）：2 →「快一倍」、0.5 →「慢一半」，其他照印倍數。 */
  /** 小整數的中文（「第三次」）；其他照印。 */
  const cnNum = (n) => ('〇一二三四五六七八九十'[n] || num(n));
  const speedText = (m) => (m === 2 ? '快一倍' : m === 0.5 ? '慢一半' : '變成平常的 ' + num(m) + ' 倍');
  function hintsFor(K) {
    K = K || T;
    const cover = !!K.COVER_MODE;   // 殘響掩護版：鼓聲不斷，時機改說「最響的那一擊」（文字照設計席 7.4）
    const moves = !!K.MOVES_MODE;   // 搭配動作（第 7 節）：dash 講兩種用法、breath 補一句、多一則 crouch
    const listen = moves ? '屏住時聽得到衛兵的腳步在哪。' : '';
    // 第 10 節短版：跑很吵，只有最響的一擊蓋得住；被追的時候就跑。（9.2 的「鼓慢、火暗、附近沒人可以跑」先拿掉：現在的關卡幾乎做不到）
    const beat = cover ? '最響的那一擊' : '節奏斷掉的瞬間';
    const runDash = '按住 Shift 可以跑，速度' + speedText(K.RUN_SPEED_MUL) + '，但很吵，' + num(K.RUN_R) + ' 公尺內的衛兵都聽得到，只有' + beat +
      (K.HUNT_NO_RUN ? '蓋得住；被追的時候跑不掉，只能踩低鼓小衝、躲進陰影。' : '蓋得住；被追的時候就跑。') + beat + (cover ? '落下時' : '') + '點一下 Shift，再近也能衝出一小段。';
    const H = {
      breath: (cover ? '最響那一擊快來的時候，衛兵最敏銳。來不及躲開時，按住空白鍵屏住呼吸，站著別動。'
        : '節奏越快，衛兵越敏銳。節奏快起來時按住空白鍵屏住呼吸，不要動。') + listen,
      blind: cover ? '所有的鼓同時落下的那一擊最響。那一擊和之後的一下子（約 ' + num(K.BLIND_LEN) + ' 秒），衛兵什麼都察覺不到——趁這時移動。'
        : '聽到節奏「斷掉、重來」的那一瞬間，衛兵什麼都察覺不到——趁這時移動。',
      trapdoor: '木馬前端有一道暗門，走到那裡就能爬下去。',
      belly: '站定，等鼓點，再踏出去。站定後的第一步踩在鼓點上才亮一格，亮滿 ' + num(K.BELLY_STEPS_NEED) + ' 格，同伴就替你開門。',   // HORSE_MODE 的木馬腹中（第 1.1 節：只算起步；規則角色暫擬，畫面角色可改）
      gasp: '憋太久，喘出聲了！屏息最多約 ' + num(K.BREATH_MAX) + ' 秒，' + (cover ? '那一擊落下就換氣。' : '節奏慢下來時記得換氣。'),
      dash: moves ? runDash
        : cover ? '最響的那一擊落下時按 Shift，可以快速衝出一小段。平常按沒有用。'
        : '節奏斷掉的瞬間按 Shift，可以快速衝出一小段。平常按沒有用。',
      panic: '有衛兵起疑了！別跟著急促的節奏亂按。聽最底下那聲很慢的低音，每響一下按一次 Q，對準 ' + num(K.CALM_NEED) + ' 次；' + num(K.CALM_TIMEOUT) + ' 秒內要完成。' +
        (moves ? '同一個人 ' + num(K.CALM_MEMORY) + ' 秒內騙不了第' + cnNum(K.CALM_MEMORY_N) + '次。' : ''),
      alerted: '衛兵高度警覺了！先別動、別出聲，再被聽見就會被追殺。',
      hunted: moves ? (K.HUNT_NO_RUN ? '被發現了！跑不贏他——踩著低鼓點空白鍵小衝，躲進陰影。' : '被發現了！按住 Shift 跑開，躲進陰影。')   // 第 17.4 節：分兩次出現，這是第一次被追殺（畫面角色定稿）
        : '被發現了！躲進陰影不動 ' + num(K.ESCAPE_STILL) + ' 秒，或連續 ' + num(K.HUNT_STEP_ESCAPE) + ' 步踩在鼓點上甩開他。',
      takedown: cover ? '最響的那一擊落下時，從衛兵背後靠近按 E，可以把他放倒。時機不對，他會起疑。'
        : '節奏斷掉的瞬間，從衛兵背後靠近按 E，可以把他放倒。時機不對，他會起疑。',
      // 12/08 白話化：殘響掩護版不再講「節奏慢／快」，改講最響的一擊（hold 的 GATE_LOW_P＝那一擊之後的前半圈）
      gate: K.GATE_MODE === 'hits'
        ? '城門的門閂只在最響的那一擊落下時推得動：那一下按 E，推 ' + num(K.GATE_HITS) + ' 次城門就開。其他時候按，門閂會響。兩擊之間看好衛兵，他走近就躲進影子或屏住呼吸。'
        : cover ? '最響的那一擊落下後，按住 E 推門閂；鼓聲變密就放手，不然門閂會響，被衛兵聽見。'
        : '城門的門閂要在節奏慢的時候按住 E 推；節奏一快就放手，否則門閂聲會被聽見。',
      lockedLatch: '還在被追，推不動門閂。先甩掉追兵。',
      lockedExit: '還在被追，先甩掉追兵才能往前走。',
      step: cover ? '踩著鼓點走，腳步聲會被鼓聲蓋過，衛兵聽不出來——但他看得見你。起步要踩在鼓點上，之後腳步會自己跟著鼓走；離拍起步、或鼓很稀疏時，身邊的衛兵聽得到。'
        : '起步踩在鼓點上，之後腳步會自己跟著鼓走、被蓋過；離拍起步、或鼓很稀疏時走，身邊的衛兵聽得到。',
      alertBlind: cover ? '衛兵起疑時，兩聲低音正中間會有一記較輕的重擊，那時可以移動。'
        : '衛兵起疑時，兩聲低音正中間有一小段安靜，那時可以移動。',
      fake: '有時鼓聲只是換手，並沒有斷：沒有那聲預告，就不要動。'
    };
    // 蹲走（只有開關開時才有這一則；關著時提示表和報告版一模一樣）
    // 第 13 節：查看（開關開著時取代安撫；字句待畫面角色照 7.4 格式定稿）
    // 第 17.4 節：第一次躲進陰影、追兵開始搜時的第二句（畫面角色定稿）
    if (moves) H.huntSearch = '他順著你進來的方向搜過來了：往旁邊躲開，他走近就按住空白鍵屏息。';
    if (moves) H.check = '他聽到了，正走過來查看：踩著鼓點退開，或躲進陰影；他走近時按住空白鍵屏息。';   // 畫面角色定稿
    if (moves) H.crouch = '按住 Alt 蹲著走，速度' + speedText(K.CROUCH_SPEED_MUL) + '；起步不必那麼準（鼓點前後 ' + num(K.CROUCH_STEP_WIN) +
      ' 秒內都算），離拍的腳步聲也只傳約 ' + num(K.CROUCH_R) + ' 公尺。蹲著時，水缸、貨堆這類矮東西擋得住衛兵的視線。要暗殺、推門閂得先站起來。';
    return H;
  }
  const HINTS = hintsFor(T);
  // ---------- 暗示階梯（設計文件 2026-11-07-hint-guidance.md 第 1、2.1 節）----------
  // 同一種失敗：第 1 次只有世界內暗示（聲音、畫面，畫面層與聲音層負責）；第 2 次發 level 2（text）；
  // 第 3 次起發 level 3（text＋keys）；成功一次退回第 1 階。text 照設計文件 2.1 節「提示文字」欄；keys 裡的數字從常數生成。
  function hintLadderFor(K) {
    K = K || T;
    const cover = !!K.COVER_MODE;
    const L = {
      breath: { name: '屏息', text: cover ? '「來不及躲開時，按住空白鍵屏住呼吸，站著別動。」' : '「節奏最快時，按住空白鍵屏住呼吸，別動。」',
        keys: '按住 空白鍵 屏息，放開就換氣；最多撐約 ' + num(K.BREATH_MAX) + ' 秒，' + (cover ? '最響那一擊落下就放開。' : '節奏慢下來就放開。') },
      blind: cover
        ? { name: '最響的一擊', text: '「最響的那一擊落下，就是你移動的時候。」',
          keys: '所有鼓同時落下的那一擊和之後的一下子，約 ' + num(K.BLIND_LEN) + ' 秒；這時按 W A S D 走，按 Shift 可以多衝一段。' }
        : { name: '驟降（盲區）', text: '「鼓聲一斷，就是你移動的時候。」',
          keys: '鼓聲斷掉的那 ' + num(K.BLIND_LEN) + ' 秒才按 W A S D 走；那一瞬間按 Shift 可以多衝一段。' },
      radius: cover
        ? { name: '衛兵感知範圍', text: '「火光照到的範圍，就是他察覺得到的範圍。」',
          keys: '在火光圈裡要踩著鼓點走，別走到他面前；被盯上就停下，或按住 空白鍵。' }
        : { name: '衛兵感知範圍', text: '「火光照到的範圍，就是他聽得到的範圍。」',
          keys: '火光圈外才按 W A S D 移動；被照到時停下，或按住 空白鍵。' },
      step: { name: '腳步合拍', text: '「踩著鼓點走，腳步聲會被蓋過。」',
        keys: '起步踩在鼓點上，然後按住 W A S D 不放、跟著鼓走，腳步會自己落在鼓點上；離拍起步或鼓很稀疏時才會出聲。' },
      calm: { name: '警戒與安撫', text: '「別跟著亂掉的鼓聲快。聽最低的那個聲音，跟著它按 Q。」',
        keys: '最低的那聲約 ' + num(K.BASS_PERIOD) + ' 秒響一次，每響一聲按一下 Q，對準 ' + num(K.CALM_NEED) + ' 次（' + num(K.CALM_TIMEOUT) + ' 秒內，漏一拍沒關係）；不要連按。' },
      takedown: cover
        ? { name: '衝刺與暗殺', text: '「最響的那一擊落下時，從背後靠近按 E。」',
          keys: '用 W A S D 繞到他背後 ' + num(K.TAKEDOWN_R) + ' 公尺內，那一擊落下就按 E。' }
        : { name: '衝刺與暗殺', text: '「鼓聲斷掉時，從背後靠近按 E。」',
          keys: '用 W A S D 繞到他背後 ' + num(K.TAKEDOWN_R) + ' 公尺內，鼓聲一斷就按 E。' },
      fake: { name: '假驟降', text: '「有時鼓聲只是換手，沒有那聲預告，就不要動。」',
        keys: '沒聽到那聲預告的輕響，就不要按 W A S D；等下一次真的斷掉再走。' },
      listen: { name: '3D 聽聲辨位', text: '「戴上耳機，聽聲音從哪邊來。」',
        keys: '移動滑鼠（或拖曳畫面）轉身，把腳步聲轉到正前方。' },
      latch: K.GATE_MODE === 'hits'
        ? { name: '城門門閂', text: '「最響的那一擊落下時，按一下 E 推門閂。」',
          keys: '站在門閂旁，所有鼓同時落下的那一擊和之後約 ' + num(K.BLIND_LEN) + ' 秒內按一下 E；推 ' + num(K.GATE_HITS) + ' 次城門就開。被追的時候推不動。' }
        : cover ? { name: '城門門閂', text: '「最響的那一擊落下後才推，鼓聲變密就放手。」',
          keys: '站在門閂旁，最響的那一擊落下後按住 E 推；鼓聲變密就放開 E，等下一擊再按住。' }
        : { name: '城門門閂', text: '「節奏慢的時候才推，快的時候放手。」',
          keys: '站在門閂旁按住 E 推；節奏一快就放開 E，等慢下來再按住。' }
    };
    // 第 13 節：開關開著時，教學那格「警戒與安撫」改教「查看」（字句待畫面角色定稿）
    if (K.MOVES_MODE) {
      delete L.calm;
      L.check = { name: '查看', text: '「他聽到了，正走過來。退開，或躲進陰影。」',   // 畫面角色定稿
        keys: '踩著鼓點按 W A S D 退開，或走進陰影；他走近時按住 空白鍵 屏住呼吸，走遠了再放開。他聽完就會走回原路。' };
    }
    return L;
  }
  const HINT_LADDER = hintLadderFor(T);
  /** 暗示階梯第 level 階的文字：1 = 沒有文字（null），2 = 提示文字，3 = 提示文字＋按鍵說明。ladder 不給就用預設常數的。 */
  function ladderText(key, level, ladder) {
    const L = (ladder || HINT_LADDER)[key];
    if (!L || level < 2) return null;
    const t = L.text.replace(/^「|」$/g, '');
    return level >= 3 ? t + '　' + L.keys : t;
  }

  // 失敗原因（g.failReason 是一句完整的話，畫面層直接顯示；g.failCode 是代號）
  function causesFor(K) {
    K = K || T;
    const C = {
    move_high: K.COVER_MODE ? '節奏最快時，你的腳步沒踩在鼓點上，衛兵聽見了' : '節奏最快時你動了，衛兵聽見了',
    loud: '你發出的聲音太大，衛兵聽見了',
    run: '你在鼓聲蓋不住的時候跑，衛兵聽見了',   // 搭配動作 A1（MOVES_MODE）
    calm_fast: '安撫時按得太急',
    calm_off: '安撫時沒對準那聲慢慢的低音',
    calm_slow: '安撫得太慢，衛兵喊了人',
    seen: '衛兵發現了你',
    bump: '你撞上了衛兵',          // 12/22 貼身例外
    face: '你走到了衛兵面前'
    };
    // 第 13 節：開關開著時沒有安撫；查看中聽到你的腳步或呼吸也會直接追殺
    if (K.MOVES_MODE) {
      delete C.calm_fast; delete C.calm_off; delete C.calm_slow;
      C.step = '衛兵過來查看時，聽見你沒踩在鼓點上的腳步';
      C.breath = '衛兵過來查看時，聽見你的呼吸';
    }
    return C;
  }
  const CAUSES = causesFor(T);
  /**
   * 12/08 重來時聲音演一次（使用者 12/07 選最小版：只演被聽到、被看到兩種）：失敗原因代號 → 'heard'（被聽到）／'seen'（被看到）／null（不演）。
   * 規則在 fail() 時寫進 g.failKind，聲音重來時讀它。
   */
  function failKindOf(cause) {
    if (cause === 'seen' || cause === 'radius' || cause === 'bump' || cause === 'face') return 'seen';
    if (['step', 'move_high', 'breath', 'gasp', 'latch', 'loud', 'run', 'noise', 'fake'].includes(cause)) return 'heard';
    return null;   // takedown（出手太早，兩者都有）、calm_*（報告版安撫）不演
  }
  /**
   * 11/28 期末企劃第 4 節「被抓後只講一件事」：失敗原因代號 → 一句話（說書人第三人稱、不用破折號、一句不加句號；docs/game-text.md 第 0 節）。
   * 代號是這一次被盯上的那串事件裡最早的一個（g.failCause），畫面只顯示 g.failLine。move_high 依 COVER_MODE（殘響掩護版，預設開）分兩種說法。
   */
  function failLinesFor(K) {
    K = K || T;
    return {
      seen: '奧德修斯走進了衛兵的視線',
      radius: '奧德修斯在火光照得到的地方移動，被衛兵察覺了',
      step: '奧德修斯的腳步沒落在鼓點上，被衛兵聽見了',
      move_high: K.COVER_MODE ? '鼓聲最急的時候，奧德修斯的腳步沒落在鼓點上' : '鼓聲最急的時候，奧德修斯動了',
      breath: '衛兵靠近時，奧德修斯沒有屏住呼吸',
      gasp: '奧德修斯憋氣撐到極限，喘出了聲',
      latch: K.GATE_MODE === 'hits' ? '最響的一擊還沒落下，奧德修斯就推響了門閂' : '鼓聲還急的時候，奧德修斯推響了門閂',
      loud: '一聲響動蓋過了鼓聲，被衛兵聽見了',
      run: '奧德修斯在鼓聲蓋不住的時候奔跑',
      takedown: '奧德修斯沒等最響的一擊就出手，衛兵察覺了',
      fake: '鼓聲只是換手，奧德修斯卻以為可以走了',
      calm_fast: '安撫衛兵時，奧德修斯按得太急',
      calm_off: '安撫衛兵時，奧德修斯沒對準那聲慢慢的低音',
      calm_slow: '奧德修斯安撫得太慢，衛兵喊了人',
      noise: '弓弦聲沒被鼓聲蓋住',
      bump: '奧德修斯撞上了衛兵',
      face: '奧德修斯走到了衛兵面前，被一眼認出'
    };
  }
  const FAIL_LINES = failLinesFor(T);
  /** 失敗原因代號 → 一句話（沒有對應就退回 seen 那句）。 */
  function failLineFor(cause, K) { const L = K ? failLinesFor(K) : FAIL_LINES; return L[cause] || L.seen; }
  /**
   * 11/28 期末企劃第 4 節「連續被抓就把提示叫回來」：這一區的畫面提示等級（0～1，同 visualAid）。
   * baseAid＝這一區原本的等級（visualAidFor）；streak＝在這一區連續被抓幾次；mode 不是 'auto'（畫面層強制開關或給數字）時不動。
   * 同一區連續被抓 HINT_RECALL_FAILS 次起回到完整（1）。
   */
  function hintLevelFor(baseAid, streak, mode, K) {
    K = K || T;
    if (mode != null && mode !== 'auto') return baseAid;
    return (streak | 0) >= K.HINT_RECALL_FAILS ? 1 : baseAid;
  }
  /**
   * 11/28 期末企劃第 4 節做法乙（使用者選定）：失敗畫面第二行「下次怎麼做」，和第一行原因（g.failCause）講同一件事。
   * 每個原因代號兩種寫法：text＝第 2 次（一句做法，不寫按鍵）；keys＝第 3 次起（按鍵放最前面、只寫動作；docs/game-text.md 第 0 節操作提示）。
   * 寫法：提示的語氣（第二人稱或不用人稱）、不用破折號、一句不加句號。數字從常數生成。
   */
  function failHowFor(K) {
    K = K || T;
    const cover = !!K.COVER_MODE;
    const hit = cover ? '最響的那一擊' : '鼓聲斷掉的那一下';
    // 12/23 左右腳（FEET_MODE）：W A S D 只管方向、按住不會走，第 3 階改寫腳鍵。這裡寫預設的 F J，換了按鍵由畫面代換
    const feet = !!K.FEET_MODE, go = feet ? 'F J 踩步' : 'W A S D ';
    return {
      seen: { text: '別停在衛兵面前，從陰影或他背後繞過去', keys: go + '繞到衛兵背後或走進陰影，別停在他面前' },
      radius: { text: '火光照得到的地方要踩著鼓點走，被照到就停下', keys: (feet ? 'F J ' : 'W A S D ') + '在火光圈裡踩著鼓點走，被照到就停下' },
      step: { text: '先站定，等鼓點落下再起步', keys: feet ? 'F J 輪流踩，每一下都落在鼓點上' : 'W A S D 在鼓點落下時起步，之後按住不放' },
      move_high: cover ? { text: '鼓聲最急的時候先停下，等最響的那一擊再走', keys: feet ? 'F J 鼓聲最急時先別踩，最響的那一擊落下再踩' : 'W A S D 鼓聲最急時放開，最響的那一擊落下再按' }
        : { text: '鼓聲最急的時候站著別動，等鼓聲斷掉再走', keys: feet ? 'F J 鼓聲最急時先別踩，鼓聲斷掉再踩' : 'W A S D 鼓聲最急時放開，鼓聲斷掉再按' },
      breath: { text: '衛兵靠近時屏住呼吸，站著別動', keys: '空白鍵 衛兵靠近時按住屏息，他走遠再放開' },
      gasp: cover ? { text: '憋氣有上限，' + hit + '落下就換氣', keys: '空白鍵 ' + hit + '落下就放開換氣，憋不住之前先換氣' }
        : { text: '憋氣有上限，鼓聲慢下來就換氣', keys: '空白鍵 鼓聲慢下來就放開換氣，憋不住之前先換氣' },
      latch: K.GATE_MODE === 'hits' ? { text: '等最響的那一擊落下，再推門閂', keys: 'E 在最響的那一擊落下時按一下，其他時候別碰' }
        : cover ? { text: '最響的那一擊落下後才推門閂，鼓聲變密就放手', keys: 'E 最響的那一擊落下後按住，鼓聲變密就放開' }
        : { text: '鼓聲慢的時候才推門閂，快起來就放手', keys: 'E 鼓聲慢時按住推門閂，一快就放開' },
      loud: { text: '大的聲響要等' + hit + '才蓋得住', keys: (feet ? 'F＋J' : 'Shift') + '、E 這類大動作，等' + hit + '落下再按' },
      run: { text: K.HUNT_NO_RUN ? '平常用走的，' + hit + '時才跑；被追時跑不了' : '平常用走的，' + hit + '或被追的時候才跑', keys: 'Shift 只在' + hit + '落下時點一下，平常放開' },
      takedown: { text: '等' + hit + '落下，再從背後出手', keys: 'E 在' + hit + '落下時按，人要貼到他背後' },
      fake: { text: '沒聽到那聲預告的輕響，就不要動', keys: feet ? 'F J 先別踩，聽到預告的輕響、鼓聲真的斷掉再踩' : 'W A S D 先放開，聽到預告的輕響、鼓聲真的斷掉再按' },
      calm_fast: { text: '跟著最低的那聲慢慢按，不要連按', keys: 'Q 最低的那聲每響一下按一次，不要連按' },
      calm_off: { text: '等最低的那聲響起再按', keys: 'Q 最低的那聲響起的那一下才按' },
      calm_slow: { text: '最低的那聲一響就按，別等', keys: 'Q 每響一聲按一下，在他喊人之前，對準' + (['零', '一', '兩', '三', '四', '五', '六'][K.CALM_NEED] || num(K.CALM_NEED)) + '次' },
      noise: { text: '等' + hit + '再拉弓弦', keys: 'V 在' + hit + '落下時才彈弓弦' },
      bump: { text: '和衛兵隔開一步，大衝也穿不過他', keys: go + '繞開衛兵至少一步，衝刺前先看他站在哪' },
      face: { text: '別從正面走近衛兵，兩步以內他一眼就認得出來', keys: go + '從衛兵背後或陰影繞過去，別走到他面前' }
    };
  }
  /** 第二行那一句：level 1（或以下）＝沒有（null）；2＝text；3 起＝keys。沒有對應的原因退回 seen。 */
  function failHowLineFor(cause, level, K) {
    if (!(level >= 2)) return null;
    const H = failHowFor(K), o = H[cause] || H.seen;
    return level >= 3 ? o.keys : o.text;
  }
  /** 第二行用第幾階：同一種失誤在這一區被抓第 n 次 → n 小於 FAIL_HOW_FAILS 為 1，等於為 2，再多為 3。 */
  function failHowLevelFor(n, K) {
    K = K || T;
    return n >= K.FAIL_HOW_FAILS + 1 ? 3 : n >= K.FAIL_HOW_FAILS ? 2 : 1;
  }
  /** 原因代號 → 暗示階梯的哪一格（那一格成功一次，這個原因的次數就歸零，第二行收掉；照現有暗示階梯）。沒有對應格的原因只在換區時歸零。 */
  const FAIL_HOW_LADDER = { seen: 'radius', radius: 'radius', step: 'step', move_high: 'blind', breath: 'breath', gasp: 'breath',
    latch: 'latch', takedown: 'takedown', fake: 'fake', calm_fast: 'calm', calm_off: 'calm', calm_slow: 'calm' };
  // 11/17 起區名從關卡資料讀（每一區的 name）；區數由資料決定。沒載資料時是空陣列
  const ZONE_NAMES = Object.freeze(LEVEL_DATA && Array.isArray(LEVEL_DATA.zones) ? LEVEL_DATA.zones.map((z) => z.name) : []);
  /** 這一區是不是城門區（出口是 gate）。 */
  function isGateZone(level, z) { const Z = level && level.zones && level.zones[z]; return !!(Z && Z.exit && Z.exit.kind === 'gate'); }
  /** 這一區的難度階（tier，沒寫＝區號）：節奏基準倍率、畫面輔助、假驟降看它。 */
  function zoneTier(level, z) { const Z = level && level.zones && level.zones[z]; return Z && Z.tier != null ? Z.tier : z; }

  // ---------- 關卡資料：木馬之夜（整關 60 × 30 m） ----------
  /** 木馬陰影（C1，HORSE_MODE）：木馬東緣往外 3 公尺、和木馬同寬的矩形。畫面層可以直接拿來畫。 */
  function horseShadowFor(level) {
    const h = level && level.horse;
    if (!h) return null;
    return { x0: h.x1, z0: h.z0, x1: h.x1 + 3, z1: h.z1, name: '木馬東側的影子' };
  }
  /**
   * 11/17 關卡抽成純資料（prototypes/troy-prologue/level-troy.js，網頁關卡編輯器讀寫同一份結構）：
   * 把資料深拷貝成 level，字串 "BELLY_Y" 換成常數 T.BELLY_Y；其他值原樣照搬（不檢查、不補預設）。
   * 給畫面層把編輯器存的資料轉成 level，再傳 createLevel({level})。
   */
  function resolveLevel(data) {
    if (!data || typeof data !== 'object') throw new Error('resolveLevel：沒有關卡資料（level-troy.js 要在 risset.js 之前載入）');
    const conv = (v) => {
      if (v === 'BELLY_Y') return T.BELLY_Y;
      if (Array.isArray(v)) return v.map(conv);
      if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = conv(v[k]); return o; }
      return v;
    };
    return conv(data);
  }
  /**
   * 第二輪（12/06）：關卡資料最基本的檢查，編輯器存出缺欄位的資料時丟出看得懂的錯誤，不在深處拋 undefined。
   * 只檢查會讓遊戲直接當掉的欄位：zones／walls／shadows 是陣列、衛兵 route 至少一點、trapdoor 出口的區要有 belly、
   每區 start 有 x／z、trapdoor／rect 出口的 to 指向存在的區、rect 出口有 rect、城門區有 gate.latch。
   */
  function validateLevel(level) {
    const bad = [];
    if (!level || typeof level !== 'object') throw new Error('關卡資料錯誤：不是物件');
    for (const k of ['zones', 'walls', 'shadows']) if (!Array.isArray(level[k])) bad.push(k + ' 要是陣列');
    if (level.guards != null && !Array.isArray(level.guards)) bad.push('guards 要是陣列');
    for (const d of Array.isArray(level.guards) ? level.guards : []) {
      if (!d || !Array.isArray(d.route) || !d.route.length) bad.push('衛兵 ' + (d && d.id) + ' 的 route 至少要一點');
    }
    const zs = Array.isArray(level.zones) ? level.zones : [];
    const num = (v) => typeof v === 'number' && Number.isFinite(v);
    zs.forEach((z, i) => {
      if (!z || typeof z !== 'object') { bad.push('第 ' + i + ' 區不是物件'); return; }
      if (z.exit && z.exit.kind === 'trapdoor' && !z.belly) bad.push('第 ' + i + ' 區是暗門出口，但沒有 belly');
      // makePlayer 讀 zones[z].start.x／.z（開局、重來、trapdoor／place 出口傳送都用）
      if (!z.start || typeof z.start !== 'object') bad.push('第 ' + i + ' 區缺 start');
      else if (!num(z.start.x) || !num(z.start.z)) bad.push('第 ' + i + ' 區的 start 要有數字 x、z');
      const e = z.exit;
      if (!e) return;
      // 出口 kind 有 trapdoor／rect／gate；前兩種走到就 enterZone(exit.to)（gate 的 to 是 null，不換區）
      if (e.kind === 'trapdoor' || e.kind === 'rect') {
        if (!Number.isInteger(e.to) || e.to < 0 || e.to >= zs.length) bad.push('第 ' + i + ' 區的出口 to 指向不存在的區（to = ' + e.to + '）');
      }
      if (e.kind === 'rect' && (!e.rect || typeof e.rect !== 'object')) bad.push('第 ' + i + ' 區是矩形出口，但沒有 exit.rect');
      // 城門區按門閂讀 level.gate.latch.x／.z
      if (e.kind === 'gate' && !(level.gate && level.gate.latch && num(level.gate.latch.x) && num(level.gate.latch.z))) {
        bad.push('第 ' + i + ' 區是城門區，但 level.gate.latch 缺少或沒有數字 x、z');
      }
    });
    if (bad.length) throw new Error('關卡資料錯誤：' + bad.join('；'));
    return level;
  }
  /** 預設關卡：level-troy.js 解析後的結果（每次呼叫都是新的物件，改了不影響下一局）。 */
  function buildLevel() { return resolveLevel(LEVEL_DATA); }

  // ---------- 世界內暗示的訊號（設計文件 2026-11-07 第 2.1 節；畫面層、聲音層共用，純讀 game 不改它） ----------
  /**
   * 回傳 {breathWarn, warnGuard, guards, back, latch, blindIn}：
   *   breathWarn 0～1：沒屏息、不在盲區，有衛兵在「再過一會兒」的感知範圍內，而且節奏正往最快走（同伴倒吸氣、抓手臂）。
   *   guards：每名作用中衛兵 {id, r（此刻感知半徑，盲區 = 0）, d, behind（玩家在他背後）, killable（背後 HINT_KILL_R 內）,
   *           ready（背後 TAKEDOWN_R 內，盲區按 E 就成功）,
   *           12/1 背刺：facing（衛兵面向，弧度＝q.yaw）、inZone（在背後扇形裡：TAKEDOWN_R 內、TAKEDOWN_ANG 內，不管時機）、
   *           d2（水平距離）、backAng（玩家和衛兵正後方的夾角，弧度）}。
   *   back：玩家背後 HINT_BACK_R 內最近的衛兵 {id, d, side（−1 左…1 右）, k（0～1，越近越大）}，沒有 = null。
   *   latch：城門區在門閂旁 {near, low（p ≤ GATE_LOW_P，推了安靜）}，否則 null。
   *   blindIn：離下一段（真的）盲區還有幾秒（警戒、追殺中 = null）。
   */
  function hintSignals(game) {
    const K = (game && game.T) || T;
    const out = { breathWarn: 0, warnGuard: null, guards: [], back: null, latch: null, blindIn: null, alertDirs: [] };
    if (!game || !game.player || !game.cycle) return out;
    const pl = game.player, c = game.cycle, p = c.p || 0, blind = !!c.blind;
    const pf = forward(pl.yaw || 0), pr = { x: -pf.z, z: pf.x };   // 右方 = (cos yaw, −sin yaw)
    const pAhead = Math.min(1, p + K.HINT_WARN_LEAD);
    for (const q of game.guards || []) {
      if (!q.active || q.state === 'down') continue;
      const alert = q.state === 'suspicious' || q.state === 'hunted';
      const d = Math.hypot(q.x - pl.x, q.z - pl.z, pl.y || 0), d2 = Math.hypot(q.x - pl.x, q.z - pl.z);
      const r = blind ? 0 : radiusAt(p, alert, K);
      const f = forward(q.yaw || 0);
      const behind = f.x * (pl.x - q.x) + f.z * (pl.z - q.z) < 0;
      const killable = behind && !pl.inBelly && q.state !== 'hunted' && d2 <= K.HINT_KILL_R;
      const inZone = d2 <= K.TAKEDOWN_R && inBackArc(q, pl.x, pl.z, K);
      const earMul = backEarMul(q, pl.x, pl.z, pl.crouching, K);   // 12/2：現在這個位置、這個姿勢，耳朵的倍數
      // 12/15 追殺脫身第 1 點（方向提示）：燈亮的衛兵在玩家的哪個方向。ang：相對玩家正前方的弧度（右正左負，±π＝正後方）；level 1 起疑／查看、2 追殺
      if (q.state === 'suspicious' || q.state === 'checking' || q.state === 'alerted' || q.state === 'hunted') {
        const ang = d2 > 1e-6 ? Math.atan2((q.x - pl.x) * pr.x + (q.z - pl.z) * pr.z, (q.x - pl.x) * pf.x + (q.z - pl.z) * pf.z) : 0;
        out.alertDirs.push({ id: q.id, ang, d: d2, level: q.state === 'hunted' ? 2 : 1, susp: q.susp || 0 });
      }
      out.guards.push({ id: q.id, r, d, behind, killable, ready: killable && d2 <= K.TAKEDOWN_R,
        facing: q.yaw || 0, inZone, d2, backAng: backAngle(q, pl.x, pl.z),
        rBack: r * (K.BACK_EAR_MUL == null ? 1 : K.BACK_EAR_MUL), earMul, rEar: r * earMul });
      // 屏息警告：p 從 0.4 起漸強，快到 HIGH_P 時最強；衛兵落在 r(p + lead) 內
      if (!blind && !pl.breathing && game.phase === 'play' && p > 0.4) {
        const rA = radiusAt(pAhead, alert, K);
        const rW = rA * earMul;   // 12/2：背後扇形裡蹲著，警告也跟著近一點
        if (d <= rW) {
          const k = Math.min(1, (p - 0.4) / Math.max(1e-6, K.HIGH_P - 0.4)) * Math.min(1, 1.3 - d / rW);
          if (k > out.breathWarn) { out.breathWarn = Math.max(0, Math.min(1, k)); out.warnGuard = q.id; }
        }
      }
      // 背後有人（玩家看不到的那一側）
      if (d2 > 0.3 && d2 <= K.HINT_BACK_R) {
        const ux = (q.x - pl.x) / d2, uz = (q.z - pl.z) / d2;
        const ang = Math.acos(Math.max(-1, Math.min(1, ux * pf.x + uz * pf.z)));
        if (ang >= K.HINT_BACK_ANG && (!out.back || d2 < out.back.d)) {
          const side = Math.max(-1, Math.min(1, 2 * (ux * pr.x + uz * pr.z)));   // 正後方 = 0，偏右 → 1
          out.back = { id: q.id, d: d2, side, k: Math.max(0, Math.min(1, 1 - d2 / K.HINT_BACK_R)) };
        }
      }
    }
    if (isGateZone(game.level, game.zone) && game.level.gate && !(game.gate && game.gate.open)) {
      const L = game.level.gate.latch, d = Math.hypot(pl.x - L.x, pl.z - L.z);
      if (d <= K.LATCH_R * 2.5) {
        // hits（三擊落閂）：low＝現在在掩護窗裡（推得動、不會響），另帶 hits／need（已推幾次／要幾次）
        if (game.gate && game.gate.mode === 'hits') out.latch = { near: d <= K.LATCH_R, low: !!c.blind && !game.hunted, d, hits: game.gate.hits, need: game.gate.need };
        else out.latch = { near: d <= K.LATCH_R, low: p <= K.GATE_LOW_P, d };
      }
    }
    if (!c.alertBlind && !game.hunted && Number.isFinite(c.blindFrom) && Number.isFinite(game.time)) out.blindIn = Math.max(0, c.blindFrom - game.time);
    return out;
  }

  // ---------- 遊戲 ----------
  function createLevel(opts) {
    opts = opts || {};
    const K = Object.assign({}, T, opts.T || {});
    const oT = opts.T || {};
    if (oT.BLIND_LEN == null && oT.BLIND != null) K.BLIND_LEN = oT.BLIND;
    K.BLIND = K.BLIND_LEN;
    // 試驗場（opts.T 可再覆寫）：都是循環固定。
    //   ?lab=belly：木馬開關開、沒有衛兵；只有腹中；爬下暗門就算過關。
    //   ?lab=horse（第 3 節 C2）：木馬開關開、沒有衛兵；從第 2 區開始自由走，不會過關也不會失敗（出口擋住）；木馬陰影照開關邏輯加入。
    //   ?lab=run／crouch／listen（搭配動作第 7.4 節）：MOVES_MODE 開、衛兵照常（要看得到驚動與否）、出口擋住；
    //     run 在第 2 區（空曠的廣場），crouch、listen 在第 3 區（有水缸、貨堆）。被抓照常失敗，畫面層 retry 回起點。
    //   ?lab=hunt（第 12 節）：第 2 區，一名追兵（g2b）從背後 6 公尺開始追，玩家離東南角的影子 6 公尺；出口擋住。
    //     第一幀開始追殺；甩掉或被抓都留在原地（畫面層 retry 重來）。
    //   ?lab=check（第 13 節）：第 2 區，一名衛兵（g2b）在玩家南方 6 公尺、背對玩家；循環固定；
    //     g.labNotice(x, z) 在指定位置製造一次「被聽到」（他過來查看那一點）。出口擋住。
    //   ?lab=walk（第 11.4 節）：第 2 區，一名衛兵在玩家要走的路中間來回巡邏；循環固定；STEP_MODE 預設 'stride'（P1），
    //     opts.T.STEP_MODE = 'manual' 切 P1＋P2、'glide' 切回現狀。玩家從 (15, 20) 往東走到 (29, 20)，非得穿過他的圈。
    //   ?lab=drive（期末版企劃第 3 節驗收第 5 條）：第 2 區、沒有衛兵、出口擋住；DRIVE 開。
    //     g.labDriveSeg(n) 切到段 n（0～8，照換段規則滑）、null 回到照區算；g.labDriveSet(v) 直接定值、null 放開；
    //     g.labDriveHunt(true/false) 假裝追殺開始／甩掉（只影響 DRIVE）、null 回到照遊戲。g.driveInfo 給面板顯示。
    //   ?lab=gate（12/08 三擊落閂）：從這張地圖的城門區開始（區號看資料，final 是第 7 區）、GATE_MODE 預設 'hits'、衛兵照常；
    //     玩家站在門閂旁。opts.T.GATE_MODE = 'hold' 可以對照現行玩法。
    //   ?lab=beat（12/14 節拍試驗場，mechanism-layers 第 4 節缺 1）：場景同 drive（沒有衛兵、出口擋住），只有鼓，節奏照新版（PACE_MODE 'tier'）。
    //     g.labBeat({cycle, dist, clearTaps}) 切：cycle 'fixed' 固定 CYCLE／'dynamic' 照新節奏、最近衛兵距離換成假的 dist（公尺）。追殺用 labDriveHunt(true)。空白鍵每按一下記離拍毫秒；g.beatInfo 每幀給畫面
    //     （欄位見 docs/process/rule-events.md「試驗場資料」）。
    //   ?lab=walk 另有 g.labWalkMode('glide'|'hop'|'stride'|'manual')：同一條街、同一名衛兵切四種走法（走法對照，缺 2），切了從起點重來。
    //   ?lab=illu（12/28 無限錯覺試驗場）：場景同 walk（一名衛兵在路中間來回，南側拱廊的影子就在起點旁）、走法與判定照整關（畫面層給）、出口擋住。
    //     g.labIllu({steady, push, div, guard, bar, ret, hold, alert}) 即時切：bar 小節制、ret 最響一擊時加速那組回到穩鼓速度、hold 固定一圈幾拍（16｜8｜4｜null 照衛兵）、alert 起疑幾拍（8｜4）；steady 腳步只認穩鼓；push 'dist'｜'stir' 加速跟什麼走；div 穩鼓幾分之一；guard 衛兵在不在。g.illuInfo 每幀給畫面。
    const LABS = { belly: 1, horse: 2, run: 2, crouch: 3, listen: 3, hunt: 2, check: 2, walk: 2, drive: 2, backstab: 2, beatkey: 2, gate: -1, beat: 2, illu: 2 };
    const lab = LABS[opts.lab] ? opts.lab : null;
    const paceLab = lab === 'beat' || lab === 'illu';   // 節奏照整關新版跑的試驗場
    const ILAB = lab === 'illu' ? { guard: oT.PACE_BY !== 'stir', n: 0, ok: 0, recent: [] } : null;   // 跟動靜的組合從沒有衛兵開始：先聽自己的動靜，不會走兩步就被追
    const BLAB = lab === 'beat' ? { cycle: 'dynamic', dist: 20, taps: [] } : null;
    // 12/14 新節奏的狀態：tier 現在哪一階、why 白話原因、sT 平滑後的一圈目標秒數、sv 平滑後的 DRIVE（null＝還沒開始，用段的算法起頭）
    const baseM = K.RISSET_M;
    if (K.BAR_MODE) { K.STEADY_MODE = true; if (K.BAR_RETURN) { K.BAR_ACCEL = accelBeats(K.BAR_ACCEL); K.RISSET_M = returnM(K); } } else K.BAR_RETURN = false;   // 小節制：腳步只認穩鼓
    const paceOn = () => K.PACE_MODE !== 'old';
    const PACE = { tier: 'low', why: '', sT: K.CYCLE_FAR, sv: null, lastT: null };
    const horseLab = lab === 'belly' || lab === 'horse';
    if (horseLab && oT.HORSE_MODE == null) K.HORSE_MODE = true;
    if (lab && !horseLab && oT.MOVES_MODE == null) K.MOVES_MODE = true;
    if (lab === 'walk' && oT.STEP_MODE == null) K.STEP_MODE = 'stride';
    if (lab === 'beatkey' && oT.HOP_MODE == null) K.HOP_MODE = true;
    if (lab === 'gate' && oT.GATE_MODE == null) K.GATE_MODE = 'hits';   // 12/2 ?lab=beatkey：小衝預設開，跑的踩拍照 RUN_BIND_MODE（畫面層按 2 輪流切）
    if (lab && !paceLab && oT.DYNAMIC == null) K.DYNAMIC = false;
    if (lab && !paceLab && oT.PACE_MODE == null) K.PACE_MODE = 'old';   // 12/14 其他試驗場照舊（循環固定、DRIVE 照段）
    // 搭配動作第 8 節：開關開著時，這一局的 STEP_R 換成 MOVES_STEP_R（g.T.STEP_R 就是實際半徑；直接給 opts.T.STEP_R 的以它為準）
    if (K.MOVES_MODE && oT.STEP_R == null) K.STEP_R = K.MOVES_STEP_R;
    // 加速錯覺第二步（新鼓聲每圈 6 拍）11/15 依設計第 13 節（2440c54）退回：每圈一律 RISSET_M 7（g.T.RISSET_M 仍是實際值，聲音從 state.T 讀）。
    const rng = opts.rng || mulberry32(opts.seed == null ? 1 : opts.seed);
    let level = validateLevel(opts.level || buildLevel());
    if (horseLab) level = Object.assign({}, level, { guards: [] });
    // 12/19 horse-check：HORSE_MODE 讀 level.horse（木馬陰影、通關後 horse_signal）。缺了開局就報錯，不要通關那一刻才當
    if (K.HORSE_MODE) {
      const h = level.horse, miss = !h || typeof h !== 'object' ? ['x0', 'x1', 'z0', 'z1']
        : ['x0', 'x1', 'z0', 'z1'].filter((k) => typeof h[k] !== 'number' || !Number.isFinite(h[k]));
      if (miss.length) throw new Error('關卡資料錯誤：木馬開著（HORSE_MODE），但 level.horse 缺少或沒有數字 ' + miss.join('、'));
    }
    if (K.HORSE_MODE) {
      const hs = horseShadowFor(level);
      if (hs && !level.shadows.some((s) => s.name === hs.name)) level = Object.assign({}, level, { shadows: level.shadows.concat([hs]) });
    }
    const t0 = opts.t0 || 0;
    const gateLabZone = lab === 'gate' ? level.zones.findIndex((Z) => Z && Z.exit && Z.exit.kind === 'gate') : -1;
    // 12/14 試驗場搬到正式地圖：hunt／check／walk／backstab／beatkey 的場景原本寫死舊地圖第 2 區（衛兵 g2b、東西向大街 z 20）。
    //   地圖裡沒有 g2b（例如 map=final）時改用 LAB_SCENES_ALT：正式地圖第 3 區神殿廣場（東西 17.5～34、南北 0～30 的開闊廣場），
    //   主角衛兵用 g3b，其他衛兵放倒；場景的相對擺法（距離、朝向、影子在哪一邊）照舊地圖版，只換座標。舊地圖一切照舊。
    const labOld = (level.guards || []).some((q) => q.id === 'g2b');
    const LAB_SCENES_ALT = {
      zone: 3, guard: 'g3b',
      hunt: { tx: 32.25, pz: 15 },          // 影子「廣場東南角」x 30.5～34、z 21～27：玩家在它南方 6 公尺，追兵再往南 6 公尺
      check: { tx: 32.25, pz: 19 },         // 同一塊影子南方 2 公尺，衛兵再往南 6 公尺、背對玩家
      walk: { px: 19, pz: 21, gx: 26, gz0: 19, gz1: 23 },   // 玩家往東走到廣場東牆，衛兵在路中間南北來回
      illu: { px: 19, pz: 21, gx: 28, gz0: 19, gz1: 23 },   // 同 walk，衛兵再遠 2 公尺；南側拱廊的影子在起點南方 2 公尺
      backstab: { gx: 32.5, gz: 20, xMin: 18 },             // 衛兵站在東端面朝東；玩家在他正後方（太遠就停在廣場西緣）
      beatkey: { px: 19, pz: 20 },          // 廣場西端面朝東，衛兵全部放倒
    };
    const altScene = !labOld && lab && LAB_SCENES_ALT[lab] && level.zones[LAB_SCENES_ALT.zone] ? LAB_SCENES_ALT[lab] : null;
    const labGuard = altScene ? LAB_SCENES_ALT.guard : 'g2b';
    const startZone = lab === 'gate' ? Math.max(1, gateLabZone) : altScene ? LAB_SCENES_ALT.zone : lab ? LABS[lab] : Math.max(0, Math.min(level.zones.length - 1, opts.startZone | 0));
    // 11/17 區號判斷改看資料：腹中＝有 belly 的區、城門＝出口是 gate 的區、教學＝zone.teach、難度＝zone.tier、DRIVE 段＝zone.driveSeg
    const zoneAt = (z) => level.zones[z] || {};
    const isBelly = (z) => !!zoneAt(z).belly;
    const isGate = (z) => isGateZone(level, z);
    const teachOf = (z) => zoneAt(z).teach || null;
    const tierOf = (z) => zoneTier(level, z);
    const bellyRect = () => zoneAt(g.zone).belly || (level.zones.find((Z) => Z.belly) || {}).belly;
    // 12/19 retry-reset：開局和重來共用同一份初值（resetRunState 用），兩邊不會各寫各的
    const freshBelly = () => ({ n: 0, need: K.BELLY_STEPS_NEED, ready: false, open: false, t0: null, misses: 0, assist: false });
    const freshHop = () => ({ combo: 0, lastErr: null, lastLen: 0 });
    const freshRunBind = () => ({ mode: 'off', streak: 0, lastErr: null, maskedUntil: -1e9, lastBeat: null, missBeat: null, runFrom: 0, wasRunning: false });

    const g = {
      T: K,
      lab,
      labGuard,   // 12/14：試驗場的主角衛兵 id（舊地圖 g2b、正式地圖 g3b），畫面層面板用
      // 木馬腹中練習（HORSE_MODE）：n 連續踩準幾步、need 要幾步、ready 達成（等下一個掩護窗）、open 暗門開了
      belly: freshBelly(),
      phase: startZone === 0 ? 'intro' : 'play',
      zone: startZone,
      feet: { last: null, gap: null, len: null, n: 0, ok: 0, stumble: 0 },   // 12/21 左右腳（FEET_MODE）：上一腳、間隔、步長、步數、踩準數、踩錯腳幾次（試驗場面板讀）
      stir: { v: 0, why: '', dv: 0 },   // 12/28 動靜（PACE_BY 'stir' 才會動）：0～1、最近一次為什麼變、變多少
      manual: { on: false, why: null, offAt: null },   // 12/15 走法看燈號（MANUAL_TRIGGER 'light'）：現在是否自己踩、原因、何時切回
      checkpoint: startZone,   // 12/15 地形甲：重來從這一區開始（只在沒被追時往前推；'zones' 模式永遠等於 zone）
      time: null,
      // t0：起始對齊（不變，巡邏時低音以它對齊）；start：本循環 p = 0 的音訊時間；
      // blindFrom／blindTo：目前或下一段盲區（預估）；alertBlind：盲區是否改成低音拍之間
      cycle: { T: K.CYCLE, targetT: K.CYCLE, t0, start: t0, p: 0, blind: false, index: 0, desync: false, fake: false, nextFake: false,
        anchor: { t: t0, p: 0, T: K.CYCLE, index: 0, start: t0 }, blindFrom: t0, blindTo: t0 + K.BLIND_LEN, alertBlind: false },
      bass: { period: K.BASS_PERIOD, anchor: t0, nextBeat: t0 },
      player: null,
      guards: [],
      panic: { active: false, start: 0, count: 0, lastPress: null },
      // 本局的輸入偏差（毫秒，11/24 開場跟拍校準，calibration.js 的 RissetCalib.estimate 量出來、畫面寫進來）：
      //   > 0 = 玩家聽到的比音訊時鐘晚；判定按鍵時用 actAt／calmAt − inputOffsetMs ÷ 1000，夾在 ±150。只存這一局，不寫存檔。
      inputOffsetMs: 0,
      // hits 模式（GATE_MODE）：progress＝已推幾次、need＝GATE_HITS，另有 hits、lastHitAt；畫面、聲音照舊讀 progress ÷ need
      gate: K.GATE_MODE === 'hits' ? { progress: 0, need: K.GATE_HITS, pushing: false, open: false, hits: 0, lastHitAt: -1e9, mode: 'hits' }
        : { progress: 0, need: K.GATE_NEED, pushing: false, open: false },
      alarm: 0,
      fire: fireBrightness({ T: K, cycle: { T: K.CYCLE, blind: false } }),
      danger: dangerOf({ T: K, cycle: { T: K.CYCLE } }),   // 0～1，跟實際速度走（火光、畫面危險度共用）
      hunted: false,
      alerted: false,
      huntSteps: 0,
      huntSlowUntil: 0,
      huntIdleT: 0,
      // 12/15 追殺脫身（HUNT_MODE 'mgs'）：huntPhase 'hunt'｜'search'｜null；huntCount {phase, n（失去位置後過了幾圈）, lose, search}；
      //   reflex 補救拍 {at（那一下低鼓）, win, from, id} 或 null；reflexLeft 這次重來還剩幾次補救拍
      huntPhase: null, huntCount: null, reflex: null, reflexLeft: K.REFLEX_MAX, huntKnownIdx: 0,
      stillT: 0,
      failReason: null,
      failCode: null, failKind: null,
      retries: 0,
      level,
      out: [],
      hintsShown: {},
      // 12/1 背刺做法乙：這一局放倒成功幾次（重來不歸零）；freeze＝最近一次定格 {guardId, dur, at（音訊時間）}，沒有＝null
      takedowns: 0,
      freeze: null,
      // 12/2 節拍鍵（面板讀）：小衝 {combo, lastErr, lastLen}；跑的踩拍 {mode, streak, lastErr, maskedUntil}
      hop: freshHop(),
      runBind: freshRunBind(),
      // 暗示階梯：每種機制 {fails（連續失敗次數，成功歸零）, level（1～3）, lastFail（上次算進去的音訊時間）}
      hints: {},
      visualAidMode: opts.visualAid == null ? 'auto' : opts.visualAid, // 畫面層可隨時改：'auto'|'on'|'off'|數字
      visualAid: 1,
      // 11/28 第 4 節：failStreak＝{zone（哪一區）, n（在那一區連續被抓幾次）}；hintLevel＝這一區此刻的提示等級（和 visualAid 同值）；
      // failCause／failLine＝這次失敗只講的那一件事（代號／一句話），重來時清空。failReason、failCode 照舊（舊的整串訊息與代號）。
      failStreak: { zone: null, n: 0 },
      hintLevel: 1,
      failCause: null,
      failLine: null,
      // 11/28 做法乙：causeFails＝{zone, n: {原因代號: 在這一區被抓幾次}}；failHowLevel＝這次第二行用第幾階（0＝沒有失敗）；failHowLine＝第二行那一句（第 1 階是 null）
      causeFails: { zone: null, n: {} },
      failHowLevel: 0,
      failHowLine: null
    };
    /** 11/28：這一區此刻的提示等級（連續被抓 HINT_RECALL_FAILS 次就回到完整），同時寫進 visualAid（畫面照舊讀 visualAid 就好）。 */
    function refreshAid() {
      const st = g.failStreak && g.failStreak.zone === g.zone ? g.failStreak.n : 0;
      g.hintLevel = hintLevelFor(visualAidFor(tierOf(g.zone), g.visualAidMode, K), st, g.visualAidMode, K);
      g.visualAid = g.hintLevel;
    }
    refreshAid();
    // 11/28：這一次被盯上的那串事件（最早的在前）。所有衛兵都回到平靜（沒有查看、起疑、高度警覺、追殺）就清空。
    let slipChain = [];
    let loudWhy = null;   // 這一幀「大聲」的來源：'gasp'（憋氣到極限）／'latch'（門閂響）
    let suspWhy = null;   // 這次起疑是因為什麼（呼叫 makeSuspicious 前設）
    function slip(code) {
      if (!code || code === 'call' || code === 'lab' || code === 'hunt') return;
      if (code === 'loud' && loudWhy) code = loudWhy;
      if (!slipChain.length || slipChain[slipChain.length - 1] !== code) slipChain.push(code);
    }
    for (const k of Object.keys(Object.assign({}, hintLadderFor(Object.assign({}, K, { MOVES_MODE: false })), hintLadderFor(K)))) g.hints[k] = { fails: 0, level: 1, lastFail: -1e9 };
    let last = null;
    let latchNoiseAt = -1e9;
    let latchLockAt = -1e9;   // hits：被追時按門閂的提示，至少隔 2 秒才再講一次
    let dashCycle = null; // 每個盲區只能衝刺一次
    let preBlindCycle = null; // 每個循環只預告一次
    let blindHintGate = null; // {i, t}：進教盲區那一區時的循環與時間；盲區提示要等到下一個循環以後
    let dashHintGate = null;  // 殘響掩護教學：最響的一擊提示出過之後的循環；衝刺提示等到下一個掩護窗
    let horseSignalSent = false; // C3：城門開了之後，下一個掩護窗開頭發一次 horse_signal
    let horsePrevBlind = true; // 木馬腹中練習：上一幀是否在掩護窗（偵測「窗剛開」那一幀；開局當作在窗裡，不會一開局就開門）
    let crouchHintAt = null;  // 搭配動作：第 3 區先教蹲走（進區），隔 HINT_GAP 秒後的掩護窗再教暗殺
    let runStepT = -1e9;      // 搭配動作：上一個跑步步的音訊時間
    let idleWatch = null;     // 搭配動作第 8 節：{name（哪一塊影子）, idx（上次看到的循環）, n（站著不動跨過幾次交接）}
    let breathHintAt = null;  // 殘響掩護教學：第 3 區暗殺提示出現的時間；屏息提示至少隔 HINT_GAP 秒、等節奏快起來
    let huntCause = null;
    const mgs = () => K.HUNT_MODE === 'mgs';
    const contactOn = () => K.CONTACT_MODE === 'fail' || K.CONTACT_MODE === 'hunt' || K.CONTACT_MODE === 'mix';
    /** 12/22 貼身例外：玩家現在碰到哪一名醒著、沒在追他的衛兵（沒有＝null）。 */
    const contactGuard = () => { const pl = g.player; if (pl.inBelly) return null; for (const q of g.guards) if (q.active && q.state !== 'down' && q.state !== 'hunted' && Math.hypot(q.x - pl.x, q.z - pl.z) <= K.CONTACT_R) return q; return null; };
    let reflexPrev = { dir: false, breath: false };
    let clockT = null;    // 循環時鐘上次推進到的音訊時間
    let lastStepT = -1e9; // 上一步的音訊時間（腳步跟著鼓走：下一步由 nextStepAt 決定）
    let walking = false;  // 上一幀有沒有在走（起步那一步照 stepMasked 判）
    let radiusOkT = 0;    // 暗示階梯「感知範圍」：在火光圈外、但就在旁邊安全走了幾秒
    let fakeWatch = null; // 暗示階梯「假驟降」：{index, moved}，這一輪假驟降的頭 BLIND_LEN 秒有沒有動

    // 提示文字：沒改常數就用共用的 HINTS／HINT_LADDER（畫面層可覆寫按鍵說法）；改了常數就照改過的數字重新生成
    const HTXT = (opts.T || lab) ? hintsFor(K) : HINTS;
    const LADDER = (opts.T || lab) ? hintLadderFor(K) : HINT_LADDER;
    const CZ = opts.T ? causesFor(K) : CAUSES;
    const RUN_MSG = '跑步聲傳開了——衛兵高度警覺！';
    const RUN_HUNT_MSG = '又聽到跑步聲——衛兵衝過來！';
    const CHECK_AGAIN_MSG = '同一個衛兵第' + cnNum(K.CALM_MEMORY_N) + '次注意到你——這次直接衝過來！';
    const CHECK_MSG = { run: '跑步聲傳開了——衛兵走過來查看。', move_high: K.COVER_MODE ? '腳步露了聲——衛兵走過來查看。' : '你動了——衛兵走過來查看。',
      loud: '那聲音引來了衛兵，他走過來查看。', susp: '衛兵覺得不對勁，走過來查看。', noise: '弦聲傳了出去——衛兵走過來查看。' };
    const MOVE_HIGH_MSG = K.COVER_MODE ? '節奏最快的時候腳步露了聲——被發現了！' : '節奏最快的時候亂動——被發現了！';
    const emit = (type, a, extra) => g.out.push(extra ? Object.assign({ type, a }, extra) : { type, a });
    const hint = (key) => { if (!g.hintsShown[key]) { g.hintsShown[key] = true; emit('hint', HTXT[key]); } };
    /** 暗示階梯：key 這件事失敗一次（HINT_FAIL_GAP 秒內重複的只算一次）。第 2 次起發 hint {key, level}。 */
    function hintFail(key) {
      const H = g.hints[key]; if (!H) return;
      const t = g.time == null ? 0 : g.time;
      if (t - H.lastFail < K.HINT_FAIL_GAP) return;
      H.lastFail = t; H.fails++;
      H.level = Math.max(1, Math.min(3, H.fails));
      if (H.level >= 2) emit('hint', ladderText(key, H.level, LADDER), { key, level: H.level });
    }
    /** 暗示階梯：key 這件事成功一次 → 退回第 1 階。 */
    function hintOk(key) {
      // 11/28 做法乙：對應這一格的失敗原因，次數歸零（同一種失誤成功一次，第二行就收掉）
      if (g.causeFails) for (const c in g.causeFails.n) if (FAIL_HOW_LADDER[c] === key || (key === 'check' && FAIL_HOW_LADDER[c] === 'calm')) delete g.causeFails.n[c];
      const H = g.hints[key]; if (!H) return;
      H.fails = 0; H.level = 1; H.lastFail = -1e9;
    }
    /** 衛兵是否在玩家看不到的背後（3D 聽聲辨位）。 */
    function behindPlayer(q) {
      const pl = g.player, d = Math.hypot(q.x - pl.x, q.z - pl.z);
      if (d < 0.3 || d > K.HINT_BACK_R * 1.5) return false;
      const f = forward(pl.yaw || 0);
      return Math.acos(Math.max(-1, Math.min(1, ((q.x - pl.x) * f.x + (q.z - pl.z) * f.z) / d))) >= K.HINT_BACK_ANG;
    }

    function makePlayer(z) {
      const s = level.zones[z].start;
      return { x: s.x, z: s.z, y: s.y || 0, yaw: s.yaw || 0, breathing: false, breathT: 0, breathLock: false,
        hidden: false, moving: false, inBelly: !!level.zones[z].belly, running: false, crouching: false, runHeld: 0,
        runT: 0, pantUntil: -1e9, panting: false, dashMissAt: null,
        slide: null, nextStrideT: -1e9, nextStrideBeat: null, lastStrideT: -1e9, lastFoot: null, dirHeld: false, inCircle: false,
        tap: null, hopSlide: null, hopBeat: null };   // 12/2 節拍鍵：這次空白鍵 {at, done, breath}、小衝滑行、上次踩準的拍
    }
    function makeGuard(d) {
      const p0 = d.route[0], p1 = d.route[1] || p0;
      return {
        id: d.id, zone: d.zone, x: p0.x, z: p0.z,
        yaw: d.yaw != null ? d.yaw : yawTo(p1.x - p0.x, p1.z - p0.z),
        baseYaw: d.yaw, state: 'patrol', susp: 0, calm: 0, alertUntil: 0,
        route: d.route, wp: d.route.length > 1 ? 1 : 0, pause: 0, grace: 0,
        lookAt: null, lastKnown: null, active: false
      };
    }
    function resetGuards(fromZone) {
      level.guards.forEach((d, i) => {
        if (d.zone >= fromZone || !g.guards[i]) g.guards[i] = makeGuard(d);
      });
    }
    // 12/15 地形甲（TERRAIN_MODE 'open'）：查看中、追殺中、起疑、高度警覺的衛兵不受區限制（追兵跨區追、玩家走開了他也把事做完）
    const terrainHasArea = level.zones.some((Z) => Z && Z.area);   // 沒有 area 的地圖（舊的短地圖）不能開，照 'zones'
    const openTerrain = () => K.TERRAIN_MODE === 'open' && !lab && terrainHasArea;
    const engaged = (q) => q.state === 'hunted' || q.state === 'checking' || q.state === 'suspicious' || q.state === 'alerted';
    // 12/20 支援（Andy 試玩回報「一個衛兵發現你時，其他衛兵站著不動、也不偵測」）：地形甲讓你自由跨區、被追時也能跑進別區，
    //   但別區的衛兵沒有被叫醒（只有查看、追殺中的才跨區），你走到他們旁邊他們也是定格的雕像。
    //   OPEN_ALL_ACTIVE 開著時，地形甲下了木馬之後全部衛兵照常巡邏、照常偵測（高牆擋視線照舊）；木馬腹中、開場照舊只有本區
    const allAwake = () => openTerrain() && !!K.OPEN_ALL_ACTIVE && g.zone > 0 && !(level.zones[g.zone] && level.zones[g.zone].belly) && !g.player.inBelly;
    function setActive() { const all = allAwake(); g.guards.forEach((q) => { q.active = q.state !== 'down' && (all || q.zone === g.zone || (openTerrain() && engaged(q))); }); }
    /** 12/15 地形甲：x 落在哪一區（zone.area 的 x 範圍；兩區之間的隔牆算前一區）。腹中、開場不算；沒有 area 的地圖回 null。 */
    function zoneOfX(x) {
      let best = null;
      for (let i = 0; i < level.zones.length; i++) {
        const A = level.zones[i].area;
        if (!A || level.zones[i].belly) continue;
        if (x >= A.x0 - 1e-9 && (best == null || A.x0 >= level.zones[best].area.x0)) best = i;
      }
      return best;
    }
    /** 12/15 地形甲：區 a 和相鄰的區 b 之間的缺口中心（a 和 b 裡 x 比較小那一區的矩形出口；隔牆的 x 中間、缺口的 z 中間）。 */
    function gapBetween(a, b) {
      const lo = Math.min(a, b), hi = Math.max(a, b), Z = level.zones[lo], N = level.zones[hi];
      if (!Z || !N || !Z.exit || Z.exit.kind !== 'rect' || !Z.area || !N.area) return null;
      return { x: (Z.area.x1 + N.area.x0) / 2, z: (Z.exit.rect.z0 + Z.exit.rect.z1) / 2, dir: hi > lo ? 1 : -1 };
    }
    /** 12/15 地形甲：衛兵從 (q.x, q.z) 要去 (tx, tz)，跨區時先對準缺口、穿過去（沒有尋路，只處理區界這一道牆）。 */
    function navPoint(q, tx, tz) {
      if (!openTerrain()) return { x: tx, z: tz };
      const za = zoneOfX(q.x), zb = zoneOfX(tx);
      if (za == null || zb == null || za === zb) return { x: tx, z: tz };
      const step = zb > za ? 1 : -1, G = gapBetween(za, za + step);
      if (!G) return { x: tx, z: tz };
      const side = step;   // 往東走 side = 1
      if (Math.abs(q.z - G.z) > 0.9 && (G.x - q.x) * side > 0.7) return { x: G.x - side * 1.2, z: G.z };   // 先走到缺口前面、對準
      return { x: G.x + side * 1.6, z: G.z };   // 穿過缺口
    }
    function refreshBass(t) {
      if (t == null) t = g.time;
      g.bass.nextBeat = t == null ? g.bass.anchor : bassBeatNear(t, g.bass.anchor, K.BASS_PERIOD, K.BASS_WIN).next;
    }
    function clearPanic() { g.panic.active = false; g.panic.count = 0; g.panic.lastPress = null; g.bass.anchor = t0; refreshBass(); }

    /** 12/20 教學 A：現在能不能爬回木馬重走教學（HORSE_MODE、木馬底下落地點 HORSE_RETURN_R 內、沒被追、沒有衛兵起疑／查看／追殺、附近沒有能暗殺的衛兵） */
    function canReturnHorse(t) {
      const H = level.horse, pl = g.player;
      if (!K.HORSE_MODE || lab || !H || !H.drop || pl.inBelly || g.phase !== 'play' || !(K.HORSE_RETURN_R > 0)) return false;
      if (!level.zones.some((z) => z && z.belly)) return false;
      if (g.hunted || (g.panic && g.panic.active) || g.alerted) return false;
      if (Math.hypot(pl.x - H.drop.x, pl.z - H.drop.z) > K.HORSE_RETURN_R) return false;
      for (const q of g.guards) {
        if (!q.active || q.state === 'down') continue;
        if (q.state !== 'patrol') return false;
        if (dist2(q, pl) <= K.TAKEDOWN_R) return false;
      }
      return true;
    }
    g.canReturnHorse = () => canReturnHorse();   // 畫面層用來決定要不要顯示「E 回木馬」
    /** 12/20：站在暗門木板旁、門還沒開（腹中練習），按 E 就能開門下去。畫面層用來顯示「E 打開暗門」 */
    function nearTrapdoor() {
      const pl = g.player, Z = level.zones[g.zone], ex = Z && Z.exit;
      if (!K.HORSE_MODE || lab || !pl || !pl.inBelly || g.phase !== 'play' || !ex || ex.kind !== 'trapdoor' || !g.belly || g.belly.open) return false;
      return Math.hypot(pl.x - ex.x, pl.z - ex.z) <= K.TRAPDOOR_OPEN_R;
    }
    g.nearTrapdoor = () => nearTrapdoor();
    function enterZone(z, quiet) {
      g.zone = z;
      if (z > g.checkpoint) g.checkpoint = z;
      setActive();
      clearPanic();
      g.player.inBelly = !!level.zones[z].belly;
      slipChain = [];
      if (!quiet && g.failStreak.zone !== z) g.failStreak = { zone: z, n: 0 };   // 換到下一區：連續被抓歸零（重來是 quiet，不歸零）
      if (!quiet && g.causeFails.zone !== z) g.causeFails = { zone: z, n: {} };   // 做法乙：同上，換區歸零、重來不歸零
      refreshAid();
      walking = false; lastStepT = -1e9; idleWatch = null;
      if (!quiet) { emit('msg', level.zones[z].name); emit('sfx', 'checkpoint'); }
      // 教學順序（M9）。一區只主動教一件新事；起疑、高度警覺、追殺、腳步太吵是「第一次發生時」才教（要馬上會解）。
      if (K.COVER_MODE) {
        // 殘響掩護版（總控 11/10 夜）：踩拍走 → 最響的一擊（衝刺、暗殺） → 被看見與屏息 → 警戒
        if (isBelly(z)) hint(K.HORSE_MODE ? 'belly' : 'step');          // 木馬腹中：踩著鼓點走，腳步被蓋過（HORSE_MODE：連續踩準幾步才開門）
        if (teachOf(z) === 'blind') { blindHintGate = null; dashHintGate = null; }  // 神殿廣場：第一個掩護窗教最響的一擊，下一個教衝刺
        // 窄巷：最響的一擊暗殺；之後教被看見與屏息。MOVES_MODE：進區先教蹲走（那裡有水缸、貨堆），暗殺改到隔 HINT_GAP 秒後的掩護窗
        if (teachOf(z) === 'takedown') { if (K.MOVES_MODE) { hint('crouch'); crouchHintAt = null; } else hint('takedown'); breathHintAt = null; }
        if (isGate(z)) hint('gate');
      } else {
        if (isBelly(z)) { hint('breath'); blindHintGate = null; }
        if (teachOf(z) === 'blind') hint('dash');
        if (teachOf(z) === 'takedown') hint('takedown');
        if (isGate(z)) hint('gate');
      }
    }

    g.player = makePlayer(Math.max(1, startZone));
    resetGuards(0);
    setActive();
    if (startZone > 0) enterZone(startZone, true);
    let huntLabPending = false;   // ?lab=hunt：第一個 play 幀開始追殺
    /** ?lab=hunt 的固定場景（第 12 節）：影子 x 26.5～30、z 23.5～27；玩家在它正南方 6 公尺，追兵再往南 6 公尺。 */
    function setupHuntLab() {
      const A = altScene || { tx: 28.25, pz: 17.5 };
      const tx = A.tx, pz = A.pz;
      g.player.x = tx; g.player.z = pz; g.player.yaw = 0;
      for (const q of g.guards) {
        if (q.id === labGuard) Object.assign(q, { x: tx, z: pz - 6, route: [{ x: tx, z: pz - 6 }], wp: 0, baseYaw: 0, yaw: 0, state: 'patrol', susp: 0 });
        else { q.state = 'down'; q.active = false; }
      }
      huntLabPending = true;
    }
    if (lab === 'hunt') setupHuntLab();
    /** ?lab=check 的固定場景：玩家在東南角影子（x 26.5～30、z 23.5～27）南方 2 公尺，衛兵再往南 6 公尺、面朝南。 */
    function setupCheckLab() {
      const A = altScene || { tx: 28.25, pz: 21.5 };
      const tx = A.tx, pz = A.pz;
      g.player.x = tx; g.player.z = pz; g.player.yaw = 0;
      const back = yawTo(0, -1);
      for (const q of g.guards) {
        if (q.id === labGuard) Object.assign(q, { x: tx, z: pz - 6, route: [{ x: tx, z: pz - 6 }], wp: 0, baseYaw: back, yaw: back, state: 'patrol', susp: 0, check: null, suspHist: [] });
        else { q.state = 'down'; q.active = false; }
      }
    }
    /** ?lab=walk 的場景：玩家在 (15, 20) 面朝東；衛兵 g2b 在 (22, 18)～(22, 22) 來回巡邏（路的正中間）。 */
    function setupWalkLab() {
      const A = altScene || { px: 15, pz: 20, gx: 22, gz0: 18, gz1: 22 };
      g.player.x = A.px; g.player.z = A.pz; g.player.yaw = yawTo(1, 0);
      for (const q of g.guards) {
        if (q.id === labGuard) Object.assign(q, { x: A.gx, z: A.gz0, route: [{ x: A.gx, z: A.gz0 }, { x: A.gx, z: A.gz1 }], wp: 1, yaw: yawTo(0, 1), baseYaw: null, state: 'patrol', susp: 0, check: null, suspHist: [] });
        else { q.state = 'down'; q.active = false; }
      }
    }
    if (lab === 'walk') setupWalkLab();
    function setupIlluLab() { setupWalkLab(); if (!ILAB.guard) setupDriveLab(); }
    if (ILAB) setupIlluLab();
    /** ?lab=drive 的場景：第 2 區起點，衛兵全部放倒（只聽 DRIVE，不會被追殺）。 */
    function setupDriveLab() { for (const q of g.guards) { q.state = 'down'; q.active = false; } }
    if (lab === 'drive' || lab === 'beat') setupDriveLab();
    /**
     * 12/1 ?lab=backstab 的固定場景：只留 g2b，站在第 2 區東西向大街（z 20）的東端 (28, 20)、面朝東（出口）、不巡邏；
     * 玩家在他正後方、面朝他，距離＝節奏最快時的感知半徑 radiusAt(1) 再加 1 公尺（預設 14 公尺）。
     * 感知半徑不分方向，又跟著節奏變大（3～13 公尺），站在範圍裡不屏息就會被察覺；起點放在最大半徑外，玩家才能自己決定什麼時候走近。
     * 畫面要顯示的數字（距離 d2、夾角 backAng、inZone、ready）從 hintSignals(g).guards 取；這次定格幾秒看 g.freeze。
     */
    function setupBackstabLab() {
      const A = altScene || { gx: 28, gz: 20, xMin: -Infinity };
      const gx = A.gx, gz = A.gz, face = yawTo(1, 0);
      const dist = radiusAt(1, false, K) + 1;
      g.player.x = Math.max(A.xMin, gx - dist); g.player.z = gz; g.player.yaw = face;
      for (const q of g.guards) {
        if (q.id === labGuard) Object.assign(q, { x: gx, z: gz, route: [{ x: gx, z: gz }], wp: 0, baseYaw: face, yaw: face, state: 'patrol', susp: 0, check: null, suspHist: [] });
        else { q.state = 'down'; q.active = false; }
      }
    }
    if (lab === 'backstab') setupBackstabLab();
    /** 12/2 ?lab=beatkey 的場景（約定第 6 節的簡化版）：第 2 區東西向大街（z 20）西端 (14, 20) 面朝東，衛兵全部放倒、出口擋住。巡邏衛兵、火盆之後再加。 */
    function setupBeatkeyLab() {
      const A = altScene || { px: 14, pz: 20 };
      g.player.x = A.px; g.player.z = A.pz; g.player.yaw = yawTo(1, 0);
      for (const q of g.guards) { q.state = 'down'; q.active = false; }
    }
    if (lab === 'beatkey') setupBeatkeyLab();
    /** 12/08 ?lab=gate：玩家站在門閂旁（往區起點方向退 0.6 公尺，在 LATCH_R 內）、面向門閂；衛兵照常巡邏。 */
    function setupGateLab() {
      const L = level.gate && level.gate.latch;
      if (!L) return;
      const s0 = level.zones[g.zone].start, dx = s0.x - L.x, dz = s0.z - L.z, dl = Math.hypot(dx, dz) || 1;
      g.player.x = L.x + dx / dl * 0.6; g.player.z = L.z + dz / dl * 0.6; g.player.yaw = yawTo(-dx, -dz);
      g.player.hidden = isHidden(g.player);
    }
    if (lab === 'gate') setupGateLab();
    if (lab === 'check') {
      setupCheckLab();
      /** 試驗場按鈕：在 (x, z) 製造一次被聽到（巡邏中的衛兵過來查看）。 */
      g.labNotice = function (x, z) {
        const q = g.guards.find((o) => o.id === labGuard);
        if (q && q.active && g.phase === 'play') enterCheck(q, g.time == null ? 0 : g.time, { x, z }, 'lab');
        return g;
      };
    }

    // ----- 移動與碰撞 -----
    function blocked(x, z, rad) {
      const open = openTerrain();
      for (const w of level.walls) {
        if (open && w.walkCore) { for (const r of w.walkCore) if (circleHitsRect(x, z, rad, r)) return true; continue; }
        if (circleHitsRect(x, z, rad, w)) return true;
      }
      return false;
    }
    function moveBody(b, dx, dz) {
      if (b === g.player && b.inBelly) {
        const r = bellyRect();
        b.x = Math.max(r.x0, Math.min(r.x1, b.x + dx));
        b.z = Math.max(r.z0, Math.min(r.z1, b.z + dz));
        return;
      }
      const ex = b === g.player ? huntedExitRect() : null;
      const stop = (x, z) => blocked(x, z, K.BODY_R) || (ex && circleHitsRect(x, z, K.BODY_R, ex) && !circleHitsRect(b.x, b.z, K.BODY_R, ex));
      const x0 = b.x, z0 = b.z;
      if (!stop(b.x + dx, b.z)) b.x += dx;
      if (!stop(b.x, b.z + dz)) b.z += dz;
      // 12/23：正對著細柱、火盆走（slim）會整個人頂住。走不到一半就改成繞著它的邊滑過去；沒有 slim 的地圖不進這一段
      const len = Math.hypot(dx, dz);
      if (!slims.length || len < 1e-9 || Math.hypot(b.x - x0, b.z - z0) > len / 2) return;
      const w = slims.find((o) => circleHitsRect(x0 + dx, z0 + dz, K.BODY_R, o));
      if (!w) return;
      const cx = x0 - (w.x0 + w.x1) / 2, cz = z0 - (w.z0 + w.z1) / 2, m = Math.hypot(cx, cz) || 1, side = cx * dz - cz * dx >= 0 ? 1 : -1;
      for (const s of [side, -side]) {
        const x = x0 - s * cz / m * len, z = z0 + s * cx / m * len;
        if (!stop(x, z)) { b.x = x; b.z = z; return; }
      }
    }
    const slims = level.walls.filter((w) => w.slim);
    /**
     * 12/07：被追時，矩形出口（缺口）對玩家像一道牆。
     * 以前被追時可以穿過缺口躲到下一區，甩掉追兵後區號還停在這一區、下一區的衛兵全不動、下一區的出口也不會觸發（卡死）。
     * 已經站在出口裡（同一幀才開始被追）時不擋，免得卡在裡面動不了。
     */
    function huntedExitRect() {
      if (!g.hunted || g.phase !== 'play' || (lab && lab !== 'belly') || openTerrain()) return null;   // 12/15 地形甲：被追時缺口不上鎖
      const Z = level.zones[g.zone];
      return Z && Z.exit && Z.exit.kind === 'rect' ? Z.exit.rect : null;
    }
    /** 12/15 地形甲：衛兵走向 (tx, tz)，跨區時經過缺口（navPoint）；回傳離最終目標還剩多遠。'zones' 模式等於 moveToward。 */
    function moveNav(q, tx, tz, speed, dt) {
      let n = navPoint(q, tx, tz);
      if (q.state === 'hunted') { if (K.HUNT_NAV) { const o = huntDetour(q, n, dt); n = o.to; speed *= o.mul; } }
      else if (K.GUARD_NAV) n = detour(q, n);
      if (n.x === tx && n.z === tz) return moveToward(q, tx, tz, speed, dt);
      moveToward(q, n.x, n.z, speed, dt);
      return Math.hypot(tx - q.x, tz - q.z);
    }
    // ----- 12/23 衛兵繞路：牆和東西的四角當路口，找最短的一條（只在直線走不通時才算，直線走得通時和以前逐幀相同） -----
    const navGraphs = {};
    /** 半徑 BODY_R 的身體沿直線 a→b 走，會不會碰到矩形。 */
    function sweepClear(ax, az, bx, bz, rects) {
      const r = K.BODY_R - 1e-3, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      for (const w of rects) {
        if (Math.max(ax, bx) < w.x0 - r || Math.min(ax, bx) > w.x1 + r || Math.max(az, bz) < w.z0 - r || Math.min(az, bz) > w.z1 + r) continue;
        if (segHitsRect(ax, az, bx, bz, { x0: w.x0 - r, x1: w.x1 + r, z0: w.z0, z1: w.z1 })
          || segHitsRect(ax, az, bx, bz, { x0: w.x0, x1: w.x1, z0: w.z0 - r, z1: w.z1 + r })) return false;
        for (const [cx, cz] of [[w.x0, w.z0], [w.x1, w.z0], [w.x0, w.z1], [w.x1, w.z1]]) {
          const u = l2 > 0 ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / l2)) : 0;
          if (Math.hypot(ax + dx * u - cx, az + dz * u - cz) < r) return false;
        }
      }
      return true;
    }
    function navGraph() {
      const open = openTerrain(), key = open ? 'open' : 'zones';
      if (navGraphs[key]) return navGraphs[key];
      const rects = level.walls.flatMap((w) => (open && w.walkCore ? w.walkCore : [w])), e = K.BODY_R + 0.06, nodes = [];
      for (const w of rects) for (const [x, z] of [[w.x0 - e, w.z0 - e], [w.x1 + e, w.z0 - e], [w.x0 - e, w.z1 + e], [w.x1 + e, w.z1 + e]]) if (!blocked(x, z, K.BODY_R)) nodes.push({ x, z, to: [] });
      for (let i = 0; i < nodes.length; i++) for (let j = 0; j < i; j++) {
        const a = nodes[i], b = nodes[j];
        if (!sweepClear(a.x, a.z, b.x, b.z, rects)) continue;
        const d = Math.hypot(a.x - b.x, a.z - b.z); a.to.push([j, d]); b.to.push([i, d]);
      }
      return (navGraphs[key] = { rects, nodes });
    }
    /** 從 a 到 b 的最短繞路：{ pts, len }；走不到（目標在牆裡、被圍住）回 null。 */
    function findPath(a, b) {
      const { rects, nodes } = navGraph();
      if (sweepClear(a.x, a.z, b.x, b.z, rects)) return { pts: [b], len: Math.hypot(b.x - a.x, b.z - a.z) };
      if (blocked(b.x, b.z, K.BODY_R - 1e-3)) return null;
      const n = nodes.length, D = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
      const end = nodes.map((p) => (sweepClear(p.x, p.z, b.x, b.z, rects) ? Math.hypot(p.x - b.x, p.z - b.z) : Infinity));
      nodes.forEach((p, i) => { if (sweepClear(a.x, a.z, p.x, p.z, rects)) D[i] = Math.hypot(p.x - a.x, p.z - a.z); });
      let best = Infinity, last = -1;
      for (;;) {
        let u = -1; for (let i = 0; i < n; i++) if (!done[i] && D[i] < best && (u < 0 || D[i] < D[u])) u = i;
        if (u < 0) break;
        done[u] = true;
        if (D[u] + end[u] < best) { best = D[u] + end[u]; last = u; }
        for (const [v, d] of nodes[u].to) if (D[u] + d < D[v]) { D[v] = D[u] + d; prev[v] = u; }
      }
      if (last < 0) return null;
      const pts = [b]; for (let i = last; i >= 0; i = prev[i]) pts.unshift({ x: nodes[i].x, z: nodes[i].z });
      return { pts, len: best };
    }
    /** 12/23 追殺與搜索的繞路：直線走得到就直走；走不到就繞，追殺中繞路可以放慢（HUNT_NAV_MUL）。 */
    function huntDetour(q, n, dt) {
      if (sweepClear(q.x, q.z, n.x, n.z, navGraph().rects)) { q.nav = null; return { to: n, mul: 1 }; }
      const chase = !q.search;
      const N = q.nav;
      if (N && N.pts.length > 1 && (N.x !== n.x || N.z !== n.z) && Math.hypot(N.x - n.x, N.z - n.z) < K.HUNT_NAV_STALE) n = { x: N.x, z: N.z };
      return { to: detour(q, n), mul: chase ? K.HUNT_NAV_MUL : 1 };
    }
    /** 衛兵走向 n 時，這一刻該朝哪一點走（沒被擋＝n 本身）。路徑記在 q.nav，目標沒變就沿用。 */
    function detour(q, n) {
      let N = q.nav;
      if (!N || N.x !== n.x || N.z !== n.z || Math.hypot(q.x - N.px, q.z - N.pz) > 1) {
        const P = findPath(q, n);
        N = q.nav = { x: n.x, z: n.z, pts: P ? P.pts : [n] };
      }
      while (N.pts.length > 1 && Math.hypot(N.pts[0].x - q.x, N.pts[0].z - q.z) < 0.03) N.pts.shift();
      N.px = q.x; N.pz = q.z;
      return N.pts.length > 1 ? N.pts[0] : n;
    }
    /** 查看要走到的點：直線走不通又繞太遠（超過直線的兩倍）或在牆裡，就走到擋住的地方為止，不頂著牆。 */
    function clipWalk(q, w) {
      if (!K.GUARD_NAV) return w;
      const d = Math.hypot(w.x - q.x, w.z - q.z), P = findPath(q, w);
      if (P && P.len <= 2 * d + 0.5) return w;
      let k = 1; const { rects } = navGraph();
      while (k > 0 && !sweepClear(q.x, q.z, q.x + (w.x - q.x) * k, q.z + (w.z - q.z) * k, rects)) k -= 0.05;
      k = Math.max(0, k);
      return { x: q.x + (w.x - q.x) * k, z: q.z + (w.z - q.z) * k };
    }
    function moveToward(b, tx, tz, speed, dt) {
      const dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz);
      if (d < 1e-6) return 0;
      const s = Math.min(d, speed * dt);
      b.yaw = yawTo(dx, dz);
      moveBody(b, dx / d * s, dz / d * s);
      return d - s;
    }
    /** 線段 a→b 是否穿過矩形 r（slab 法）。 */
    function segHitsRect(ax, az, bx, bz, r) {
      let u0 = 0, u1 = 1;
      for (const [a, d, lo, hi] of [[ax, bx - ax, r.x0, r.x1], [az, bz - az, r.z0, r.z1]]) {
        if (Math.abs(d) < 1e-12) { if (a < lo || a > hi) return false; continue; }
        let s0 = (lo - a) / d, s1 = (hi - a) / d;
        if (s0 > s1) { const k = s0; s0 = s1; s1 = k; }
        u0 = Math.max(u0, s0); u1 = Math.min(u1, s1);
        if (u0 > u1) return false;
      }
      return true;
    }
    /** 搭配動作 A2：蹲著時，衛兵到玩家之間有矮掩體（low: true）就看不到。 */
    function lowCover(q, pl) {
      for (const w of level.walls) if (w.low && segHitsRect(q.x, q.z, pl.x, pl.z, w)) return true;
      return false;
    }
    /** 12/15 地形甲：衛兵到玩家之間有一道高牆（不是矮掩體）＝看不到。牆有 walkCore 時用 walkCore（神殿柱子之間看得穿）。 */
    function wallBlocksSight(q, pl) {
      for (const w of level.walls) {
        if (w.low || w.slim) continue;               // slim＝細柱、火盆：擋身體，不擋視線
        const rs = w.walkCore || [w];
        for (const r of rs) if (segHitsRect(q.x, q.z, pl.x, pl.z, r)) return true;
      }
      return false;
    }
    /** 12/15 地形甲：鏡頭高度（台階上抬高）。規則判定不讀，只給畫面。 */
    function floorYAt(x, z) {
      let y = 0;
      for (const w of level.walls) if (w.walkSteps) for (const st of w.walkSteps) if (inRect(x, z, st) && st.y > y) y = st.y;
      return y;
    }
    /** 玩家站在哪一塊影子裡（名稱），不在影子裡 = null。木馬腹中算一塊。 */
    function shadowAt(pl) {
      if (pl.inBelly) return '木馬腹中';
      for (const s of level.shadows) if (inRect(pl.x, pl.z, s)) return s.name;
      return null;
    }
    /** 搭配動作第 8 節：久站影子時，暗示階梯往上推一階（至少第 2 階、有文字），提示這一區的下一步。只引導，不懲罰。 */
    function idleNudge() {
      const tgt = g.guards.find((q) => q.zone === g.zone && q.route.length === 1);   // 11/17：這一區的站崗衛兵（預設地圖的窄巷就是 g3a），不寫死 id
      const key = isBelly(g.zone) ? 'step' : teachOf(g.zone) === 'takedown' && tgt && tgt.active ? 'takedown' : isGate(g.zone) ? 'latch' : 'blind';
      const H = g.hints[key]; if (!H) return;
      H.fails = Math.max(H.fails + 1, 2); H.level = Math.min(3, H.fails); H.lastFail = g.time;
      emit('hint', ladderText(key, H.level, LADDER), { key, level: H.level, idle: true });
    }
    /** 走法試驗場 P2 的圈半徑＝這名衛兵聽得到踩歪腳步的距離（規則裡同一個常數，不另訂 MANUAL_R）。 */
    function manualR(q) { return q.state === 'checking' || q.state === 'hunted' ? K.SEARCH_STEP_R : K.MANUAL_STEP_R; }
    /**
     * 12/15 走法（MANUAL_TRIGGER 'light'）：現在要不要自己踩。
     *   任一衛兵燈亮（起疑、查看、高度警覺、追殺）→ 自己踩；背刺範圍內（衛兵背後扇形 MANUAL_BACKSTAB_R 內、他沒在追你）→ 自己踩；
     *   都沒有了 → 從那一刻起第 MANUAL_OFF_BEATS 下低鼓才切回自動走（g.manual.offAt）。g.manual.why：'light'｜'backstab'｜'linger'｜null。
     */
    function manualByLight(t) {
      const M = g.manual, pl = g.player;
      let why = null;
      if (g.guards.some((q) => q.active && engaged(q))) why = 'light';
      else if (!pl.inBelly && g.guards.some((q) => q.active && q.state === 'patrol' && dist2(q, pl) <= K.MANUAL_BACKSTAB_R && inBackArc(q, pl.x, pl.z, K))) why = 'backstab';
      if (why) { M.on = true; M.why = why; M.offAt = null; return true; }
      if (!M.on) return false;
      if (M.offAt == null) {
        const nb = bassBeatNear(t, g.bass.anchor, K.BASS_PERIOD, K.BASS_WIN).next;
        M.offAt = nb + (Math.max(1, K.MANUAL_OFF_BEATS) - 1) * K.BASS_PERIOD;
      }
      if (t >= M.offAt - 1e-9) { M.on = false; M.why = null; M.offAt = null; return false; }
      M.why = 'linger';
      return true;
    }
    function isHidden(pl) {
      if (pl.inBelly) return true;
      for (const s of level.shadows) if (inRect(pl.x, pl.z, s)) return true;
      return false;
    }
    const dist3 = (q, pl) => Math.hypot(q.x - pl.x, q.z - pl.z, pl.y || 0);
    const dist2 = (q, pl) => Math.hypot(q.x - pl.x, q.z - pl.z);

    // ----- 狀態轉換 -----
    function fail(reason, code) {
      if (g.phase !== 'play') return;
      g.phase = 'fail'; g.failReason = reason; g.failCode = code || null;
      // 11/28 第 4 節：只講最早那一件事；連續被抓計數（同一區才累加）
      const fromCode = code ? String(code).replace(/^(caught|belly)_/, '') : null;
      g.failCause = slipChain[0] || fromCode || 'seen';
      g.failLine = failLineFor(g.failCause, K);
      g.failKind = failKindOf(g.failCause);   // 12/08 'heard'／'seen'／null，給聲音重來時演一次
      if (g.causeFails.zone !== g.zone) g.causeFails = { zone: g.zone, n: {} };
      const nc = g.causeFails.n[g.failCause] = (g.causeFails.n[g.failCause] || 0) + 1;
      g.failHowLevel = failHowLevelFor(nc, K);
      g.failHowLine = failHowLineFor(g.failCause, g.failHowLevel, K);
      if (g.failStreak.zone === g.zone) g.failStreak.n++; else g.failStreak = { zone: g.zone, n: 1 };
      refreshAid();
      emit('sfx', 'caught'); emit('msg', reason);
    }
    function makeSuspicious(q, t) {
      if (q.state !== 'patrol') return;
      if (!K.MOVES_MODE) slip(suspWhy || 'seen');
      // 第 13 節：開關開著時沒有起疑與安撫，改成過來查看你當時的位置（追殺中才注意到你的也一樣）
      if (K.MOVES_MODE) { enterCheck(q, t, { x: g.player.x, z: g.player.z }, g.hunted ? 'hunt' : 'susp'); return; }
      if (behindPlayer(q)) hintFail('listen');
      q.state = 'suspicious'; q.susp = 1;
      q.lookAt = { x: g.player.x, z: g.player.z };
      if (!g.panic.active) {
        g.panic.active = true; g.panic.start = t; g.panic.count = 0; g.panic.lastPress = null;
        g.bass.anchor = t + K.BASS_LEAD;
        if (K.STEADY_MODE) { const b = steadyBeats(g.bass.anchor, g.bass.anchor + K.BASS_PERIOD + 1e-6, g)[0]; if (b) g.bass.anchor = b.t; }   // 穩鼓不重新起算：低鼓改成對齊它
        refreshBass(t); // 同一幀就換成新網格的下一拍
        emit('sfx', 'alert');
      }
      q.calm = g.panic.count;
      hint('panic');
    }
    function makeAlerted(q, t, cause) {
      if (!q || q.state !== 'patrol') return;
      // 第 13 節：開關開著時沒有高度警覺，改成過來查看（聽到的是聲音的位置＝你當時的位置）
      if (K.MOVES_MODE) { enterCheck(q, t, { x: g.player.x, z: g.player.z }, g.hunted ? 'hunt' : cause); return; }
      if (cause === 'move_high') hintFail('blind');
      q.state = 'alerted';
      q.susp = K.ALERTED_SUSP;
      q.alertUntil = t + K.ALERTED_DURATION;
      q.lookAt = { x: g.player.x, z: g.player.z };
      emit('sfx', 'alerted', { id: q.id, cause: cause || null });
      // 11/10 複審：之前 msg 和 hint 都發 HTXT.alerted，同一句出現兩次。改成 msg 說「發生了什麼」（每次進入都發，
      // 只有腳步露聲才有；大聲沒有另外的訊息），hint 說「接下來怎麼辦」（第一次）。
      if (cause === 'move_high') emit('msg', MOVE_HIGH_MSG);
      if (cause === 'run') emit('msg', RUN_MSG);
      hint('alerted');
    }
    /**
     * 第 13 節：衛兵過來查看 pos（引起注意的位置）。轉向 CHECK_TURN 秒 → 朝 pos 最多走 CHECK_WALK 公尺（巡邏速度）
     * → 停 CHECK_LISTEN 秒左右轉頭聽 → 走回開始查看的位置，回到巡邏（CALM_GRACE 秒內不累積疑心）。
     * 同一名衛兵 CALM_MEMORY 秒內第 CALM_MEMORY_N 次被注意到：不查看，直接追殺。
     * cause：susp（疑心滿）｜move_high｜run｜loud｜call（追殺開始的喊聲）｜hunt（追殺中才注意到）｜lab（試驗場按鈕）。
     */
    function enterCheck(q, t, pos, cause) {
      if (!q || q.state !== 'patrol') return;
      slip(cause === 'susp' ? (suspWhy || 'seen') : cause);
      q.suspHist = (q.suspHist || []).filter((x) => t - x < K.CALM_MEMORY);
      if (cause !== 'call') q.suspHist.push(t);   // 第 15.3 節：喊聲叫來的不算「同一人第三次」
      if (q.suspHist.length >= K.CALM_MEMORY_N) {
        q.suspHist = [];
        startHunt(q, cause === 'run' || cause === 'loud' || cause === 'move_high' ? cause : 'seen', CHECK_AGAIN_MSG);
        return;
      }
      const dx = pos.x - q.x, dz = pos.z - q.z, d = Math.hypot(dx, dz);
      // 第 17.2 節：最多走 CHECK_WALK，而且離目標 CHECK_STOP_R 就停（不走到你身上）
      const k = cause === 'call' && K.CALL_LOOK_ONLY ? 0 : d > 1e-6 ? Math.min(K.CHECK_WALK, Math.max(0, d - K.CHECK_STOP_R)) / d : 0;
      const walkTo = clipWalk(q, { x: q.x + dx * k, z: q.z + dz * k });
      q.state = 'checking'; q.susp = K.CHECK_SUSP0; q.calm = 0;
      q.check = { target: { x: pos.x, z: pos.z }, walkTo, home: { x: q.x, z: q.z }, phase: 'turn', from: t, until: t + K.CHECK_TURN,
        yaw0: q.yaw, yaw1: d > 1e-6 ? yawTo(dx, dz) : q.yaw, cause, stuckT: 0, susp: K.CHECK_SUSP0, breathAt: -1e9 };
      q.lookAt = { x: pos.x, z: pos.z };
      // check_start 就是轉向開始的那一刻（聲音：短促的疑問聲）；susp＝疑心起點
      emit('sfx', 'check_start', { id: q.id, x: pos.x, z: pos.z, walkTo: { x: walkTo.x, z: walkTo.z }, cause, susp: K.CHECK_SUSP0 });
      if (CHECK_MSG[cause]) emit('msg', CHECK_MSG[cause]);
      hint('check');
    }
    /** 第 15 節：查看中聽到聲音 → 改朝聲音的位置走（從他現在的位置最多 CHECK_WALK 公尺；轉向不再判定一次，直接走）。 */
    function retargetCheck(q, t, pos, why) {
      const C = q.check;
      const dx = pos.x - q.x, dz = pos.z - q.z, d = Math.hypot(dx, dz);
      const k = d > 1e-6 ? Math.min(K.CHECK_WALK, Math.max(0, d - K.CHECK_STOP_R)) / d : 0;   // 改目標時最近也只到 CHECK_STOP_R
      C.target = { x: pos.x, z: pos.z }; C.walkTo = clipWalk(q, { x: q.x + dx * k, z: q.z + dz * k });
      if (C.phase !== 'turn') { C.phase = 'walk'; C.stuckT = 0; }
      q.lookAt = { x: pos.x, z: pos.z };
      if (why !== 'breath' || t - C.breathAt > 1) emit('sfx', 'check_retarget', { id: q.id, x: pos.x, z: pos.z, why, susp: C.susp });
      if (why === 'breath') C.breathAt = t;
    }
    /** cause：CAUSES 的代號；reason：當下的訊息。 */
    function startHunt(q, cause, reason, o2) {
      cause = cause || 'seen';
      slip(cause);
      // 暗示階梯：亂動 → 驟降；安撫失敗 → 安撫；被背後的衛兵發現 → 聽聲辨位（大聲的喘氣、門閂在發聲的地方就算過了）
      if (cause === 'move_high') hintFail('blind');
      else if (/^calm_/.test(cause)) hintFail('calm');
      if (q && behindPlayer(q)) hintFail('listen');
      if (g.player.inBelly) { fail(CZ[cause] + '——你在木馬裡被發現了。', 'belly_' + cause); return; }
      if (!g.hunted) huntCause = cause;
      const pl = g.player;
      const wasHunted = g.hunted;
      const tNow = g.time;
      for (const o of g.guards) {
        if (!o.active) continue;
        // 第 12 節：追殺已經開始後（開關開），只有發現你的這一名加入；被喊聲叫到的高度警覺衛兵要再犯才加入
        const join = o === q || (!(K.MOVES_MODE && wasHunted) && (o.state === 'suspicious' || o.state === 'alerted' || o.state === 'checking'));
        if (join) {
          o.state = 'hunted'; o.susp = 1; o.lastKnown = { x: pl.x, z: pl.z }; o.calm = 0;
          o.knownAt = tNow; o.search = null; o.stuckT = 0; o.check = null;
        }
      }
      if (K.MOVES_MODE) g.huntKnownAt = tNow;
      g.huntKnownIdx = g.cycle.index;
      if (mgs()) { g.huntPhase = 'hunt'; g.huntCount = { phase: 'hunt', n: 0, lose: K.HUNT_LOSE_CYCLES, search: K.SEARCH_CYCLES }; }
      // 第 17.2 節：追殺一開始先喊一聲，HUNT_START_DELAY 秒內追兵站著不動（玩家的反應時間）
      if (K.MOVES_MODE && !wasHunted) g.huntStartUntil = tNow + K.HUNT_START_DELAY;
      clearPanic();
      g.hunted = true; g.stillT = 0; g.huntSteps = 0; g.huntSlowUntil = 0; g.huntIdleT = 0;
      g.cycle.nextFake = false;   // 追殺中不要假驟降（擺脫要靠真的盲區判斷時機）
      // 12/15 補救拍（mgs）：第一次被發現先不追——下一下低鼓（至少 REFLEX_LEAD 秒後）踩準就壓下騷動；這段時間追兵站著喊
      let reflexOpen = false;
      if (mgs() && !wasHunted && g.reflexLeft > 0 && K.MOVES_MODE && !(o2 && o2.noReflex)) {
        let at = bassBeatNear(tNow + K.REFLEX_LEAD, g.bass.anchor, K.BASS_PERIOD, K.BASS_WIN).next;
        // 1/1 只踩穩鼓時：低鼓 2.4 秒一下、穩鼓 0.75 秒一下，大圈常縮在兩下穩鼓中間，照著鼓踩反而失敗。挪到離那下低鼓最近的穩鼓（最多差半拍，等待平均不變），判定窗不變
        if (K.STEADY_MODE) {
          let near = null;
          for (const b of steadyBeats(Math.max(tNow + K.REFLEX_LEAD, at - K.BASS_PERIOD), at + K.BASS_PERIOD, g)) if (near == null || Math.abs(b.t - at) < Math.abs(near - at)) near = b.t;
          if (near != null) at = near;
        }
        g.reflexLeft--; reflexOpen = true;
        g.reflex = { at, win: K.REFLEX_WIN, from: tNow, id: q ? q.id : null, reason: reason || null };
        g.huntStartUntil = Math.max(g.huntStartUntil || 0, at + K.REFLEX_WIN);
        emit('sfx', 'reflex_open', { at, win: K.REFLEX_WIN, id: q ? q.id : null, x: q ? q.x : pl.x, z: q ? q.z : pl.z });
        emit('msg', '被發現了——下一下低鼓踩準，還來得及！');
      }
      if (!wasHunted && !reflexOpen) { emit('sfx', 'hunt'); if (reason) emit('msg', reason); }
      // 第 12 節第 7 點：追殺開始時發現你的那一名喊一聲；HUNT_CALL_R 內還在巡邏的衛兵進高度警覺、轉向喊聲
      if (K.MOVES_MODE && !wasHunted) {
        let caller = q && q.state === 'hunted' ? q : null;
        if (!caller) for (const o of g.guards) if (o.active && o.state === 'hunted' && (!caller || dist2(o, pl) < dist2(caller, pl))) caller = o;
        if (caller) {
          const called = [];
          for (const o of g.guards) {
            if (!o.active || o.state !== 'patrol' || Math.hypot(o.x - caller.x, o.z - caller.z) > K.HUNT_CALL_R) continue;
            enterCheck(o, tNow, { x: caller.x, z: caller.z }, 'call');   // 第 13 節：被喊聲驚動的過來查看喊聲的位置
            if (o.state === 'checking') called.push(o.id);
          }
          emit('sfx', 'hunt_call', { x: caller.x, z: caller.z, id: caller.id, called, delay: K.HUNT_START_DELAY });   // delay：追兵站著不動的空檔（喊聲、火把猛地變紅）
        }
      }
      hint('hunted');
    }
    /** 12/15 補救拍成功：追兵以為聽錯了，回去巡邏（這一下不算甩掉追殺，不發 escape）。err＝離那一下低鼓幾秒（正＝晚）。 */
    function reflexOk(t, err) {
      const R0 = g.reflex; g.reflex = null;
      for (const o of g.guards) if (o.state === 'hunted') { o.state = 'patrol'; o.susp = 0; o.grace = K.CALM_GRACE; o.lastKnown = null; o.search = null; o.suspHist = []; }
      g.hunted = false; g.stillT = 0; g.huntSteps = 0; huntCause = null; g.huntStartUntil = null; g.huntPhase = null; g.huntCount = null;
      emit('sfx', 'reflex_ok', { at: R0.at, err, id: R0.id });
      emit('msg', '踩在鼓上——衛兵以為自己聽錯了。');
    }
    /** 12/15 補救拍失敗：追殺照常開始（補上原本的 hunt 聲音與訊息）。err＝按太早或太晚幾秒，沒按＝null。 */
    function reflexMiss(t, err) {
      const R0 = g.reflex; g.reflex = null;
      g.huntStartUntil = Math.min(g.huntStartUntil == null ? t : g.huntStartUntil, t);
      g.huntKnownIdx = g.cycle.index;
      emit('sfx', 'reflex_miss', { at: R0.at, err, id: R0.id });
      emit('sfx', 'hunt'); if (R0.reason) emit('msg', R0.reason);
    }
    function endHunt() {
      for (const o of g.guards) if (o.state === 'hunted') { o.state = 'patrol'; o.susp = 0; o.grace = K.CALM_GRACE; o.lastKnown = null; o.search = null; }
      g.hunted = false; g.stillT = 0; g.huntSteps = 0; g.huntSlowUntil = 0; g.huntIdleT = 0; huntCause = null; g.huntStartUntil = null;
      g.huntPhase = null; g.huntCount = null; g.reflex = null;
      emit('sfx', 'escape'); emit('msg', mgs() ? '警戒解除，衛兵回去巡邏了。' : '追兵走遠了。');
    }
    /**
     * 第 12 節第 1 點：追兵到了消失點 v 之後的搜索路線（固定）：v → 影子中心 → 影子「最遠端」。
     * 影子：包含 v 的那一塊，沒有就取離 v 最近的一塊（矩形距離 3 公尺內）；都沒有就只在 v 環顧。
     * 最遠端：從 v 經過中心的射線穿出影子的那一點（往內縮 0.3 公尺）；v 就在中心時取離 v 最遠的角。
     */
    function searchRoute(v) {
      let best = null, bd = 1e9;
      for (const s of level.shadows) {
        const cx = Math.max(s.x0, Math.min(v.x, s.x1)), cz = Math.max(s.z0, Math.min(v.z, s.z1));
        const d = Math.hypot(cx - v.x, cz - v.z);
        if (d < bd) { bd = d; best = s; }
      }
      if (!best || bd > 3) return [{ x: v.x, z: v.z }];
      const ins = 0.3, x0 = best.x0 + ins, x1 = best.x1 - ins, z0 = best.z0 + ins, z1 = best.z1 - ins;
      const c = { x: (best.x0 + best.x1) / 2, z: (best.z0 + best.z1) / 2 };
      let dx = c.x - v.x, dz = c.z - v.z;
      const l = Math.hypot(dx, dz);
      let far;
      if (l < 0.1) {
        far = null; let fd = -1;
        for (const [x, z] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) { const d = Math.hypot(x - v.x, z - v.z); if (d > fd) { fd = d; far = { x, z }; } }
      } else {
        dx /= l; dz /= l;
        let sMax = Infinity;
        if (dx > 1e-9) sMax = Math.min(sMax, (x1 - c.x) / dx); else if (dx < -1e-9) sMax = Math.min(sMax, (x0 - c.x) / dx);
        if (dz > 1e-9) sMax = Math.min(sMax, (z1 - c.z) / dz); else if (dz < -1e-9) sMax = Math.min(sMax, (z0 - c.z) / dz);
        sMax = Math.max(0, sMax);
        far = { x: c.x + dx * sMax, z: c.z + dz * sMax };
      }
      const rt = [{ x: v.x, z: v.z }, c, far];
      return K.HUNT_NAV ? rt.filter((w, i) => !i || !blocked(w.x, w.z, K.BODY_R)) : rt;   // 會繞路時，落在牆裡、走不到的點不去
    }

    // ----- 每幀 -----
    function normInput(i) {
      i = i || {};
      return {
        yaw: Number.isFinite(i.yaw) ? i.yaw : null,
        mx: +i.mx || 0, mz: +i.mz || 0,
        breath: !!i.breath, dash: !!i.dash, takedown: !!i.takedown, calm: !!i.calm,
        calmAt: Number.isFinite(i.calmAt) ? i.calmAt : null,
        actAt: Number.isFinite(i.actAt) ? i.actAt : null,   // 按鍵當下的音訊時間（衝刺、暗殺、門閂、安撫用）
        moveAt: Number.isFinite(i.moveAt) ? i.moveAt : null,   // 方向鍵按下當下的音訊時間（起步那一步的合拍判定用；畫面層給，沒有就用幀時間）
        interact: !!i.interact, start: !!i.start,
        run: !!i.run, crouch: !!i.crouch,   // 搭配動作：Shift、Alt 是否按住（dash 仍是「按下那一刻」）
        // 12/2 節拍鍵：空白鍵剛按下／按下的音訊時間／剛放開、右鍵按著（立刻屏息）。HOP_MODE、RUN_BIND_MODE 都關著時規則不讀
        beatTap: !!i.beatTap, beatTapAt: Number.isFinite(i.beatTapAt) ? i.beatTapAt : null, beatUp: !!i.beatUp, breathNow: !!i.breathNow,
        bellyHold: !!i.bellyHold,   // 12/24 基本操作引導還在教：腹中的格數、踩歪次數、保底倒數都先不算
        bellyOpen: !!i.bellyOpen,   // 12/20 教學 A：畫面的 Esc 略過，同伴立刻開門
        lag: Number.isFinite(i.lag) ? Math.max(0, Math.min(0.5, i.lag)) : 0,   // 1/1 聲音晚幾秒才到耳朵：補救拍「沒按」要多等這麼久才算，藍牙耳機照著聽到的鼓踩才來得及
        foot: i.foot === 'L' || i.foot === 'R' ? i.foot : null, footAt: Number.isFinite(i.footAt) ? i.footAt : null   // 12/21 左右腳：這一幀按下的腳鍵與時間
      };
    }
    // ----- 循環時鐘（越危險越快） -----
    function nearestGuardDist() {
      let d = Infinity;
      for (const q of g.guards) if (q.active) d = Math.min(d, dist3(q, g.player));
      return d;
    }
    function cycleTarget() {
      if (BLAB && BLAB.cycle === 'fixed') return K.CYCLE;
      if (paceOn() && K.DYNAMIC) {   // 12/14 新節奏：起疑、追殺照舊立刻換；其他時候用 updatePace 平滑好的 sT
        if (g.phase === 'play' && g.hunted) return K.CYCLE_HUNT;
        if (g.phase === 'play' && g.panic.active) return K.CYCLE_ALERT;
        return PACE.sT;
      }
      return cycleTargetFor({
        dist: nearestGuardDist(), zone: tierOf(g.zone),
        hunted: g.phase === 'play' && g.hunted,
        alert: g.phase === 'play' && g.panic.active
      }, K);
    }
    /** 假驟降：相位跳回 0 時抽下一次交接（這一次是假的就不抽，不會連續）。 */
    function rollFake() {
      const c = g.cycle;
      c.fake = K.COVER_MODE ? false : c.nextFake;   // 殘響掩護：每次交接都無縫，沒有「假」可言
      c.nextFake = false;
      if (K.COVER_MODE || !K.FAKE || c.fake || g.phase !== 'play' || tierOf(g.zone) < K.FAKE_FROM_ZONE || g.hunted || g.panic.active) return;
      c.nextFake = rng() < 1 / Math.max(1, K.FAKE_EVERY - 1);
    }
    /** 首幀或重來：T 直接等於目標，相位照 t0 對齊。 */
    function snapClock(t) {
      const c = g.cycle;
      c.fake = false; c.nextFake = false;
      c.targetT = cycleTarget(); c.T = c.targetT;
      const u = (t - c.t0) / c.T;
      c.index = Math.floor(u); c.p = u - c.index;
      if (c.p >= 1 - 1e-12) { c.p = 0; c.index++; }
      c.start = t - c.p * c.T;
    }
    function gateNear() {
      const L = level.gate && level.gate.latch, pl = g.player || {};
      return !!(g.phase === 'play' && isGate(g.zone) && L && !(g.gate && g.gate.open) && Math.hypot(pl.x - L.x, pl.z - L.z) <= K.LATCH_R * 2.5);
    }
    /**
     * 1/1 換節奏玩法（整關、試驗場都能用，只給要改的欄位）：steady 腳步只認穩鼓、push 加速跟 'dist'｜'stir'、bar 小節制、ret 最響一擊時加速那組回到穩鼓速度。
     * 不重來；一圈從現在的相位接下去。
     */
    g.setRhythm = function (o) {
      o = o || {};
      if (o.steady != null) K.STEADY_MODE = !!o.steady;
      if ((o.push === 'dist' || o.push === 'stir') && o.push !== K.PACE_BY) { g.stir = { v: 0, why: '', dv: 0 }; K.PACE_BY = o.push; }
      if (o.bar != null && !!o.bar !== !!K.BAR_MODE) { K.BAR_MODE = !!o.bar; g.cycle.bar = null; if (ILAB) ILAB.hold = null; }
      if (o.ret != null) K.BAR_RETURN = !!o.ret;
      if (o.accel != null) K.BAR_ACCEL = accelBeats(o.accel);
      if (K.BAR_MODE) K.STEADY_MODE = true; else K.BAR_RETURN = false;
      K.RISSET_M = K.BAR_RETURN ? returnM(K) : baseM;
      return g;
    };
    /** 小節制：下一圈幾拍。只在換圈那一刻採用；走動看整圈（踩步之間會停一下，不能只看那一瞬間）。 */
    function pickBar() {
      const pl = g.player, B = g.cycle.bar;
      if (ILAB && ILAB.hold) return ILAB.hold;
      if (g.phase !== 'play') return K.BAR_FAR;
      if (g.hunted) return K.BAR_HUNT;
      if (g.panic.active || g.guards.some((q) => q.active && q.state !== 'patrol' && q.state !== 'down')) return K.BAR_ALERT;
      if (gateNear()) return K.BAR_NEAR;   // 城門門閂前
      if (pl.hidden || nearestGuardDist() >= K.BAR_NEAR_M) return K.BAR_FAR;
      return (B && (B.moved || B.len <= K.BAR_NEAR)) ? K.BAR_NEAR : K.BAR_FAR;   // 整圈都不動：不變急
    }
    /** 小節制的時鐘：一圈＝整數拍，拍子的格線永遠從 c.t0 數，途中不伸縮。中途切進來時從現在的相位接，不會憑空多一次最響一擊。 */
    function advanceBar(t) {
      const c = g.cycle, at = (n) => c.t0 + n * K.BAR_BEAT;
      if (!c.bar) {
        const len = pickBar(), n = Math.floor((t - c.t0) / K.BAR_BEAT + 1e-6);
        c.bar = { from: n - (clockT == null ? 0 : Math.max(1, Math.min(len - 1, Math.round(c.p * len)))), len, prev: null, moved: false };
      }
      if (g.player.moving) c.bar.moved = true;
      while (t >= at(c.bar.from + c.bar.len) - 1e-9) {
        const B = c.bar;
        c.bar = { from: B.from + B.len, len: pickBar(), prev: { from: B.from, len: B.len }, moved: false };
        c.index++;
      }
      clockT = t; c.fake = false; c.nextFake = false;
      c.T = c.targetT = c.bar.len * K.BAR_BEAT; c.start = at(c.bar.from);
      c.p = Math.max(0, Math.min(1 - 1e-9, (t - c.start) / c.T)); PACE.sT = c.T;
    }
    /** 照實際經過的音訊時間推進相位：每段 ≤ MAX_DT，T 每秒最多變 CYCLE_RATE，p += h ÷ T。 */
    function advanceClock(t) {
      const c = g.cycle;
      if (K.BAR_MODE) { advanceBar(t); return; }
      if (clockT == null) { snapClock(t); clockT = t; return; }
      let el = t - clockT;
      c.targetT = cycleTarget();
      if (el <= 0) return;
      clockT = t;
      if (el > K.CLOCK_MAX_GAP) {
        c.T = c.targetT;
        const u = c.p + el / c.T, w = Math.floor(u);
        c.p = u - w; c.index += w;
        if (w > 0) { c.start = t - c.p * c.T; c.nextFake = false; rollFake(); }
        return;
      }
      let ts = t - el;
      while (el > 1e-12) {
        const h = Math.min(el, K.MAX_DT);
        const maxd = c.T * K.CYCLE_RATE * h;
        c.T += Math.max(-maxd, Math.min(maxd, c.targetT - c.T));
        const np = c.p + h / c.T;
        if (np >= 1) { c.start = ts + (1 - c.p) * c.T; c.index++; c.p = np - 1; rollFake(); }
        else c.p = np;
        ts += h; el -= h;
      }
    }
    function updateClock(t) {
      advanceClock(t);
      const c = g.cycle;
      const BL = K.BLIND_LEN;
      c.alertBlind = g.phase === 'play' && g.panic.active && !g.hunted;
      if (c.alertBlind) {
        const ab = alertBlindAt(t, g.bass.anchor, K.BASS_PERIOD, K);
        c.blind = ab.blind; c.blindId = 'b' + ab.k + '@' + g.bass.anchor;
        c.blindFrom = ab.from; c.blindTo = ab.to;
      } else {
        c.blind = !c.fake && t >= c.start - 1e-9 && t - c.start < BL;
        c.blindId = 'c' + c.index;
        if (c.blind) { c.blindFrom = c.start; c.blindTo = c.start + BL; }
        else {   // 下一段（預估）；下一次交接是假驟降就再晚一個循環（假驟降不會連續）
          c.blindFrom = t + (1 - c.p) * c.T + (c.nextFake ? c.T : 0); c.blindTo = c.blindFrom + BL;
        }
      }
      c.desync = c.p > K.DESYNC_P;
      c.anchor = { t, p: c.p, T: c.T, index: c.index, start: c.start };
      c.accel = null;
      if (accelOn(K)) {   // 加速那組自己的時鐘：只看時間，平常、起疑、被追都不變、不重來
        const AT = K.BAR_ACCEL * K.BAR_BEAT, u = (t - c.t0) / AT, i = Math.floor(u + 1e-9);
        c.accel = { t, p: Math.max(0, u - i), T: AT, index: i, start: c.t0 + i * AT, t0: c.t0 };
      }
      g.barInfo = barInfo(t, g);   // 小節制：規則時間的第幾拍（沒開＝null）；畫面要用聽到的時間再問一次 RissetRules.barInfo
      g.danger = dangerOf(g);
      g.fire = fireBrightness(g);
      refreshAid();
      refreshBass(t);
    }

    g.step = function (t, input) {
      const inp = normInput(input);
      const dt = last == null ? 0 : Math.max(0, Math.min(K.MAX_DT, t - last));
      last = t; g.time = t;
      updateClock(t);
      if (g.phase === 'intro') { if (inp.start) g.start(); return g; }
      if (g.phase !== 'play') {
        // C3 結尾鏡頭（HORSE_MODE，第 3 節）：城門開了（phase 已是 win、通關時間算到開門那一刻），循環時鐘照走；
        // 下一個掩護窗一開始，發 horse_signal {x, z}（木馬中心），畫面趁這一擊演同伴從暗門落地。畫面要在 win 之後繼續呼叫 step。
        if (K.HORSE_MODE && g.phase === 'win' && g.gate.open && !horseSignalSent) {
          const b = !!g.cycle.blind;
          if (b && !horsePrevBlind) {
            horseSignalSent = true;
            const h = level.horse;
            emit('sfx', 'horse_signal', { x: (h.x0 + h.x1) / 2, z: (h.z0 + h.z1) / 2 });
          }
          horsePrevBlind = b;
        }
        g.alarm = g.phase === 'fail' ? 1 : 0;
        return g;
      }

      const pl = g.player, c = g.cycle, p = c.p, blind = c.blind;
      if (huntLabPending) {
        huntLabPending = false;
        const hq = g.guards.find((q) => q.id === labGuard);
        if (hq && hq.active) startHunt(hq, 'seen', '追兵從背後衝過來了！');
      }
      if (inp.yaw != null) pl.yaw = inp.yaw;
      // 按鍵的判定時間：按鍵當下的音訊時間（畫面層給 actAt），沒有才用幀時間；不會晚於本幀
      // 再扣本局校準偏差（inputOffsetMs，11/24）；偏差為 0 時 x − 0 === x，結果和改前逐位元相同。沒有 actAt（幀時間）不扣。
      const offS = inputOffsetSec(g);
      const actT = inp.actAt != null ? Math.min(inp.actAt - offS, t) : t;
      // 起步那一步（方向鍵）的判定時間：和其他按鍵同一套——按下當下的音訊時間扣校準偏差；沒給 moveAt 時用幀時間、不扣（和 actT 同一慣例）
      const moveT = inp.moveAt != null ? Math.min(inp.moveAt - offS, t) : t;
      // 12/21 左右腳：這一幀按下的腳鍵（'L'／'R'）與按下時間（扣校準偏差）
      const footNow = K.FEET_MODE && (inp.foot === 'L' || inp.foot === 'R') ? inp.foot : null;
      const footT = footNow ? (inp.footAt != null ? Math.min(inp.footAt - offS, t) : t) : null;
      // 12/15 補救拍（mgs 第 2 點）：被發現後等那一下低鼓。踩一步（新按下方向鍵）或點空白鍵，判定時間落在 at ± win 內＝壓下騷動；
      //   太早按（at − win 之前 0.5 秒內以外的不算按，只看第一下）或過了 at + win 都沒按＝補救失敗，追殺照常開始。
      {
        const dirNow = Math.hypot(inp.mx || 0, inp.mz || 0) > 1e-6, brNow = !!(inp.breath || inp.beatTap);
        const R0 = g.reflex;
        if (R0 && g.phase === 'play') {
          let press = null;
          if (footNow) press = footT;                       // 12/21 左右腳：踩一下腳鍵也算補救
          else if (dirNow && !reflexPrev.dir && !K.FEET_MODE) press = moveT;
          else if (brNow && !reflexPrev.breath) press = inp.beatTap && inp.beatTapAt != null ? Math.min(inp.beatTapAt - offS, t) : actT;
          if (press != null && press < R0.at - R0.win - 0.5) press = null;   // 剛被發現時的慌亂按鍵不算
          if (press != null && Math.abs(press - R0.at) <= R0.win + 1e-9) reflexOk(t, press - R0.at);
          else if (press != null || t > R0.at + R0.win + inp.lag + 1e-9) reflexMiss(t, press == null ? null : press - R0.at);
        }
        reflexPrev = { dir: dirNow, breath: brNow };
      }
      // 12/2 節拍鍵：任一開關開著時，空白鍵按下先當「點」，按住超過 TAP_MAX 才算屏息；右鍵（breathNow）立刻屏息。都關著時 breathIn 就是 inp.breath
      const beatKey = !!((K.HOP_MODE && (!K.HOP_HUNT_ONLY || g.hunted)) || (K.MOVES_MODE && K.RUN_BIND_MODE && K.RUN_BIND_MODE !== 'off'));
      let breathIn = inp.breath, tapPress = null, tapRelease = null;
      if (beatKey) {
        if (inp.beatTap) { pl.tap = { at: inp.beatTapAt != null ? Math.min(inp.beatTapAt - offS, t) : t, done: false, breath: false }; tapPress = pl.tap; }
        const T0 = pl.tap;
        if (T0 && !T0.breath && !inp.beatUp && t - T0.at >= K.TAP_MAX - 1e-9) T0.breath = true;   // 按住不放：變成屏息，不算踩歪
        if (T0 && inp.beatUp) { if (!T0.breath && t - T0.at < K.TAP_MAX - 1e-9) tapRelease = T0; pl.tap = null; }
        const tapping = !!(pl.tap && !pl.tap.breath) || !!tapRelease;
        breathIn = !!inp.breathNow || (!!inp.breath && !tapping);
      }
      /** 時間 tt 是否算盲區：真盲區本身，或真盲區開始前 BLIND_LEAD_GRACE 秒內（假驟降前 blindFrom 在再下一輪，自然沒有寬限）。 */
      const blindLike = (tt) => {
        if (c.alertBlind) return alertBlindAt(tt, g.bass.anchor, K.BASS_PERIOD, K).blind;
        if (!c.fake && tt >= c.start - 1e-9 && tt - c.start < K.BLIND_LEN) return true;
        // 12/23：按鍵時間（扣了輸出延遲與校準偏差）落在這一圈開始之前，但處理它的這一幀已經換到新一圈：照前沿寬限算。
        //   原本下一行要求「本幀不在盲區」，剛換圈的那一幀一定在盲區，寬限內的按鍵就被漏掉（門閂、衝刺、背後下手都會）。
        if (!c.fake && blind && tt < c.start && c.start - tt <= K.BLIND_LEAD_GRACE + 1e-9) return true;
        return !blind && tt < c.blindFrom && c.blindFrom - tt <= K.BLIND_LEAD_GRACE + 1e-9;
      };
      const lead = !blind && !c.alertBlind && blindLike(t);   // 本幀在盲區前沿的寬限裡（移動照盲區規則）
      g.alerted = false;
      /** 時間 tt 的相位（本幀外推，門閂用）。 */
      const pAt = (tt) => Math.max(0, Math.min(1, p + (tt - t) / c.T));
      // 盲區預告：循環最後 PRE_BLIND 秒發一次
      // 假驟降之前不預告（聽得出差別：沒有預告音就不是真的斷）
      if (!c.alertBlind && !c.nextFake && (1 - p) * c.T <= K.PRE_BLIND + 1e-9 && preBlindCycle !== c.index) {
        preBlindCycle = c.index; emit('sfx', 'pre_blind');
      }
      let loud = false;
      loudWhy = null;

      // 第 12 節第 5 點：跑完會喘（RUN_PANT_DUR 秒內不能屏息，呼吸聲傳 RUN_PANT_MUL 倍遠）
      const panting = K.MOVES_MODE && t < pl.pantUntil - 1e-9;
      if (pl.panting && !panting) emit('sfx', 'pant_end', { x: pl.x, z: pl.z });
      pl.panting = panting;
      // 跑超過 RUN_PANT_AFTER 之後，停下那一幀就算喘（不能趁那一幀屏息）
      const noBreath = panting || (K.MOVES_MODE && pl.running && pl.runT > K.RUN_PANT_AFTER + 1e-9);
      // 11/15 使用者要求（取代 11/12 的「邊走邊按先照走、停下才屏息」）：開關開著時，按住空白鍵那一幀起立刻停下，
      // 覆蓋走、跑、蹲的移動與衝刺（方向鍵不動、跑中斷、runHeld 歸零）；能屏息就同一幀進屏息。
      // 跑完在喘（noBreath）或喘不過氣鎖住（breathLock）時：照樣停下，但不進屏息（照現行喘的規則）；喘完仍按著就接上屏息。
      // 蹲的姿勢保留（只停移動）。報告版照舊（屏息時不能動；喘、鎖住時不擋移動）。
      const stopHold = !!(K.MOVES_MODE && breathIn);
      // 屏息
      if (breathIn && !pl.breathLock && !noBreath) {
        if (!pl.breathing) { emit('sfx', 'breath_in'); pl.breathSaved = false; }
        pl.breathing = true;
        pl.breathT += dt;
        // 屏息真的救了你：節奏最快時，有衛兵就在感知範圍內
        if (p > K.HIGH_P && !blind) for (const q of g.guards) {
          if (q.active && dist3(q, pl) <= radiusAt(p, q.state !== 'patrol', K) * backEarMul(q, pl.x, pl.z, pl.crouching, K)) { pl.breathSaved = true; break; }
        }
        if (pl.breathT >= K.BREATH_MAX) {
          pl.breathT = K.BREATH_MAX; pl.breathing = false; pl.breathLock = true; loud = true; loudWhy = 'gasp'; pl.breathSaved = false;
          emit('sfx', 'gasp'); hint('gasp'); hintFail('breath');
        }
      } else {
        if (pl.breathing) { emit('sfx', 'breath_out'); if (pl.breathSaved) hintOk('breath'); pl.breathSaved = false; }
        pl.breathing = false;
        pl.breathT = Math.max(0, pl.breathT - K.BREATH_RECOVER * dt);
        if (!breathIn) pl.breathLock = false;
      }

      // 走法試驗場 P2（STEP_MODE 'manual'）：在任何一名衛兵「聽得到踩歪腳步」的圈裡（巡邏中 STEP_R；查看、追殺中 SEARCH_STEP_R）
      // 每按一下方向鍵才走一步、不能跑；圈外照 P1。進圈、出圈各發一次 manual_on／manual_off。
      const strideMode = K.STEP_MODE === 'stride' || K.STEP_MODE === 'manual';
      const inCircle = K.STEP_MODE === 'manual' && (K.MANUAL_TRIGGER === 'light' ? manualByLight(t)
        : g.guards.some((q) => q.active && dist2(q, pl) <= manualR(q)));
      if (inCircle !== pl.inCircle) emit('sfx', inCircle ? 'manual_on' : 'manual_off', { x: pl.x, z: pl.z, why: g.manual.why });
      pl.inCircle = inCircle;
      // 搭配動作（MOVES_MODE）：按住 Shift 超過 RUN_HOLD 而且有方向鍵 = 跑（屏息時不能跑）；按住 Alt = 蹲（跑的時候站起來）
      let running = false, crouching = false;
      if (K.MOVES_MODE) {
        pl.runHeld = inp.run && !pl.breathing && !stopHold ? (pl.runHeld || 0) + dt : 0;
        running = pl.runHeld >= K.RUN_HOLD - 1e-9 && Math.hypot(inp.mx, inp.mz) > 1e-6 && (!inCircle || (K.MANUAL_TRIGGER === 'light' && g.hunted));   // 12/15：看燈號時追殺中仍可跑
        // 12/20 支援（Andy 多次回報「被追時跑得贏衛兵」）：HUNT_NO_RUN 開著時，被追（含喊聲空檔）就不能跑，只能踩低鼓小衝、最響一擊衝刺、躲影子。
        //   12/15 只做了「小衝只在被追時」，跑沒拿掉：跑 5.2 公尺／秒比追兵 3 公尺／秒快，按住 Shift 一路就甩掉了
        if (running && K.HUNT_NO_RUN && g.hunted) running = false;
        crouching = inp.crouch && !running;
        if (running !== !!pl.running) emit('sfx', running ? 'run_start' : 'run_stop', { x: pl.x, z: pl.z });
        if (crouching !== !!pl.crouching) emit('sfx', crouching ? 'crouch_on' : 'crouch_off', { x: pl.x, z: pl.z });
        pl.running = running; pl.crouching = crouching;
        // 12/08 衝刺按錯（dash_miss）：Shift 按下那一刻既是衝刺也是開始跑，所以最響一擊外按下先記著，
        // 放開時還沒按滿 RUN_HOLD（＝點一下，是想衝）才丟 dash_miss；按滿了就是要跑，不算按錯。
        if (pl.dashMissAt != null) {
          if (!inp.run) { emit('sfx', 'dash_miss', { x: pl.x, z: pl.z, hunt: !!g.hunted }); pl.dashMissAt = null; }
          else if (t - pl.dashMissAt >= K.RUN_HOLD - 1e-9) pl.dashMissAt = null;
        }
        if (running) pl.runT += dt;
        else if (pl.runT > 0) {
          if (pl.runT > K.RUN_PANT_AFTER + 1e-9) {
            pl.pantUntil = t + K.RUN_PANT_DUR; pl.panting = true;
            emit('sfx', 'pant_start', { x: pl.x, z: pl.z, dur: K.RUN_PANT_DUR, ran: pl.runT });
          }
          pl.runT = 0;
        }
      }
      // 12/2 節拍鍵的動作：跑著點＝跑的踩拍（按下那一刻就判）；其餘有方向鍵的點＝小衝（按下時在窗內就滑；窗外等放開才算踩歪）
      let hopLoud = false, runTapLoud = false;
      /** 被追時連按的上限：這一下最多能走多長（HUNT_MASH_CAP 關著、沒被追時原樣傳回）。 */
      const huntCap = (len) => {
        if (!(K.HUNT_MASH_CAP > 0) || !g.hunted) return len;
        const gap = pl.huntMoveT == null ? Infinity : t - pl.huntMoveT;
        pl.huntMoveT = t;
        return Math.min(len, K.HUNT_MASH_CAP * gap);
      };
      const RB = g.runBind;
      RB.mode = K.MOVES_MODE && K.RUN_BIND_MODE ? K.RUN_BIND_MODE : 'off';
      if (beatKey) {
        let hx = inp.mx || 0, hz = inp.mz || 0;
        if (K.FEET_MODE && Math.hypot(hx, hz) < 1e-6) { const yw = inp.yaw != null ? inp.yaw : pl.yaw || 0; hx = -Math.sin(yw); hz = -Math.cos(yw); }   // 12/23 左右腳沒按方向：小衝朝鏡頭正前方，和踩步、大衝一致（以前按了不動）
        const dirLen = Math.hypot(hx, hz);
        if (running && !RB.wasRunning) RB.runFrom = t;
        RB.wasRunning = running;
        for (const [tp, press] of [[tapPress, true], [tapRelease, false]]) {
          if (!tp || tp.done) continue;
          if (running && RB.mode !== 'off') {
            tp.done = true;
            const J = tapJudge(tp.at, g, K.RUN_DIV, K.RUN_WIN);
            if (J.ok && RB.lastBeat === J.beatT) continue;   // 同一拍只算一次
            RB.lastErr = J.err;
            if (J.ok) { RB.lastBeat = J.beatT; RB.streak++; RB.maskedUntil = J.beatT + K.BASS_PERIOD / K.RUN_DIV + K.RUN_WIN; }
            else { RB.streak = 0; runTapLoud = true; }
            emit('sfx', 'run_tap', { x: pl.x, z: pl.z, ok: J.ok, beatT: J.beatT, err: J.err });
            continue;
          }
          if (!K.HOP_MODE || running || pl.breathing || pl.breathLock || dirLen < 1e-6) { tp.done = true; continue; }
          const J = tapJudge(tp.at, g, K.HOP_DIV, K.HOP_WIN);
          if (press && !J.ok) continue;   // 窗外：等放開（放開算踩歪；按住不放就變屏息）
          tp.done = true;
          if (J.ok && pl.hopBeat === J.beatT) continue;   // 同一拍只算一次
          const ok = J.ok;
          let len = (ok ? K.HOP_LEN : K.HOP_LEN_MISS) * (crouching ? K.CROUCH_SPEED_MUL : 1);
          if (!ok) len = huntCap(len);
          if (ok) pl.hopBeat = J.beatT; else hopLoud = true;
          const H = g.hop; H.combo = ok ? H.combo + 1 : 0; H.lastErr = J.err; H.lastLen = len;
          pl.hopSlide = { dx: hx / dirLen * len, dz: hz / dirLen * len, t0: t, k: 0 };
          emit('sfx', 'hop', { x: pl.x, z: pl.z, ok, beatT: J.beatT, err: J.err, len, combo: H.combo, to: { x: pl.x + pl.hopSlide.dx, z: pl.z + pl.hopSlide.dz }, hunt: !!g.hunted });
        }
        // 'need'：跑的時候一個拍點窗過完都沒踩準，發 run_miss（每拍一次；只算開始跑之後的拍）
        if (running && RB.mode === 'need') {
          const b = beatGrid(t - K.RUN_WIN, g, K.RUN_DIV).prev;
          if (b >= RB.runFrom - 1e-9 && b !== RB.lastBeat && b !== RB.missBeat) { RB.missBeat = b; RB.streak = 0; emit('sfx', 'run_miss', { x: pl.x, z: pl.z }); }
        }
      }
      const speed = running ? K.WALK * K.RUN_SPEED_MUL * (RB.mode === 'need' && t > RB.maskedUntil + 1e-9 ? K.RUN_MISS_MUL : 1) : crouching ? K.WALK * K.CROUCH_SPEED_MUL : K.WALK;
      const stepWin = crouching ? K.CROUCH_STEP_WIN : undefined;
      const stepX = (o) => (crouching ? Object.assign(o, { crouch: true }) : o);
      const offX = (o, n) => (n.off != null ? Object.assign(o, { off: n.off }) : o);   // 1/1 踩歪的那一步多帶 off（秒，正＝晚）   // 蹲走的腳步事件多帶 crouch: true

      // 移動與衝刺（屏息時不能動；開關開著時按住空白鍵就不能動）
      const ox = pl.x, oz = pl.z;
      let walked = false;
      let strideStepNow = null;   // 走法試驗場：這一幀踏出的一步 {masked, beatT, start, manual, mash}
      if (!pl.breathing && !stopHold) {
        let mx = inp.mx, mz = inp.mz;
        const len = Math.hypot(mx, mz);
        if (len > 1) { mx /= len; mz /= len; }
        if (strideMode && !running) {
          // 第 11.4 節 P1：一步 STRIDE_LEN、花 STRIDE_SLIDE 秒滑過去；按住方向鍵時下一步落在下一個聽得到的鼓點（nextStepAt，最密 0.27 秒）。
          // 站定後的第一步、以及 P2 圈內每一步（新按下方向鍵）都照起步判定（stepMasked，蹲著寬度 CROUCH_STEP_WIN），判定時間用按鍵當下（actAt）。
          const pressed = len > 1e-6, edge = pressed && !pl.dirHeld;
          pl.dirHeld = pressed;
          const bx = pl.x, bz = pl.z;
          const tapOnly = inCircle && !(K.HUNT_HOLD_WALK && g.hunted);   // 12/21：被追時按住也能走（HUNT_HOLD_WALK）
          if (footNow && pl.slide) { const S = pl.slide; moveBody(pl, S.dx * (1 - S.k), S.dz * (1 - S.k)); pl.slide = null; }   // 左右腳：上一步還在滑就先走完，不吃掉這一下
          if (footNow) {
            // 12/21 左右腳：每一下都照起步判定；同一腳連踩＝踩錯腳（亂按）；步長看離上一步多久
            const gap = t - pl.lastStrideT, fresh = gap > K.FEET_RESET + 1e-9;
            const stumble = !fresh && pl.lastFoot === footNow;
            const masked = !stumble && stepMasked(footT, g, stepWin);
            const mash = stumble || (!!K.MANUAL_MASH && !masked && gap < K.MANUAL_MASH_GAP - 1e-9);
            let L = K.STRIDE_LEN * (crouching ? K.CROUCH_SPEED_MUL : 1);
            if (!fresh) L *= Math.min(K.FEET_LEN_MAX, Math.max(K.FEET_LEN_MIN, Math.sqrt(gap / K.FEET_REF_GAP)));
            if (mash) L *= K.MANUAL_MASH_LEN_MUL;
            L = huntCap(L);
            let fx = mx, fz = mz;
            if (Math.hypot(fx, fz) < 1e-6) { const yw = inp.yaw != null ? inp.yaw : pl.yaw || 0; fx = -Math.sin(yw); fz = -Math.cos(yw); }   // 沒給方向：朝鏡頭正前方
            strideStepNow = { masked, beatT: masked ? nearestMaskBeat(footT, g, stepWin) : null, start: true, manual: true, foot: footNow, len: L };
            if (mash) strideStepNow.mash = true; else if (!masked) strideStepNow.off = stepOffOf(footT, g);
            const F = g.feet; F.last = footNow; F.gap = fresh ? null : gap; F.len = L; F.n++; if (masked) F.ok++; if (stumble) F.stumble++;
            pl.slide = { dx: fx * L, dz: fz * L, t0: t, k: 0 };
            pl.lastStrideT = t; pl.lastFoot = footNow;
            const nx = nextStepAt(t, g);
            pl.nextStrideT = nx.t; pl.nextStrideBeat = nx.beatT;
          }
          if (footNow) { /* 這一幀已經踏出 */ } else if (pl.slide) {
            const S = pl.slide, k = Math.min(1, (t - S.t0) / K.STRIDE_SLIDE);
            moveBody(pl, S.dx * (k - S.k), S.dz * (k - S.k)); S.k = k;
            if (k >= 1 - 1e-9) pl.slide = null;
          } else if (pressed && !K.FEET_MODE) {   // 左右腳：方向鍵只管方向，按住不會自己走
            const rested = t - pl.lastStrideT > K.STEP_GAP * K.STEP_GAP_MAX + 1e-9;
            const go = tapOnly ? edge : (rested || t >= pl.nextStrideT - 1e-9);
            if (go) {
              let L = K.STRIDE_LEN * (crouching ? K.CROUCH_SPEED_MUL : 1);
              const mashGap = !!K.MANUAL_MASH && tapOnly && t - pl.lastStrideT < K.MANUAL_MASH_GAP - 1e-9;   // 12/18 亂按：離上一步太近
              const judgeT = inp.moveAt == null && tapOnly ? actT : moveT;   // 新按下方向鍵（圈內、站定起步）都用方向鍵按下的時間
              const start = tapOnly || rested;
              const masked = start ? stepMasked(judgeT, g, stepWin) : pl.nextStrideBeat != null;
              strideStepNow = { masked, beatT: masked ? (start ? nearestMaskBeat(judgeT, g, stepWin) : pl.nextStrideBeat) : null, start, manual: tapOnly };
              if (mashGap && !masked) { L *= K.MANUAL_MASH_LEN_MUL; strideStepNow.mash = true; }   // 踩在拍上的不算亂按
              else if (start && !masked) strideStepNow.off = stepOffOf(judgeT, g);
              pl.slide = { dx: mx * L, dz: mz * L, t0: t, k: 0 };
              pl.lastStrideT = t;
              const nx = nextStepAt(t, g);
              pl.nextStrideT = nx.t; pl.nextStrideBeat = nx.beatT;
            }
          }
          walked = Math.hypot(pl.x - bx, pl.z - bz) > 1e-6;
        } else if (len > 1e-6) {
          const bx = pl.x, bz = pl.z;
          moveBody(pl, mx * speed * dt, mz * speed * dt);
          walked = Math.hypot(pl.x - bx, pl.z - bz) > 1e-6;
        }
        if (pl.hopSlide) {   // 12/2 小衝：HOP_SLIDE 秒滑完（不算走路、不發腳步聲；踩歪的聲音在 hop 那一幀）
          const S = pl.hopSlide, k = K.HOP_SLIDE > 0 ? Math.min(1, (t - S.t0) / K.HOP_SLIDE) : 1;
          moveBody(pl, S.dx * (k - S.k), S.dz * (k - S.k)); S.k = k;
          if (k >= 1 - 1e-9) pl.hopSlide = null;
        }
        if (inp.dash) {
          // 衝刺：按鍵當下在盲區（或盲區前沿寬限）才算；寬限裡衝的算下一段盲區那一次
          const dashBlind = blindLike(actT);
          const dashId = blind || c.alertBlind || !dashBlind ? c.blindId : 'c' + (c.index + 1);
          if (dashBlind && dashCycle !== dashId) {
            dashCycle = dashId;
            let dx = mx, dz = mz;
            const l = Math.hypot(dx, dz);
            if (l < 1e-6) { const f = forward(pl.yaw); dx = f.x; dz = f.z; } else { dx /= l; dz /= l; }
            const dashDist = g.hunted ? K.DASH_HUNT : K.DASH;
            const n = Math.ceil(dashDist / 0.1);
            for (let k = 0; k < n; k++) {
              moveBody(pl, dx * dashDist / n, dz * dashDist / n);
              if (contactOn() && contactGuard()) break;   // 12/22 貼身例外：大衝穿不過人，掃到碰到圈就停在那裡（下面感知那段結算）
            }
            emit('sfx', 'dash', { hunt: !!g.hunted }); hintOk('blind');
          } else if (!dashBlind) {
            hint('dash');
            // 12/08 dash_miss：報告版（沒有跑）當下就丟；搭配動作版等放開 Shift 再看是點還是按住（見上面跑的段落）
            if (!K.MOVES_MODE || !inp.run) emit('sfx', 'dash_miss', { x: pl.x, z: pl.z, hunt: !!g.hunted });
            else pl.dashMissAt = t;
          }
        }
      }
      const moved = Math.hypot(pl.x - ox, pl.z - oz) > 1e-4;
      pl.moving = moved;
      pl.hidden = isHidden(pl);

      // 腳步（第 8.3 節，腳步跟著鼓走）：起步那一刻先落一步，照 stepMasked 判（在拍上安靜、離拍出聲）；
      // 之後每一步對齊 nextStepAt 預測的下一個可聽拍（被蓋過）；STEP_GAP × STEP_GAP_MAX 內沒拍就照時間落一步（出聲）。
      // 事件 step_masked／step_loud 帶 {x, z, beatT}，beatT = 對齊到的拍時間（沒有 = null）。
      let stepLoud = false;
      let runLoud = false;   // 搭配動作 A1：這一幀有一步掩護窗外的跑步（RUN_R 內的衛兵進高度警覺）
      if (walked && running) {
        // 跑：每 RUN_STEP_GAP 秒一步；掩護窗（含前沿寬限）內的步不算出聲，其餘都算。不走一般腳步（不發 step_masked／step_loud）
        if (t - runStepT >= K.RUN_STEP_GAP - 1e-9) {
          runStepT = t; lastStepT = t;
          const masked = !!(blind || lead || (RB.mode !== 'off' && t <= RB.maskedUntil + 1e-9));   // 12/2 跑的踩拍：踩準後到下一個拍點窗結束前不出聲
          runLoud = !masked;
          emit('sfx', 'run_step', { x: pl.x, z: pl.z, masked });
        }
      } else if (walked || strideStepNow) {
        let stepNow = strideMode ? strideStepNow : null;   // {masked, beatT}；走法試驗場的步在上面移動時就決定了
        if (strideMode) { /* 照上面 */ }
        else if (!walking && t - lastStepT >= K.STEP_GAP * K.STEP_GAP_MIN - 1e-9) {
          const masked = stepMasked(moveT, g, stepWin);   // 起步判定用方向鍵按下的時間並扣校準偏差（和衝刺、暗殺同一套）
          stepNow = { masked, beatT: masked ? nearestMaskBeat(moveT, g, stepWin) : null, start: true };
          if (!masked) stepNow.off = stepOffOf(moveT, g);   // 起步：站定後踏出的第一步
        } else {
          const nx = nextStepAt(lastStepT, g);
          if (t >= nx.t - 1e-9) stepNow = nx.beatT != null ? { masked: true, beatT: nx.beatT } : { masked: stepMasked(t, g, stepWin), beatT: null };
        }
        // 第 18.7 節：新鼓聲（MOVES_MODE 開、T.DRUMS 不是 'old'）時，追殺中、你不在影子裡（追兵知道你在哪）的腳步一律出聲；
        // 躲進影子就恢復照拍點判定；最響一擊照舊有效（掩護窗裡衛兵本來就察覺不到）。?drums=old 照舊。
        if (stepNow && K.MOVES_MODE && K.DRUMS !== 'old' && g.hunted && !pl.hidden && !blind) stepNow = { masked: false, beatT: null, start: stepNow.start, manual: stepNow.manual, mash: stepNow.mash, foot: stepNow.foot, len: stepNow.len };
        if (stepNow) {
          lastStepT = t;
          stepLoud = !stepNow.masked;
          if (K.HORSE_MODE && pl.inBelly) {
            // 木馬腹中練習（第 1.1 節）：零失敗，衛兵什麼都聽不到。只有「起步」算數：
            //   起步踩準亮一格、帶 {n, need, start: true}；起步踩歪發 belly_hush、扣 BELLY_MISS_COST 格（最少 0）；
            //   接著連續走的後續步不亮不扣，帶 start: false，出聲的照一般腳步發 step_loud。
            const B = g.belly, start = !!stepNow.start;
            stepLoud = false;
            if (B.t0 == null) B.t0 = t;                            // 12/20 教學 A：保底從第一次起步算
            if (start && !stepNow.masked) B.misses++;
            if (stepNow.masked) {
              if (start && !B.ready) B.n = Math.min(B.need, B.n + 1);
              emit('sfx', 'step_masked', stepX({ x: pl.x, z: pl.z, beatT: stepNow.beatT, n: B.n, need: B.need, start }));
              if (start && !B.ready && B.n >= B.need) { B.ready = true; emit('sfx', 'belly_ready'); }
            } else if (start) {
              if (!B.ready) B.n = Math.max(0, B.n - K.BELLY_MISS_COST);
              emit('sfx', 'belly_hush', offX(stepX({ x: pl.x, z: pl.z, n: B.n, need: B.need, cost: K.BELLY_MISS_COST }), stepNow));
            } else {
              emit('sfx', 'step_loud', stepX({ x: pl.x, z: pl.z, beatT: null, start: false }));
            }
          } else
          emit('sfx', stepNow.masked ? 'step_masked' : 'step_loud', offX(stepX(strideMode ? Object.assign({ x: pl.x, z: pl.z, beatT: stepNow.beatT, stride: true, manual: !!stepNow.manual }, stepNow.mash && !stepNow.masked ? { mash: true } : {}, stepNow.foot ? { foot: stepNow.foot, len: stepNow.len } : {}) : { x: pl.x, z: pl.z, beatT: stepNow.beatT }), stepNow));
          if (g.hunted && !K.MOVES_MODE) {   // 第 16.2 節：開關開著時拿掉「連續踩準三步讓追兵減速」（走路是自動對齊鼓點的，不算玩家的技巧）
            if (stepNow.masked) {
              g.huntSteps++;
              g.huntIdleT = 0;
              emit('sfx', 'hunt_step', { index: g.huntSteps });
              if (g.huntSteps >= K.HUNT_STEP_ESCAPE) {
                g.huntSlowUntil = Math.max(g.huntSlowUntil, t + K.HUNT_SLOW_DUR);
                g.huntSteps = 0;
                emit('sfx', 'hunt_slip');
              }
            } else g.huntSteps = 0;
          }
          if (stepNow.masked && g.guards.some((q) => q.active && dist2(q, pl) < K.STEP_R * 2)) hintOk('step');
        }
      }
      if (hopLoud) stepLoud = true;      // 12/2 小衝踩歪：等於一步離拍的腳步
      if (runTapLoud) runLoud = true;    // 12/2 跑的踩拍踩歪：這一下出聲
      if (pl.hopSlide && (pl.breathing || stopHold)) pl.hopSlide = null;   // 屏息就停下
      walking = walked;
      if (g.hunted) {
        if (walked) g.huntIdleT = 0;
        else {
          g.huntIdleT += dt;
          if (g.huntIdleT > K.BASS_PERIOD) g.huntSteps = 0;
        }
      }
      // 暗示階梯的成功：盲區裡在衛兵附近走動（驟降）；在火光圈外、但就在旁邊走（感知範圍）；假驟降時沒動
      if (walked && g.guards.some((q) => q.active && dist3(q, pl) <= radiusAt(1, false, K))) {
        if (blind) hintOk('blind');
        else {
          let inR = false, nearR = false;
          for (const q of g.guards) {
            if (!q.active) continue;
            const r = radiusAt(p, q.state !== 'patrol', K), d = dist3(q, pl);
            if (d <= r) inR = true; else if (d <= 2 * r) nearR = true;
          }
          if (inR) radiusOkT = 0;
          else if (nearR && (radiusOkT += dt) >= 1.5) { radiusOkT = 0; hintOk('radius'); }
        }
      }
      if (!c.alertBlind && c.fake) {
        if (!fakeWatch || fakeWatch.index !== c.index) fakeWatch = { index: c.index, moved: false, done: false };
        if (t - c.start < K.BLIND_LEN) { if (moved) fakeWatch.moved = true; }
        else if (!fakeWatch.done) {
          fakeWatch.done = true;
          if (!fakeWatch.moved && g.guards.some((q) => q.active && dist3(q, pl) <= radiusAt(1, false, K))) hintOk('fake');
        }
      }

      // 12/20 教學 A：下馬後回木馬重走教學（安全地）。木馬底下、沒被追、沒人在查看或警戒時，按 E 爬回腹中；腹中練習重新來過。
      //   這一下 E 不算暗殺（木馬底下附近沒有可暗殺的衛兵時才成立，有的話照舊暗殺）
      if (inp.takedown && canReturnHorse(t)) {
        const bz = level.zones.findIndex((z) => z && z.belly);
        const s0 = level.zones[bz].start;
        enterZone(bz, true);
        pl.x = s0.x; pl.z = s0.z; pl.y = s0.y || 0; pl.yaw = s0.yaw || 0; pl.inBelly = true; pl.hidden = isHidden(pl);
        pl.running = false; pl.crouching = false; pl.slide = null; pl.hopSlide = null;
        g.belly = freshBelly();
        g.hintsShown.belly = false;
        emit('sfx', 'horse_return', { zone: bz });
        hint('belly');
        return g;
      }
      // 致命一擊
      // 站在門閂旁時，E 只算推門閂，不算暗殺
      const atLatch = isGate(g.zone) && !g.gate.open && level.gate && Math.hypot(pl.x - level.gate.latch.x, pl.z - level.gate.latch.z) <= K.LATCH_R;
      if (inp.takedown && !pl.inBelly && !atLatch && !crouching) {   // 蹲著不能暗殺（要站起來）
        let best = null, bd = Infinity;
        for (const q of g.guards) {
          if (!q.active) continue;
          const d = dist2(q, pl);
          if (d <= K.TAKEDOWN_R && d < bd) { best = q; bd = d; }
        }
        if (best) {
          const behind = inBackArc(best, pl.x, pl.z, K);   // 12/1：扇形判定抽成 inBackArc（TAKEDOWN_ANG＝π/2 時和原本逐位元相同）
          if (blindLike(actT) && behind) {   // 按鍵當下在盲區（含前沿寬限）
            best.state = 'down'; best.active = false; best.susp = 0;
            emit('sfx', 'takedown'); hintOk('takedown');
            // 12/1 背刺做法乙：定格演出（畫面、聲音照 dur 演；規則照常走，不另給保護時間）
            g.takedowns++;
            g.freeze = { guardId: best.id, dur: freezeFor(g.takedowns, K), at: t };
            emit('freeze', best.id, { guardId: best.id, dur: g.freeze.dur });
          } else {
            emit('sfx', 'takedown_fail'); hintFail('takedown');
            suspWhy = 'takedown';
            if (best.state === 'patrol') makeSuspicious(best, t);
            suspWhy = null;
          }
        }
      }

      // 城門門閂
      g.gate.pushing = false;
      if (K.GATE_MODE === 'hits') {
        // 12/08 三擊落閂：按一下 E（inp.takedown＝按下那一幀，判定用按鍵當下時間 actT）；蹲著推不了；按住不算
        const L = level.gate && level.gate.latch;
        if (isGate(g.zone) && inp.takedown && !g.gate.open && !crouching && L && Math.hypot(pl.x - L.x, pl.z - L.z) <= K.LATCH_R) {
          if (g.hunted) {
            if (t - latchLockAt >= 2) { latchLockAt = t; emit('msg', HTXT.lockedLatch || HINTS.lockedLatch); }
          } else if (blindLike(actT)) {
            if (actT - g.gate.lastHitAt > K.GATE_HIT_GAP) {
              g.gate.lastHitAt = actT; g.gate.hits++; g.gate.progress = g.gate.hits; g.gate.pushing = true;
              emit('sfx', 'latch_hit', { index: g.gate.hits - 1, of: K.GATE_HITS, x: L.x, z: L.z });
              hintOk('latch');
            }
          } else if (t - latchNoiseAt >= K.LATCH_NOISE_GAP) {
            latchNoiseAt = t; loud = true; loudWhy = loudWhy || 'latch'; emit('sfx', 'latch'); hintFail('latch');
          }
        }
      } else if (isGate(g.zone) && inp.interact && !g.gate.open && !crouching) {   // hold（現行）：按住 interact   // 蹲著推不了門閂
        const L = level.gate.latch;
        if (Math.hypot(pl.x - L.x, pl.z - L.z) <= K.LATCH_R) {
          if (pAt(actT) <= K.GATE_LOW_P) {   // 按住的判定用按鍵當下的相位
            g.gate.pushing = true;
            const before = g.gate.progress;
            g.gate.progress = Math.min(K.GATE_NEED, g.gate.progress + dt);
            // 每推進 1/8 奏一個音（index 0～7，推滿正好第 8 個）
            const s0 = Math.floor(before / K.GATE_NEED * 8 + 1e-9), s1 = Math.floor(g.gate.progress / K.GATE_NEED * 8 + 1e-9);
            for (let i = s0; i < Math.min(8, s1); i++) { emit('sfx', 'latch_step', { index: i }); hintOk('latch'); }
          } else if (t - latchNoiseAt >= K.LATCH_NOISE_GAP) {
            latchNoiseAt = t; loud = true; loudWhy = loudWhy || 'latch'; emit('sfx', 'latch'); hintFail('latch');
          }
        }
      }

      // 安撫（機制 B）
      // 判定時間：按鍵當下的音訊時間（calmAt，沒有就 actAt），再沒有才用幀時間；比起疑還早的按鍵不算
      const calmT = inp.calmAt != null ? Math.min(inp.calmAt - offS, t) : actT;   // 同樣扣本局校準偏差
      if (inp.calm && g.panic.active && calmT >= g.panic.start) {
        const P = g.panic;
        const b = bassBeatNear(calmT, g.bass.anchor, K.BASS_PERIOD, K.BASS_WIN, K.LATENCY_GRACE);
        if (P.lastPress != null && calmT - P.lastPress < K.CALM_GAP) {
          emit('sfx', 'calm_bad', { index: P.count }); startHunt(null, 'calm_fast', '太急了——衛兵聽出不對勁。');
        } else if (!b.ok) {
          emit('sfx', 'calm_bad', { index: P.count }); startHunt(null, 'calm_off', '亂了節拍——衛兵聽出不對勁。');
        } else {
          P.lastPress = calmT; P.count++;
          emit('sfx', 'calm_ok', { index: P.count - 1 });
          for (const q of g.guards) if (q.active && q.state === 'suspicious') q.calm = P.count;
          if (P.count >= K.CALM_NEED) {
            for (const q of g.guards) if (q.active && q.state === 'suspicious') {
              q.state = 'patrol'; q.susp = 0; q.calm = 0; q.grace = K.CALM_GRACE; q.lookAt = null;
            }
            clearPanic();
            emit('sfx', 'calm_done'); hintOk('calm'); emit('msg', '衛兵搖搖頭，走回原路。');
          }
        }
      }
      if (g.phase !== 'play') return g;
      if (g.panic.active && t - g.panic.start > K.CALM_TIMEOUT) startHunt(null, 'calm_slow', '安撫得太慢——衛兵大喊有人！');
      if (g.phase !== 'play') return g;

      // 12/20 教學 A 保底：起步後 BELLY_OPEN_AFTER 秒、或起步踩歪 BELLY_OPEN_MISSES 次，同伴照樣開門（下一個掩護窗）；
      //   inp.bellyOpen（畫面的 Esc 略過）＝立刻拉開木栓
      if (K.HORSE_MODE && !lab && isBelly(g.zone) && !g.belly.open) {   // ?lab=belly 是量時間用的，不加保底
        if (inp.bellyHold && !g.belly.asked) g.belly = freshBelly();   // 引導中亂踩不會提早開門，不然還沒學完就走出木馬
        const B = g.belly;
        if (K.BELLY_HAND_WAIT && !inp.bellyOpen && inp.takedown && nearTrapdoor()) {   // 12/25：先握住木栓，等下一次最響一擊（下面那段開）
          if (!B.asked) { B.ready = true; B.assist = true; B.hand = true; B.asked = true; emit('sfx', 'belly_ready', { assist: true, hand: true }); }
        }
        else if (inp.bellyOpen || (inp.takedown && nearTrapdoor())) {   // 畫面送的略過，或站在暗門木板上按 E
          const hand = !inp.bellyOpen;
          B.ready = true; B.assist = true; B.open = true; B.hand = hand; emit('sfx', 'trapdoor_open', { skip: true, hand });
        }
        else if (!B.ready && ((K.BELLY_OPEN_AFTER > 0 && B.t0 != null && t - B.t0 >= K.BELLY_OPEN_AFTER) || (K.BELLY_OPEN_MISSES > 0 && B.misses >= K.BELLY_OPEN_MISSES))) {
          B.ready = true; B.assist = true; emit('sfx', 'belly_ready', { assist: true });
        }
      }
      // 木馬腹中練習：達成之後的下一個掩護窗一開始，同伴趁那一擊拉開木栓（玩家什麼都不用按）
      if (K.HORSE_MODE && isBelly(g.zone) && g.belly.ready && !g.belly.open && blind && !horsePrevBlind) {
        g.belly.open = true;
        emit('sfx', 'trapdoor_open');
      }
      horsePrevBlind = blind;
      // 盲區提示：不和進區提示同時出，等到進區之後的下一個循環、而且隔 HINT_GAP 秒以上。
      // 舊版在區 1（屏息之後）；殘響掩護版在區 2（踩拍走之後），出過之後下一個掩護窗再教衝刺。
      if (K.COVER_MODE ? teachOf(g.zone) === 'blind' : isBelly(g.zone)) {
        if (!blindHintGate) blindHintGate = { i: c.index, t };
        if (blind && c.index > blindHintGate.i && t - blindHintGate.t >= K.HINT_GAP) {
          if (!g.hintsShown.blind) { hint('blind'); dashHintGate = c.index; }
          else if (K.COVER_MODE && dashHintGate != null && c.index > dashHintGate) hint('dash');
        }
      }
      // 殘響掩護版：窄巷的暗殺提示之後隔 HINT_GAP 秒，等節奏快起來（被看見最危險的時候）才教屏息
      if (K.COVER_MODE && teachOf(g.zone) === 'takedown') {
        // MOVES_MODE：進區教了蹲走，隔 HINT_GAP 秒後的掩護窗（暗殺有效的時候）才教暗殺；屏息再隔 HINT_GAP 秒
        if (K.MOVES_MODE && !g.hintsShown.takedown) {
          if (crouchHintAt == null) crouchHintAt = t;
          if (blind && !c.alertBlind && t - crouchHintAt >= K.HINT_GAP) hint('takedown');   // 真的掩護窗（起疑時的低音空檔另有提示）
        }
        if (g.hintsShown.takedown) {
          if (breathHintAt == null) breathHintAt = t;
          if (!blind && p > K.HIGH_P && t - breathHintAt >= K.HINT_GAP) hint('breath');
        }
      }
      if (c.alertBlind && blind && g.panic.count > 0) hint('alertBlind');
      if (!c.alertBlind && c.fake && t - c.start < K.BLIND_LEN) hint('fake');   // 第一次假驟降時說明

      // 感知
      for (const q of g.guards) {
        if (!q.active || g.phase !== 'play') continue;
        if (q.grace > 0) q.grace = Math.max(0, q.grace - dt);
        if (q.state === 'alerted' && t >= q.alertUntil) {
          q.state = 'patrol'; q.susp = 0; q.grace = K.CALM_GRACE; q.lookAt = null;
          emit('sfx', 'alert_over');
          continue;
        }
        // 12/22 貼身例外的碰到圈：身體碰到不是感知，最響一擊也照算；正在追你的照舊用 CATCH_R
        if (contactOn() && q.state !== 'hunted' && !pl.inBelly && dist2(q, pl) <= K.CONTACT_R) {
          const back = inBackArc(q, pl.x, pl.z, K, Math.PI / 2);
          q.yaw = yawTo(pl.x - q.x, pl.z - q.z);
          if (K.CONTACT_MODE === 'fail' || (K.CONTACT_MODE === 'mix' && !back)) { slip('bump'); fail(CZ.bump + '，被他一把抓住。', 'caught_bump'); return g; }
          g.contactGraceUntil = t + K.HUNT_START_DELAY;
          startHunt(q, 'bump', back && K.CONTACT_MODE === 'mix' ? '你撞到他的背——衛兵猛地轉身！' : '你撞上了衛兵——他伸手就抓！', { noReflex: true });
          continue;
        }
        if (blind) continue; // 盲區：感知 = 0
        if (K.HORSE_MODE && pl.inBelly) continue;   // 木馬腹中練習：衛兵什麼都察覺不到（零失敗）
        const alert = q.state === 'suspicious' || q.state === 'hunted' || q.state === 'alerted' || q.state === 'checking';
        const r = radiusAt(p, alert, K);
        const rEar = r * backEarMul(q, pl.x, pl.z, crouching, K);   // 12/2：背後扇形裡耳朵近一點（看見不受影響，視野本來就只在前面）
        const d = dist3(q, pl);
        const f = forward(q.yaw);
        const toward = Math.atan2(pl.x - q.x, pl.z - q.z); // 與 forward 同一參考：比較方向向量夾角
        const fa = Math.atan2(f.x, f.z);
        const inFov = d < 1e-6 || angDiff(toward, fa) <= K.FOV;
        const seen = !pl.hidden && d <= r && inFov && !(crouching && lowCover(q, pl))   // 蹲著時矮掩體擋視線
          && !(openTerrain() && wallBlocksSight(q, pl));   // 12/15 地形甲：高牆擋視線
        // 12/22 貼身例外的貼臉圈：正面 CONTACT_FACE_R 內被看到，跳過疑心與查看直接追（補救拍照舊）
        // 12/23 修：補救拍踩準或剛被安撫的 CALM_GRACE 秒內不再認（否則踩準下一幀又被追，補救拍等於沒用）；碰到圈不受影響
        if (contactOn() && K.CONTACT_FACE_R > 0 && q.state !== 'hunted' && q.grace <= 0 && seen && dist2(q, pl) <= K.CONTACT_FACE_R) {
          startHunt(q, 'face', '你走到衛兵面前——他一眼認出你！'); continue;
        }
        const mv = (moved || !!strideStepNow) && !lead;   // 走法試驗場：落步那一幀還沒位移，也算在動   // 盲區前沿的寬限：移動照盲區規則，不算 move_high、不累積疑心
        // 4A 的 M7 只改 R_BASE／R_GAIN，不做感知分級：移動聲、呼吸聲仍以整個 r(p) 判定（分級是 4B 的事）
        // 殘響掩護（COVER_MODE）第 2 條（設計席 7.1：p > COVER_EAR_P，預設全程）：耳朵可以用鼓聲騙——
        // 踩在可聽拍上的腳步（step_masked）聽不見；出聲的腳步（step_loud）才算，後果和舊版一樣：
        // p ≤ HIGH_P 時是 STEP_R 內加 SUSP_STEP（heardStep 那一行），p > HIGH_P 時 r(p) 內進高度警覺。被看見（seen）照舊。
        const coverEar = !!K.COVER_MODE && p > K.COVER_EAR_P;
        const hearR = crouching ? Math.min(rEar, K.CROUCH_R) : rEar;   // 蹲走：離拍的聲音只傳 CROUCH_R
        // 第 16.4 節：STEP_MODE 'manual' 時踩歪的腳步一律固定半徑（巡邏 MANUAL_STEP_R、查看／追殺 SEARCH_STEP_R 在各自的分支），
        // 快的時候不再是整個 r(p) 內都聽得到；後果照舊（快的時候進查看、慢的時候加疑心）
        const manualEar = K.STEP_MODE === 'manual';
        const crouchK = crouching ? K.CROUCH_R / K.MOVES_STEP_R : 1;
        const manualStepR = K.MANUAL_STEP_R * crouchK;
        // 12/18 亂按（MANUAL_MASH）：這一步傳 MANUAL_MASH_R，巡邏的衛兵任何相位都進警覺
        const stepMash = stepLoud && !!(strideStepNow && strideStepNow.mash);
        const mashR = K.MANUAL_MASH_R * crouchK;
        const heardMove = manualEar ? (stepLoud && (p > K.HIGH_P || stepMash) && d <= (stepMash ? Math.max(manualStepR, mashR) : manualStepR))
          : mv && d <= hearR && (!coverEar || (stepLoud && p > K.HIGH_P));
        const pantMul = pl.panting ? K.RUN_PANT_MUL : 1;
        // 走法試驗場：P1 兩步之間腳是停的，但按著方向鍵、還在走的節奏裡，不算「站著不動」（不然巡邏的衛兵會在你走路途中聽到站著的呼吸）
        const standing = !moved && !(strideMode && (pl.dirHeld || K.FEET_MODE) && t - pl.lastStrideT < (K.FEET_MODE ? K.FEET_RESET : K.STEP_GAP * K.STEP_GAP_MAX));   // 左右腳：兩步之間也還在走
        const heardBreath = !pl.breathing && standing && d <= rEar * K.BREATH_HEAR * pantMul;
        const heardLoud = loud && d <= Math.max(r, K.LOUD_R);
        const heardStep = stepLoud && d < (manualEar ? (stepMash ? Math.max(manualStepR, mashR) : manualStepR) : crouching ? K.CROUCH_R : K.STEP_R);
        const searchStepR = Math.max(K.SEARCH_STEP_R * crouchK, stepMash ? mashR : 0);   // 查看、追殺中的耳朵；亂按取較遠的
        const heardRun = runLoud && d <= K.RUN_R;   // 搭配動作 A1：掩護窗外的跑步

        if (q.state === 'hunted') {
          // 第 12 節第 2、3 點（開關開）：追兵聽得到 SEARCH_BREATH_R 內沒屏住的呼吸（喘時 × RUN_PANT_MUL）、SEARCH_STEP_R 內踩歪的腳步
          const huntBreath = K.MOVES_MODE && !pl.breathing && d <= K.SEARCH_BREATH_R * pantMul;
          const huntStep = K.MOVES_MODE && stepLoud && d <= searchStepR;
          // 12/15 mgs 第 3 點：拿掉「不在影子裡就永遠知道你在哪」，只有看到、聽到才更新最後位置
          const knows = seen || heardMove || heardLoud || heardStep || heardRun || (!mgs() && !pl.hidden && !blind);
          if (knows || huntBreath || huntStep) {
            if (K.MOVES_MODE && !knows && (q.search || t - q.knownAt > 0.5)) emit('sfx', 'hunt_heard', { id: q.id, x: q.x, z: q.z, why: huntBreath ? 'breath' : 'step' });
            q.lastKnown = { x: pl.x, z: pl.z };
            if (K.MOVES_MODE) { q.knownAt = t; g.huntKnownAt = t; if (q.search) { q.search = null; q.stuckT = 0; } }
            g.huntKnownIdx = c.index;
            if (mgs() && g.huntPhase === 'search') { g.huntPhase = 'hunt'; emit('sfx', 'hunt_resume', { id: q.id, x: pl.x, z: pl.z }); emit('msg', '又被發現了，他們重新找起。'); }
          }
          continue;
        }
        if (q.state === 'checking') {
          // 第 15 節：查看有一條慢慢滿的疑心（C.susp），滿了才追殺。耳朵用第 12 節搜索的數字。
          //   看到你：每秒 +(1 − CHECK_SUSP0) ÷ 秒數，秒數＝3 公尺內 CHECK_SEE_TIME、8 公尺兩倍、中間線性（更遠照線性延伸）；
          //   踩歪的腳步（SEARCH_STEP_R 內）：+CHECK_STEP_SUSP，改朝聲音的位置走；沒屏住的呼吸（SEARCH_BREATH_R 內）：每秒 +CHECK_BREATH_RATE，朝你走；
          //   都沒有：每秒退 CHECK_DECAY。跑、大聲（喘出聲、門閂響）照舊直接追殺。最響的一擊時整段跳過（上面的 blind continue），疑心不動。
          const chkBreath = !pl.breathing && d <= K.SEARCH_BREATH_R * pantMul;
          const chkStep = stepLoud && d <= searchStepR;
          // 轉向的 CHECK_TURN 秒裡他還在轉頭、不算看到或聽到（不然「被看見一陣子 → 查看」的下一幀就因為還被看見而直接追殺）
          if (q.check && q.check.phase === 'turn') continue;
          if (heardLoud) { startHunt(q, 'loud', '那聲音太大了——衛兵衝過來！'); continue; }
          if (heardRun) { startHunt(q, 'run', RUN_HUNT_MSG); continue; }
          const C = q.check;
          let why = null;
          if (seen) {
            const secs = K.CHECK_SEE_TIME * (1 + Math.max(0, d - 3) / 5);
            C.susp += (1 - K.CHECK_SUSP0) / secs * dt; why = 'seen';
          }
          if (chkStep) { C.susp += K.CHECK_STEP_SUSP; why = why || 'step'; retargetCheck(q, t, { x: pl.x, z: pl.z }, 'step'); }
          if (chkBreath) { C.susp += K.CHECK_BREATH_RATE * dt; why = why || 'breath'; retargetCheck(q, t, { x: pl.x, z: pl.z }, 'breath'); }
          if (!why) C.susp = Math.max(0, C.susp - K.CHECK_DECAY * dt);
          C.susp = Math.min(1, C.susp); q.susp = C.susp;
          if (C.susp >= 1 - 1e-9) {
            startHunt(q, why || 'seen', why === 'step' ? '他聽見你的腳步——追兵衝過來！' : why === 'breath' ? '他聽見你的呼吸——追兵衝過來！' : '他看清楚是你了——追兵衝過來！');
          }
          continue;
        }
        if (q.state === 'alerted') {
          if (q.lookAt) q.yaw = yawTo(q.lookAt.x - q.x, q.lookAt.z - q.z);
          const moveHigh = p > K.HIGH_P && mv && (heardMove || seen);
          if (heardLoud || moveHigh || heardRun) {
            const msg = heardLoud ? '那聲音太大了——衛兵衝過來！' : heardRun ? RUN_HUNT_MSG : MOVE_HIGH_MSG;
            startHunt(q, heardLoud ? 'loud' : heardRun ? 'run' : 'move_high', msg);
            continue;
          }
          if (heardStep && q.grace <= 0) { q.susp += K.SUSP_STEP; hint('step'); hintFail('step'); }
          if (mv && (heardMove || seen)) { if (q.grace <= 0) q.susp += K.SUSP_MOVE * dt; }
          else if (seen || heardBreath) {
            // 11/10 複審：站著被看見（或聽到呼吸）和巡邏時一樣累積疑心；之前高度警覺的衛兵反而看著你也不加
            if (q.grace <= 0) q.susp += (p > K.HIGH_P ? K.SUSP_SEEN_HIGH : K.SUSP_SEEN_LOW) * dt;
          } else if (!heardStep && !heardLoud) {
            q.susp = Math.max(K.ALERTED_SUSP, q.susp - K.SUSP_DECAY * dt);
          }
          q.susp = Math.max(K.ALERTED_SUSP, Math.min(1, q.susp));
          if (q.susp >= 1) {
            startHunt(q, 'seen', '衛兵盯住了你——追兵衝過來！');
            continue;
          }
          continue;
        }
        if (heardLoud) {
          if (p > K.HIGH_P) {
            // 只有巡邏中的衛兵先進高度警覺；起疑（安撫中）的照舊直接追殺（起疑流程不變）
            if (q.state === 'patrol') makeAlerted(q, t, 'loud');
            else startHunt(q, 'loud', '那聲音太大了——衛兵衝過來！');
          }
          else { suspWhy = 'loud'; if (q.state === 'patrol') makeSuspicious(q, t); suspWhy = null; q.lookAt = { x: pl.x, z: pl.z }; }
          continue;
        }
        if (heardRun) {   // 不分快慢：巡邏的進高度警覺，起疑（安撫中）的直接追殺
          if (q.state === 'patrol') makeAlerted(q, t, 'run');
          else startHunt(q, 'run', RUN_HUNT_MSG);
          continue;
        }
        if (heardStep && q.grace <= 0) { q.susp += K.SUSP_STEP; hint('step'); hintFail('step'); }
        let why = heardStep ? 'step' : null;
        if (mv && (heardMove || seen)) {
          if (p > K.HIGH_P) {
            if (q.state === 'patrol') makeAlerted(q, t, 'move_high');
            else startHunt(q, 'move_high', MOVE_HIGH_MSG);
            continue;
          }
          // 假驟降的頭 BLIND_LEN 秒裡動了，被聽見 → 算「假驟降」；平常 → 算「感知範圍」
          why = (!c.alertBlind && c.fake && t - c.start < K.BLIND_LEN + 0.3) ? 'fake' : 'radius';
          if (why === 'fake') hintFail('fake');
          if (q.grace <= 0) q.susp += K.SUSP_MOVE * dt;
          if (q.state === 'suspicious') q.lookAt = { x: pl.x, z: pl.z };
        } else if (seen || heardBreath) {
          if (q.grace <= 0) q.susp += (p > K.HIGH_P ? K.SUSP_SEEN_HIGH : K.SUSP_SEEN_LOW) * dt;
          if (!pl.breathing && p > K.HIGH_P) why = 'breath';
        } else if (q.state === 'patrol') {
          q.susp = Math.max(0, q.susp - K.SUSP_DECAY * dt);
        }
        q.susp = Math.min(1, q.susp);
        if (q.susp >= 1 && q.state === 'patrol') {
          if (why === 'radius' || why === 'breath' || why === 'step') hintFail(why);
          suspWhy = why || 'seen';
          makeSuspicious(q, t);
          suspWhy = null;
        }
      }
      g.alerted = g.guards.some((q) => q.active && (q.state === 'alerted' || q.state === 'checking'));
      g.checking = g.guards.some((q) => q.active && q.state === 'checking');
      // 11/28：大家都平靜了（沒人查看、起疑、高度警覺、追殺，也沒有警戒）→ 這串事件結束，下次被盯上重新記
      if (slipChain.length && !g.hunted && !g.panic.active && !g.guards.some((q) => q.active && q.state !== 'patrol' && q.state !== 'down')) slipChain = [];
      if (g.phase !== 'play') return g;

      // 暗示階梯「聽聲辨位」的成功：背後的衛兵，3 秒內被你轉身面對（8 公尺內、正前方 ±40°）
      for (const q of g.guards) {
        if (!q.active) continue;
        if (behindPlayer(q)) q.behindAt = t;
        else if (q.behindAt != null && t - q.behindAt < 3) {
          const d = dist2(q, pl), f = forward(pl.yaw || 0);
          if (d > 0.3 && d <= K.HINT_BACK_R && ((q.x - pl.x) * f.x + (q.z - pl.z) * f.z) / d >= Math.cos(0.7)) { q.behindAt = null; hintOk('listen'); }
        }
      }

      // 衛兵行動
      for (const q of g.guards) {
        if (!q.active) continue;
        if (q.state === 'patrol') {
          if (q.route.length === 1) {
            const s = q.route[0];
            if (Math.hypot(s.x - q.x, s.z - q.z) > 0.05) moveNav(q, s.x, s.z, K.PATROL_SPEED, dt);
            else if (q.baseYaw != null) q.yaw = q.baseYaw;
          } else if (q.pause > 0) {
            q.pause -= dt;
            if (q.pause <= 0) { const n = q.route[q.wp]; q.yaw = yawTo(n.x - q.x, n.z - q.z); }
          } else {
            const w = q.route[q.wp];
            const rest = moveNav(q, w.x, w.z, K.PATROL_SPEED, dt);
            if (rest < 0.05) {
              q.wp = (q.wp + 1) % q.route.length;
              q.pause = K.PATROL_PAUSE * (0.8 + 0.4 * rng());
            }
          }
        } else if (q.state === 'checking') {
          const C = q.check;
          const go = (tx, tz) => {   // 走向 (tx, tz)；到了或卡住 1.5 秒回傳 true
            const d0 = Math.hypot(tx - q.x, tz - q.z), x0 = q.x, z0 = q.z;
            if (d0 <= 0.05) return true;
            moveNav(q, tx, tz, K.PATROL_SPEED, dt);
            // 繞路時離目標可能先變遠，所以改看有沒有真的在動；GUARD_NAV 關著照舊看有沒有靠近
            const still = K.GUARD_NAV ? Math.hypot(q.x - x0, q.z - z0) < 0.2 * K.PATROL_SPEED * dt : d0 - Math.hypot(tx - q.x, tz - q.z) < 0.005;
            C.stuckT = still ? C.stuckT + dt : 0;
            return C.stuckT > 1.5;
          };
          const listen = () => {
            q.yaw = C.baseYaw + 0.6 * Math.sin(2 * Math.PI * (t - C.from) / 2);   // 左右轉頭
            if (t >= C.until - 1e-9) { C.phase = 'back'; C.stuckT = 0; }
          };
          if (C.phase === 'turn') {
            const u = Math.min(1, (t - C.from) / K.CHECK_TURN);
            let dy = C.yaw1 - C.yaw0; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
            q.yaw = C.yaw0 + dy * u;
            if (t >= C.until - 1e-9) { C.phase = 'walk'; C.stuckT = 0; }
          } else if (C.phase === 'walk') {
            if (go(C.walkTo.x, C.walkTo.z)) {
              // 12/2：聽到呼吸時每幀改目標、目標就在腳下，會每幀「再走到」一次。
              // 同一個位置再走到：這一幀直接接著原本的聽（計時、轉頭照原本的往下走），不再發聲音事件；換了位置才重新聽
              const A = C.arrivedAt;
              C.phase = 'listen'; C.stuckT = 0;
              if (!A || Math.hypot(q.x - A.x, q.z - A.z) > 0.05) {
                C.from = t; C.until = t + K.CHECK_LISTEN; C.baseYaw = q.yaw;
                emit('sfx', 'check_arrive', { id: q.id, x: q.x, z: q.z });
                C.arrivedAt = { x: q.x, z: q.z };
              } else listen();
            }
          } else if (C.phase === 'listen') {
            listen();
          } else if (go(C.home.x, C.home.z)) {
            q.state = 'patrol'; q.susp = 0; q.grace = K.CALM_GRACE; q.lookAt = null; q.check = null;
            emit('sfx', 'check_over', { id: q.id, x: q.x, z: q.z });
          }
        } else if (q.state === 'suspicious') {
          if (q.lookAt) q.yaw = yawTo(q.lookAt.x - q.x, q.lookAt.z - q.z);
        } else if (q.state === 'alerted') {
          if (q.lookAt) q.yaw = yawTo(q.lookAt.x - q.x, q.lookAt.z - q.z);
        } else if (q.state === 'hunted' && K.MOVES_MODE) {
          // 第 12 節第 1 點：追到消失點後搜影子（巡邏速度、每點停 SEARCH_PAUSE 秒環顧）；又知道你在哪就回頭追。
          // 卡住（1.5 秒沒前進，例如被牆擋）就當作到了那一點。
          const hs = mgs() && g.huntPhase === 'search' ? K.PATROL_SPEED : t < g.huntSlowUntil ? K.HUNT_SPEED * K.HUNT_SLOW_MUL : K.HUNT_SPEED;
          if (g.huntStartUntil != null && t < g.huntStartUntil - 1e-9) {   // 喊聲的空檔：站著不動、看著你（碰到 1 公尺內照樣算被抓）
            q.yaw = yawTo(pl.x - q.x, pl.z - q.z);
            // 12/22 貼身例外：撞到才開始的追殺，喊聲空檔裡先不算被抓（不然 1 公尺內等於當場被抓，沒有最後一線機會）
            if (!(g.contactGraceUntil != null && t < g.contactGraceUntil) && dist2(q, pl) < K.CATCH_R) { fail((CZ[slipChain[0]] || CZ[huntCause] || CZ.seen) + '，之後被追上、抓住了。', 'caught_' + (huntCause || 'seen')); return g; }
            continue;
          }
          const sx = q.x, sz = q.z;
          const stuckCheck = (d0, tx, tz) => {
            const d1 = Math.hypot(tx - q.x, tz - q.z);
            // 繞路時離目標可能先變遠，所以改看有沒有真的在動（和查看同一條）
            q.stuckT = (K.HUNT_NAV ? Math.hypot(q.x - sx, q.z - sz) < 0.2 * K.PATROL_SPEED * dt : d0 - d1 < 0.005) ? (q.stuckT || 0) + dt : 0;
            return q.stuckT > 1.5;
          };
          if (!q.search) {
            const L = q.lastKnown || { x: pl.x, z: pl.z };
            const dL = Math.hypot(L.x - q.x, L.z - q.z);
            let arrived = dL <= 0.3;
            if (!arrived) { moveNav(q, L.x, L.z, hs, dt); arrived = stuckCheck(dL, L.x, L.z); }
            if (arrived) {
              q.search = { route: searchRoute(L), i: 0, pause: K.SEARCH_PAUSE, done: false };
              q.stuckT = 0;
              emit('sfx', 'search_start', { id: q.id, route: q.search.route.map((w) => ({ x: w.x, z: w.z })) });
              if (pl.hidden) hint('huntSearch');   // 第 17.4 節：第一次躲進陰影、追兵開始搜時才講怎麼躲
            }
          } else if (!q.search.done) {
            const S = q.search, w = S.route[S.i];
            const dW = Math.hypot(w.x - q.x, w.z - q.z);
            let there = dW <= 0.05;
            if (!there) { moveNav(q, w.x, w.z, K.PATROL_SPEED, dt); there = stuckCheck(dW, w.x, w.z); S.pause = K.SEARCH_PAUSE; }
            if (there) {
              q.yaw += K.SEARCH_TURN * dt;
              S.pause -= dt;
              if (S.pause <= 0) {
                S.i++; q.stuckT = 0;
                if (S.i >= S.route.length) { S.done = true; emit('sfx', 'search_done', { id: q.id, x: q.x, z: q.z }); }
              }
            }
          } else if (mgs() && g.huntPhase === 'search' && q.lastKnown) {
            // 12/15 搜索階段：搜完影子就在最後位置附近隨機挑一點走過去看（走得到的點；挑 8 次都撞牆就原地張望）
            for (let k = 0; k < 8; k++) {
              const a = rng() * Math.PI * 2, rr = 1.5 + rng() * (K.SEARCH_WANDER_R - 1.5);
              const w = { x: q.lastKnown.x + Math.cos(a) * rr, z: q.lastKnown.z + Math.sin(a) * rr };
              // 會繞路時多查一次走不走得到：牆後、地圖外、要繞很遠的點不去，不然會頂著牆走
              const P = !blocked(w.x, w.z, K.BODY_R + 0.1) && (!K.HUNT_NAV || findPath(q, w));
              if (P && !(P.len > 2 * K.SEARCH_WANDER_R)) { q.search = { route: [w], i: 0, pause: K.SEARCH_PAUSE, done: false }; break; }
            }
            q.yaw += K.SEARCH_TURN * dt;
          } else q.yaw += K.SEARCH_TURN * dt;
          if (dist2(q, pl) < K.CATCH_R) { fail((CZ[slipChain[0]] || CZ[huntCause] || CZ.seen) + '，之後被追上、抓住了。', 'caught_' + (huntCause || 'seen')); return g; }
        } else if (q.state === 'hunted') {
          const L = q.lastKnown || { x: pl.x, z: pl.z };
          const hs = t < g.huntSlowUntil ? K.HUNT_SPEED * K.HUNT_SLOW_MUL : K.HUNT_SPEED;
          if (Math.hypot(L.x - q.x, L.z - q.z) > 0.3) moveNav(q, L.x, L.z, hs, dt);
          else q.yaw += K.SEARCH_TURN * dt;
          if (dist2(q, pl) < K.CATCH_R) { fail((CZ[slipChain[0]] || CZ[huntCause] || CZ.seen) + '，之後被追上、抓住了。', 'caught_' + (huntCause || 'seen')); return g; }
        }
      }

      // 擺脫追殺
      if (g.hunted) {
        if (pl.hidden && !moved) g.stillT += dt; else g.stillT = 0;
        if (!K.MOVES_MODE && g.stillT >= K.ESCAPE_STILL) endHunt();
        // 第 12 節第 4 點：追兵都搜完了，而且最後一次知道你在哪已過 ESCAPE_STILL 秒 → 甩掉（取代站著不動 6 秒）
        if (mgs()) {
          // 12/15 mgs 第 4 點：警報倒數。失去位置後撐過 HUNT_LOSE_CYCLES 圈轉搜索，再 SEARCH_CYCLES 圈回平常；補救拍還沒判完不數
          const n = g.reflex ? 0 : Math.max(0, c.index - g.huntKnownIdx);
          if (n >= K.HUNT_LOSE_CYCLES + K.SEARCH_CYCLES) endHunt();
          else {
            if (n >= K.HUNT_LOSE_CYCLES && g.huntPhase === 'hunt') { g.huntPhase = 'search'; emit('sfx', 'hunt_search', { cycles: K.SEARCH_CYCLES }); emit('msg', '追兵跟丟了，開始四處搜。'); }
            g.huntCount = { phase: g.huntPhase, n, lose: K.HUNT_LOSE_CYCLES, search: K.SEARCH_CYCLES };
          }
        } else if (K.MOVES_MODE && g.guards.every((q) => !q.active || q.state !== 'hunted' || (q.search && q.search.done)) &&
          t - (g.huntKnownAt == null ? -1e9 : g.huntKnownAt) >= K.ESCAPE_STILL - 1e-9) endHunt();
      }

      // 搭配動作第 8 節：站在同一塊影子裡、超過三個循環沒動（跨過 4 次交接）→ 給下一步提示；之後每再久站三個循環一次。
      // 追殺（躲影子本來就是解法）、起疑、高度警覺時不算。
      if (K.MOVES_MODE) {
        const sh = !moved && !g.hunted && !g.panic.active && !g.alerted ? shadowAt(pl) : null;
        if (!sh || !idleWatch || idleWatch.name !== sh) idleWatch = sh ? { name: sh, idx: c.index, n: 0 } : null;
        else if (c.index !== idleWatch.idx) {
          idleWatch.n += c.index - idleWatch.idx; idleWatch.idx = c.index;
          if (idleWatch.n >= 4) { idleWatch.n = 0; idleNudge(); }
        }
      }

      // 區域出口
      const Z = level.zones[g.zone];
      if (Z.exit) {
        let reached = false;
        if (Z.exit.kind === 'trapdoor') {
          reached = Math.hypot(pl.x - Z.exit.x, pl.z - Z.exit.z) <= (g.belly && g.belly.hand ? Math.max(K.TRAPDOOR_R, K.TRAPDOOR_OPEN_R) : K.TRAPDOOR_R);   // 12/20：自己在木板上按 E 開的，就地爬下去
          if (K.HORSE_MODE && !g.belly.open) reached = false;      // 腹中練習：同伴還沒拉開木栓，暗門不開
          if (pl.x > Z.belly.x0 + 2 && (!K.HORSE_MODE || g.belly.open)) hint('trapdoor');
        } else if (Z.exit.kind === 'rect' && openTerrain()) {
          reached = false;   // 12/15 地形甲：缺口不再擺人、不上鎖；換區看位置（下面的 zoneOfX）
        } else if (Z.exit.kind === 'rect') {
          reached = inRect(pl.x, pl.z, Z.exit.rect);
          // 被追時缺口擋住（見 huntedExitRect）：走到缺口前（半步內，一幀最多走約 0.4 公尺）就提示
          if (!reached && g.hunted && circleHitsRect(pl.x, pl.z, K.BODY_R + 0.5, Z.exit.rect)) reached = true;
        }
        if (lab && lab !== 'belly') reached = false;             // 試驗場：自由走，不離開起始區
        if (reached) {
          if (g.hunted) hint('lockedExit');
          else {
            if (Z.exit.kind === 'trapdoor' || Z.exit.place) {
              const s = level.zones[Z.exit.to].start;
              pl.x = s.x; pl.z = s.z; pl.y = s.y || 0; pl.yaw = s.yaw || 0; pl.inBelly = false;
              pl.hidden = isHidden(pl);
              if (Z.exit.kind === 'trapdoor') emit('sfx', 'trapdoor');
            }
            if (lab === 'belly' && Z.exit.kind === 'trapdoor') { g.phase = 'win'; return g; }   // 試驗場：爬下暗門就過關
            enterZone(Z.exit.to);
          }
        }
      }
      // 12/15 地形甲：區號跟著玩家位置。往前踏進還沒到過的區（而且沒被追）才算進區（區名、存檔點、教學）；回頭或被追時只換區號
      if (openTerrain() && !pl.inBelly && g.phase === 'play') {
        const zx = zoneOfX(pl.x);
        if (zx != null && zx >= 2) {
          if (zx > g.checkpoint && !g.hunted) enterZone(zx);
          else if (zx !== g.zone) { g.zone = zx; setActive(); refreshAid(); emit('sfx', 'zone_walk', { from: g.checkpoint, zone: zx }); }
          else if (g.zone > g.checkpoint && !g.hunted) enterZone(g.zone);
        }
        setActive();
      }
      pl.floorY = openTerrain() && !pl.inBelly ? floorYAt(pl.x, pl.z) : 0;
      if (isGate(g.zone) && g.gate.progress >= g.gate.need && !g.gate.open) {   // hold：need＝GATE_NEED（同原本）；hits：need＝GATE_HITS
        g.gate.open = true; g.phase = 'win';
        emit('sfx', 'gate_open');
        emit('msg', (g.gate.mode === 'hits' ? '第' + cnNum(K.GATE_HITS) + '擊落下，' : '') + '門閂落地，城門開了。火把的光從城外湧進來。');
      }

      // 給音訊的失控程度
      if (g.hunted) g.alarm = 1;
      else if (g.panic.active) g.alarm = Math.min(1, 0.5 + 0.5 * (t - g.panic.start) / K.CALM_TIMEOUT);
      else {
        let m = 0;
        for (const q of g.guards) if (q.active) m = Math.max(m, q.susp);
        g.alarm = 0.4 * m;
      }
      return g;
    };

    /** 從開場字卡進入區 1。 */
    g.start = function () {
      if (g.phase !== 'intro') return g;
      g.phase = 'play';
      g.player = makePlayer(1);
      enterZone(1);
      return g;
    };

    /** 失敗後從這一區開頭重來（這一區與之後的衛兵復原；已放倒的前區衛兵維持）。 */
    /**
     * 12/19 retry-reset（burn-queue）：重來時把「這一局」的狀態放回開局值。原本 retry 沒清：
     *   定格（freeze）、追殺知道你在哪的時間與起跑寬限（huntKnownAt、huntStartUntil）、小衝連擊（hop）、跑的踩拍（runBind）、
     *   腹中練習（belly）、暗示階梯的假驟降觀察（fakeWatch）與感知範圍計時（radiusOkT）。
     * 故意不清（跨重來保留）：放倒次數 takedowns、失敗計數 failStreak／causeFails、提示紀錄、校準偏差 inputOffsetMs；
     * 循環時鐘與節奏（PACE、drive）也不動——那是設計決定，修法另附在交接總表第 7 項。
     */
    function resetRunState() {
      g.freeze = null;
      g.huntKnownAt = null; g.huntStartUntil = null; g.contactGraceUntil = null;
      g.hop = freshHop(); g.runBind = freshRunBind(); g.belly = freshBelly();
      fakeWatch = null; radiusOkT = 0;
    }
    g.retry = function () {
      const z = Math.max(1, openTerrain() ? g.checkpoint : g.zone);
      g.player = makePlayer(z);
      resetGuards(z);
      // 12/15 地形甲：前面區被引來的衛兵（追兵、查看中）也復原；已放倒的照舊倒著
      if (openTerrain()) level.guards.forEach((d, i) => { if (d.zone < z && g.guards[i] && g.guards[i].state !== 'down') g.guards[i] = makeGuard(d); });
      g.hunted = false; g.alerted = false; g.huntSteps = 0; g.huntSlowUntil = 0; g.huntIdleT = 0;
      g.stillT = 0; g.failReason = null; g.failCode = null; g.failKind = null; huntCause = null;
      g.failCause = null; g.failLine = null; slipChain = [];
      g.failHowLevel = 0; g.failHowLine = null;
      g.gate.progress = 0; g.gate.pushing = false; g.gate.open = false;
      if (g.gate.mode === 'hits') { g.gate.hits = 0; g.gate.lastHitAt = -1e9; }
      g.phase = 'play'; g.retries++;
      g.manual = { on: false, why: null, offAt: null };
      g.feet = { last: null, gap: null, len: null, n: 0, ok: 0, stumble: 0 };
      g.stir = { v: 0, why: '', dv: 0 };
      g.reflex = null; g.reflexLeft = K.REFLEX_MAX; g.huntPhase = null; g.huntCount = null;
      latchNoiseAt = -1e9; latchLockAt = -1e9;
      resetRunState();
      PACE.sT = K.CYCLE_FAR; PACE.sv = K.DRIVE_MIN; if (K.DRIVE_MODE) g.drive = K.DRIVE_MIN; g.cycle.T = g.cycle.targetT = K.CYCLE_FAR;
      enterZone(z, true);
      if (lab === 'hunt') setupHuntLab();
      if (lab === 'check') setupCheckLab();
      if (lab === 'walk') setupWalkLab();
      if (ILAB) setupIlluLab();
      if (lab === 'drive' || lab === 'beat') setupDriveLab();
      if (lab === 'backstab') setupBackstabLab();
      if (lab === 'beatkey') setupBeatkeyLab();
      if (lab === 'gate') setupGateLab();
      // 循環時鐘不重設：相位保持連續（聲音已排好的拍不會錯位），長度自己平滑逼近新目標
      emit('msg', '回到' + level.zones[z].name + '。');
      g.alarm = 0;
      return g;
    };

    /**
     * 11/15 弓弦引開（第一批原型；設計 2026-11-14-style-and-input-ideas.md 第 1.3 節、agent-notes/audio.md 弓弦那段）：
     * 玩家在時刻 t、位置 (x, z) 發出一聲（kind 目前只有 'bow'＝空彈弓弦）。只給 ?lab=check 用，預設版不呼叫。
     *   被蓋住＝stepMasked(t)（±STEP_WIN 內有踩得上的拍），或落在掩護窗裡（含一般掩護窗前 BLIND_LEAD_GRACE 寬限）：什麼都不發生。
     *   沒蓋住：NOISE_R 內最近的衛兵朝 (x, z) 來查看（聲音從你身上發出，他會朝你來）——
     *     巡邏中 → 進查看（check_start，cause 'noise'）；已在查看 → 改朝這裡走（check_retarget，why 'noise'）；其他狀態不理。
     * 事件 sfx 'noise' {kind, x, z, masked, cover, by}；回傳 {t, kind, masked, cover, by}（cover：'beat'｜'blind'｜null）（by＝來查看的衛兵 id，沒有＝null）。
     */
    /**
     * 12/08 量測用（tools/telemetry/hunt-escape-sim.mjs）：讓指定的衛兵立刻發現你、開始追殺，和正常被發現走同一段 startHunt。
     * 遊戲畫面不呼叫；回傳 true＝開始了。
     */
    g.forceHunt = function (id) {
      const q = g.guards.find((o) => o.id === id && o.active);
      if (g.phase !== 'play' || !q || g.hunted) return false;
      startHunt(q, 'seen', '他看清楚是你了——追兵衝過來！');
      return g.hunted;
    };
    g.noise = function (o) {
      o = o || {};
      const t = o.t == null ? (g.time == null ? 0 : g.time) : o.t;
      const pl = g.player, x = o.x == null ? (pl ? pl.x : 0) : o.x, z = o.z == null ? (pl ? pl.z : 0) : o.z, kind = o.kind || 'bow';
      if (g.phase !== 'play') return null;
      // 11/15 設計席裁決（2026-11-14-style-and-input-ideas.md 第 9 節）：落在掩護窗裡也算蓋住，整段 BLIND_LEN 都算（和跑、衝刺、暗殺一致；
      // 一般掩護窗前 BLIND_LEAD_GRACE 的寬限也照衝刺、暗殺算進來）。cover：'beat'＝拍上、'blind'＝掩護窗、null＝沒蓋住
      const inBlind = blindWindows(t - blindLen(K) - 0.01, t + K.BLIND_LEAD_GRACE + 1e-9, g)
        .some((w) => (t >= w.from - 1e-9 && t < w.to) || (w.kind === 'blind' && t < w.from && w.from - t <= K.BLIND_LEAD_GRACE + 1e-9));
      const cover = stepMasked(t, g) ? 'beat' : inBlind ? 'blind' : null;
      const masked = cover != null;
      let by = null;
      if (!masked) {
        let best = null, bd = Infinity;
        for (const q of g.guards) {
          if (!q.active || (q.state !== 'patrol' && q.state !== 'checking')) continue;
          const d = Math.hypot(q.x - x, q.z - z);
          if (d <= K.NOISE_R && d < bd) { bd = d; best = q; }
        }
        if (best) {
          by = best.id;
          if (best.state === 'patrol') enterCheck(best, t, { x, z }, 'noise');
          else retargetCheck(best, t, { x, z }, 'noise');
        }
      }
      emit('sfx', 'noise', { kind, x, z, masked, cover, by });
      return { t, kind, masked, cover, by };
    };

    // ----- DRIVE（期末版企劃第 3 節）：每幀在規則跑完之後才算，只寫 g.drive／g.driveInfo，不發事件、不碰亂數；任何判定都不讀它 -----
    const DS = { seg: null, segStart: 0, enter: null, hunted: false, huntStart: 0, pre: null, endAt: null, endFrom: null,
      retries: g.retries, labSeg: null, labSet: null, labHunt: null };
    g.drive = K.DRIVE_MODE ? K.DRIVE_MIN : null;
    g.driveInfo = null;
    function driveSegNow() {
      if (DS.labSeg != null) return DS.labSeg;
      if (g.phase === 'intro') return 0;
      for (let z = g.zone | 0; z >= 0; z--) { const sg = zoneAt(z).driveSeg; if (sg != null) return sg; }   // 沒寫就沿用前一區
      return 0;
    }
    function updateDrive() {
      if (!K.DRIVE_MODE) { g.drive = null; g.driveInfo = null; return; }
      const t = g.time == null ? 0 : g.time;
      if (g.retries !== DS.retries) {   // 重來：回到該段的「起」（不滑、不帶追殺）
        DS.retries = g.retries; DS.seg = null; DS.enter = null; DS.hunted = false; DS.pre = null; DS.endAt = null; DS.endFrom = null;
      }
      const seg = driveSegNow();
      if (seg !== DS.seg) { DS.enter = DS.seg == null ? null : g.drive; DS.seg = seg; DS.segStart = t; }
      const hunted = DS.labHunt != null ? DS.labHunt : !!g.hunted;
      if (hunted && !DS.hunted) { DS.pre = g.drive; DS.huntStart = t; DS.endAt = null; DS.endFrom = null; }
      else if (!hunted && DS.hunted) { DS.endFrom = g.drive; DS.endAt = t; }
      DS.hunted = hunted;
      const segT = t - DS.segStart;
      let v = driveFor(seg, segT, hunted, DS.pre, { enter: DS.enter, huntT: hunted ? t - DS.huntStart : null,
        endT: DS.endAt == null ? null : t - DS.endAt, endFrom: DS.endFrom }, K);
      if (paceOn() && PACE.sv != null && DS.labSet == null) v = PACE.sv;   // 12/14 新節奏：四階平滑值，段只當中階上限（見 updatePace）
      if (DS.labSet != null) v = DS.labSet;
      g.drive = v;
      g.driveInfo = { seg, segT, hunted, pre: DS.pre, enter: DS.enter, fixed: DS.labSet != null };
    }
    // ----- 節拍試驗場（?lab=beat）：互動、前進量、離拍紀錄；在規則跑完、DRIVE 算之前更新 -----
    /** 12/14 新節奏：每幀定這一刻在哪一階，再把一圈目標 sT 與 DRIVE sv 平滑靠過去（升快降慢；不動又沒躲好＝停在原值）。 */
    function updatePace(t) {
      const dt = PACE.lastT == null ? 0 : Math.max(0, Math.min(K.MAX_DT, t - PACE.lastT)); PACE.lastT = t;
      const pl = g.player || {}, c = g.cycle, play = g.phase === 'play';
      const hunted = DS.labHunt != null ? DS.labHunt : (play && !!g.hunted);
      const alert = play && !!g.panic.active;
      const dist = BLAB ? BLAB.dist : nearestGuardDist();
      const gateNow = gateNear();
      let tier, why;
      const byStir = K.PACE_BY === 'stir';
      if (hunted) { tier = 'top'; why = '追殺'; }
      else if (byStir) { tier = 'stir'; why = '你的動靜 ' + Math.round(g.stir.v * 100) + '%'; }
      else if (alert) { tier = 'high'; why = '起疑'; }
      else if (gateNow) { tier = 'high'; why = '城門門閂前'; }
      else if (!play) { tier = 'low'; why = '還沒開始'; }
      else if (pl.moving) { tier = 'mid'; why = '前進中'; }
      else if (pl.hidden || dist >= K.PACE_FAR) { tier = 'low'; why = pl.hidden ? '躲好不動' : '離衛兵遠、不動'; }
      else { tier = 'hold'; why = '不動：不變急'; }
      PACE.tier = tier; PACE.why = why;
      // 一圈：起疑、追殺時 cycleTarget 直接給舊目標，sT 跟著現在的長度走，結束後從那裡慢慢拉長
      if (tier === 'top' || alert) PACE.sT = c.T;
      else if (tier !== 'hold') {
        let goal = K.CYCLE_FAR;
        if (tier === 'stir') goal = K.CYCLE_FAR + (K.STIR_CYCLE_MIN - K.CYCLE_FAR) * g.stir.v;
        else if (tier === 'high') goal = K.PACE_CYCLE_HIGH;
        else if (tier === 'mid') {
          const f = Math.max(0, Math.min(1, (dist - K.DIST_NEAR) / (K.DIST_FAR - K.DIST_NEAR)));
          goal = Math.max(K.PACE_CYCLE_MID_MIN, (K.CYCLE_NEAR + (K.CYCLE_FAR - K.CYCLE_NEAR) * f) * (BLAB ? 1 : zoneMul(tierOf(g.zone), K)));
        }
        const cf = tier === 'stir' ? K.STIR_FAST : K.PACE_CYCLE_FAST, cs = tier === 'stir' ? K.STIR_SLOW : K.PACE_CYCLE_SLOW;
        PACE.sT += Math.max(-cf * dt, Math.min(cs * dt, goal - PACE.sT));
      }
      // DRIVE：中階不超過這一段的「止」（段只定上限）
      if (K.DRIVE_MODE) {
        if (PACE.sv == null) PACE.sv = Number.isFinite(g.drive) ? g.drive : K.DRIVE_MIN;
        const slow = accelOn(K), hi = slow ? K.BAR_DRIVE_TOP : K.DRIVE_MAX, sc = slow ? (hi - K.DRIVE_MIN) / (K.DRIVE_MAX - K.DRIVE_MIN) : 1;   // 加速拉長：急迫感設上限，升降照比例放慢
        if (tier !== 'hold') {
          let goal = tier === 'stir' ? K.DRIVE_MIN + (hi - K.DRIVE_MIN) * g.stir.v : Math.min(hi, K.PACE_DRIVE[tier]);
          if (tier === 'mid') { const sg = K.DRIVE_SEGS[Math.max(0, Math.min(K.DRIVE_SEGS.length - 1, driveSegNow() | 0))]; goal = Math.min(goal, Math.max(K.DRIVE_MIN, sg[1])); }
          const up = tier === 'top' ? (slow ? K.BAR_DRIVE_UP : K.PACE_DRIVE_HUNT_UP) : tier === 'stir' ? K.STIR_DRIVE_UP * sc : K.PACE_DRIVE_UP, down = tier === 'stir' ? K.STIR_DRIVE_DOWN * sc : K.PACE_DRIVE_DOWN;
          PACE.sv = Math.max(K.DRIVE_MIN, Math.min(hi, PACE.sv + Math.max(-down * dt, Math.min(up * dt, goal - PACE.sv))));
        }
      }
      g.pace = paceOn() ? { tier, why, cycleGoal: PACE.sT, drive: PACE.sv, high: !!((PACE.sv != null && PACE.sv >= 0.7) || c.T < 5) } : null;
    }
    // ----- 節拍試驗場（?lab=beat）：離拍紀錄；在規則跑完、DRIVE 算之前更新 -----
    function updateBeatLab(t, input) {
      const B = BLAB, c = g.cycle;
      const tap = !!(input && input.beatTap);
      if (tap && g.phase === 'play') {
        const at = input && Number.isFinite(input.beatTapAt) ? input.beatTapAt : t;
        const J = tapJudge(at, g, 1, K.BASS_WIN || 0.15);
        // 最響一擊＝每圈開頭（c.start）；和前一圈、這一圈、下一圈的開頭比最近的（一圈長度正在變時是近似）
        const hits = [c.start - c.T, c.start, c.start + c.T];
        let hit = hits[0]; for (const h of hits) if (Math.abs(h - at) < Math.abs(hit - at)) hit = h;
        B.taps.push({ at, beatMs: Math.round(J.err * 1000), beatOk: J.ok, hitMs: Math.round((hit - at) * 1000), cover: !!c.blind });
        if (B.taps.length > 12) B.taps.shift();
      }
    }
    function beatInfoNow(t) {
      const B = BLAB, c = g.cycle, G = beatGrid(t, g, 1);
      const ok = B.taps.filter((x) => x.beatOk).length;
      const mean = B.taps.length ? Math.round(B.taps.reduce((s, x) => s + Math.abs(x.beatMs), 0) / B.taps.length) : null;
      return {
        cycle: B.cycle, dist: B.dist,
        tier: PACE.tier, why: PACE.why, highZone: !!(g.drive >= 0.7 || c.T < 5),
        T: c.T, targetT: c.targetT, p: c.p, cover: !!c.blind,
        hitIn: c.blind ? 0 : Math.max(0, c.blindFrom - t),        // 下一次最響一擊還有幾秒（掩護窗裡＝0）
        beatIn: Math.max(0, G.next - t), beatPeriod: G.period,    // 下一個低鼓拍還有幾秒
        driveV: g.drive,
        taps: B.taps.slice(), stats: { n: B.taps.length, ok, meanAbsMs: mean }
      };
    }
    /**
     * 12/28 動靜（PACE_BY 'stir'）：讀這一幀規則丟出的事件加減，再照躲影子、屏息、跑每秒加減。不動也沒躲＝停在原值。
     * 最響一擊的掩護窗裡踩歪不算（衛兵本來就聽不到）；被追＝釘在 1，甩掉後要自己壓下來。
     */
    function updateStir(t, dt, evs) {
      const S = g.stir, pl = g.player;
      if (K.PACE_BY !== 'stir' || g.phase !== 'play' || !pl) return;
      if (g.hunted) { S.v = 1; S.why = '被追'; S.dv = 0; return; }
      let d = 0, why = null;
      const add = (v, w) => { d += v; why = w; };
      for (const e of evs) {
        if (e.type !== 'sfx') continue;
        if (e.a === 'step_masked') add(-K.STIR_HIT, '踩準');
        else if (e.a === 'step_loud' && !g.cycle.blind) add(e.mash ? K.STIR_MASH : K.STIR_MISS, e.mash ? '亂按' : '踩歪');
        else if (e.a === 'dash') add(K.STIR_DASH, '衝刺');
      }
      if (pl.running) add(K.STIR_RUN * dt, '跑');
      if (pl.hidden) add(-K.STIR_HIDE * dt, '躲進影子');
      if (pl.breathing) add(-K.STIR_BREATH * dt, '屏息');
      if (!why) return;
      S.v = Math.max(0, Math.min(1, S.v + d)); S.why = why; S.dv = d;
    }
    function updateIllu(evs) {
      for (const e of evs) if (e.type === 'sfx' && (e.a === 'step_masked' || e.a === 'step_loud')) {
        const ok = e.a === 'step_masked';
        ILAB.n++; if (ok) ILAB.ok++;
        ILAB.recent.push(ok); if (ILAB.recent.length > 10) ILAB.recent.shift();
      }
      g.illuInfo = { steady: !!K.STEADY_MODE, push: K.PACE_BY, div: K.STEADY_DIV, period: K.BAR_MODE ? K.BAR_BEAT : K.BASS_PERIOD / K.STEADY_DIV, guard: ILAB.guard, bar: !!K.BAR_MODE, ret: !!K.BAR_RETURN, accel: accelOn(K) ? K.BAR_ACCEL : 0, nextLen: K.BAR_MODE ? pickBar() : null, hold: ILAB.hold || null, alertLen: K.BAR_ALERT, stir: g.stir.v, why: g.stir.why,
        T: g.cycle.T, drive: g.drive, dist: nearestGuardDist(), n: ILAB.n, ok: ILAB.ok, recent: ILAB.recent.slice() };
    }
    const stepRules = g.step;
    let stirT = null;
    g.step = function (t, input) {
      const n0 = g.out.length;
      stepRules(t, input);
      if (K.PACE_BY === 'stir' || ILAB) {
        const evs = g.out.slice(n0), dt = stirT == null ? 0 : Math.max(0, Math.min(K.MAX_DT, t - stirT));
        updateStir(t, dt, evs);
        if (ILAB) updateIllu(evs);
      }
      stirT = t;
      if (BLAB) updateBeatLab(t, input);
      if (paceOn()) updatePace(t);
      updateDrive();
      if (BLAB) g.beatInfo = beatInfoNow(t);
      return g;
    };
    if (BLAB) {
      g.beatInfo = null;
      /** 切節拍試驗場的模式（只給要改的欄位）。dist 夾在 0～40 公尺。 */
      g.labBeat = function (o) {
        o = o || {};
        if (['fixed', 'dynamic'].includes(o.cycle)) BLAB.cycle = o.cycle;
        if (Number.isFinite(o.dist)) BLAB.dist = Math.max(0, Math.min(40, +o.dist));
        if (o.clearTaps) BLAB.taps.length = 0;
        return g;
      };
    }
    if (ILAB) {
      g.illuInfo = null;
      /** 切無限錯覺試驗場的開關（只給要改的欄位）；節奏從現在的值慢慢滑過去，不重來。踩準統計歸零。 */
      g.labIllu = function (o) {
        o = o || {};
        let guard = o.guard;
        if ((o.push === 'dist' || o.push === 'stir') && o.push !== K.PACE_BY && guard == null) guard = o.push === 'dist';   // 換來源時衛兵跟著來或走開
        if ([3, 4, 5].includes(o.div)) K.STEADY_DIV = o.div;
        g.setRhythm(o);
        if (o.hold !== undefined) ILAB.hold = [K.BAR_FAR, K.BAR_NEAR, K.BAR_HUNT].includes(o.hold) ? o.hold : null;   // 固定一圈幾拍，null＝照衛兵
        if ([4, 8].includes(o.alert)) K.BAR_ALERT = o.alert;
        const swap = guard != null && !!guard !== ILAB.guard;
        if (swap) ILAB.guard = !!guard;
        if ((swap && g.phase === 'play') || g.phase === 'fail') g.retry();   // 衛兵有變、或已經被抓：從起點重來
        ILAB.n = 0; ILAB.ok = 0; ILAB.recent = [];
        return g;
      };
    }
    if (lab === 'walk') {
      g.walkMode = K.HOP_MODE ? 'hop' : K.STEP_MODE;
      /** 走法對照：'glide' 現行按住走｜'hop' 小衝（按住走＋空白鍵點一下踩拍滑）｜'stride' P1 步子跟鼓｜'manual' P2 圈內自己踩。切了從起點重來。 */
      g.labWalkMode = function (m) {
        if (!['glide', 'hop', 'stride', 'manual'].includes(m)) return g;
        K.STEP_MODE = m === 'hop' ? 'glide' : m;
        K.HOP_MODE = m === 'hop';
        g.walkMode = m;
        if (g.phase === 'play' || g.phase === 'fail') g.retry();
        return g;
      };
    }
    if (lab === 'drive' || lab === 'beat') {
      g.labDriveSeg = function (n) { DS.labSeg = n == null ? null : Math.max(0, Math.min(K.DRIVE_SEGS.length - 1, n | 0)); return g; };
      g.labDriveSet = function (v) { DS.labSet = v == null ? null : Math.max(K.DRIVE_MIN, Math.min(K.DRIVE_MAX, +v)); return g; };
      g.labDriveHunt = function (on) { DS.labHunt = on == null ? null : !!on; return g; };
    }

    /** 畫面層每幀取走事件。 */
    g.drain = function () { return g.out.splice(0, g.out.length); };

    return g;
  }

  return {
    T, HINTS, HINT_LADDER, hintsFor, hintLadderFor, ladderText, hintSignals, ZONE_NAMES, CAUSES, causesFor,
    createLevel, buildLevel, resolveLevel, validateLevel, horseShadowFor,
    phaseAt, cycleIndex, inBlind, blindLen, radiusAt, bassBeatNear,
    zoneMul, zoneTier, isGateZone, driveFor, cycleTargetFor, layerBeats, layerCount, beatPhases, layerGain, beatsBetween, alertBlindAt, fireBrightness, dangerOf, blindWindows, coverWindows: blindWindows,
    steadyBeats, barInfo, maskBeats, stepMasked, nextStepAt, nearestMaskBeat, loudestBeats, stepOffOf, visualAidFor, failLinesFor, failLineFor, failKindOf, hintLevelFor, FAIL_LINES, failHowFor, failHowLineFor, failHowLevelFor, FAIL_HOW_LADDER, inputOffsetSec,
    forward, yawTo, angDiff, inRect, mulberry32, inBackArc, backAngle, freezeFor, backEarMul, beatGrid, tapJudge
  };
});
