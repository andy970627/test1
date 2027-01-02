/* 特洛伊的迴響：聲音層（UMD 全域 RissetAudio）
 * 純 Web Audio，所有聲音都是程式合成；唯一例外是「自備配樂」測試模式（設計文件 7.1）：
 * 使用者在選單選自己電腦上的音檔，loadTrack(arrayBuffer) 解碼後只在瀏覽器本機循環播放，不打包、不上傳。
 *
 * 兩層分工（設計文件第 7 節）：
 *   - 功能層：Risset 打擊、失控層、警戒低音。時間與音量和音樂層完全無關。
 *   - 音樂層：合成與自備音檔兩條，setMusicMode('synth'|'track'|'mix') 切換，各自有音量。
 *     合成＝夜風＋原創四元素（第 7 節）：低吟（類母音合成）、合唱和弦、謝帕德音階、主題動機（里拉琴／號角），
 *     依 state.zone 分區編曲、2～4 秒過渡；勝利時號角奏一次主題。主題資料匯出為 THEME（給其他章當閃回）。
 *     兩條都經過同一組音樂匯流排：盲區時短漸變壓到約 −40 dB；警戒時壓低約 −12 dB 並低切約 200 Hz，
 *     讓慢低音最清楚；追殺時略提高。所有音量變化都用 ctx.currentTime 排程的 ramp。
 *
 * Risset 節奏【改編】：
 *   - 4 層打擊（k = 0..3，層數、M、σ、門檻全部讀 RissetRules.T），每層在一個循環內速度從 v·2^k 指數加速到 v·2^(k+1)。
 *     追殺時規則多給第 5 層（k = 4），5 層都走鐘形曲線（音量由 RissetRules.layerGain 決定，這裡不自己算）。
 *   - 節拍唯一來源是規則（設計文件 8.1、8.4）：循環長度 T 跟著危險程度變，聲音層不自己算相位，
 *     每次 update(state) 讀 state.cycle.anchor {t, p, T}，用 p(t) = anchor.p + (t − anchor.t) ÷ anchor.T 外推排程
 *     （另外由相鄰兩次 anchor 估 T 的變化率，外推更準；新 anchor 一到，已預排還沒響的拍偏差超過 1 ms 就取消重排）。
 *     沒有 anchor 的舊規則：退回固定 T 與 t0（anchor = {t: t0, p: 0, T}）。
 *   - 拍點公式以規則為準：有 RissetRules.beatPhases／beatsBetween 就用它算每層拍點的相位表，沒有才用下面的公式。
 *   - 第 k 層第 n 拍落在 p = log2(1 + n ÷ (M·2^k))，n = 0 .. M·2^k − 1。
 *     （速度 f(p) = f0·2^(k+p)，積分後拍數 = M·2^k·(2^p − 1)，M = f0·T ÷ ln2 取整數）
 *     所以每層每個循環剛好整數拍，p = 1 時第 k 層的速度、拍點和下一循環第 k+1 層 p = 0 完全接上。
 *   - 增益是「速度位置」x = (k + p) ÷ 層數 的鐘形曲線：最慢的從無聲淡入、最快的淡出到無聲。
 *     每拍的實際響度和規則的 gain 成正比：不抖音量（只抖音色：頻率 ±3%），節奏匯流排也不隨 p 變。
 *   - 音色跟著 x 走（低鼓 → 框鼓 → 手拍 → 金屬敲擊），交接時音色也連續，聽起來一直加速卻不會變快。
 *   - 例外（遊戲要的）：p 從接近 1 跳回 0 的盲區（長度跟規則 BLIND_LEN 同值，目前 0.6 秒，以秒計、不隨 T 變）：
 *     不排拍、節奏匯流排（含殘響）壓到幾乎無聲，音樂層（夜風、低吟或自備音檔）也一起壓到約 −40 dB，聽得出「斷掉、空掉 → 現在可以動」。
 *     警戒時（規則的 panic）快速循環的盲區暫停，改在兩個低音拍正中央（規則決定；有 RissetRules.blindWindows 就用它）。
 *     預測的盲區用來精準排 gate；規則每幀給的 state.cycle.blind 是最後裁決，連續兩幀不一致就以規則為準強制靜音／打開。
 *   - 節奏匯流排的音量固定（RHYTHM_GAIN）：以前隨 p 從 0.7 漲到 1.0、交接掉回 0.7（−3.1 dB），假驟降時那 3 dB 就是接縫。
 *     「越來越危險」交給拍點越來越密、音色往金屬走，以及音樂層（謝帕德音階本來就隨 p 上升）。
 *   - 假驟降（設計文件 8.5）：規則的 cycle.fake（這一輪開頭）／cycle.nextFake（下一次交接）為真時，那次交接照常排拍、
 *     不排盲區靜音（節奏、音樂、衛兵都不壓）、謝帕德音階不留空；規則也不會發 pre_blind。
 *     聽得出差別：交接處多兩拍極輕的金屬尾音。尾音拍由規則給：beatsBetween(a, b, game, { includeFakeTail: true })
 *     回傳 tail: true 的拍（k = 3 與 k = 4 各一拍，gain = T.FAKE_TAIL_GAIN），這裡只負責排程，不自己算。
 *     交接必須無縫：除了尾音以外，交接前後的響度差 < 0.5 dB（匯流排不隨 p 變＋規則的層音量交接連續）。
 *
 * 聲音互動（設計文件 8.3）：腳步 step_masked／step_loud、安撫哼唱 calm_ok／calm_bad（低吟唱主題第 index 個音）、
 *   門閂 latch_step（里拉琴奏主題第 index 個音，8 音）、衛兵 3D 聽聲辨位（setListener＋每名衛兵一個 HRTF PannerNode，最多 6 名）。
 *
 * 暗示聲（設計文件 2026-11-07-hint-guidance.md 第 2 節）【改編】：新加的聲音暗示全部走暗示匯流排（hintBus → 盲區 gate，壓到約 −46 dB），
 *   單發的再用 hintFree() 檢查不和預測的盲區重疊，盲區仍是乾淨的空檔。聲音暗示一直都在（不乘 visualAid）。
 *   cue：companionGasp（同伴倒吸氣＋氣聲「別動」）、whisperNow（氣聲「就是現在」）、growl（衛兵起疑低吼，3D）、
 *   gravel（不合拍腳步後碎石滾動，stepLoud 自動帶）、latchClick（推門閂時節奏快要變快的「喀」）；高頻推門閂的 latch 開頭多一聲刺耳的「喀」。
 *   衛兵聲音隨相位變清楚；背對你、可暗殺的衛兵（規則 hintSignals）在盲區前呼吸放大、時間對準盲區開頭。
 *   路線（2.2 節）：風從暗門外（區 1）、城門方向（區 2、4）、巷尾（區 3）傳來（3D）；區 2 起偶爾有遠方號角從城門外吹響
 *   （只在盲區剛結束、吹完碰不到下一段盲區時）；城門區門外大軍的低語隨門閂進度越來越近。警戒時路線環境聲退後。
 *
 * 喇叭可聽度（11/08，回應 11/07 喇叭試玩「驟降、慢低音、腳步合拍都聽不出來」；設計文件 2026-11-08 第 3 節第 2 點）【改編】：
 *   筆電喇叭 150～200 Hz 以下幾乎聽不到，200～4000 Hz 最清楚，所以三個核心訊號都在中頻補一份、不只靠低頻與左右聲道。
 *   - 驟降：預告音 pre_blind 改成兩聲短促的木魚（1.3／2.0／2.8 kHz，PRE_BLIND_GAIN），不再是極輕的弦泛音；
 *     盲區前最後 BRIGHT_LEAD 秒節奏匯流排的高架濾波（BRIGHT_HZ 以上）往上開 BRIGHT_DB，金屬、手拍（k = 2、3）稍亮，盲區一到全部靜下。
 *     只改音色濾波，不改拍點與音量曲線；用和盲區 gate 同一份預測時段，所以假驟降（沒有盲區）既沒有預告音也不變亮。
 *   - 慢低音：低音拍多一層 200～600 Hz 的鼓皮拍擊＋木框敲擊（BASS_MID_GAIN），音色和 Risset 低鼓／框鼓分開；
 *     警戒開始（規則 panic.active 轉真，低音第一拍在 BASS_LEAD 後）到第一拍後 ALERT_DUCK_BEATS 拍之間，
 *     節奏與失控層一起壓低 ALERT_DUCK_GAIN（約 −6 dB），讓低音先單獨出來一兩拍，之後 0.6 秒回來。
 *   - 腳步：step_loud 多一聲 1～4 kHz 的碎石「喀嚓」（STEP_CRUNCH_GAIN），最近 8 公尺內的衛兵短促吸一口氣（被聽到的回饋）；
 *     step_masked 維持極輕、極悶。
 *
 * 殘響掩護（11/10，核心方向甲，docs/design/2026-11-10-core-direction-illusion.md 第 1 節）【改編】：規則 T.COVER_MODE === true 時，
 *   掩護窗（時段＝原本的盲區，規則判定不變）不再壓低節奏、音樂、衛兵、暗示、失控層、低音；拍子照排，鼓聲永不斷。
 *   窗開頭加一記交接重合擊（coverHit：各層第一拍同落＋300～1200 Hz 厚擊），窗內把節奏殘響送量與輸出推高（gateVS、gateVO），
 *   送量只推窗前 COVER_VERB_HOLD 秒，窗結束時輸出 COVER_VERB_RELEASE 秒內收回、再用 gateVD 把殘響壓低 COVER_VERB_DUCK_SEC 秒，
 *   聽起來是「最響的一下＋和窗一起結束的餘韻」（裁決 7.5：錄音餘韻中位 0.5～0.8 秒）。窗前變亮用 COVER_BRIGHT_DB（裁決 7.3，可設 0）。木魚預告乘規則的 visualAid（第 0、1 區有）；
 *   「盲區提示」那一下不響。規則沒有 COVER_MODE 或為 false：完全照現行盲區版。
 *
 * 4A 事件聲音（11/09）：
 *   - alerted：衛兵高度警覺嗡鳴（200～400 Hz，持續至 alert_over、hunt 或 caught）。走暗示匯流排（盲區壓到約 −46 dB）；
 *     開關以規則的 state.alerted 為準，追殺、警戒（panic，讓出低音拍的中頻）、非 play 階段都不響。
 *   - alert_over：高度警覺結束，停掉嗡鳴並奏輕柔下行兩音（440→330 Hz 陶木管＋吐氣）。
 *   - hunt_step：追殺合拍腳步，短確認音隨 index 升高（587→698→880 Hz 硬木/青銅）。
 *   - hunt_slip：連續合拍甩開一段，金屬交擊「鏗」（2.4～4 kHz，短而亮）。
 *   - dash：追殺衝刺（hunt 為真）疊加濾波噪音掃頻風切（900→3600 Hz）。
 *   - takedown：暗殺成功在原本倒地聲上疊加短的低頻肉體悶擊（58→32 Hz）。
 *
 * 排程：每一拍都用 ctx.currentTime 的絕對時間預先排程；計時器只負責「補排程」（預排 0.5 秒），不負責計時。
 *       不使用畫面幀時間。計時器優先用 Worker 裡的 setInterval（25 ms）送 tick 給主執行緒（背景分頁不被降到 1 秒），
 *       建不起來就用主執行緒 setInterval。畫面每幀很慢（例如 200 ms）時，0.5 秒的預排仍蓋得住；
 *       萬一主執行緒卡更久，從上次排到的地方接著補：還沒過的拍照排，已經過的跳過，不累積誤差。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RissetAudio = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var C = {
    T: 10,             // 循環週期（秒），規則同值
    BASS_TAIL: 1.1,    // 低音拍的餘音長度（秒）：巡邏時離盲區開始不到這麼久的拍不排
    BLIND: 0.6,        // 盲區預設（秒）；實際值以規則為準：createAudio 的 opts.blind，或 update(state) 讀 state.T.BLIND_LEN
    // 下面四個只是規則還沒載入時的備援預設；執行時一律讀 RissetRules.T（RISSET_LAYERS、RISSET_M、BELL_SIGMA、BEAT_MIN_GAIN）
    LAYERS: 4,         // 打擊層數（備援）
    M: 7,              // 最慢層每循環拍數（備援）；f0 = M·ln2 ÷ T ≈ 0.485 拍/秒（29→58 BPM），最快層 233→466 BPM
    BELL_SIGMA: 0.22,  // 鐘形曲線寬度（備援；x 為 0..1）
    MIN_GAIN: 0.02,    // 低於這個增益的拍不排（備援）
    RHYTHM_GAIN: 1.0,  // 節奏匯流排固定增益：不隨 p 變，假驟降交接才無縫
    // 12/23 鼓聲短音（?shortdrum=1，遊戲中按 G 切換新舊；預設 0＝照舊每聲現場合成）：1＝四種打擊先錄成短音再播，一聲只用 2 個音訊節點（現場合成要 5～12 個），
    // 免得瀏覽器約一分鐘後一次清掉幾萬個用完的節點、畫面停住。音量、音高範圍、拍點都不變；悶聲、屏息、躲、方向在 playHit 之後的匯流排上，照舊。
    DRUM_BANK: 0,
    // 12/25 低沉鼓聲試玩版（?drum=1～4，遊戲中按 G 換；預設 0＝現在的鼓）：老師 12/24 說鼓像日本小鼓、預期低沉的咚咚聲。
    // 只換 playHit 的音色與最響一擊的音高；拍點、每拍音量比例、判定都不動。1 大皮鼓、2 遠處祭鼓、3 木身鼓、4 放大的框鼓，數值在 DRUM_VOICES。
    DRUM_VOICE: 0,
    LYRE_SHORT_MUL: 2.5, AULOS_MUL: 0.8,   // 兩種替代的音量倍數（離線量，響度對齊現在的撥弦）
    LYRE_VOICE: 0,             // 撥弦替代（?lyre=1、2，遊戲中按 L 換；預設 0＝現在的長餘韻撥弦）：1 短而低的里拉、2 雙管（兩支管子一起吹的木管）
    DRUM_BANK_VARIANTS: 6,     // 每種鼓、每一級音量錄幾份（音高平均分布在 ±TIMBRE_JITTER 裡，不連續播同一份）
    DRUM_BANK_LEVELS: 7,       // 音量分幾級，每級差一半（6 dB）：衰減用指數曲線，小聲的尾音相對較長，只錄一份再縮小會變短促
    TIMBRE_JITTER: 0.03, // 每拍音色抖動：所有頻率 ×(1 ± 3%)；音量不抖，實際響度 ∝ 規則 gain
    GATE_FLOOR: 0.03,  // 盲區時節奏匯流排殘留增益
    GATE_FALL: 0.08,   // 進盲區前的下滑時間（秒）
    GATE_RISE: 0.12,   // 出盲區後的回升時間（秒）
    // 12/28 無限錯覺試驗場的穩鼓（規則 T.STEADY_MODE，預設關）：拍點全部從規則 steadyBeats 拿，這裡只管聲音長什麼樣；之後要換外部鼓檔，換掉 steadyHit 就好
    STEADY_GAIN: 0.55,        // 一般的一拍【假設，聲音串再調】
    STEADY_STRONG: 0.75,      // 和低鼓同時落下的那一拍【假設】
    STEADY_X: 0.2,            // 音色位置：低鼓為主、帶一點框鼓（筆電喇叭聽得到）
    STEADY_FAST_MUL: 0.5,     // 穩鼓開著時，加速的那組鼓乘多少（讓兩條聽得出是兩條）【假設】
    LOOKAHEAD: 0.5,    // 預先排程長度（秒）：主執行緒每幀卡到約 0.4 秒也不丟拍
    CATCHUP_MAX: 4,    // 落後超過這麼多秒（分頁休眠）就不回頭掃，直接從現在接上
    TICK_MS: 25,       // 補排程間隔
    BASS_PERIOD: 2.4,  // 低音週期，規則同值
    BASS_BASE: 0.22,   // 巡邏時低音增益
    // 音樂層（合成與自備音檔共用）
    MUSIC_BLIND_FLOOR: 0.01,   // 盲區時音樂層增益（−40 dB）
    MUSIC_FALL: 0.05,          // 進盲區前的下滑時間（秒）
    MUSIC_RISE: 0.15,          // 出盲區後的回升時間（秒）
    MUSIC_ALARM_DB: -12,       // 警戒滿值時音樂層壓低（dB）
    MUSIC_HP_BASE: 20,         // 平時音樂層低切頻率（Hz，等於沒切）
    MUSIC_HP_ALARM: 200,       // 警戒滿值時低切頻率（Hz）
    MUSIC_HUNT_GAIN: 1.15,     // 追殺時音樂層略提高
    MUSIC_RAMP: 0.25,          // 模式、音量、警戒變化的 ramp 長度（秒）
    TRACK_VOL: 0.35,           // 自備音檔預設音量（市售音檔通常很滿，先放低）
    SYNTH_VOL: 1,              // 合成音樂層預設音量
    // 原創音樂層（第 7 節）：頻段、分區、各元素參數
    MUSIC_EQ_HP: 130,          // 音樂層高通（Hz）：讓出低音拍（43–128 Hz）與低鼓
    MUSIC_EQ_NOTCH: 1200,      // 挖掉手拍、金屬敲擊的主頻（Hz）
    MUSIC_EQ_NOTCH_DB: -8,
    ECHO_TIME: 0.27, ECHO_FB: 0.32, ECHO_WET: 0.35,   // 音樂層回聲
    ZONE_XFADE: 3,             // 分區過渡（秒）
    CHANT_GAIN: 0.05,          // 低吟
    CHORUS_GAIN: 0.035,        // 合唱和弦（每聲部總和前）
    SHEP_VOICES: 6,            // 謝帕德聲部數（6 個八度）
    SHEP_BASE: 73.42,          // 最低聲部 p=0 時的頻率（D2）；鐘形中心在 D5 附近（587 Hz）
    SHEP_SIGMA: 0.18,          // 謝帕德鐘形寬度（八度位置 x 為 0..1）
    SHEP_GAIN: 0.011,          // 每條振盪器峰值增益
    SHEP_DETUNE: 7,            // 合唱感：每聲部兩條 ±7 cents
    SHEP_LP_LO: 1400, SHEP_LP_HI: 4200,   // 低通隨 p 打開（Hz）
    LYRE_LEN: 1.8,             // 里拉琴撥弦長度（秒）
    LYRE_DECAY: 0.996,         // Karplus-Strong 每週期衰減
    LYRE_VEL: 0.09,            // 里拉琴音量
    FAKE_TAIL_GAIN: 0.035,     // 假驟降的金屬尾音音量（備援；正本是規則 T.FAKE_TAIL_GAIN，尾音拍本身也由規則給）
    THEME_N0: 4,               // 主題第一個音最早落在第 3 層第幾拍；循環短時往後找，直到盲區＋回升之後
    // 跟隨規則節拍
    RESCHED_TOL: 0.001,        // 已預排的拍和新預測差超過這麼多秒就取消重排
    RESCHED_MARGIN: 0.01,      // 這麼多秒內就要響的拍不動
    JUMP: 0.08,                // 新 anchor 和預測相差超過這麼多個循環：視為重來（重開局、檢查點），清掉預排
    SHEP_STEP: 0.05,           // 謝帕德音階控制點間隔（秒）
    // 聲音互動（8.3）
    HUM_GAIN: 0.16,            // 安撫哼唱
    LATCH_VEL: 0.17,           // 門閂的里拉琴音量
    // 城門三擊落閂（12/08，規則 T.GATE_MODE 'hits' 才丟 latch_hit）：8 步（主題 7 音＋收尾和弦）照 LATCH_HIT_SPLIT 分句，
    // 每擊奏一句＋一記木頭重擊；第 3 擊的和弦疊在句首，和城門打開（win）同一刻。音量待試聽（A 1／B 2／C 3）
    LATCH_HIT_GAIN: 2,         // 三擊整體音量倍數（乘在 LATCH_VEL 與木頭重擊上）；掩護窗裡鼓很響，1 倍只比背景高 1～2 dB，先用 2
    LATCH_HIT_SPLIT: [3, 3, 2],// 每擊奏幾步；總數要等於 8，擊數和規則 GATE_HITS 不同時改成平均分
    LATCH_HIT_UNIT: 0.22,      // 句內音符 1 unit 的秒數（和主題里拉琴一致）
    STEP_MASKED_GAIN: 0.05,    // 被鼓聲蓋過的腳步
    STEP_ANSWER_GAIN: 0.09,    // 12/20 手感 D（Andy 決定）：踩準時鼓「應一聲」的低音。腳步本身照樣 0.05；這一下要低、要短，免得被當成被聽到。畫面 ?feel=0 設成 0 關掉
    STEP_LOUD_GAIN: 0.55,      // 清楚的腳步
    STEP_MASH_MUL: 1.3,        // 12/18 亂按（規則 MANUAL_MASH，腳步事件帶 mash: true）：腳步與碎石各 × 1.3（約 +2 dB），讓玩家聽出自己在亂按【暫定，耳機與展場喇叭各聽一次再定】
    ALERTED_DRONE_GAIN: 0.04,  // 高度警覺嗡鳴峰值（11/10 從草稿的 0.18 降下來：0.18 時整體比鼓聲還響約 10 dB）
    // 搭配動作（規則 T.MOVES_MODE 開時才用；docs/design/2026-11-11-companion-mechanics.md 第 7.3、7.4 節）
    LISTEN_DUCK_DB: 6,         // C1 屏息聽：鼓聲退後幾 dB、衛兵聲提高同樣的量（規則有 T.LISTEN_DUCK_DB 就用規則的）
    LISTEN_WIDEN: 2,           // C1：衛兵聲的左右距離放大幾倍（只放大側向，前後不動）
    LISTEN_ATTACK: 0.08,       // C1：開始屏息後退後的時間常數（秒）
    LISTEN_RELEASE: 0.06,      // C1：放開後回復的時間常數（5 倍＝0.3 秒內回到 99%）
    RUN_MASKED_GAIN: 0.09,     // 跑步被最響的一擊蓋住的那一步（比合拍走路 0.05 重一點，跑本來就重）
    RUN_LOUD_MUL: 1.3,         // 沒被蓋住的跑步：清楚腳步的幾倍
    RUN_PANT_GAP: 0.5,         // 跑的時候每幾秒喘一口
    RUN_PANT_GAIN: 0.05,       // 喘氣音量（輕，不蓋鼓）
    // 1/2 外部音檔的收音量（乘在素材清單的 gain 上）：離線算圖量過，讓換成新聲音後不比舊的大聲。要再大聲先問使用者
    SMP_TRIM: { guard: 0.57, masked: 0.56, knock: 0.87, crunch: 0.8, loud: 0.8, win: 0.8, gong: 0.75, calm: 0.3, alert: 0.5, hunt: 0.28, accel: 2.24, accelHunt: 2.24 },   // accel：無限加速那組鼓的倍數（使用者 1/2 試玩說幾乎聽不到；和穩鼓、音樂擠在 150～400 Hz）
    CROUCH_STEP_MUL: 0.5,      // 蹲走腳步的音量倍數（−6 dB）
    // 追殺重做＋查看（MOVES_MODE；docs/design/2026-11-11-companion-mechanics.md 第 12、13 節）：總綱規則 13 不適用，衛兵腳步要聽得清楚
    MOVES_GUARD_STEP_MUL: 1.3,       // 開關開著時，巡邏衛兵的腳步加大幾倍
    MOVES_GUARD_STEP_ALERT_MUL: 2,   // 查看、追殺、搜索中的衛兵腳步加大幾倍（他走過來、走進影子，你要聽得出在哪）
    MOVES_VOICE_MUL: 1.8,            // 開關開著時，巡邏衛兵整條聲音（腳步、呼吸）再乘幾倍（11/11 量：3 公尺外腳步峰值 −33 dB、鼓 −9 dB，聽不清楚）
    MOVES_VOICE_ALERT_MUL: 4,        // 查看、追殺、搜索中的衛兵整條聲音乘幾倍（合腳步加大，3 公尺外腳步峰值約 −16 dB）
    // 讓衛兵腳步聽得出方向（使用者 12/22 選「甲 先補聲音」，PR 108 的設計文件）：0＝12/22 以前的聲音、1 小、2 中（預設，使用者 12/23 選定）、3 大。
    // 試玩網址 ?hear=1～3（feat-hear.js）直接改這個常數，遊戲中即時生效。要改回以前的聲音：設成 0。
    GUARD_HEAR: 2,
    // bright：腳步裡脛甲碰撞那兩聲（1.8、2.3 kHz）乘幾倍；voice：代替 MOVES_VOICE_MUL；duck：代替 LISTEN_DUCK_DB（鼓退、衛兵加同樣 dB）；
    // 1～3 檔屏息時只把左右角度拉開、不改距離（現行會把旁邊的衛兵推遠，加的音量幾乎被吃掉）【1、3 檔只留著對照】
    GUARD_HEAR_LEVELS: [null, { bright: 2.5, voice: 2.6, duck: 9 }, { bright: 4, voice: 3.6, duck: 12 }, { bright: 6, voice: 5, duck: 13 }],
    CHECK_BASS_R: 12,                // 查看中的衛兵在這個距離內，慢低音隨距離加重（只是氣氛，不對拍）
    CHECK_BASS_MAX: 1,               // 貼近時低音音量（平時 BASS_BASE）
    PANT_GAP: 0.42,                  // 跑完喘氣（pant_start）：每口間隔
    PANT_GAIN: 0.09,                 // 喘氣第一口的音量，之後越來越輕
    SHOUT_GAIN: 0.295,               // hunt_call 喊一聲（11/12 實錄：0.8 時比鼓 +14.7 dB 撞限制；0.074 時比鼓 −18 dB；再加 12 dB，目標約比鼓 −6 dB）
    SEARCH_START_MUL: 0.376,         // search_start 另外再乘（11/12 實錄比鼓 +2.5 dB，再降 8.5 dB）
    SEARCH_VOICE_MUL: 0.126,         // 搜索開始、搜完的聲音再乘幾倍（11/12 實錄搜索比鼓 +12 dB，躲的時候鼓退了 14 dB；調回約比鼓 −6 dB）
    CHECK_STEP_MUL: 2,               // 查看中的衛兵腳步再乘幾倍（11/12 錄音：走近 4～7 公尺時比鼓 −31 dB，聽不清楚；連距離補償約 +12 dB。3 倍時離線 5 公尺已比鼓大聲，先取 2）
    CHECK_STEP_DIST_REF: 2.5, CHECK_STEP_DIST_MAX: 3,   // 查看中：離你超過 2.5 公尺時腳步再按距離補回來（最多 3 倍），遠一點也聽得到他在走過來
    CHECK_VOICE_MUL: 2.8,            // 查看的疑問聲、走到時的吸氣再乘幾倍（錄音 −19、−22 dB）
    CHECK_OVER_MUL: 5,               // 沒找到時的呼氣再乘幾倍（錄音 −31 dB）
    // 追殺時的聲音：逃時快到極限，躲時靜下來（docs/design/2026-11-11-companion-mechanics.md 第 18 節；MOVES_MODE）
    HUNT_ORDER_GAP: 0.3,       // 18.3：喊聲之後幾秒才是其他衛兵的反應聲、鼓開始加速
    HUNT_OTHERS_MUL: 0.5,      // 18.3：其他被叫到的衛兵的反應聲比平常小幾倍（−6 dB）
    // 被追時無限加速（使用者 12/16 定案＝試聽頁第 1 版組合：6 層、不打最響一擊、催促一路往上）：'six'＝逃的時候鼓不再衝到最快後停住，
    // 照常一直循環（聽起來無限加速），鼓聲改成 HUNT_INF_LINES 條，被追時（逃、躲都算）不打最響一擊，上面疊 DRIVE 的快層當催促音，從被發現起 HUNT_URGE_RISE 秒一路往上；
    // 'old'＝12/15 以前（脈衝衝頂停住，下面 HUNT_ACCEL 那套）。換層時機照舊（被發現、躲、被找到、甩掉同一刻），只換聲音。
    HUNT_INF_MODE: 'six',
    HUNT_INF_LINES: 6,         // 被追時鼓聲幾條（規則追殺 5 層 + 下面第 0 層的隔拍；巡邏時照舊規則層 + 2）
    HUNT_URGE_FROM: 0,         // 催促從多少開始（試聽頁第 1 版從 0；被發現那一刻的 DRIVE 比這個高就從那裡開始，不往下掉）
    HUNT_URGE_RISE: 30,        // 幾秒升到 1（試聽頁第 1 版：30 秒內一路升到頂；一直被追就停在最急）
    HUNT_URGE_STEP: 0.05,      // 催促取整（DRIVE 音量快取；0.05 一階聽不出跳）
    HUNT_ACCEL: 2,             // 逃：從喊聲起幾秒內鼓聲加速到最快（相位推到一圈的最尾端後停住）
    HUNT_VERB: 0.25,           // 逃：最響一擊的餘韻縮到幾秒
    HUNT_VERB_GAIN: 0.25,      // 逃：殘響輸出乘幾倍（−12 dB，長迴盪拿掉）
    HUNT_GLIDE_LO: 800, HUNT_GLIDE_HI: 1600, HUNT_GLIDE_GAIN: 0,   // 逃：往上滑的長音（2 秒到頂後停住）。1/1 使用者說一直響、煩躁，預設拿掉；以前是 0.025（?beep=1）
    HIDE_DUCK_TIME: 0.5,       // 躲：鼓聲幾秒內悶下去
    HIDE_DUCK_DB: -14,         // 躲：悶下去的鼓整體退幾 dB（低通同木馬腹中 BELLY_LOWPASS_HZ；設計起點 10，11/12 量 3 公尺外追兵腳步比鼓低 10 dB，加到 14 並把追兵拉高）
    HIDE_GUARD_MUL: 0.35,      // 躲：搜索中的追兵聲音再乘幾倍（11/12 實錄 3.5 倍時 3 公尺腳步峰值 +10 dBFS，撞輸出限制把鼓一起壓下去；調小 20 dB，仍要比鼓高 ≥ 3 dB）
    HIDE_KEEP_DB: 12,          // 躲：規則認定踩得上的拍比其他鼓多留幾 dB（實錄 6 dB 時反而低 0.8 dB、每秒約 25 個起音）
    HIDE_OTHER_MIN: 0.03,      // 躲：其他拍壓下去後低於這個音量就不排（減少起音，讓踩得上的拍真的突出）
    FOUND_OPEN: 0.1,           // 被找到：濾波幾秒內打開
    HUNT_ALARM_ESCAPE: 0.3, HUNT_DIST_ESCAPE: 0.25,   // 逃：失控層、失真降到多少（平常追殺 0.6／0.8；18.1 的「亂」有一半來自它們）
    HUNT_ALARM_HIDE: 0, HUNT_DIST_HIDE: 0,            // 躲：失控層、失真收掉（失真在低通之後，會把濾掉的高頻再生出來）
    ESCAPED_BACK: 2,           // 甩掉：鼓聲幾秒回到平常
    SUSP_STEP_FAST: 0.35,            // 疑心（q.susp 0～1）滿時，腳步間隔縮短幾成
    SUSP_BREATH_FAST: 0.5,           // 疑心滿時，呼吸間隔縮短幾成；疑心 ≥ 0.3 就用急促的呼吸
    CROUCH_STARTLE_R: 1.2,     // 蹲走離拍時，衛兵「被聽到」的吸氣只在這個距離內（規則 CROUCH_R；規則有就用規則的）
    STEP_CRUNCH_GAIN: 0.6,     // 不合拍腳步的碎石「喀嚓」（1～4 kHz，喇叭也清楚；單獨量 1～4 kHz 峰值約 −25 dB，和一下鼓點相當或更亮）
    // 殘響掩護（11/10，核心方向甲；規則 T.COVER_MODE 為真時才用）
    COVER_HIT_GAIN: 0.9,       // 交接重合擊的厚擊（300～1200 Hz）音量
    COVER_LAYER_GAIN: 0.55,    // 重合擊裡各層第一拍的音量（不照鐘形曲線，全部同時落下）
    COVER_TAIL_GAIN: 0.35,     // 重合擊後的中頻餘韻（850／1700 Hz 帶通雜訊）：喇叭上也聽得到尾巴
    COVER_TAIL_SEC: 0.8,       // 中頻餘韻衰減到無聲的時間（秒；指數衰減，聽得到的部分約前 0.6 秒，和窗一起結束）
    COVER_VERB_DUCK: 0.3,      // 窗結束時把節奏殘響輸出壓到平時的多少（2.4 秒的長殘響否則會拖過窗 0.5 秒以上）
    COVER_VERB_DUCK_SEC: 0.4,  // 壓低維持多久（秒），之後 COVER_VERB_DUCK_RISE 秒回到平時
    COVER_VERB_DUCK_RISE: 0.35,
    COVER_VERB_SEND: 0.85,     // 掩護窗內節奏殘響送量（平時 0.28）
    COVER_VERB_OUT: 0.9,       // 掩護窗內殘響輸出（平時 0.6；11/10 裁決 7.5 從 1.1 降）
    COVER_VERB_LEAD: 0.02,     // 窗開始前多久推上去（秒）：重合擊一落下就進殘響
    COVER_VERB_RELEASE: 0.12,  // 窗結束後多久收回（秒；裁決 7.5 從 0.3 縮：聽到的餘韻要和判定的窗一起結束）
    COVER_VERB_HOLD: 0.3,      // 殘響送量只在窗的前這麼多秒推高，之後收回，讓殘響在窗結束前自己衰完（裁決 7.5）
    COVER_ALERT_BODY: 1.7,     // 警戒輕版的 700～1200 Hz 主體（三角波 900 Hz＋950 Hz 帶通雜訊）音量：突出 ≥ 8 dB 的驗收靠它
    COVER_ALERT_GAIN: 0.85,    // 警戒輕版重擊各層的音量係數（裁決 7.5 從 0.6 提高：原本只突出 3.8 dB，低於 6 dB 等於沒訊號）
    COVER_BRIGHT_DB: 4,        // 殘響掩護下，窗前節奏變亮多少（dB；取代 BRIGHT_DB、不乘 visualAid；裁決 7.3：留但可關，試聽頁可調 0）
    // 新訊號強調（裁決 7.9）：該區第一個循環，新訊號比平常響 INTRO_BOOST_DB，其他聲音不動（不做獨奏，獨奏等於又做出一段空白）
    INTRO_BOOST_DB: 4,         // 試聽頁可調到 0
    INTRO_CYCLES: 1,           // 重合擊：進區後前幾記；低音拍：整局第一次起疑後幾個循環（安撫在哪一區第一次出現都算）
    INTRO_COVER_ZONE: 2,       // 殘響掩護版教最響的一擊的那一區：關卡資料有 teach === 'blind' 就看它（11/17 起），沒有關卡資料（試聽頁）才用這個區號
    // 加速感試聽（docs/design/2026-11-11-illusion-not-heard.md 第 3.1、6.1 節）：只在聲音測試頁用 setIllusion 打開，預設＝現行
    ILL_TIMBRE_X: 0.375,       // S1 同一種鼓：所有層都用這個「速度位置」的音色（playHit 的 0.375＝純框鼓）
    ILL_CENTER: 0.62,          // S2 鐘形偏快：中心【假設，待試聽】
    ILL_SIG_FAST: 0.30,        // S2：快的那一側寬度
    ILL_SIG_SLOW: 0.16,        // S2：慢的那一側寬度
    ILL_AUDIBLE_DB: -12,       // 面板「聽得到的最快速度」：音量 ≥ 最大聲那一層 −12 dB 的最快那一層
    // 第二輪試聽 U1～U4（同文件第 7.3 節）：U1 起點是中心 0.55、寬 0.15，離線算過後改成下面的值（理由寫在 agent-notes/audio.md）
    ILL_U_LAYERS: 6,           // U1：層數 4 → 6
    ILL_U_CENTER: 0.52,        // U1：鐘形中心（12 秒循環時最大聲那條每分鐘 149～298 拍，中間值約 211）
    ILL_U_SIG: 0.21,           // U1：鐘形寬度（進場 −53 dB、結尾 −45 dB，任何時刻 −12 dB 內有 3～4 條）
    ILL_U_MIN_GAIN: 0.003,     // U 版低於這個音量的拍不排（約 −50 dB；現行 0.02 約 −34 dB，進場會有一點斷崖）
    ILL_PITCH: [1, 1.1225, 1.3348],   // U2：三個音高輪流（低、高一個全音、再高一個小三度），每條鼓從進場到退場固定
    ILL_RISE_ST: 5,            // U3：每條鼓從進場到退場再升幾個半音（5＝四度；框鼓的「啪」在 900→1200 Hz，落在 800 Hz 以上）
    // 新鼓聲進遊戲第一步「鼓聲換皮」（docs/design/2026-11-11-illusion-not-heard.md 第 13.3 節）：T.DRUMS 'new'（預設跟著 MOVES_MODE）／'old'
    // 規則的層原封不動放中間（拍點、哪些拍踩得上都照規則），下面多一條（第 0 層的隔拍）、上面多一條（規則表再往上一層）
    DN_SIG_L: 1.26,            // 鐘形寬度（以「層」為單位；U1 的 0.21 × 6）；中心對準規則各層的中心
    DN_SCALE: 0.9,             // 整體音量倍數（每個瞬間各條總和先縮放回規則的總和，再乘這個；1 時拍子變密、整段比舊版大 3.1 dB）
    DN_MIN_GAIN: 0.003,        // 低於這個音量的拍不排（約 −50 dB，進退場淡到零）
    // 催促 DRIVE（設計 2026-11-12-free-hit-schedule 第 13.2 節；期末企劃 2026-11-15-final-gdd 第 3 節進遊戲：讀 state.drive，沒有這個欄位＝0、輸出和以前逐拍相同）：
    // 在新鼓聲最快那條上面再疊兩條（兩倍、四倍快）＋最上面一條淡到零的；不是踩得上的拍的那幾條，音量往「中心往快的一邊移 2 層」的鐘形過去
    DRIVE_SHIFT: 2,            // DRIVE = 1 時鐘形中心往快的一邊移幾層（2 層＝最明顯的鼓快四倍）
    DRIVE_PEAK: 1.3,           // 疊上去那幾條的峰值＝現在最大聲那條 × 這個值（但不超過「最輕的踩得上的拍 ÷ 0.4」× 0.95，守 0.4 倍檢查）【假設】
    DRIVE_MIN_GAIN: 0.03,      // 疊上去的快層低於這個音量就不排（約 −30 dB，壓在密鼓底下聽不到）。11/15 遊戲實測：0.01 時 drive 1 每秒 133 拍、audio.update 平均 1.9／最差 19 毫秒；0.03 → 96 拍、1.4／11.6 毫秒
    DRIVE_LOW_X: 0.12,         // 踩得上的拍在 DRIVE = 1 時的音色（playHit 的速度位置；0＝低鼓、0.375＝框鼓）：較低較厚
    DRIVE_HIGH_X: 0.55,        // 其他鼓在 DRIVE = 1 時的音色：框鼓偏手拍，較亮較急
    // 衛兵越近鼓越急（設計 2026-11-28-speed-and-gears 做法丙，先做試驗場 radar-lab.html）：離最近的衛兵越近，DRIVE 往 1 推。
    // 只動聲音層（多疊快的鼓），不動拍點與時鐘；沒傳距離＝關，輸出和以前逐拍相同。都是【假設】
    RADAR_NEAR: 1.5,           // 這個距離以內急度＝1（公尺；同背刺距離）
    RADAR_FAR: 10,             // 這個距離以外急度＝0（公尺）
    RADAR_CURVE: 1.5,          // 大於 1：越近變得越快
    RADAR_MAX: 1,              // 急度 1 時 DRIVE 推到「底線 +（1 − 底線）× 這個值」
    RADAR_ATK: 0.3,            // 變急的反應時間（秒）
    RADAR_REL: 1.5,            // 退回的反應時間（秒）：脫險後慢慢退
    RADAR_STEP: 0.05,          // 急度取整的格子（鼓的音量表照 DRIVE 快取，每幀都變會一直重算）
    // 第二步「三對二的強拍」11/14 退回（設計 2026-11-12-free-hit-schedule 第 13 節）：新鼓聲不再加強拍、主鼓不再 ×0.6；每圈拍數照舊讀 state.T.RISSET_M
    DN_ROLL_CAP: 0.4,          // 每圈末（ILL_ROLL_FROM 起）最快那條漸強的終點：min(最大聲那條, 總和 × 0.4)
    DN_ROLL_MUL: 0.5,          // 漸強終點再乘這個值（V3 的做法：漸強的最後幾拍是那一擊前一秒內最響的）
    DN_PRE: 1, DN_PRE_DB: -9,  // 那一擊之前 DN_PRE 秒，全部鼓一起退 DN_PRE_DB（一起退，各拍的相對大小不變，踩得上的拍照樣聽得到）
    DN_CLEAR_AFTER: 0.15,      // 那一擊之後幾秒其他鼓讓開（在掩護窗裡，規則不算這些拍）
    DN_TAIL_MUL: 3,            // 新鼓聲平常狀態：最響一擊的中頻餘韻乘幾倍（六條鼓較密、整體大 2.5 dB，餘韻被蓋掉；11/12 實錄餘韻 0.2 秒、窗內只比前後高 4.3 dB，舊鼓聲 0.6 秒、10 dB）
    // 第三輪試聽 V1～V3（同文件第 10.1 節）：最響的一擊從循環起點解開，落在對齊點上（聽得到的最慢那條鼓的一拍＝所有聽得到的鼓同時落下）
    V_GAP_MIN: 6, V_GAP_MAX: 14,   // 兩次之間的目標間隔（秒，循環 12 秒時；其他循環長度等比例），落到目標之後的第一個對齊點
                               // （規格寫「隔 4～7 個對齊點」，但對齊點實際每 0.4～0.8 秒一個，4～7 個只有 1.6～5.6 秒、比預告還短；照規格要的 6～14 秒做）
    V_ROLL_LEAD: 2.5,          // 越打越密的預告：那一擊之前幾秒起，最快那條漸強
    V_ROLL_CAP: 0.4,           // 漸強的終點：最大聲那條的音量，但不超過各條總和的 0.4（守「總音量不超過 U1 最大 +3 dB」）
    V_FAKE_P: 1 / 3,           // V2：每一次預告是假的機會（不連續兩次假的）
    V_FAKE_BACK: 0.3,          // V2：假的在最後幾秒退回去（之前和真的完全一樣）
    V_SEED: 20261180,          // 時間表的固定亂數種子（同一個網址每次聽到的順序一樣）：前 8 次間隔 8.3／6.9／7.7／13.2／10.7／10.9／12.7／12.8 秒（循環 12 秒），V2 第 2、5、8 次是假的
    V3_HIT_MUL: 1,             // V3：那一擊本身加大幾倍（試過 1.2、1.5：那一擊已經頂到輸出削峰，加大只讓它自己的迴盪變大，突出量反而少 1～2 dB）
    V3_CLEAR: 0.15,            // V3：那一擊之前幾秒其他鼓讓開（不排拍）
    V3_AROUND_DB: -9,          // V3：那一擊前後一秒內其他鼓退幾 dB（漸強的那條另外算）
    V3_ROLL_MUL: 0.5,          // V3：漸強的終點再乘這個值（漸強的最後幾拍是那一擊前一秒內最響的聲音）
    V4_SCALE: 0.6,             // V4：主鼓與強拍整體乘這個值（強拍疊上去後峰值撞到輸出削峰，最響的一擊就不突出了）
    // 同文件第 11.3 節：V4 三對二、層數 8
    V4_M: 6,                   // V4：最慢那條每圈 6 拍（六拍一組；其他版維持 7）
    V4_ACC_A: 0.6,             // V4：每兩拍一下（一組三下）那條強拍＝所屬那條鼓的音量 ×0.6，較低的鼓
    V4_ACC_B: 0.5,             // V4：每三拍一下（一組兩下）那條強拍＝所屬那條鼓的音量 ×0.5，拍手聲
    V4_ACC_A_X: 0.2, V4_ACC_A_PM: 1.5,   // 強拍 A 的音色：低鼓七成＋框鼓三成，音高 ×1.5（低鼓 96 Hz 太低、喇叭聽不到）
    V4_ACC_B_X: 0.625,         // 強拍 B 的音色：純拍手（1.2 kHz）
    ILL_U8_CENTER: 0.5, ILL_U8_SIG: 0.225,   // 8 層：兩端 −43 dB、同時聽得到 4～5 條
    ILL_U8_M_DIV: 2,           // 8 層時每圈拍數除以 2（7→4、V4 6→3），最大聲那條的速度和 6 層差不多，只比層數
    // 第三步試聽 G2、G3（docs/design/2026-11-12-free-hit-schedule.md 第 2、3 節；只有試聽頁會開 setIllusion({ free: true })，遊戲不走這條）：
    // 新鼓聲的最響一擊不在每圈起點，改照自己的時間表，釘在規則「踩得上的拍裡最慢那條」的一拍（對齊點）上，用圈當單位
    F_GAP_MIN: 0.6, F_GAP_MAX: 1.4,   // 上一擊之後抽一個目標（圈），取目標之後的第一個對齊點（使用者 11/14 選「平均和現在一樣」，同文件 10.1）
    F_FIRST: 0.5,              // 第一擊：開始後 0.5 圈之後的第一個對齊點（同文件 3.2 HIT_FIRST）
    F_ROLL_LEAD: 1.5,          // 越打越密：那一擊之前 1.5 秒起（不超過和上一擊間隔的一半；同文件 11.2 把 HIT_ROLL_LEAD 從 2.5 改 1.5，遊戲一圈實際 5～6.5 秒）
    // 序與終的字卡（期末企劃第 2 節；畫面設 game.story = 'intro'／'outro' 時才有，null 或沒有這個欄位時輸出不變）
    STORY_LP: 450,             // 序：整體聲音隔著木板（木馬腹中聽外面）只留這以下【假設】
    STORY_DB: -12,             // 序：整體再退幾 dB
    STORY_OPEN: 1.5,           // 序翻完進腹中：幾秒內打開回原樣（企劃要 1～2 秒）
    STORY_CROWD: 0.16,         // 序：木板外全城慶祝的遠聲（隔著同一層低通）
    STORY_END_FADE: 0.25,      // 終：最後一擊之後幾秒內全部靜下來
    STORY_WIND_IN: 3,          // 終：靜下來之後，城外的風聲幾秒淡入
    STORY_WIND_GAIN: 0.12,
    // 總輸出柔性限制器（12/07 使用者選加）：膝點以內線性，以上用 tanh 壓到天花板；輸入超過 ±1 時 WaveShaper 會夾在曲線兩端，所以輸出絕不超過天花板
    OUT_KNEE: 0.6,             // 線性區（振幅）：和舊曲線同一點，平常的聲音不受影響
    OUT_CEIL_DB: -1,           // 天花板（dBFS）：舊曲線是 0 dBFS（最響一擊量到約 −0.6 dB）【假設，要真耳朵聽最響那幾下有沒有被壓得太悶】
    // 終章三層退聲（期末企劃第 6 節第 3 項）：城門那一擊之後依序退掉快鼓、低鼓、衛兵與環境聲，最後只留風聲。
    // 每層 [幾秒後開始退, 退多久]；三層都設 [0, STORY_END_FADE] 就等於舊的一次全靜
    END_FAST: [0, 0.4],        // 快鼓（Risset 各層＋失控層，rhythmOut）【假設】
    END_BASS: [0.9, 0.8],      // 低鼓（慢低音 bassBus）【假設】
    END_REST: [1.9, 1.1],      // 衛兵、提示音、音樂與其他環境聲（整個 master）；到 3.0 秒全靜【假設】
    END_WIND_AT: 1.9,          // 風聲幾秒後開始淡入（淡入長度 STORY_WIND_IN）【假設】
    // 序：黑底一次一句、每句一段聲音（開場與教學分析 2026-11-27 第 3 節做法甲；只有畫面呼叫 storyCue 才響，不帶序時輸出不變）
    STORY_CUE_GAIN: 0.9,       // 四段聲音的整體音量（走自己的匯流排，直接到輸出，不受序字卡的「隔著木板」低通影響）【假設】
    STORY_FEAST_LP: 520,       // 祭典的鼓隔著木板：只留這以下
    // 被抓那一刻（使用者 11/28「死亡的時候聲音太大」）：遊戲各層在 FAIL_FAST 秒內退到 FAIL_FAST_DB，再慢慢沉到 FAIL_DB；
    // 被抓的重擊與警鐘走自己的匯流排（FAIL_CUE_GAIN → 限制器 → 輸出），不疊在還在響的追殺鼓上。都是【假設】，要真耳朵聽過再定
    FAIL_FAST: 0.06,           // 進失敗後遊戲各層第一段退音的時間（秒；已排進 LOOKAHEAD 的鼓收不回來，只能靠這段壓下去）
    FAIL_FAST_DB: -18,         // 第一段退到多少（dB）
    FAIL_DB: -36,              // 之後慢慢沉到多少（dB）
    FAIL_TC: 0.5,              // 第二段的時間常數（秒）
    FAIL_BACK: 0.3,            // 離開失敗（按 R 重來）後回到原音量的時間（秒）
    FAIL_CUE_GAIN: 0.32,       // 被抓那一聲的音量（原本約 1；0.32 ≈ −10 dB）
    FAIL_LIMIT_DB: -12,        // 被抓那一聲的限制器門檻（dBFS）
    // 背刺定格（docs/design/2026-12-01-backstab.md 做法乙）：放倒成功時鼓聲悶一下再回來；只動濾波與增益，不停鼓、不動時鐘。都是【假設】
    KILL_LP: 450,              // 悶的時候只留這以下（Hz）
    KILL_DB: -8,               // 悶的時候再壓低多少（dB）
    KILL_IN: 0.03,             // 多快悶下去（秒）
    KILL_OUT_FRAC: 0.45,       // dur 的最後這個比例用來回來（0.6 秒時約 0.27 秒、0.3 秒時約 0.14 秒）
    KILL_DUR_MIN: 0.15, KILL_DUR_MAX: 2,
    TAKEDOWN_GAIN: 0.2,        // 放倒的倒地聲＋低頻悶擊整體音量（原本峰值 −1.8 dB；總控要求不超過被抓的 −9.6 dB）
    TAKEDOWN_LIMIT_DB: -16,    // 放倒那一聲的限制器門檻（dBFS）
    F_SEED: 20261112,          // 時間表的固定亂數種子（同一個網址每次聽到的順序一樣）
    // 弓弦（docs/design/2026-11-14-style-and-input-ideas.md 第 1.1、1.3 節；最小原型，只有呼叫 bowDraw／bowRelease／bowPluck 才響，預設版不呼叫）
    BOW_FULL: 1.2,             // 拉滿要幾秒；張力 = 1 − (1 − 經過 ÷ BOW_FULL)²（一開始升得快、快滿時變慢，像弦越來越緊）【假設】
    BOW_F0: 196, BOW_F1: 784,  // 拉弓的上升音：張力 0 → 1 從 G3 升到 G5（兩個八度，依張力等比例）【改編】
    BOW_DRAW_GAIN: 0.07,       // 上升音的音量（很近、很小，只有自己聽得到的那種）
    BOW_CREAK_AFTER: 0.5,      // 拉滿之後再撐幾秒，弓身開始吱嘎（會被聽到的聲音，1.1 節）
    BOW_CREAK_GAIN: 0.18,      // 吱嘎每一下的音量（撐越久越大，最多 ×2）
    BOW_TWANG_GAIN: 0.32,      // 放箭的弦聲（張力越大越響、越高）
    BOW_PLUCK_HZ: 392,         // 空彈弓弦的音高（G4，清楚的一個音，1.3 節）
    BOW_PLUCK_GAIN: 0.3,
    BOW_CHIRP: [2400, 3600, 0.07],   // 弦聲尾端一聲很短的上滑「啾」：弦聲如燕鳴【原典第 21 卷】
    // 敲暗號（畫面角色 ?lab=horse 試驗場；agent-notes/view.md 11/14）：只有呼叫 knock／horseReply 才響，預設版不呼叫
    KNOCK_GAIN: 0.32,          // 指節敲木頭：短、乾（玩家自己的手，走音效匯流排）【假設】
    KNOCK_REPLY_GAIN: 0.9,     // 木馬裡同伴回應的悶響：從木馬的位置傳來（方向照木馬，距離衰減照下一行）【假設；0.45 時 3 公尺處比同時段的鼓低 4 dB，加倍】
    KNOCK_REPLY_R: 20,         // 離木馬幾公尺以外聽不到回應（和試驗場「20 公尺外同伴聽不到」同一個數）
    KNOCK_REPLY_LP: 1000,      // 回應隔著木板：只留這以下（沒有「噓」的氣音）。520 時幾乎都是低頻，HRTF 分不出左右（左右只差 0.8 dB），放到 1000 並加 800 Hz 木板聲
    KNOCK_REPLY_GAP: 0.2,      // 回應敲幾下時，每下間隔（秒）
    // 開場跟拍校準（2026-11-24；競品審查 3.1「裝置延遲沒校準」）：calibClicks(n) 先幾下預備、再 n 下跟拍鼓點，走音效匯流排（不經盲區 gate）。
    //   拍距從規則讀（RissetCalib.BPM → 規則 T.CALIB_BPM → 規則 T.BASS_PERIOD ÷ CALIB_SUBDIV），這裡的 BASS_PERIOD 只是規則沒載入時的備援
    CALIB_COUNT_IN: 2,         // 預備拍數（同一種鼓、小聲一點）；1/1 使用者：等太久，4 改 2。預備時就跟著敲也算
    CALIB_SUBDIV: 4,           // 規則沒給 BPM 時：一個低音週期分幾下（2.4 ÷ 4 = 0.6 秒＝100 BPM，和低音同一網格）
    CALIB_LEAD: 0.3,           // 呼叫後多久響第一下預備（秒）：留給排程，第一下不會被吃掉
    CALIB_X: 0.375,            // 跟拍鼓點的音色＝playHit 的速度位置：0.375 剛好是純框鼓（205 Hz＋900 Hz「啪」，筆電喇叭聽得到）
    CALIB_GAIN: 0.5,           // 跟拍鼓點音量；1/1 使用者要「大聲一點、明顯一點」，0.1 改 0.5（只有校準這段，遊戲裡的鼓沒動）
    CALIB_WOOD: 0.8,           // 跟拍鼓點疊一聲指節敲木板（knock 的木頭聲，倍數）：畫面寫的就是「同伴用指節輕敲木板」，起頭也比較清楚
    CALIB_COUNT_X: 0.375,      // 預備拍音色：和跟拍同一種框鼓。1/1 以前是青銅指鈸（0.875），使用者聽成「叮叮」的雜音
    CALIB_COUNT_GAIN: 0.25,    // 預備拍音量：跟拍的一半，聽得出是「預備」
    CHAOS_MODE: 0,             // 失控層（起疑、被追時疊上去、不照鼓點的亂拍，手拍到指鈸、加重失真）：0 整層拿掉；1 以前的；2 改成小聲的低鼓、一半的密度（?chaos=）。1/1 使用者：就是他說的叮叮聲，太密、幾乎聽不到其他聲音
    ILL_ROLL_FROM: 0.75,       // U4：最快那條從循環這個位置起不淡出，漸強到和最大聲那條一樣大，最響的一擊落下時拿掉
    // 木馬（規則 T.HORSE_MODE 開時才用；docs/design/2026-11-11-trojan-horse-directions.md 方向 A、C2）
    BELLY_LOWPASS_HZ: 1200,    // 腹中隔著木板聽鼓：節奏線只留這以下（框鼓、木框敲擊都還在，筆電喇叭聽得到）【假設】
    BELLY_OPEN_SEC: 0.6,       // 暗門打開時低通掃開的時間（秒），和畫面掀開同步
    // 第二批「只剩低鼓」（開場與教學分析 2026-11-27 第 5 節）：腹中導覽第 1、2 步（聽、跟著同伴敲）低通再壓低，只剩低鼓；
    // 第 3 步（踩著走）放回 BELLY_LOWPASS_HZ，暗門打開照舊湧進來。畫面呼叫 api.setIntroStep(n) 才有，沒呼叫時輸出不變
    BELLY_DEEP_HZ: 300,        // 只剩低鼓時的截止頻率：低鼓（96→48 Hz、152 Hz）留著，框鼓的「啪」與手拍、金屬都擋掉【假設，要真耳朵聽；筆電喇叭 150 Hz 以下幾乎出不來】
    BELLY_DEEP_IN: 0.15,       // 進「只剩低鼓」：截止頻率幾秒內壓下去
    BELLY_DEEP_RELAX: 1.2,     // 第 3 步開始：從只剩低鼓放回 BELLY_LOWPASS_HZ 的時間（秒）【假設】
    BELLY_STEP_VEL: 0.12,      // 腹中起步踩準時里拉琴音的音量
    BELLY_STEP_NOTES: [62, 64, 67, 69],   // 第 1～4 格的里拉琴音（往上，最後落在主題第二個音 A4）
    HORSE_BOOM_R: 25,          // 木馬共鳴：離木馬中心這麼多公尺外聽不到【假設】
    HORSE_BOOM_GAIN: 0.5,      // 木馬共鳴：貼著木馬時的音量【假設】
    HORSE_BOOM_DELAY: 0.07,    // 共鳴比那一擊晚多久（秒）
    HORSE_BOOM_RISE: 0.08, HORSE_BOOM_HOLD: 0.35, HORSE_BOOM_END: 0.6,   // 共鳴的平包絡（秒，從共鳴開始算）
    // C3 結尾（horse_signal）：同伴從暗門落地的時間和畫面的 CIN_FALL、CIN_GAP 同值（index.html），落地聲才對得上
    HORSE_LAND_FALL: 0.4,      // 收到 horse_signal 後第一人落地（秒）
    HORSE_LAND_GAP: 0.45,      // 每人間隔（秒）
    HORSE_LAND_N: 4,           // 落地人數
    HORSE_SIGNAL_THEME_AT: 0.9,// 那一擊後多久接主題動機（里拉琴前四音，和腹中 belly_ready 同一句）
    HORSE_SIGNAL_FADE: 0.3,    // 演出被跳過時收掉的時間（秒）
    HORSE_SIGNAL_REF_M: 3,     // C3 結尾那一次共鳴當作站在木馬旁幾公尺（音量 0.387，比錄音驗過的 2.5 m 再低 0.4 dB）
    HORSE_SIGNAL_DOWN_GAIN: 0.5, // 衛兵在那一擊同時倒下的悶響（只在 250 Hz 以下，疊在重擊裡）：離線 0.9 時那一擊前後 0.5 秒 250 Hz 以下也只多 0.2 dB，等於被蓋住，照裁決「不另外突出」
    HORSE_BOOM_MIX: 0.63,      // 木馬共鳴內部混音倍數。11/11 遊戲內實測：7 倍時貼近共鳴峰值比重合擊高 14.4 dB（離線只估到 6.8，離線會低估約 8 dB，以遊戲錄音為準）；改成以 --horse-test 錄音校正
    // 喇叭可聽度（11/08）
    PRE_BLIND_GAIN: 0.4,       // 盲區預告：木魚兩聲的音量（COVER_MODE 下再乘規則的 visualAid）
    BRIGHT_HZ: 1800,           // 盲區前節奏匯流排高架濾波的轉折頻率（Hz）：主要碰到手拍、金屬（k = 2、3）
    BRIGHT_DB: 4,              // 盲區前最後 BRIGHT_LEAD 秒亮多少（dB）
    BRIGHT_LEAD: 0.3,          // 盲區前多久開始變亮（秒）
    BASS_MID_GAIN: 0.85,       // 低音拍的中頻敲擊成分（200～600 Hz）
    ALERT_DUCK_GAIN: 0.5,      // 警戒開始時節奏層壓到多少（−6 dB），讓低音先單獨出來
    ALERT_DUCK_BEATS: 1.5,     // 壓到低音第一拍之後幾拍才回來
    // 衛兵 3D
    MAX_GUARD_VOICES: 6,       // 同時有聲音的衛兵上限（HRTF 很吃 CPU）
    GUARD_FAR: 30,             // 超過這個距離（公尺）不出聲；最後 8 公尺淡出
    GUARD_BLIND_FLOOR: 0.08,   // 盲區時衛兵聲音壓到多少（約 −22 dB：盲區要聽起來是空檔，貼身的衛兵仍隱約可辨）
    EAR_Y: 1.6,                // 聽者耳朵高度（公尺）
    // 暗示聲（設計文件 2026-11-07-hint-guidance.md 第 2 節）：全部走 hintBus → 盲區 gate
    HINT_BLIND_FLOOR: 0.005,   // 盲區時暗示聲壓到多少（約 −46 dB）：盲區要是乾淨的空檔
    HINT_GAIN: 1,              // 暗示聲總音量
    WHISPER_GAIN: 0.9,         // 同伴的氣聲低語（窄帶通後能量小，所以峰值設高）
    GROWL_GAIN: 0.3,           // 衛兵起疑的低吼
    GRAVEL_GAIN: 0.12,         // 不合拍腳步後的碎石滾動
    WIND_GAIN: 0.05,           // 路線的風（從城門／巷尾／暗門方向）
    HORN_GAIN: 0.05,           // 遠方希臘大軍的號角（從城門方向）
    HORN_EVERY: 22,            // 號角大約每幾秒一次（只在盲區剛結束時吹，吹完不碰到下一段盲區）
    MURMUR_GAIN: 0.06,         // 城門外大軍的低語（越推門閂越近）
    KILL_BREATH_MUL: 1.8,      // 盲區前，背對你、可暗殺的衛兵呼吸聲放大幾倍
    GUARD_P_GAIN: 0.5          // 衛兵聲音隨相位變清楚：×(0.75 + 0.5·p)
  };

  // ---------- 主題動機（原創，D 多利安）----------
  // 其他章當作創傷閃回時直接讀這份資料：midi 音高、units 時值（1 unit ≈ 0.22 秒，里拉琴；號角 0.32 秒）。
  // 輪廓：D 往上跳五度到 A，碰一下多利安特有的 B（大六度），再沿 F、E 走回 D。前 4 音（D A B A）是「可以走了」的短句。
  var THEME = {
    name: '回家的動機', mode: 'D 多利安', tonic: 62,
    notes: [
      { midi: 62, name: 'D4', units: 2 },
      { midi: 69, name: 'A4', units: 1 },
      { midi: 71, name: 'B4', units: 1 },
      { midi: 69, name: 'A4', units: 2 },
      { midi: 65, name: 'F4', units: 1 },
      { midi: 64, name: 'E4', units: 1 },
      { midi: 62, name: 'D4', units: 4 }
    ]
  };
  // 三擊落閂：第 index 擊（0 起）奏 8 步裡的哪幾步 [from, to)。of 和 LATCH_HIT_SPLIT 長度相同就照分句，否則平均分。純函式，測試直接呼叫。
  function latchHitSteps(index, of, split) {
    split = split || C.LATCH_HIT_SPLIT;
    of = (isFinite(of) && of >= 1) ? Math.round(of) : split.length;
    var i = Math.max(0, Math.min(of - 1, Math.round(+index || 0))), from, to;
    var sum = 0; split.forEach(function (n) { sum += n; });
    if (of === split.length && sum === 8) { from = 0; for (var k = 0; k < i; k++) from += split[k]; to = from + split[i]; }
    else { from = Math.round(i * 8 / of); to = Math.round((i + 1) * 8 / of); }
    return { from: from, to: to, last: i === of - 1 };
  }
  function midiHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  // 木馬共鳴音量（C2）：離木馬 d 公尺；R 外為 0，之內 (1 - d/R)^2 衰減（越近越厚，單調遞減）。純函式，測試直接呼叫。
  function horseBoomGain(d, R, G) {
    R = R == null ? C.HORSE_BOOM_R : +R; G = G == null ? C.HORSE_BOOM_GAIN : +G;
    if (typeof d !== 'number' || !(d >= 0) || !(R > 0) || d >= R) return 0;   // null >= 0 在 JS 是真，要先擋型別
    var u = 1 - d / R; return G * u * u;
  }

  // 弓弦（1.1 節）：按住 dt 秒時的張力 0～1，與那一刻上升音的頻率。純函式，測試直接呼叫。
  function bowTension(dt, full) {
    full = full == null ? C.BOW_FULL : +full;
    if (!(dt > 0) || !(full > 0)) return 0;
    var x = Math.min(1, dt / full); return 1 - (1 - x) * (1 - x);
  }
  function bowPitch(tension) { var u = Math.max(0, Math.min(1, +tension || 0)); return C.BOW_F0 * Math.pow(C.BOW_F1 / C.BOW_F0, u); }

  // 敲暗號：同伴回應的音量，離木馬 d 公尺；R 外為 0，之內線性衰減。距離不知道（null、壞值）就當貼著。純函式，測試直接呼叫。
  function knockReplyGain(d, R, G) {
    R = R == null ? C.KNOCK_REPLY_R : +R; G = G == null ? C.KNOCK_REPLY_GAIN : +G;
    if (typeof d !== 'number' || !isFinite(d) || d < 0) return d === Infinity ? 0 : G;
    if (!(R > 0) || d >= R) return 0;
    return G * (1 - d / R);
  }

  // 各 cue 名稱與別名（規則層的 sfx 名稱不確定時都接得住）
  var CUE_ALIAS = {
    breath: 'breathIn', breathin: 'breathIn', hold: 'breathIn', inhale: 'breathIn',
    breathend: 'breathOut', breathout: 'breathOut', release: 'breathOut', exhale: 'breathOut',
    gasp: 'gasp', pant: 'gasp',
    horsereturn: 'trapdoor',   // 12/20 教學 A：下馬後爬回木馬重走教學，借暗門的木頭吱呀聲
    step: 'step', footstep: 'step', move: 'step',
    latch: 'latch', bolt: 'latch', door: 'latch', push: 'latch', latchhit: 'latchHit',
    down: 'down', thud: 'down', fall: 'down', takedown: 'takedown', kill: 'down',
    bell: 'bell', alarm: 'bell', hunt: 'bell', hunted: 'bell',
    alert: 'alert', suspicious: 'alert',
    alerted: 'alerted', alertover: 'alertOver',
    caught: 'caught', fail: 'caught',
    takedownfail: 'takedownFail',
    calmok: 'calmOk', calmbad: 'calmBad', calmdone: 'calmDone',
    stepmasked: 'stepMasked', steploud: 'stepLoud', latchstep: 'latchStep',
    huntstep: 'huntStep', huntslip: 'huntSlip',
    checkpoint: 'checkpoint', dash: 'dash', escape: 'escape', trapdoor: 'trapdoor',
    gravel: 'gravel', companiongasp: 'companionGasp', whispernow: 'whisperNow', growl: 'growl', latchclick: 'latchClick',
    blind: 'blind', gap: 'blind',
    preblind: 'preBlind', blindsoon: 'preBlind', preblindcue: 'preBlind',
    bellyhush: 'bellyHush', bellyready: 'bellyReady', trapdooropen: 'trapdoorOpen', horsesignal: 'horseSignal',
    runstart: 'runStart', runstep: 'runStep', runstop: 'runStop', crouchon: 'crouchOn', crouchoff: 'crouchOff',
    checkstart: 'checkStart', checkarrive: 'checkArrive', checkover: 'checkOver', huntcall: 'huntCall',
    searchstart: 'searchStart', searchdone: 'searchDone', huntheard: 'huntHeard', pantstart: 'pantStart', pantend: 'pantEnd', checkretarget: 'checkRetarget',
    win: 'win', victory: 'win', gate: 'win', open: 'win', gateopen: 'win'
  };
  // risset.js 的 game.out sfx 名稱：alert alerted alert_over breath_in breath_out calm_ok calm_bad calm_done caught checkpoint
  //   dash escape gasp gate_open hunt hunt_step hunt_slip latch takedown takedown_fail trapdoor（底線、大小寫都忽略）

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function frac(v) { return v - Math.floor(v); }
  function bell(x, sigma) { var d = (x - 0.5) / (sigma || C.BELL_SIGMA); return Math.exp(-d * d); }
  function log2(v) { return Math.log(v) / Math.LN2; }

  // 新鼓聲（第 13.3 節）各條音量：規則 nL 層放中間、上下各多一條（共 nL + 2 條），同一個鐘形（寬 DN_SIG_L 層）、中心對準規則的中心；
  // 每個瞬間把總和縮放回規則各層音量的總和（ruleGain(k, p) 是規則第 k 層的音量）。聲音第 j 條＝規則第 j − 1 層。純函式，測試直接用
  function newDrumGains(p, nL, ruleGain, nLines) {   // nLines：總條數（預設 nL + 2；被追時無限加速用 HUNT_INF_LINES）
    var nS = nLines > 0 ? nLines | 0 : nL + 2, sc = 0, sa = 0, g = [], j, sx = C.DN_SIG_L / nS;
    for (j = 0; j < nL; j++) sc += ruleGain(j, p);
    for (j = 0; j < nS; j++) { var d = ((j + p) / nS - (nL + 2) / 2 / nS) / sx; g.push(Math.exp(-d * d)); sa += g[j]; }   // 中心一律對準規則各層的中心（nS = nL + 2 時＝0.5，和以前相同）
    for (j = 0; j < nS; j++) g[j] = sa > 0 ? g[j] * sc / sa * C.DN_SCALE : 0;
    return g;
  }
  // 催促 DRIVE（13.2）：新鼓聲 nL + 5 條的音量。第 j 條＝規則第 j − 1 層（j = nL + 2、nL + 3 是再快兩倍、四倍的層，j = nL + 4 是淡到零的那條）。
  // 規則認定踩得上的拍（規則音量 ≥ maskGain）原封不動用 newDrumGains 的值；其他條從原本的音量往「中心移 DRIVE_SHIFT·drive 層」的鐘形過去。
  // 踩得上與否用規則音量在門檻附近（0.6～1 倍門檻）平滑過渡，免得跨門檻時音量跳一下。回傳 { g, w }（w＝每條「當作踩得上的拍」的權重）
  // 衛兵越近鼓越急（做法丙）：距離（公尺）→ 急度 0～1；急度把 DRIVE 往 1 推
  function radarUrge(dist) {
    var n = C.RADAR_NEAR, f = C.RADAR_FAR, d = +dist;
    if (!isFinite(d)) return 0;
    var x = f > n ? (f - d) / (f - n) : (d <= n ? 1 : 0);
    x = Math.max(0, Math.min(1, x));
    return Math.pow(x, C.RADAR_CURVE > 0 ? C.RADAR_CURVE : 1);
  }
  function radarQ(u) { var s0 = C.RADAR_STEP > 0 ? C.RADAR_STEP : 0; return s0 ? Math.round(u / s0) * s0 : u; }
  function radarDrive(base, u) {
    var b = Math.max(0, Math.min(1, +base || 0)), q = Math.max(0, Math.min(1, radarQ(+u || 0)));
    return Math.min(1, b + (1 - b) * Math.max(0, Math.min(1, C.RADAR_MAX)) * q);
  }
  function driveDrumGains(p, nL, ruleGain, drive, maskGain, nLines) {   // nLines 同 newDrumGains；回傳 nLines + 3 條
    var d = Math.max(0, Math.min(1, +drive || 0)), mg = maskGain == null ? 0.3 : +maskGain, nS = nLines > 0 ? nLines | 0 : nL + 2, N = nS + 3;
    var base = newDrumGains(p, nL, ruleGain, nS), g = [], w = [], j, mx = 0, minM = Infinity, sb = 0;
    for (j = 0; j < nS; j++) mx = Math.max(mx, base[j]);
    for (j = 0; j < N; j++) {
      var k = j - 1, rg = (k >= 0 && k < nL) ? ruleGain(k, p) : 0, wj = Math.max(0, Math.min(1, (rg - 0.6 * mg) / (0.4 * mg)));
      w.push(wj); if (rg >= mg && j < nS) minM = Math.min(minM, base[j]);
    }
    var pk = mx * C.DRIVE_PEAK; if (minM < Infinity) pk = Math.min(pk, minM / 0.4 * 0.95);
    var c = (nL + 2) / 2 + C.DRIVE_SHIFT * d, dA = Math.min(1, 2 * d);   // 中心照 DRIVE 等速移；音量在 DRIVE 0.5 就換到新鐘形（0.5 時最明顯的鼓已快兩倍）
    for (j = 0; j < N; j++) {
      var b = j < nS ? base[j] : 0, x = (j + p - c) / C.DN_SIG_L, bell = pk * Math.exp(-x * x);
      var mix = (1 - dA) * b + dA * bell;
      g.push(w[j] * b + (1 - w[j]) * mix);
    }
    return { g: g, w: w };
  }
  // ---------- 區號 → 這一區的聲音（11/17：區數改由關卡資料決定，規則 e31150e；agent-notes/rules.md 第 1 節）----------
  // 關卡資料每一區有 name、belly、teach、tier、exit.kind 'gate'；聲音另外認兩個可選欄位：
  //   music：用哪一組混音（createAudio 裡的 ZONE_MIX），寫名字 ZONE_MIX_NAMES 或編號 0～4；沒寫就城門區用 'gate'、其他照 tier 取最接近的一組
  //   wind：風從哪裡來，{x, y, z, g}（世界座標、音量）、null（沒有風）或某一組的編號；沒寫就跟混音那一組的風（WIND_AT，現有地圖的座標）
  // 沒有關卡資料（試聽頁、舊規則）：照以前用區號（夾在 0～4；第 2 區教最響的一擊，第 4 區是城門）。純函式，測試直接呼叫。
  var ZONE_MIX_NAMES = ['intro', 'belly', 'temple', 'alley', 'gate'];
  var WIND_AT = [null, { x: 11, y: 0.2, z: 15, g: 0.7 }, { x: 62, y: 5, z: 15, g: 0.8 }, { x: 49, y: 2, z: 22.5, g: 0.9 }, { x: 62, y: 4, z: 15, g: 0.7 }];   // 依混音那一組的編號
  function zoneSound(level, z) {
    z = Math.max(0, (+z || 0) | 0);
    var Zs = level && level.zones, Z = (Zs && Zs[z] && typeof Zs[z] === 'object') ? Zs[z] : null, mix, wind;
    if (!Z) { mix = clamp(z, 0, 4); return { mix: mix, tier: z, gate: z === 4, intro: z === C.INTRO_COVER_ZONE, wind: WIND_AT[mix] || null }; }
    var tier = (Z.tier != null && isFinite(Z.tier)) ? +Z.tier : z, gate = !!(Z.exit && Z.exit.kind === 'gate');
    if (typeof Z.music === 'number' && isFinite(Z.music)) mix = clamp(Math.round(Z.music), 0, 4);
    else if (Z.music != null && ZONE_MIX_NAMES.indexOf(String(Z.music)) >= 0) mix = ZONE_MIX_NAMES.indexOf(String(Z.music));
    else mix = gate ? 4 : clamp(Math.round(tier), 0, 4);
    var w = Z.wind;
    if (w === null) wind = null;
    else if (typeof w === 'number' && isFinite(w)) wind = WIND_AT[clamp(Math.round(w), 0, 4)] || null;
    else if (w && typeof w === 'object' && isFinite(w.x) && isFinite(w.z)) wind = { x: +w.x, y: isFinite(w.y) ? +w.y : 1, z: +w.z, g: isFinite(w.g) ? clamp(+w.g, 0, 1.5) : 0.7 };
    else wind = WIND_AT[mix] || null;
    return { mix: mix, tier: tier, gate: gate, intro: Z.teach === 'blind', wind: wind };
  }
  // 序的四段聲音：名稱 → 長度（秒）與字卡上的那一句（畫面角色照名稱對齊；文字只給試聽頁顯示，正式文字以畫面為準）
  var STORY_CUES = {
    cart:  { dur: 5.5, text: '木輪拖過石板' },
    gate:  { dur: 3.8, text: '城門關上' },
    cheer: { dur: 5.0, text: '歡呼' },
    feast: { dur: 7.0, text: '祭典的鼓隔著木板傳進來' }
  };
  var STORY_CUE_ORDER = ['cart', 'gate', 'cheer', 'feast'];
  function phaseAt(t, T, t0) { return frac((t - t0) / T); }
  // 第 k 層、第 c 個循環的所有拍點（絕對時間），規則與測試可用
  function beatTimes(k, c, T, t0) {
    var Mk = C.M * Math.pow(2, k), out = [];
    for (var n = 0; n < Mk; n++) out.push(t0 + (c + log2(1 + n / Mk)) * T);
    return out;
  }

  // ---------- 開場跟拍校準（2026-11-24）：純函式，Node 測試與 createAudio 的 calibClicks 共用 ----------
  // 拍距從規則讀，不抄常數。順序：opts.interval／opts.bpm（試驗場覆寫）→ RissetCalib.BPM（規則新檔 calibration.js，
  //   也認 .T.BPM、.CONST.BPM）→ 規則 T.CALIB_BPM → 規則 T.BASS_PERIOD ÷ CALIB_SUBDIV → 本檔備援 C.BASS_PERIOD ÷ CALIB_SUBDIV。
  // 回傳 {interval（秒）, bpm, src（從哪裡讀到的）}。opts.calib／opts.rules 可傳入（試驗場刪掉了全域 RissetRules，Node 沒有全域）。
  function calibTempo(o) {
    o = o || {};
    var pos = function (v) { return typeof v === 'number' && isFinite(v) && v > 0; };
    var out = function (sec, src) { return { interval: sec, bpm: 60 / sec, src: src }; };
    if (pos(o.interval)) return out(+o.interval, 'opts.interval');
    if (pos(o.bpm)) return out(60 / o.bpm, 'opts.bpm');
    var g = typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : {});
    var Cal = o.calib !== undefined ? o.calib : g.RissetCalib;
    var Ru = o.rules !== undefined ? o.rules : g.RissetRules;
    var RT = o.T || (Ru && Ru.T) || null;
    var cands = [[Cal && Cal.BPM, 'RissetCalib.BPM'], [Cal && Cal.T && Cal.T.BPM, 'RissetCalib.T.BPM'],
                 [Cal && Cal.CONST && Cal.CONST.BPM, 'RissetCalib.CONST.BPM'], [RT && RT.CALIB_BPM, 'T.CALIB_BPM']];
    for (var i = 0; i < cands.length; i++) if (pos(cands[i][0])) return out(60 / cands[i][0], cands[i][1]);
    if (RT && pos(RT.BASS_PERIOD)) return out(RT.BASS_PERIOD / C.CALIB_SUBDIV, 'T.BASS_PERIOD/' + C.CALIB_SUBDIV);
    return out(C.BASS_PERIOD / C.CALIB_SUBDIV, 'fallback');
  }
  // 排程表：從 at 起每 interval 一下，前 countIn 下是預備（count: true），之後 n 下是跟拍鼓點。
  // 回傳 {interval, bpm, src, countIn: [時間], beats: [n 個跟拍時間], end（最後一下之後一拍）}；時間單位＝AudioContext 時間（秒）。
  function calibPlan(n, at, o) {
    o = o || {};
    n = Math.max(1, Math.min(64, (n == null ? 8 : n) | 0));
    var tp = calibTempo(o), iv = tp.interval;
    var ci = o.countIn != null ? Math.max(0, Math.min(16, o.countIn | 0)) : C.CALIB_COUNT_IN;
    var ts = [], cs = [];
    for (var i = 0; i < ci; i++) cs.push(at + i * iv);
    for (var j = 0; j < n; j++) ts.push(at + (ci + j) * iv);
    return { interval: iv, bpm: tp.bpm, src: tp.src, countIn: cs, beats: ts, end: at + (ci + n) * iv };
  }

  var drumBanks = {};                    // 鼓聲短音（DRUM_BANK）：同一取樣率、同一組設定共用一份，重來不必重錄
  // 外部音檔（1/2 新聲音，feat-snd.js 載入後填進來；docs/design/2027-01-02-新聲音素材與接法.md）。這裡只留空盒子：
  //   on[項目] === true 才用音檔，沒開、沒載到就照舊現場合成。groups[組名] = 清單那一筆＋bufs（解好的 AudioBuffer）；music[狀態] = { mel, perc, gain }。
  //   換的只有「聲音長什麼樣」，什麼時候響仍由規則和排程決定。音檔在這裡（模組層），重來、換局共用。
  var SMP = { on: {}, groups: {}, music: {} };
  var liveApi = null;                    // 最近建立、還沒 dispose 的聲音層：給全域 RissetAudio.calibClicks 用

  // 總輸出柔性限制器的曲線：|x| ≤ knee 線性；以上 knee + (ceil − knee)·tanh((|x| − knee)/(ceil − knee))，斜率在膝點連續（= 1），越來越接近天花板
  function outCurve(knee, ceilDb, n) {
    n = n || 2048;
    var ceil = Math.pow(10, (isFinite(ceilDb) ? +ceilDb : 0) / 20), k = Math.min(isFinite(knee) ? +knee : 0.6, ceil * 0.95), w = ceil - k, c = new Float32Array(n);
    for (var i = 0; i < n; i++) { var x = i / (n - 1) * 2 - 1, ax = Math.abs(x);
      c[i] = ax <= k ? x : (x > 0 ? 1 : -1) * (k + w * Math.tanh((ax - k) / w)); }
    return c;
  }
  function createAudio(ctx, opts) {
    opts = opts || {};
    var T = opts.T || C.T, t0 = (opts.t0 != null) ? opts.t0 : ctx.currentTime;
    var mute = opts.mute || {};          // {rhythm, bass, ambient}：測試用
    var solo = (opts.solo != null) ? opts.solo : null;  // 只放某一層（測試用）
    var log = opts.log ? [] : null;      // 排程紀錄（測試用）
    var BL = isFinite(opts.blind) && opts.blind >= 0 ? +opts.blind : C.BLIND;   // 盲區長度（秒），跟規則 BLIND_LEN 對齊
    var sr = ctx.sampleRate;

    // ---------- 共用素材 ----------
    var noiseBuf = ctx.createBuffer(1, sr * 2, sr);
    (function () { var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; })();

    function makeIR(sec, decay) {
      var len = Math.floor(sr * sec), b = ctx.createBuffer(2, len, sr);
      for (var ch = 0; ch < 2; ch++) {
        var d = b.getChannelData(ch), lp = 0;
        for (var i = 0; i < len; i++) {
          lp = lp * 0.6 + (Math.random() * 2 - 1) * 0.4;      // 稍微悶一點：石牆、夜晚
          d[i] = lp * Math.pow(1 - i / len, decay);
        }
      }
      return b;
    }
    function shaperCurve(k) {
      var n = 1024, c = new Float32Array(n);
      for (var i = 0; i < n; i++) { var x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); }
      return c;
    }

    // ---------- 匯流排 ----------
    // 輸出保護用柔性削峰（WaveShaper），不用 DynamicsCompressor：後者內建約 6 ms 前視延遲，會讓拍點整體晚到
    var comp = ctx.createWaveShaper();
    // 12/07 使用者選「加柔性限制器」：天花板從 0 dBFS 降到 OUT_CEIL_DB，膝點 OUT_KNEE 以內照舊完全線性（平常的聲音逐樣本不變）。
    // 仍是零延遲的 WaveShaper（不用有前視延遲的 DynamicsCompressor），拍點時間不動
    comp.curve = outCurve(C.OUT_KNEE, C.OUT_CEIL_DB);
    comp.connect(ctx.destination);
    var master = ctx.createGain(); master.gain.value = (opts.master != null) ? opts.master : 0.8;
    // 失敗退音（game.phase === 'fail' 時）：平時固定 1（乘 1 不改任何樣本），只有被抓才動
    var failG = ctx.createGain(); failG.gain.value = 1; failG.connect(comp);
    master.connect(failG);
    // 被抓那一聲的匯流排：音量 → 限制器（DynamicsCompressor）→ 輸出。限制器只放在這條：放在總輸出會讓所有拍點晚約 6 ms（見上面 comp 的註解）
    var failCue = null;
    function failCueBus() {
      if (failCue) return failCue;
      var lim = ctx.createDynamicsCompressor();
      lim.threshold.value = C.FAIL_LIMIT_DB; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.25;
      failCue = ctx.createGain(); failCue.gain.value = C.FAIL_CUE_GAIN; failCue.connect(lim); lim.connect(comp);
      return failCue;
    }
    var tdBus = null;
    function takedownBus() {   // 放倒那一聲：音量 → 限制器 → 音效匯流排（第一次放倒才建）
      if (tdBus) return tdBus;
      var lim = ctx.createDynamicsCompressor();
      lim.threshold.value = C.TAKEDOWN_LIMIT_DB; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.2;
      tdBus = ctx.createGain(); tdBus.gain.value = C.TAKEDOWN_GAIN; tdBus.connect(lim); lim.connect(cueBus);
      return tdBus;
    }
    var failOn = false;
    function failUpdate(s, now) {
      var on = !!(s && s.phase === 'fail');
      if (on === failOn) return;
      failOn = on;
      var g = failG.gain, cur = g.value;
      g.cancelScheduledValues(now); g.setValueAtTime(cur, now);
      if (on) {
        g.linearRampToValueAtTime(Math.pow(10, C.FAIL_FAST_DB / 20), now + C.FAIL_FAST);
        g.setTargetAtTime(Math.pow(10, C.FAIL_DB / 20), now + C.FAIL_FAST, C.FAIL_TC);
      } else {
        g.linearRampToValueAtTime(1, now + C.FAIL_BACK);
      }
      if (log) log.push({ type: 'fail', t: now, on: on });
    }
    // ---------- 序與終的字卡（game.story 是 'intro' 或 'outro' 時；第一次遇到才接上，沒有字卡的遊戲不經過這兩個節點）----------
    // 序（'intro'）：master → 低通 STORY_LP → 退 STORY_DB → 輸出，加木板外的慶祝遠聲；翻完（旗標消失）STORY_OPEN 秒內打開。
    // 終（'outro'）：最後一擊之後 STORY_END_FADE 秒內全靜，風聲（不經過 master，直接到輸出）STORY_WIND_IN 秒淡入。
    var story = { mode: 'none', lp: null, g: null, crowd: null, wind: null };
    function storyNodes() {
      if (story.lp) return;
      story.lp = ctx.createBiquadFilter(); story.lp.type = 'lowpass'; story.lp.frequency.value = 20000; story.lp.Q.value = 0.7;
      story.g = ctx.createGain(); story.g.gain.value = 1;
      master.disconnect(failG); master.connect(story.lp); story.lp.connect(story.g); story.g.connect(failG);
    }
    function storyLoop(dest, f, q, g, lfoHz, now) {   // 一直響的濾波雜訊（慶祝的遠聲、風）：慢慢起伏
      var src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), amp = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      src.buffer = noiseBuf; src.loop = true; flt.type = 'bandpass'; flt.frequency.value = f; flt.Q.value = q;
      amp.gain.setValueAtTime(0, now); lfo.frequency.value = lfoHz; lg.gain.value = g * 0.35; lfo.connect(lg); lg.connect(amp.gain);
      src.connect(flt); flt.connect(amp); amp.connect(dest); src.start(now); lfo.start(now);
      return { src: src, amp: amp, lfo: lfo, g: g };
    }
    function storyStop(n, now, fade) { if (!n) return; n.amp.gain.cancelScheduledValues(now); n.amp.gain.setTargetAtTime(0, now, fade / 3); try { n.src.stop(now + fade * 2); n.lfo.stop(now + fade * 2); } catch (e) {} }
    function endStage(a) { var at = a && isFinite(a[0]) ? Math.max(0, +a[0]) : 0, d = a && isFinite(a[1]) ? Math.max(0.01, +a[1]) : C.STORY_END_FADE; return [at, d]; }
    function fadeOut(p, now, L) { p.cancelScheduledValues(now); p.setValueAtTime(p.value, now); p.setValueAtTime(p.value, now + L[0]); p.linearRampToValueAtTime(0, now + L[0] + L[1]); }
    function fadeIn(p, now, v, d) { p.cancelScheduledValues(now); p.setValueAtTime(p.value, now); p.linearRampToValueAtTime(v, now + d); }
    // 低鼓的終章退聲節點：第一次進終章才插在 bassGain 和 master 之間（沒進過終章的遊戲路徑和以前一模一樣）
    var endBass = null;
    function endBassNode() {
      if (endBass) return endBass;
      endBass = ctx.createGain(); endBass.gain.value = 1;
      bassGain.disconnect(master); bassGain.connect(endBass); endBass.connect(master);
      return endBass;
    }
    function storyUpdate(s, now) {
      var sv = s && s.story, want = sv === 'intro' ? 'pro' : sv === 'outro' ? 'end' : 'none';   // 畫面設 game.story：'intro' 序字卡、'outro' 終字卡、null 沒有
      if (want === story.mode) return;
      var was = story.mode; story.mode = want;
      if (want !== 'none') storyNodes();
      if (!story.lp) return;
      var f = story.lp.frequency, g = story.g.gain;
      f.cancelScheduledValues(now); g.cancelScheduledValues(now); f.setValueAtTime(f.value, now); g.setValueAtTime(g.value, now);
      if (want === 'pro') {
        f.exponentialRampToValueAtTime(C.STORY_LP, now + 0.3); g.linearRampToValueAtTime(Math.pow(10, C.STORY_DB / 20), now + 0.3);
        storyStop(story.wind, now, 0.5); story.wind = null;
        if (!story.crowd) { story.crowd = storyLoop(master, 600, 0.6, C.STORY_CROWD, 0.23, now); story.crowd.amp.gain.linearRampToValueAtTime(C.STORY_CROWD, now + 1); }
      } else if (want === 'end') {
        // 三層依序退：快鼓（rhythmOut）→ 低鼓（endBass）→ 其餘（story.g，整個 master）；風聲不經 master，END_WIND_AT 起淡入
        var Lf = endStage(C.END_FAST), Lb = endStage(C.END_BASS), Lr = endStage(C.END_REST);
        fadeOut(rhythmOut.gain, now, Lf); fadeOut(endBassNode().gain, now, Lb);
        g.setValueAtTime(g.value, now + Lr[0]); g.linearRampToValueAtTime(0, now + Lr[0] + Lr[1]);
        storyStop(story.crowd, now, 0.2); story.crowd = null;
        var wAt = isFinite(C.END_WIND_AT) ? Math.max(0, +C.END_WIND_AT) : C.STORY_END_FADE;
        if (!story.wind) { story.wind = storyLoop(comp, 420, 0.5, C.STORY_WIND_GAIN, 0.11, now); story.wind.amp.gain.setValueAtTime(0, now + wAt); story.wind.amp.gain.linearRampToValueAtTime(C.STORY_WIND_GAIN, now + wAt + C.STORY_WIND_IN); }
        storyFile('outro', now);   // 1/2 新增（暫選）：城門慢慢拉開、一大群人跑進來；沒開或沒載到就照舊只有風聲
        if (log) log.push({ type: 'endLayers', t: now, fast: Lf, bass: Lb, rest: Lr, wind: wAt });
      } else {   // 翻完進腹中（或終的字卡關掉、重來）：STORY_OPEN 秒內打開
        f.exponentialRampToValueAtTime(20000, now + C.STORY_OPEN); g.linearRampToValueAtTime(1, now + C.STORY_OPEN);
        if (was === 'end') { storyFileFade(now, C.STORY_OPEN); fadeIn(rhythmOut.gain, now, C.RHYTHM_GAIN, C.STORY_OPEN); if (endBass) fadeIn(endBass.gain, now, 1, C.STORY_OPEN); }   // 終章退掉的快鼓、低鼓放回
        storyStop(story.crowd, now, C.STORY_OPEN); story.crowd = null; storyStop(story.wind, now, C.STORY_OPEN); story.wind = null;
      }
      if (log) log.push({ type: 'story', t: now, mode: want, from: was });
    }

    // 節奏：rhythmBus → 高通（警戒時讓出低頻給低音）→ 乾 / 殘響 / 失真 → gate → master
    // gate 只管盲區（精準排程）；rhythmOut 是節奏匯流排的固定總增益（A1：不隨 p 變，假驟降交接才沒有接縫）
    var rhythmOut = ctx.createGain(); rhythmOut.gain.value = C.RHYTHM_GAIN;
    // 木馬腹中低通（方向 A）：並聯兩條——乾路徑（平時 1）與低通路徑（平時 0，乘出來剛好是零），開關關著時輸出和以前逐樣本相同。
    // 腹中：乾 0、低通 1；暗門打開：低通頻率在 BELLY_OPEN_SEC 內掃到 18 kHz，再切回乾路徑。
    var rhythmDry = ctx.createGain(); rhythmDry.gain.value = 1; rhythmOut.connect(rhythmDry); rhythmDry.connect(master);
    var bellyLP = ctx.createBiquadFilter(); bellyLP.type = 'lowpass'; bellyLP.frequency.value = C.BELLY_LOWPASS_HZ; bellyLP.Q.value = 0.7;
    var bellyLP2 = ctx.createBiquadFilter(); bellyLP2.type = 'lowpass'; bellyLP2.frequency.value = C.BELLY_LOWPASS_HZ; bellyLP2.Q.value = 0.7;   // 兩級串接（每八度 24 dB）：一級時 1200 Hz 以上只少 3 dB，聽不出隔著木板
    var bellyWet = ctx.createGain(); bellyWet.gain.value = 0; rhythmOut.connect(bellyLP); bellyLP.connect(bellyLP2); bellyLP2.connect(bellyWet); bellyWet.connect(master);
    // 警戒開始時節奏＋失控層一起壓低（ALERT_DUCK_GAIN），讓低音先單獨出來一兩拍；平時 1
    var rhythmDuck = ctx.createGain(); rhythmDuck.gain.value = 1; rhythmDuck.connect(rhythmOut);
    // 背刺定格（killFreeze）：第一次呼叫才把 rhythmDuck → rhythmOut 改成並聯兩條（乾 1、悶 0），沒呼叫過的遊戲路徑和以前一模一樣；
    // 回來時乾路徑剛好回到 1、悶路徑回到 0
    var kf = null;
    function kfNodes() {
      if (kf) return kf;
      kf = { dry: ctx.createGain(), lp: ctx.createBiquadFilter(), wet: ctx.createGain() };
      kf.dry.gain.value = 1; kf.wet.gain.value = 0; kf.lp.type = 'lowpass'; kf.lp.frequency.value = C.KILL_LP; kf.lp.Q.value = 0.7;
      rhythmDuck.disconnect(rhythmOut);
      rhythmDuck.connect(kf.dry); kf.dry.connect(rhythmOut);
      rhythmDuck.connect(kf.lp); kf.lp.connect(kf.wet); kf.wet.connect(rhythmOut);
      return kf;
    }
    function killFreeze(dur, t) {
      var d = clamp(isFinite(+dur) && +dur > 0 ? +dur : 0.6, C.KILL_DUR_MIN, C.KILL_DUR_MAX);
      var n = kfNodes(), now = ctx.currentTime, t0 = Math.max(now, isFinite(+t) ? +t : now);
      var tin = Math.min(C.KILL_IN, d * 0.25), tout = d * C.KILL_OUT_FRAC, wet = Math.pow(10, C.KILL_DB / 20);
      [[n.dry.gain, 0], [n.wet.gain, wet]].forEach(function (pv) {
        var g = pv[0], cur = g.value;
        g.cancelScheduledValues(now); g.setValueAtTime(cur, now); g.setValueAtTime(cur, t0);
        g.linearRampToValueAtTime(pv[1], t0 + tin);
        g.setValueAtTime(pv[1], t0 + d - tout);
        g.linearRampToValueAtTime(pv[1] === 0 ? 1 : 0, t0 + d);
      });
      if (log) log.push({ type: 'killFreeze', t: t0, dur: d });
      return { t: t0, dur: d };
    }
    var gate = ctx.createGain(); gate.gain.value = 1; gate.connect(rhythmDuck);
    var rhythmBus = ctx.createGain(); rhythmBus.gain.value = mute.rhythm ? 0 : 1;
    var rhythmHP = ctx.createBiquadFilter(); rhythmHP.type = 'highpass'; rhythmHP.frequency.value = 30; rhythmHP.Q.value = 0.5;
    rhythmBus.connect(rhythmHP);
    // 盲區前的「亮度」：高架濾波，平時 0 dB，盲區前 BRIGHT_LEAD 秒內開到 BRIGHT_DB（由 gateB 照預測的盲區時段排程）
    var bright = ctx.createBiquadFilter(); bright.type = 'highshelf'; bright.frequency.value = C.BRIGHT_HZ; bright.gain.value = 0;
    rhythmHP.connect(bright);
    var dry = ctx.createGain(); dry.gain.value = 0.85; bright.connect(dry); dry.connect(gate);
    var verb = ctx.createConvolver(); verb.buffer = makeIR(2.4, 3);
    var verbSend = ctx.createGain(); verbSend.gain.value = 0.28; bright.connect(verbSend); verbSend.connect(verb);
    var verbOut = ctx.createGain(); verbOut.gain.value = 0.6; verb.connect(verbOut);
    var verbDuck = ctx.createGain(); verbDuck.gain.value = 1; verbOut.connect(verbDuck);
    var huntVerbG = ctx.createGain(); huntVerbG.gain.value = 1; verbDuck.connect(huntVerbG); huntVerbG.connect(gate);   // 第 18 節「逃」：長迴盪拿掉（平時 1）   // 殘響掩護：窗結束時壓低殘響（gateVD），現行版恆為 1
    var shaper = ctx.createWaveShaper(); shaper.curve = shaperCurve(6); shaper.oversample = '2x';
    var distWet = ctx.createGain(); distWet.gain.value = 0; bright.connect(distWet); distWet.connect(shaper);
    var distOut = ctx.createGain(); distOut.gain.value = 0.5; shaper.connect(distOut); distOut.connect(gate);

    // 失控層：alarmBus → 重失真 → alarmGain → gate（盲區時也要斷）
    var alarmBus = ctx.createGain(); alarmBus.gain.value = mute.rhythm ? 0 : 1;
    var alarmShaper = ctx.createWaveShaper(); alarmShaper.curve = shaperCurve(12); alarmShaper.oversample = '2x';
    var alarmGain = ctx.createGain(); alarmGain.gain.value = 0;
    alarmBus.connect(alarmShaper); alarmShaper.connect(alarmGain); alarmGain.connect(gate);
    var alarmVerb = ctx.createGain(); alarmVerb.gain.value = 0.3; alarmGain.connect(alarmVerb); alarmVerb.connect(verb);

    // 低音：不經過 gate，盲區、警戒都持續，是玩家的參考拍
    var bassBus = ctx.createGain(); bassBus.gain.value = mute.bass ? 0 : 1;
    var bassGain = ctx.createGain(); bassGain.gain.value = C.BASS_BASE;
    bassBus.connect(bassGain); bassGain.connect(master);

    // 音效：獨立殘響，直接到 master
    var cueBus = ctx.createGain(); cueBus.gain.value = 1; cueBus.connect(master);
    var cueVerb = ctx.createConvolver(); cueVerb.buffer = makeIR(2.8, 2.6);
    var cueSend = ctx.createGain(); cueSend.gain.value = 0.35; cueBus.connect(cueSend); cueSend.connect(cueVerb);
    var cueVerbOut = ctx.createGain(); cueVerbOut.gain.value = 0.5; cueVerb.connect(cueVerbOut); cueVerbOut.connect(master);

    // ---------- 合成小工具 ----------
    var collect = null;                  // 不是 null 時，tone／noise 建出的音源都記進來（一拍可以整個取消）
    var syn = ctx;                       // tone／noise 把節點建在哪個聲音環境：平常是遊戲的 ctx，錄短音時暫時換成離線的
    var jit = 1;                         // 音色抖動：playHit 期間所有 tone／noise 的頻率乘這個值（A3：抖音色不抖音量）
    function env(param, t, peak, att, dec) {
      param.setValueAtTime(0.0001, t);
      param.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + att);
      param.exponentialRampToValueAtTime(0.0001, t + att + dec);
    }
    function tone(dest, t, type, f1, f2, glide, peak, att, dec) {
      var o = syn.createOscillator(), g = syn.createGain();
      g.gain.value = 0;                  // 11/24：起音前是 0（預設 1）。起音時間不在整數樣本上時，音源會先出一個樣本、增益事件晚一個樣本才生效，漏出單一樣本尖峰（離線渲染量到 −3 dB）
      o.type = type; o.frequency.setValueAtTime(f1 * jit, t);
      if (f2 && f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2 * jit, t + glide);
      env(g.gain, t, peak, att, dec);
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + att + dec + 0.05);
      if (collect) collect.push(o);
      return o;
    }
    function noise(dest, t, ftype, freq, q, peak, att, dec, rate) {
      var s = syn.createBufferSource(), f = syn.createBiquadFilter(), g = syn.createGain();
      s.buffer = noiseBuf; s.loop = true; if (rate) s.playbackRate.value = rate;
      g.gain.value = 0;                  // 同 tone：起音前是 0，不漏單一樣本尖峰（金屬的 5200 Hz 高通雜訊最明顯）
      f.type = ftype; f.frequency.setValueAtTime(freq * jit, t); f.Q.value = q;
      env(g.gain, t, peak, att, dec);
      s.connect(f); f.connect(g); g.connect(dest);
      var off = Math.random() * 1.5;
      s.start(t, off); s.stop(t + att + dec + 0.05);
      if (collect) collect.push(s);
      return f;
    }

    // ---------- 四種打擊（以「速度位置」x 交叉混合） ----------
    var INST = [
      function lowDrum(d, t, g) {        // 低鼓：皮面大鼓，悶而深
        tone(d, t, 'sine', 96, 48, 0.32, 0.9 * g, 0.003, 0.65);
        tone(d, t, 'sine', 152, 80, 0.18, 0.22 * g, 0.002, 0.22);
        noise(d, t, 'lowpass', 260, 0.7, 0.35 * g, 0.002, 0.07);
      },
      function frameDrum(d, t, g) {      // 框鼓：手掌拍皮，中音帶「啪」
        tone(d, t, 'sine', 205, 150, 0.12, 0.55 * g, 0.002, 0.26);
        noise(d, t, 'bandpass', 900, 1.1, 0.55 * g, 0.001, 0.06);
      },
      function clap(d, t, g) {           // 手拍：三次極短的拍 + 尾巴
        for (var i = 0; i < 3; i++) noise(d, t + i * 0.011, 'bandpass', 1250, 1.3, 0.5 * g, 0.001, 0.012);
        noise(d, t + 0.033, 'bandpass', 1150, 1, 0.35 * g, 0.002, 0.09);
      },
      function metal(d, t, g) {          // 金屬敲擊：青銅指鈸，不和諧泛音
        var base = 1180, parts = [1, 1.483, 1.932, 2.546, 2.63], amp = [1, 0.6, 0.45, 0.3, 0.25];
        for (var i = 0; i < parts.length; i++) tone(d, t, 'sine', base * parts[i], 0, 0, 0.09 * g * amp[i], 0.001, 0.32 - i * 0.04);
        noise(d, t, 'highpass', 5200, 0.7, 0.08 * g, 0.001, 0.008);
      }
    ];
    var INST_NAME = ['低鼓', '框鼓', '手拍', '金屬'];
    // ---------- 低沉鼓聲試玩版（DRUM_VOICE 1～4）----------
    // 每一版都是「同一面鼓」打三個位置：中央（代替低鼓）、一般（代替框鼓，平常聽到的幾乎都是它）、鼓邊（代替手拍）；金屬照舊。
    // f＝[起始, 落到] 的基頻；partials＝鼓皮的泛音 [倍率, 音量, 長度]，倍率取圓形鼓皮的 1.594、2.136、2.653（不成整數倍，才像皮不像弦）。
    // 筆電喇叭放不太出 150 Hz 以下，靠 110～300 Hz 的泛音撐住「咚」；hit＝打下去那一下的雜訊 [濾波, 頻率, Q, 音量, 長度]。
    // gain＝把整段響度對齊現在的鼓（tools/listen/low-drum-compare.mjs 量），換版時不會因為比較大聲而覺得比較好聽。
    // cover＝最響一擊自己的「咚」與餘韻往下移幾倍（警戒時的輕版不移：那時 200～600 Hz 要讓給要跟的低音拍）。
    var DRUM_VOICES = [null,
      { name: '大皮鼓', gain: 0.95, cover: 0.55, sec: [0.7, 0.55, 0.35, 0.4], hits: [
        { f: [74, 56], glide: 0.1, amp: 0.5, att: 0.003, dec: 0.5, partials: [[1.594, 0.6, 0.32], [2.136, 0.3, 0.2], [2.653, 0.12, 0.12]], hit: [['lowpass', 300, 0.7, 0.6, 0.05]] },
        { f: [86, 66], glide: 0.09, amp: 0.42, att: 0.003, dec: 0.36, partials: [[1.594, 0.7, 0.27], [2.136, 0.3, 0.17]], hit: [['lowpass', 210, 0.7, 0.75, 0.05], ['bandpass', 460, 1, 0.08, 0.02]] },
        { f: [104, 88], glide: 0.06, amp: 0.3, att: 0.002, dec: 0.18, partials: [[1.594, 0.5, 0.14], [2.136, 0.3, 0.1], [2.653, 0.16, 0.07]], hit: [['bandpass', 480, 1, 0.45, 0.035]] }] },
      { name: '遠處祭鼓', gain: 1.12, cover: 0.5, sec: [0.85, 0.7, 0.45, 0.4], hits: [
        { f: [68, 54], glide: 0.14, amp: 0.45, att: 0.006, dec: 0.62, partials: [[1.594, 0.42, 0.4], [2.136, 0.4, 0.3], [2.653, 0.28, 0.22]], hit: [['lowpass', 300, 0.7, 0.5, 0.08], ['bandpass', 240, 0.8, 0.14, 0.45]] },
        { f: [78, 62], glide: 0.12, amp: 0.38, att: 0.005, dec: 0.46, partials: [[1.594, 0.56, 0.34], [2.136, 0.44, 0.24], [2.653, 0.26, 0.16]], hit: [['lowpass', 340, 0.7, 0.55, 0.07], ['bandpass', 260, 0.8, 0.14, 0.36]] },
        { f: [94, 80], glide: 0.08, amp: 0.28, att: 0.004, dec: 0.22, partials: [[1.594, 0.4, 0.18], [2.136, 0.4, 0.14], [2.653, 0.3, 0.11]], hit: [['lowpass', 420, 0.7, 0.5, 0.06]] }] },
      { name: '木身鼓', gain: 1.07, cover: 0.6, sec: [0.55, 0.4, 0.3, 0.4], hits: [
        { f: [82, 64], glide: 0.07, amp: 0.45, att: 0.002, dec: 0.36, partials: [[1.8, 0.62, 0.17], [2.6, 0.2, 0.1]], hit: [['bandpass', 230, 2, 0.9, 0.06]] },
        { f: [94, 76], glide: 0.06, amp: 0.38, att: 0.002, dec: 0.25, partials: [[1.8, 0.66, 0.14], [2.6, 0.22, 0.09]], hit: [['bandpass', 260, 2, 1, 0.05]] },
        { f: [112, 98], glide: 0.04, amp: 0.28, att: 0.002, dec: 0.14, partials: [[1.8, 0.5, 0.1], [2.6, 0.22, 0.06]], hit: [['bandpass', 380, 1.8, 0.8, 0.035]] }] },
      { name: '放大的框鼓', gain: 1.1, cover: 0.65, sec: [0.65, 0.45, 0.3, 0.4], hits: [
        { f: [98, 72], glide: 0.14, amp: 0.5, att: 0.002, dec: 0.4, partials: [[1.594, 0.42, 0.24], [2.136, 0.1, 0.14]], hit: [['bandpass', 340, 1, 0.55, 0.05]] },
        { f: [118, 88], glide: 0.12, amp: 0.46, att: 0.002, dec: 0.3, partials: [[1.594, 0.46, 0.2], [2.136, 0.1, 0.12]], hit: [['bandpass', 420, 1.1, 0.6, 0.05]] },
        { f: [138, 114], glide: 0.08, amp: 0.32, att: 0.002, dec: 0.17, partials: [[1.594, 0.38, 0.11], [2.136, 0.22, 0.08]], hit: [['bandpass', 640, 1.1, 0.7, 0.045]] }] }
    ];
    function drumVoice() { return DRUM_VOICES[C.DRUM_VOICE | 0] || null; }   // 不在表上＝現在的鼓；即時讀，遊戲中改常數下一批拍就換
    function strike(i, d, t, g) {         // 打一聲：沒選試玩版或是金屬，就照原本的四種打擊
      var v = drumVoice(), h = v && v.hits[i];
      if (!h) { INST[i](d, t, g); return; }
      g *= v.gain;
      tone(d, t, 'sine', h.f[0], h.f[1], h.glide, h.amp * g, h.att, h.dec);
      h.partials.forEach(function (q) { tone(d, t, 'sine', h.f[0] * q[0], h.f[1] * q[0], h.glide, q[1] * g, h.att, q[2]); });
      h.hit.forEach(function (n) { noise(d, t, n[0], n[1], n[2], n[3] * g, h.att, n[4]); });
    }
    // ---------- 鼓聲短音（DRUM_BANK）----------
    // 用上面同一份 INST 在離線環境錄，所以改了鼓的合成參數，短音會跟著變。每一份變化錄成一條長緩衝，各鼓各級音量排在固定位置，播的時候只取那一段。
    // 還沒錄好、環境不支援離線算圖、或指定了音高倍數 pm 時，playHit 退回現場合成。
    // 要換成外部錄音：把 bank.bufs 換成同樣排法的音檔即可，拍點仍由排程給的 t 決定。
    var BANK_SEC = [0.75, 0.35, 0.2, 0.4];         // 各鼓一格多長（秒），要比上面的尾音長
    function drumBank() {
      var OAC = typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : null;
      if (!OAC) return null;
      var dv = drumVoice(), sec = dv ? dv.sec : BANK_SEC, nV = Math.max(1, C.DRUM_BANK_VARIANTS | 0), nL = Math.max(1, C.DRUM_BANK_LEVELS | 0), id = [sr, nV, nL, C.TIMBRE_JITTER, dv ? dv.name : ''].join('/');
      if (drumBanks[id]) return drumBanks[id];
      var at = [], len = 0, i, l;                  // at[鼓][級]＝那一格從第幾個樣本開始
      for (i = 0; i < INST.length; i++) { at[i] = []; for (l = 0; l < nL; l++) { at[i][l] = len; len += Math.ceil(sec[i] * sr); } }
      var b = drumBanks[id] = { bufs: [], at: at, sec: sec, levels: nL, last: [-1, -1, -1, -1], ready: null };
      function record(v) {
        var off = new OAC(1, len, sr), keep = collect, cur = C.DRUM_VOICE;
        C.DRUM_VOICE = dv ? DRUM_VOICES.indexOf(dv) : 0;   // 錄到一半換版時，這一份仍錄原本那版
        syn = off; collect = null; jit = 1 + (nV > 1 ? v / (nV - 1) * 2 - 1 : 0) * C.TIMBRE_JITTER;
        try { for (var i = 0; i < INST.length; i++) for (var l = 0; l < nL; l++) strike(i, off.destination, at[i][l] / sr, Math.pow(2, -l)); }
        finally { C.DRUM_VOICE = cur; syn = ctx; collect = keep; jit = 1; }
        return off.startRendering().then(function (buf) { b.bufs.push(buf); if (v + 1 < nV) return record(v + 1); });
      }
      b.ready = record(0).then(function () { return true; }, function (e) { b.bufs = []; if (typeof console !== 'undefined') console.warn('鼓聲短音錄製失敗，照舊現場合成', e); return false; });
      return b;
    }
    function playShort(b, i, dest, t, g) {
      var l = clamp(Math.round(-Math.log(g) / Math.LN2), 0, b.levels - 1), n = b.bufs.length, v = Math.floor(Math.random() * n);
      if (v === b.last[i] && n > 1) v = (v + 1 + Math.floor(Math.random() * (n - 1))) % n;   // 同一份不連著播，免得聽起來死板
      b.last[i] = v;
      var s = ctx.createBufferSource(), a = ctx.createGain();
      s.buffer = b.bufs[v]; a.gain.value = g * Math.pow(2, l);
      s.connect(a); a.connect(dest); s.start(t, b.at[i][l] / sr, b.sec[i]);
      if (collect) collect.push(s);
    }
    if (C.DRUM_BANK) drumBank();                   // 一開始就錄，不等第一聲
    function accelUp() { return SMP.on.drum && !horse.inBelly ? (st.hunted ? C.SMP_TRIM.accelHunt : C.SMP_TRIM.accel) : 1; }   // 無限加速那組鼓：換成新聲音時要大一點才不會被穩鼓和音樂蓋掉
    function playHit(dest, x, t, g, pm) {          // pm：音高倍數（U2／U3 試聽用；沒給＝1）
      var pos = clamp(x, 0, 1) * 4 - 0.5;           // 0..3 之間線性交叉
      var i0 = clamp(Math.floor(pos), 0, 3), i1 = clamp(i0 + 1, 0, 3), w = clamp(pos - i0, 0, 1);
      if (pos < 0) { i0 = i1 = 0; w = 0; }
      var bank = C.DRUM_BANK && !pm && g > 0 ? drumBank() : null;
      if (bank && bank.bufs.length === Math.max(1, C.DRUM_BANK_VARIANTS | 0)) {
        if (1 - w > 0.05) playShort(bank, i0, dest, t, g * (1 - w));
        if (w > 0.05 && i1 !== i0) playShort(bank, i1, dest, t, g * w);
        return;
      }
      jit = 1 + (Math.random() * 2 - 1) * C.TIMBRE_JITTER;    // 只抖音色（頻率），音量照 g
      if (pm) jit *= pm;
      if (1 - w > 0.05) strike(i0, dest, t, g * (1 - w));
      if (w > 0.05 && i1 !== i0) strike(i1, dest, t, g * w);
      jit = 1;
    }

    // ---------- 外部音檔（SMP）：播一份、同一組不連著播同一份 ----------
    function smp(name, dest, t, g, o) {   // 沒有這一組就回 null，呼叫的人退回合成；o：{ i 指定第幾份, rate 播放速度, lp 低通 Hz, hp 高通 Hz }
      var G = SMP.groups[name]; if (!G || !G.bufs || !G.bufs.length) return null;
      var n = G.bufs.length, i = o && o.i != null ? o.i : Math.floor(Math.random() * n);
      if (!(o && o.i != null) && n > 1 && i === G.last) i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n;
      G.last = i;
      var src = ctx.createBufferSource(), a = ctx.createGain();
      src.buffer = G.bufs[i]; a.gain.value = g; if (o && o.rate) src.playbackRate.value = o.rate;
      if (o && (o.lp || o.hp)) { var f = ctx.createBiquadFilter(); f.type = o.lp ? 'lowpass' : 'highpass'; f.frequency.value = o.lp || o.hp; src.connect(f); f.connect(a); } else src.connect(a);
      a.connect(dest); src.start(t);
      if (collect) collect.push(src);
      if (log) log.push({ type: 'smp', name: name, t: t, g: g });
      return src;
    }
    function smpGain(name) { var G = SMP.groups[name]; return G && isFinite(G.gain) ? +G.gain : 1; }
    function barAt(t) { var Rr = barOn() && getRules(); return Rr && typeof Rr.barInfo === 'function' ? Rr.barInfo(t, lastState) : null; }
    function calmNow() {                  // 平常：沒被追、沒起疑、沒有衛兵在查看或警覺
      var s = lastState; if (!s || st.hunted || st.panicOn) return false;
      return !(s.guards && s.guards.some && s.guards.some(function (q) { return q && q.active !== false && q.state !== 'patrol' && q.state !== 'down'; }));
    }

    var bassPending = [];                 // 已排程、還沒響的低音拍（重新對齊時取消舊網格）
    // ---------- 12/28 穩鼓（規則 STEADY_MODE；無限錯覺試驗場） ----------
    var steadyBus = ctx.createGain(); steadyBus.gain.value = 0; steadyBus.connect(master);
    var steadyIs = false, steadyLast = -1e9;
    function steadyOn() { var K = lastState && lastState.T; return !!(K && K.STEADY_MODE === true); }
    function barOn() { var K = lastState && lastState.T; return !!(K && K.BAR_MODE === true); }   // 1/1 小節制
    function steadyHit(t, strong) {
      if (SMP.on.drum && !C.DRUM_VOICE) {   // 網址指定了別種鼓（?drum=）就照那種
        var b = strong ? null : barAt(t), nm = strong ? 'steady-strong' : b && (b.beat - 1) % 4 === 2 ? 'steady-accent' : 'steady-normal';   // 每 4 拍的第 3 拍中等重
        if (smp(nm, steadyBus, t, smpGain(nm))) return;
      }
      playHit(steadyBus, C.STEADY_X, t, strong ? C.STEADY_STRONG : C.STEADY_GAIN);
    }
    // 最響一擊前的鋪陳三下（半拍、四分之一拍、八分之一拍前）：只在平常和起疑，被追不放。下一擊的時間問規則（這一圈幾拍在圈頭就定了）
    var leadAt = { next: -1, done: {} };
    function scheduleLead(from, end) {
      if (!SMP.on.lead || st.hunted || !steadyOn()) return;
      var b = barAt(from); if (!b) return;
      if (Math.abs(b.next - leadAt.next) > 0.01) leadAt = { next: b.next, done: {} };
      ['lead-1', 'lead-2', 'lead-3'].forEach(function (nm) {
        var G = SMP.groups[nm], t = G ? b.next + (+G.offset_beats || 0) * b.period : 0;
        if (!G || leadAt.done[nm] || t < from || t >= end) return;
        leadAt.done[nm] = true; smp(nm, steadyBus, t, smpGain(nm));
      });
    }
    function scheduleSteady(end, now) {   // 不經過最響一擊的讓開、屏息退後與躲藏悶住：任何時候都要聽得到
      var on = steadyOn() && !mute.rhythm;
      if (on !== steadyIs) { steadyIs = on; steadyBus.gain.cancelScheduledValues(now); steadyBus.gain.setTargetAtTime(on ? 1 : 0, now, 0.02); }
      if (!on) return;
      var Rr = getRules(); if (!Rr || typeof Rr.steadyBeats !== 'function') return;
      Rr.steadyBeats(now + 0.004, end, lastState).forEach(function (b) {
        if (b.t <= steadyLast + 0.05) return;
        steadyLast = b.t; steadyHit(b.t, b.strong);
        if (log) log.push({ type: 'steady', t: b.t, strong: b.strong });
      });
    }
    function bassHit(t, k) {              // 極慢重低音：深鼓 + 一聲低吟般的嗡；k＝音量倍數（新訊號強調用，預設 1）
      var d = ctx.createGain(); d.gain.value = k > 0 ? k : 1; d.connect(bassBus);
      bassPending.push({ t: t, out: d });
      tone(d, t, 'sine', 64, 43, 0.45, 0.95, 0.004, 1.15);
      tone(d, t, 'sine', 128, 88, 0.3, 0.25, 0.004, 0.5);
      noise(d, t, 'lowpass', 140, 0.8, 0.4, 0.003, 0.12);
      // 中頻敲擊（200～600 Hz，11/08）：鼓皮被手掌拍到的「啪」＋木框一聲，筆電喇叭聽得到拍點；
      // 音色和 Risset 低鼓（96→48 Hz）、框鼓（205→150 Hz＋900 Hz 噪音）分開，短促、不拖尾
      tone(d, t, 'triangle', 330, 290, 0.06, C.BASS_MID_GAIN * 0.6, 0.002, 0.1);
      noise(d, t, 'bandpass', 430, 1.6, C.BASS_MID_GAIN, 0.002, 0.06);
      var o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = 55; f.type = 'lowpass'; f.frequency.value = 260; f.Q.value = 3;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      o.connect(f); f.connect(g); g.connect(d); o.start(t); o.stop(t + 1.2);
    }

    // ---------- 音樂層匯流排 ----------
    // synthLevel / trackLevel（模式與各自音量）→ musicHP（警戒低切）→ musicDuck（警戒／追殺）→ musicGate（盲區）→ master
    var musicGate = ctx.createGain(); musicGate.gain.value = 1; musicGate.connect(master);
    var musicDuck = ctx.createGain(); musicDuck.gain.value = 1; musicDuck.connect(musicGate);
    var musicHP = ctx.createBiquadFilter(); musicHP.type = 'highpass'; musicHP.frequency.value = C.MUSIC_HP_BASE; musicHP.Q.value = 0.7;
    musicHP.connect(musicDuck);
    var music = { mode: 'synth', synthVol: C.SYNTH_VOL, trackVol: C.TRACK_VOL, buf: null, src: null, urgeBuf: null, urgeSrc: null };
    var synthLevel = ctx.createGain(); synthLevel.gain.value = music.synthVol; synthLevel.connect(musicHP);
    var trackLevel = ctx.createGain(); trackLevel.gain.value = 0; trackLevel.connect(musicHP);
    var urgeLevel = null;   // 緊張版配樂：第一次載入才建
    function rampTo(param, v, dur, expo) {      // 從現在的值排程 ramp 到 v（ctx.currentTime 為準）
      var now = ctx.currentTime, cur = param.value;
      param.cancelScheduledValues(now); param.setValueAtTime(cur, now);
      if (expo) param.exponentialRampToValueAtTime(Math.max(v, 1e-4), now + dur);
      else param.linearRampToValueAtTime(v, now + dur);
    }
    function applyMusicLevels(dur) {
      var d = dur == null ? C.MUSIC_RAMP : dur;
      rampTo(synthLevel.gain, music.mode === 'track' ? 0 : music.synthVol, d);
      var tv = (music.mode !== 'synth' && music.buf) ? music.trackVol : 0;
      if (!urgeLevel) { rampTo(trackLevel.gain, tv, d); return; }
      var x = music.urgeBuf ? radarQ(radar.u) : 0;   // 緊張版：照急度在兩版之間交叉淡變
      rampTo(trackLevel.gain, tv * (1 - x), d); rampTo(urgeLevel.gain, tv * x, d);
    }
    function stopTrack() {
      [['src'], ['urgeSrc']].forEach(function (k) { var s0 = music[k[0]]; if (s0) { try { s0.stop(); } catch (e) {} try { s0.disconnect(); } catch (e) {} music[k[0]] = null; } });
    }
    function startTracks() {   // 平靜版和緊張版同一刻起播，同長度就一直對齊
      stopTrack();
      var at = ctx.currentTime + 0.02;
      if (music.buf) { music.src = ctx.createBufferSource(); music.src.buffer = music.buf; music.src.loop = true; music.src.connect(trackLevel); music.src.start(at); }
      if (music.urgeBuf) { music.urgeSrc = ctx.createBufferSource(); music.urgeSrc.buffer = music.urgeBuf; music.urgeSrc.loop = true; music.urgeSrc.connect(urgeLevel); music.urgeSrc.start(at); }
    }

    // ---------- 環境：夜風（合成音樂層的底） ----------
    var persist = [];                       // 常駐的振盪器／音源，dispose 時一起停（不然斷開後仍佔 CPU）
    var ambient = ctx.createGain(); ambient.gain.value = 0; ambient.connect(synthLevel);
    if (!mute.ambient) {
      var w = ctx.createBufferSource(); w.buffer = noiseBuf; w.loop = true;
      var wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.8;
      var wl = ctx.createOscillator(); wl.frequency.value = 0.07; var wlg = ctx.createGain(); wlg.gain.value = 220;
      wl.connect(wlg); wlg.connect(wf.frequency);
      var wg = ctx.createGain(); wg.gain.value = 0.022;
      w.connect(wf); wf.connect(wg); wg.connect(ambient); w.start(); wl.start();
      persist.push(w, wl);
      ambient.gain.setValueAtTime(0, ctx.currentTime);
      ambient.gain.linearRampToValueAtTime(1, ctx.currentTime + 2);
    }

    // ---------- 原創音樂層（設計文件第 7 節）【改編】 ----------
    // 四個元素：低吟（常駐）、合唱和弦（偶爾）、謝帕德音階（每循環）、主題動機（盲區剛結束）。
    // 全部接在 musicEQ → synthLevel 之前，所以都經過 musicHP（警戒低切）→ musicDuck（警戒退後）→ musicGate（盲區靜音）。
    // 頻段：musicEQ 先高通 130 Hz（讓出低音拍 43–128 Hz 與低鼓），再在 1.2 kHz 挖 −8 dB（手拍、金屬敲擊的主頻）。
    var ML = opts.musicLayers || {};
    var layerOn = { chant: ML.chant !== false, chorus: ML.chorus !== false, shepard: ML.shepard !== false, theme: ML.theme !== false };
    if (mute.music) layerOn = { chant: false, chorus: false, shepard: false, theme: false };
    var forcedZone = (opts.musicZone != null && isFinite(opts.musicZone)) ? clamp(Math.round(+opts.musicZone), 0, 4) : null;

    var mEQhp = ctx.createBiquadFilter(); mEQhp.type = 'highpass'; mEQhp.frequency.value = C.MUSIC_EQ_HP; mEQhp.Q.value = 0.7;
    var mEQnotch = ctx.createBiquadFilter(); mEQnotch.type = 'peaking'; mEQnotch.frequency.value = C.MUSIC_EQ_NOTCH;
    mEQnotch.Q.value = 1.4; mEQnotch.gain.value = C.MUSIC_EQ_NOTCH_DB;
    var synMusic = ctx.createGain(); synMusic.gain.value = 1;   // 外部音檔的音樂響著時收到 0（夜風不經過這裡，照留）
    mEQhp.connect(mEQnotch); mEQnotch.connect(synMusic); synMusic.connect(synthLevel);
    // 便宜的回聲（延遲＋回授＋低通），代替第二個捲積殘響：主題、合唱用。也在 musicGate 之前，盲區一樣被壓掉
    var echoIn = ctx.createGain(); echoIn.gain.value = 1;
    var echoD = ctx.createDelay(1); echoD.delayTime.value = C.ECHO_TIME;
    var echoFb = ctx.createGain(); echoFb.gain.value = C.ECHO_FB;
    var echoLP = ctx.createBiquadFilter(); echoLP.type = 'lowpass'; echoLP.frequency.value = 1800;
    echoIn.connect(echoD); echoD.connect(echoLP); echoLP.connect(echoFb); echoFb.connect(echoD);
    var echoOut = ctx.createGain(); echoOut.gain.value = C.ECHO_WET; echoLP.connect(echoOut); echoOut.connect(mEQhp);

    function bus(send) {                     // 每個元素一條匯流排：分區音量在這裡 ramp
      var g = ctx.createGain(); g.gain.value = 0; g.connect(mEQhp);
      if (send) { var s = ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(echoIn); }
      return g;
    }
    var chantBus = bus(0), chorusBus = bus(0.5), shepBus = bus(0.15), themeBus = bus(0.8);

    // 低吟：男聲「ㄚ—ㄛ—」。D3＋略走音的 D3＋A3 三條鋸齒（基音 147／220 Hz，在低音拍之上），
    // 經三個帶通共振峰（F1、F2、F3）；共振峰被一個很慢的 LFO 在「ㄚ」(730/1090) 和「ㄛ」(570/840) 之間推移，像換氣換字。
    var chantLP = ctx.createBiquadFilter(); chantLP.type = 'lowpass'; chantLP.frequency.value = 2400; chantLP.connect(chantBus);
    if (!mute.music) {
      var chantSrc = ctx.createGain(); chantSrc.gain.value = 1;
      [[146.83, 1], [147.6, 0.8], [220.0, 0.55]].forEach(function (v) {
        var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = v[0]; g.gain.value = v[1];
        o.connect(g); g.connect(chantSrc); o.start(); persist.push(o);
      });
      var chantAmp = ctx.createGain(); chantAmp.gain.value = C.CHANT_GAIN; chantAmp.connect(chantLP);
      var vowelLFO = ctx.createOscillator(); vowelLFO.frequency.value = 0.045; vowelLFO.start(); persist.push(vowelLFO);
      [[650, 80, 6, 1], [965, 125, 8, 0.55], [2450, 0, 10, 0.12]].forEach(function (fm) {   // [中心, LFO 深度, Q, 音量]
        var f = ctx.createBiquadFilter(), g = ctx.createGain();
        f.type = 'bandpass'; f.frequency.value = fm[0]; f.Q.value = fm[2]; g.gain.value = fm[3];
        if (fm[1]) { var d = ctx.createGain(); d.gain.value = fm[1]; vowelLFO.connect(d); d.connect(f.frequency); }
        chantSrc.connect(f); f.connect(g); g.connect(chantAmp);
      });
      var breathLFO = ctx.createOscillator(); breathLFO.frequency.value = 0.11;     // 呼吸般的起伏（±35%）
      var breathD = ctx.createGain(); breathD.gain.value = C.CHANT_GAIN * 0.35;
      breathLFO.connect(breathD); breathD.connect(chantAmp.gain); breathLFO.start(); persist.push(breathLFO);
    }

    // 分區編曲：每區各元素的目標音量（ramp 長度 ZONE_XFADE 秒）
    //   chant 低吟、chorus 合唱、shep 謝帕德、theme 主題動機奏幾個音（0＝不奏）、far＝低吟像從遠處（低通 450 Hz）、
    //   chorusEvery 每幾個循環一次合唱和弦（0＝不唱）
    var ZONE_MIX = [
      { chant: 0.4, chorus: 0, shep: 0, theme: 0, far: true, chorusEvery: 0 },   // 0 開場字卡
      { chant: 0.4, chorus: 0, shep: 0, theme: 0, far: true, chorusEvery: 0 },   // 1 木馬腹中：心跳＋鼓，只剩很遠的低吟
      { chant: 1, chorus: 1, shep: 0, theme: 4, far: false, chorusEvery: 3 },    // 2 神殿廣場：加低吟（主題只露前 4 音）
      { chant: 1, chorus: 1, shep: 1, theme: 4, far: false, chorusEvery: 3 },    // 3 窄巷：加謝帕德音階
      { chant: 1.1, chorus: 1, shep: 1, theme: 7, far: false, chorusEvery: 2 },  // 4 城門：全部疊上，主題完整
      { chant: 1.3, chorus: 1, shep: 0, theme: 0, far: false, chorusEvery: 0 }   // 5 勝利：謝帕德收掉，低吟撐起，號角奏主題
    ];
    var mz = { zone: -1, mix: ZONE_MIX[1], won: false, chorusN: 0 };
    function applyZone(z, dur) {
      if (z === mz.zone) return;
      var m = ZONE_MIX[z] || ZONE_MIX[1], d = dur == null ? C.ZONE_XFADE : dur;
      mz.zone = z; mz.mix = m;
      rampTo(chantBus.gain, layerOn.chant ? m.chant : 0, d);
      rampTo(chorusBus.gain, layerOn.chorus ? m.chorus : 0, d);
      rampTo(shepBus.gain, layerOn.shepard ? ((ill && ill.shep) ? 1 : m.shep) : 0, d);   // U3 試聽：不分區都開
      rampTo(themeBus.gain, layerOn.theme ? 1 : 0, Math.min(d, 0.5));
      rampTo(chantLP.frequency, m.far ? 450 : 2400, d, true);
    }
    applyZone(forcedZone != null ? forcedZone : (opts.zone != null ? clamp(opts.zone | 0, 0, 4) : 0), 0.01);
    // 區號 → 這一區的聲音：模組層級純函式 zoneSound（關卡資料決定，見檔案前段），這裡只包一層讀 state.level
    function zoneMixIndex(s, z) { return zoneSound(s && s.level, z).mix; }
    function zoneTierOf(s, z) { return zoneSound(s && s.level, z).tier; }
    function isGateZoneOf(s, z) { return zoneSound(s && s.level, z).gate; }
    function introZone(s, z) { return zoneSound(s && s.level, z).intro; }

    // 里拉琴（Karplus-Strong 撥弦）：每個音高預先算一段緩衝（只算一次），播放時一個 BufferSource。
    // 音高 = sr ÷ (N + 0.5)（平均濾波多半格延遲），用 playbackRate 補到準確頻率。
    var ksCache = {};
    function ksBuffer(midi) {
      if (ksCache[midi]) return ksCache[midi];
      var f = midiHz(midi), N = Math.max(2, Math.round(sr / f - 0.5)), len = Math.floor(sr * C.LYRE_LEN);
      var b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0), ring = new Float32Array(N), lp = 0, i, peak = 0, dc = 0;
      for (i = 0; i < N; i++) { lp = lp * 0.45 + (Math.random() * 2 - 1) * 0.55; ring[i] = lp; }   // 指腹撥：帶一點低通的噪音
      for (i = 0; i < N; i++) dc += ring[i] / N;
      for (i = 0; i < N; i++) ring[i] -= dc;
      var idx = 0;
      for (i = 0; i < len; i++) {
        var cur = ring[idx], nx = ring[(idx + 1) % N];
        d[i] = cur; ring[idx] = C.LYRE_DECAY * 0.5 * (cur + nx); idx = (idx + 1) % N;
        if (Math.abs(cur) > peak) peak = Math.abs(cur);
      }
      var fade = Math.floor(sr * 0.12);
      for (i = 0; i < len; i++) { d[i] /= (peak || 1); if (i > len - fade) d[i] *= (len - i) / fade; }
      ksCache[midi] = { buf: b, rate: f * (N + 0.5) / sr };
      return ksCache[midi];
    }
    // 撥弦替代（LYRE_VOICE）：音高順序與時間照原本，只換樂器。1＝低八度、0.55 秒就收、悶一點的里拉（不拖尾，避免像日本的琴）；2＝雙管：兩支略走音的木管加一條低的持續音
    function lyreShort(dest, t, midi, vel) {
      var k = ksBuffer(midi - 12), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = k.buf; s.playbackRate.value = k.rate; f.type = 'lowpass'; f.frequency.value = 1500; f.Q.value = 0.7;
      g.gain.setValueAtTime(vel * C.LYRE_SHORT_MUL, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      s.connect(f); f.connect(g); g.connect(dest); s.start(t); s.stop(t + 0.6);
    }
    function aulos(dest, t, midi, vel) {
      var f = ctx.createBiquadFilter(), g = ctx.createGain(), hz = midiHz(midi - 12), v = vel * C.AULOS_MUL;
      f.type = 'bandpass'; f.frequency.value = 780; f.Q.value = 0.9;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.03); g.gain.setValueAtTime(v, t + 0.22); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      [[hz, 1], [hz * 1.006, 0.8], [midiHz(50), 0.35]].forEach(function (q) {
        var o = ctx.createOscillator(), a = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = q[0]; a.gain.value = q[1];
        o.connect(a); a.connect(f); o.start(t); o.stop(t + 0.55);
      });
      f.connect(g); g.connect(dest);
    }
    function lyre(dest, t, midi, vel) {
      var LG = SMP.on.lyre && !C.LYRE_VOICE ? SMP.groups.lyre : null;
      if (LG && LG.midi) {                // 外部音檔：沒有的音高用最近的那份變速補
        var bi = 0; LG.midi.forEach(function (m, i) { if (Math.abs(m - midi) < Math.abs(LG.midi[bi] - midi)) bi = i; });
        if (smp('lyre', dest, t, vel * LG.gain_per_vel, { i: bi, rate: Math.pow(2, (midi - LG.midi[bi]) / 12) })) return;
      }
      if (C.LYRE_VOICE === 1) return lyreShort(dest, t, midi, vel);
      if (C.LYRE_VOICE === 2) return aulos(dest, t, midi, vel);
      var k = ksBuffer(midi), s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = k.buf; s.playbackRate.value = k.rate; g.gain.value = vel;
      s.connect(g); g.connect(dest); s.start(t); s.stop(t + C.LYRE_LEN);
    }
    // 號角：兩條略走音的鋸齒＋低通開合＋微顫音（勝利時奏主題）
    function horn(dest, tt, f, dur, pk) {
      var o = ctx.createOscillator(), o2 = ctx.createOscillator(), lf = ctx.createOscillator(), lg = ctx.createGain();
      var fl = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = o2.type = 'sawtooth'; o.frequency.value = f; o2.frequency.value = f * 1.004;
      lf.frequency.value = 5; lg.gain.value = f * 0.006; lf.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency);
      fl.type = 'lowpass'; fl.Q.value = 1.5;
      fl.frequency.setValueAtTime(f * 1.5, tt); fl.frequency.linearRampToValueAtTime(f * 5, tt + Math.min(0.25, dur * 0.4));
      fl.frequency.linearRampToValueAtTime(f * 2, tt + dur);
      g.gain.setValueAtTime(0.0001, tt); g.gain.exponentialRampToValueAtTime(pk, tt + Math.min(0.15, dur * 0.3));
      g.gain.setValueAtTime(pk, tt + Math.max(dur - 0.3, dur * 0.6)); g.gain.exponentialRampToValueAtTime(0.0001, tt + dur);
      o.connect(fl); o2.connect(fl); fl.connect(g); g.connect(dest);
      [o, o2, lf].forEach(function (n) { n.start(tt); n.stop(tt + dur + 0.05); });
    }
    // 主題動機奏一次。voice：'lyre'（里拉琴，主題動機原調）｜'horn'（號角，低八度、有八度疊奏）
    // unit：一個時值單位的秒數；回傳結束時間
    function playTheme(voice, t, opt) {
      opt = opt || {};
      var dest = opt.dest || (voice === 'horn' ? cueBus : themeBus), unit = opt.unit || (voice === 'horn' ? 0.32 : 0.22);
      var n = Math.min(opt.notes || THEME.notes.length, THEME.notes.length), at = 0;
      for (var i = 0; i < n; i++) {
        var nt = THEME.notes[i], last = i === n - 1;
        if (voice === 'horn') {
          var dur = nt.units * unit * (last ? 1.6 : 0.95) + 0.12;
          horn(dest, t + at * unit, midiHz(nt.midi - 12), dur, 0.15);
          if (last || i === 0) horn(dest, t + at * unit, midiHz(nt.midi - 24), dur, 0.1);
        } else lyre(dest, t + at * unit, nt.midi, C.LYRE_VEL * (i === 0 ? 1.1 : 1));
        at += nt.units;
      }
      return t + at * unit;
    }

    // ---------- 節拍來源：規則的 cycle.anchor（設計文件 8.1、8.4）----------
    // 內部一律用「累計相位」P：整數部分＝第幾個循環，小數部分＝p。外推模型 seg = {t, P, T, a, Tt}：
    //   從音訊時間 t 起循環長度 T(s) = T + a·(s − t)，到達目標 Tt（規則的 targetT）後停住；P(s) = P + ∫ ds ÷ T(s)。
    //   a = 0 就是設計文件的 p(t) = anchor.p + (t − anchor.t) ÷ anchor.T。a 由相鄰兩次 anchor 的 T 估出
    //   （規則每秒最多變 20%），讓 0.5 秒預排的誤差從最多約 25 ms 降到 1 ms 左右；剩下的誤差靠「取消重排」補。
    var seg = { t: t0, P: 0, T: T, a: 0, Tt: null };
    var segLast = null;                       // 上一次收到的 anchor（估斜率、判斷重複）
    function segTs(sg) {                      // T 到達目標的時間（不會到達 → Infinity）
      if (!sg.a || sg.Tt == null) return Infinity;
      var d = (sg.Tt - sg.T) / sg.a;
      return d > 0 ? sg.t + d : Infinity;
    }
    function Pof(s, sg) {
      sg = sg || seg;
      var ts = segTs(sg), u = Math.min(s, ts) - sg.t, P;
      if (Math.abs(sg.a) < 1e-7) P = sg.P + u / sg.T;
      else P = sg.P + Math.log(Math.max(1e-6, (sg.T + sg.a * u) / sg.T)) / sg.a;
      if (s > ts) P += (s - ts) / sg.Tt;
      return P;
    }
    function tAt(P, sg) {
      sg = sg || seg;
      var dP = P - sg.P, ts = segTs(sg), Pts = ts === Infinity ? Infinity : Pof(ts, sg) - sg.P;
      if (dP > Pts) return ts + (dP - Pts) * sg.Tt;
      if (Math.abs(sg.a) < 1e-7) return sg.t + dP * sg.T;
      return sg.t + sg.T * (Math.exp(sg.a * dP) - 1) / sg.a;
    }
    // 加速拉長（規則 BAR_ACCEL）：加速那組鼓有自己的時鐘 cycle.accel（速度固定、不跟最響一擊重來），只有鼓拍排程用它；最響一擊、配樂、預告照舊用上面的 seg。
    var acc = null;                           // {t0, T}，沒開＝null
    function Pbeat(s) { return acc ? (s - acc.t0) / acc.T : Pof(s); }
    function tBeat(P) { return acc ? acc.t0 + P * acc.T : tAt(P); }
    function takeAccel(cy, now) {
      var a = cy.accel, n = a && isFinite(a.t0) && a.T > 0 ? { t0: +a.t0, T: +a.T } : null;
      if (!n && !acc || n && acc && Math.abs(n.t0 - acc.t0) < 1e-6 && Math.abs(n.T - acc.T) < 1e-6) return;
      acc = n; killBeatsAfter(now + C.RESCHED_MARGIN, now);   // 換了時鐘：還沒響的鼓拍收掉重排，舊編號清掉
      for (var k in evs) if (k.charAt(0) === 'b') delete evs[k];
    }
    function Tof(s) { var ts = segTs(seg); return s >= ts ? seg.Tt : Math.max(0.5, seg.T + seg.a * (s - seg.t)); }

    // ---------- 拍點相位表：以規則為準 ----------
    // tables[k] = 第 k 層一個循環內所有拍點的相位（0..1，遞增）。規則有 beatPhases(k)（回傳陣列）或 beatPhases(k, n)（第 n 拍）
    // 就用它；只有 beatsBetween(a, b, game) 時，拿一個 T = 1 的假循環問一次；都沒有或格式不對，用自己的公式。
    var R = opts.rules || null;
    function getRules() { if (!R && typeof self !== 'undefined' && self.RissetRules) R = self.RissetRules; return R; }
    // 規則常數：優先用 update(state) 傳進來的 state.T，其次全域 RissetRules.T，都沒有才用本檔備援（A2）
    function RK() { var Rr = getRules(); return (lastState && lastState.T && typeof lastState.T === 'object') ? lastState.T : (Rr && Rr.T) || null; }
    // 殘響掩護（核心方向甲，docs/design/2026-11-10-core-direction-illusion.md 第 1 節）：規則 T.COVER_MODE === true 才開；
    // 規則沒有這個常數＝現行盲區版。開著時掩護窗（＝盲區時段）不壓低任何線，改成交接重合擊＋0.6 秒殘響尾巴。
    function coverMode() { var K = RK(); return !!(K && K.COVER_MODE === true); }
    // 層數：規則的 layerCount(hunted)（巡邏 4、追殺 5；追殺層數是 T.HUNT_LAYERS），都沒有才用備援
    function layerCount(hunted) { return (ill && ill.layers) ? ill.layers : baseLayerCount(hunted); }   // U 版試聽改層數
    function baseLayerCount(hunted) {
      var Rr = getRules(), K = RK();
      if (Rr && typeof Rr.layerCount === 'function') { try { var n = Rr.layerCount(!!hunted, K || undefined); if (isFinite(n) && n > 0) return n | 0; } catch (e) {} }
      if (hunted && K && isFinite(K.HUNT_LAYERS) && K.HUNT_LAYERS > 0) return K.HUNT_LAYERS | 0;
      var base = (K && isFinite(K.RISSET_LAYERS) && K.RISSET_LAYERS > 0) ? K.RISSET_LAYERS | 0 : C.LAYERS;
      return hunted ? base + 1 : base;
    }
    function nLayers() { return layerCount(false); }
    function ruleM() {
      var K = RK(), m = (K && isFinite(K.RISSET_M) && K.RISSET_M > 0) ? K.RISSET_M | 0 : C.M;
      if (ill && ill.u) { if (ill.v4) m = C.V4_M; if (ill.layers === 8) m = Math.max(2, Math.round(m / C.ILL_U8_M_DIV)); }   // 試聽頁的 V4、8 層
      return m;
    }
    function minGain() { var K = RK(); return (K && isFinite(K.BEAT_MIN_GAIN)) ? +K.BEAT_MIN_GAIN : C.MIN_GAIN; }
    // 第 k 層在相位 p 的音量：以規則的 layerGain 為準（追殺時 5 層都走鐘形），沒有規則才用備援鐘形
    // ---------- 加速感試聽（聲音測試頁專用；ill 全為預設時，所有分支都不走，輸出和以前逐樣本相同） ----------
    var ill = { timbre: false, bell: false, layers: 0, u: false, pitch: false, rise: false, roll: false, shep: false, v: false, fake: false, v3: false, v4: false, noHit: false, free: false, drive: null, huntInf: null };   // drive：試聽頁 setDrive 的值；null＝照遊戲 state.drive
    function ownBell(k, p, nL) { var K = RK(), sig = (K && K.BELL_SIGMA) || C.BELL_SIGMA; return bell((k + p) / nL, sig * nLayers() / nL); }
    function asymBell(x) { var d = x - C.ILL_CENTER, sg = d > 0 ? C.ILL_SIG_FAST : C.ILL_SIG_SLOW; return Math.exp(-(d / sg) * (d / sg)); }
    // S2：鐘形改成左右不對稱（偏快），再把每個瞬間的四層總和縮放回現行的總和——形狀照新的走，整體音量的起伏和現行一樣
    function illGain(k, p, hunted) {
      var nL = layerCount(hunted), sc = 0, sa = 0;
      for (var j = 0; j < nL; j++) { sc += ownBell(j, p, nL); sa += asymBell((j + p) / nL); }
      return sa > 0 ? asymBell((k + p) / nL) * sc / sa : 0;
    }
    function illTimbre(x) { return (ill.timbre || dnOn()) ? C.ILL_TIMBRE_X : x; }
    // ---------- 新鼓聲（鼓聲換皮，第 13.3 節第一步）----------
    // 只看遊戲傳進來的 state.T：還沒收到狀態時（建立後的第一次預排）規則檔的預設是 MOVES_MODE 開，會誤排成新鼓聲，?moves=0 開頭那段就不一樣了
    function dnOn() { var K = lastState && lastState.T; return !!(K && typeof K === 'object' && K.MOVES_MODE === true && K.DRUMS !== 'old') && !(ill && ill.u); }   // ?moves=0 一律舊鼓聲；試聽頁的試聽版優先
    var dnSlow = null, dnSlowSrc = null;
    function dnTab(k) {                 // 聲音第 j 條＝規則第 k = j − 1 層；k = −1 用第 0 層的隔拍（每個都是第 0 層的拍，所以對得齊）
      if (k >= 0) return tables[k];
      if (dnSlowSrc !== tables[0]) { dnSlowSrc = tables[0]; dnSlow = tables[0] ? tables[0].filter(function (v, i) { return i % 2 === 0; }) : null; }
      return dnSlow;
    }
    function dnGains(p, hunted) {
      var rg = function (k, pp) { return curGain(k, pp, hunted); };
      var D = driveNow(); if (D > 0) return driveG(p, hunted).g;   // 催促 DRIVE：多疊三條（期末企劃第 3 節）
      return newDrumGains(p, baseLayerCount(hunted), rg, dnLines(hunted));
    }
    function maskG() { var K = RK(); return (K && isFinite(K.MASK_GAIN)) ? +K.MASK_GAIN : 0.3; }
    // 催促 DRIVE（期末企劃 2026-11-15-final-gdd 第 3 節）：遊戲由規則算好放 state.drive（0.30～1.00，任何判定都不讀它）；沒有這個欄位＝關（0）。
    // 試聽頁用 setDrive 蓋過（null 才照 state）。只在新鼓聲時有作用
    // 12/15 被追時無限加速：開關（試聽頁 setHuntInf 蓋過常數）、條數、催促
    function huntInf() { var m = ill.huntInf != null ? ill.huntInf : C.HUNT_INF_MODE; return m === 'six' && movesOn() && dnOn(); }
    function dnLines(hunted) { return (hunted && huntInf()) ? Math.max(2, C.HUNT_INF_LINES | 0) : baseLayerCount(hunted) + 2; }
    function huntUrge() {               // 被發現起越來越急：urge0 → 1，HUNT_URGE_RISE 秒；取整給快取用
      if (hm.huntT0 == null) return null;
      var u0 = hm.urge0, r = C.HUNT_URGE_RISE > 0 ? clamp((ctx.currentTime - hm.huntT0) / C.HUNT_URGE_RISE, 0, 1) : 1, v = u0 + (1 - u0) * r, q = C.HUNT_URGE_STEP > 0 ? C.HUNT_URGE_STEP : 0;
      return q ? Math.min(1, Math.round(v / q) * q) : v;
    }
    function driveNow() {
      var d = ill.drive != null ? ill.drive : (lastState && lastState.drive);
      d = (typeof d === 'number' && isFinite(d)) ? Math.max(0, Math.min(1, d)) : 0;
      if (ill.drive == null && st.hunted && huntInf() && !acc) { var hu = huntUrge(); if (hu != null) return hu; }   // 被追：催促照被追的時間走（試聽頁 setDrive 仍優先）
      return (radar && radar.u > 0) ? radarDrive(d, radar.u) : d;   // 衛兵越近鼓越急：沒傳距離時 radar.u 一直是 0
    }
    // 衛兵越近鼓越急：距離來源＝試驗場 setRadar(公尺)，沒有就讀 state.radarDist；都沒有＝關。每幀在 update 裡平滑
    var radar = { over: null, dist: null, target: 0, u: 0, last: null };
    function radarStep(now) {
      var d = radar.over != null ? radar.over : (lastState && typeof lastState.radarDist === 'number' && isFinite(lastState.radarDist) ? lastState.radarDist : null);
      radar.dist = d; radar.target = d == null ? 0 : radarUrge(d);
      var dt = radar.last == null ? 0 : Math.max(0, now - radar.last); radar.last = now;
      if (radar.u === 0 && radar.target === 0) return;
      var tc = radar.target > radar.u ? C.RADAR_ATK : C.RADAR_REL;
      radar.u += (radar.target - radar.u) * (tc > 0 ? 1 - Math.exp(-dt / tc) : 1);
      if (radar.target === 0 && radar.u < 1e-3) radar.u = 0;
      if (music.urgeBuf) applyMusicLevels(0.08);   // 緊張版配樂跟著淡入淡出
    }
    // 同一個相位的各條常常同時有拍（多層節奏的拍是巢狀的），每拍又要算音量與音色：照（DRIVE、追殺、層數、門檻、相位）快取，DRIVE 一變就整個清掉
    var dCacheKey = '', dCache = {}, dCacheN = 0;
    function driveG(p, hunted) {
      var key = driveNow() + ':' + (hunted ? 1 : 0) + ':' + baseLayerCount(hunted) + ':' + maskG() + ':' + dnLines(hunted);
      if (key !== dCacheKey || dCacheN > 4000) { dCacheKey = key; dCache = {}; dCacheN = 0; }
      var r = dCache[p];
      if (!r) { r = dCache[p] = driveDrumGains(p, baseLayerCount(hunted), function (k, pp) { return curGain(k, pp, !!hunted); }, driveNow(), maskG(), dnLines(hunted)); dCacheN++; }
      return r;
    }
    function driveTimbre(j, p, nL, hunted) {   // 踩得上的拍（權重 w）→ 較低較厚；其他 → 較亮；都隨 DRIVE 從原本的框鼓過去
      var d = driveNow(), w = driveG(p, hunted).w[j] || 0;
      return C.ILL_TIMBRE_X + d * (w * (C.DRIVE_LOW_X - C.ILL_TIMBRE_X) + (1 - w) * (C.DRIVE_HIGH_X - C.ILL_TIMBRE_X));
    }
    function dnGain(j, p, t, c, hunted) {
      var gs = dnGains(p, hunted), nS = gs.length, g = gs[j];
      if (ill.free) return fGain(j, t, gs, hunted);   // 第三步試聽 G2、G3：那一擊與預告照時間表，每圈起點不再發生任何事
      if (acc) {                          // 加速拉長：衝進最響一擊的漸強、前後讓開都照最響一擊的圈，不照加速那圈
        if (hunted) return g;
        var ph = frac(Pof(t)), ch = Math.floor(Pof(t) + 1e-9);
        if (j === nS - 1 && ph >= C.ILL_ROLL_FROM) {
          var S1 = 0, g1 = 0; for (var q = 0; q < nS; q++) { S1 += gs[q]; g1 = Math.max(g1, gs[q]); }
          var t1 = Math.min(g1, C.DN_ROLL_CAP * S1) * C.DN_ROLL_MUL, u1 = (ph - C.ILL_ROLL_FROM) / (1 - C.ILL_ROLL_FROM);
          if (t1 > g) g = g > 0 ? g * Math.pow(t1 / g, u1) : t1 * u1;
        }
        if (coverMode()) { if (t - tAt(ch) < C.DN_CLEAR_AFTER) return 0; if (tAt(ch + 1) - t < C.DN_PRE) g *= Math.pow(10, C.DN_PRE_DB / 20); }
        return g;
      }
      if (j === nS - 1 && p >= C.ILL_ROLL_FROM && !hunted) {   // 每圈末最快那條越打越密衝進那一擊（U4；追殺時不做，第 18 節）
        var S = 0, gm = 0; for (var i = 0; i < nS; i++) { S += gs[i]; gm = Math.max(gm, gs[i]); }
        var g0 = dnGains(C.ILL_ROLL_FROM, hunted)[nS - 1], tgt = Math.min(gm, C.DN_ROLL_CAP * S) * C.DN_ROLL_MUL, u = (p - C.ILL_ROLL_FROM) / (1 - C.ILL_ROLL_FROM);
        if (tgt > g) g = g0 > 0 ? Math.max(g, g0 * Math.pow(tgt / g0, u)) : tgt * u;
      }
      if (coverMode() && !hunted) {     // 最響的一擊（每圈起點）拉回來（追殺時不做前後讓開，第 18 節）
        if (t - tAt(c) < C.DN_CLEAR_AFTER) return 0;
        if (tAt(c + 1) - t < C.DN_PRE) g *= Math.pow(10, C.DN_PRE_DB / 20);
      }
      return g;
    }
    // ---------- 第三步試聽 G2、G3：最響一擊自己的時間表（只有 setIllusion({ free: true }) 會走；遊戲不呼叫，輸出不變） ----------
    // 每一擊記成累計相位 P（哪一圈的哪一拍），一圈長度變了時刻跟著移（和現行釘在 p = 0 同一種做法，重排機制沿用）
    var fEv = [], fRng = 0, fP0 = 0, fN = 0;
    function fReset() { fEv = []; fRng = C.F_SEED | 0; fN = 0; fP0 = Pof(ctx.currentTime); }
    function fRand() { var a = fRng; a = a + 0x6D2B79F5 | 0; fRng = a; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
    function fSlowest(p) {              // 相位 p 時「踩得上的拍」（規則的層、音量 ≥ MASK_GAIN）裡最慢的那一層
      var K = RK(), mg = (K && isFinite(K.MASK_GAIN)) ? +K.MASK_GAIN : 0.3, nR = baseLayerCount(false);
      for (var k = 0; k < nR; k++) if (curGain(k, p, false) >= mg) return k;
      return 0;
    }
    function fAlignAfter(P0) {          // P0 之後第一個對齊點（那一拍是最慢那條踩得上的拍，所以所有踩得上的拍同時落下）
      var nR = baseLayerCount(false);
      if (tables.length < nR) refreshTables();
      for (var c = Math.floor(P0); c <= Math.floor(P0) + 3; c++) {
        var best = Infinity;
        for (var k = 0; k < nR; k++) {
          var tab = tables[k]; if (!tab) continue;
          for (var n = lowerBound(tab, P0 - c); n < tab.length; n++) if (fSlowest(tab[n]) === k) { best = Math.min(best, c + tab[n]); break; }
        }
        if (best < Infinity) return best;
      }
      return Infinity;
    }
    function fExtend(Pb) {              // 時間表排到累計相位 Pb 之後一擊
      var guard = 0;
      while ((!fEv.length || fEv[fEv.length - 1].P < Pb) && guard++ < 64) {
        var last = fEv.length ? fEv[fEv.length - 1] : null;
        var tgt = last ? last.P + C.F_GAP_MIN + (C.F_GAP_MAX - C.F_GAP_MIN) * fRand() : fP0 + C.F_FIRST;
        var P = fAlignAfter(tgt);
        if (!isFinite(P)) break;
        fEv.push({ P: P, id: 'h' + (++fN), target: tgt });
      }
    }
    function fAround(t) {               // t 時的上一擊（含剛好落在 t 的那一擊）與下一擊；時刻與預告開始照現在的外推算
      fExtend(Pof(t) + 2);
      var prev = null, next = null, prevT = null;
      for (var i = 0; i < fEv.length; i++) {
        var th = tAt(fEv[i].P);
        if (th <= t + 1e-6) { prev = fEv[i]; prevT = th; continue; }
        var from = prevT != null ? prevT : tAt(fP0);
        next = { t: th, id: fEv[i].id, P: fEv[i].P, rollFrom: th - Math.min(C.F_ROLL_LEAD, (th - from) / 2) };
        break;
      }
      return { prev: prev ? { t: prevT, id: prev.id, P: prev.P } : null, next: next };
    }
    function fGain(j, t, gs, hunted) {  // 新鼓聲第 j 條的音量：預告（最快那條漸強）、那一擊之後讓開、之前一起退，全部改看時間表
      var nS = gs.length, g = gs[j], a = fAround(t);
      if (hunted) return g;
      if (j === nS - 1 && a.next && t >= a.next.rollFrom) {
        var S = 0, gm = 0; for (var i = 0; i < nS; i++) { S += gs[i]; gm = Math.max(gm, gs[i]); }
        var g0 = dnGains(frac(Pof(a.next.rollFrom)), hunted)[nS - 1], tgt = Math.min(gm, C.DN_ROLL_CAP * S) * C.DN_ROLL_MUL, u = (t - a.next.rollFrom) / (a.next.t - a.next.rollFrom);
        if (tgt > g) g = g0 > 0 ? Math.max(g, g0 * Math.pow(tgt / g0, u)) : tgt * u;
      }
      if (coverMode()) {
        if (a.prev && t - a.prev.t < C.DN_CLEAR_AFTER) return 0;
        if (a.next && a.next.t - t < C.DN_PRE) g *= Math.pow(10, C.DN_PRE_DB / 20);
      }
      return g;
    }
    function fWindows(a, b) {
      fExtend(Pof(b) + 1); var out = [];
      for (var i = 0; i < fEv.length; i++) { var s = tAt(fEv[i].P); if (s + BL > a && s < b) out.push({ s: s, e: s + BL, id: fEv[i].id }); }
      return out;
    }
    function fInfo(t) {                 // 面板：上一擊、下一擊、預告開始、間隔（圈）
      var a = fAround(t);
      return { prevT: a.prev ? a.prev.t : null, prevId: a.prev ? a.prev.id : null, nextT: a.next ? a.next.t : null, nextId: a.next ? a.next.id : null,
        rollFrom: a.next ? a.next.rollFrom : null, gapCyc: a.prev && a.next ? +(a.next.P - a.prev.P).toFixed(2) : null, blindLen: BL };
    }
    function scheduleBeatsNew(from, end, ws) {
      var Pa = Pbeat(from), Pb = Pbeat(end), nL = layerCount(st.hunted), nB = dnLines(st.hunted), nS = nB + (driveNow() > 0 ? 3 : 0);   // 被追時無限加速：nB = 6 條   // DRIVE：多疊三條（追殺時也疊；「逃」走脈衝不經這裡，「躲」的悶住照樣疊上去）
      if (tables.length < nL) refreshTables();
      var M0 = tables[0] ? tables[0].length : ruleM();
      while (tables.length < nS - 1) tables.push(ownTable(tables.length, M0));   // 最上面那條：規則表再往上一層（拍數照第 0 層擴展）；DRIVE 時再多三層
      for (var j = 0; j < nS; j++) {
        var k = j - 1, tab = dnTab(k);
        if (!tab) continue;
        for (var c = Math.floor(Pa); c <= Math.floor(Pb); c++) {
          for (var n = lowerBound(tab, Pa - c); n < tab.length && c + tab[n] < Pb; n++) {
            var nn = k < 0 ? n * 2 : n, key = 'b' + c + ':' + k + ':' + nn;
            if (evs[key]) continue;
            var p = tab[n], P = c + p, t = tBeat(P);
            if (t < from || t >= end || inWins(t, ws) || gateR.forced) continue;
            var g = dnGain(j, p, t, c, st.hunted);
            if (steadyOn()) g *= C.STEADY_FAST_MUL;   // 12/28 穩鼓：加速的這組退到後面
            if (hm.mode !== 'none' || hm.back) { var hk = hideKeep(k, p, st.hunted); g *= hk * rissetFade(t); if (hk < 1 && g < C.HIDE_OTHER_MIN) continue; }   // 第 18 節：躲、甩掉
            if (g < C.DN_MIN_GAIN || (j >= nB && g < C.DRIVE_MIN_GAIN)) continue;   // DRIVE 疊上去的快層門檻較高（太密）
            var le = log ? { type: 'beat', k: k, n: nn, c: c, t: t, p: p, g: g, drums: 'new' } : null;
            if (le) log.push(le);
            var xT = steadyOn() ? C.DRIVE_HIGH_X : driveNow() > 0 ? driveTimbre(j, p, nL, st.hunted) : C.ILL_TIMBRE_X;   // 13.2 試聽：踩得上的拍換較低較厚的鼓、疊上去的快層較亮
            (function (g, x) { addEvent(key, P, movesOn() ? beatBus : rhythmBus, function (tt, out) { playHit(out, x, tt, g * accelUp()); }, true, le, true); })(g, xT);
          }
        }
      }
    }
    // U1：6 層、左右對稱的鐘形，每個瞬間把總和縮放回現行（規則的 4 層）總和——整體音量和現行一樣，只是分給更多條鼓
    function uCS() { return ill.layers === 8 ? [C.ILL_U8_CENTER, C.ILL_U8_SIG] : [C.ILL_U_CENTER, C.ILL_U_SIG]; }
    function uBase(k, p, nL) { var cs = uCS(), d = ((k + p) / nL - cs[0]) / cs[1]; return Math.exp(-d * d); }
    function uGains(p, hunted) {
      var nL = layerCount(hunted), nC = baseLayerCount(hunted), sc = 0, sa = 0, g = [], j;
      for (j = 0; j < nC; j++) sc += curGain(j, p, hunted);
      for (j = 0; j < nL; j++) { g.push(uBase(j, p, nL)); sa += g[j]; }
      for (j = 0; j < nL; j++) g[j] = sa > 0 ? g[j] * sc / sa : 0;
      return g;
    }
    function uGain(k, p, hunted) {
      var g = uGains(p, hunted), nL = g.length;
      if (ill.roll && k === nL - 1 && p >= C.ILL_ROLL_FROM) {   // U4：最快那條不淡出，從原本的音量依 dB 等速漸強到最大聲那條
        var g0 = uGains(C.ILL_ROLL_FROM, hunted)[nL - 1], gm = Math.max.apply(null, g), u = (p - C.ILL_ROLL_FROM) / (1 - C.ILL_ROLL_FROM);
        return g0 > 0 ? g0 * Math.pow(gm / g0, u) : gm * u;
      }
      return g[k] || 0;
    }
    // ---------- 第三輪 V1～V3：最響一擊的時間表 ----------
    var vEv = [], vRng = null, vFrom = 0;
    function vRand() { var a = vRng; a = a + 0x6D2B79F5 | 0; vRng = a; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
    function vReset(now) { vEv = []; vRng = C.V_SEED | 0; vFrom = now; }
    function slowestAud(p) {            // 目前音量在 −12 dB 以內、最慢的那一條
      var g = uGains(p, false), mx = Math.max.apply(null, g), thr = mx * Math.pow(10, C.ILL_AUDIBLE_DB / 20);
      for (var k = 0; k < g.length; k++) if (g[k] >= thr) return k;
      return 0;
    }
    // 每圈裡哪一段由哪一條當「聽得到的最慢那條」：p 每 0.002 取一點算一次，切成幾段（層數、鐘形不變就重用）
    var alignSeg = null, alignKey = '';
    function alignSegs() {
      var key = layerCount(false) + ':' + uCS().join(':') + ':' + ruleM();
      if (alignSeg && alignKey === key) return alignSeg;
      var segs = [], cur = null;
      for (var i = 0; i <= 500; i++) { var p = Math.min(i / 500, 1 - 1e-9), k = slowestAud(p); if (!cur || cur.k !== k) { if (cur) cur.p1 = p; cur = { k: k, p0: p, p1: 1 }; segs.push(cur); } }
      alignSeg = segs; alignKey = key; return segs;
    }
    function alignAfter(t0) {           // t0 之後第一個對齊點
      var nL = layerCount(false), P0 = Pof(t0), c0 = Math.floor(P0), segs = alignSegs();
      if (tables.length < nL) refreshTables();
      for (var c = c0; c <= c0 + 3; c++) {
        var best = Infinity;
        for (var j = 0; j < segs.length; j++) {
          var sg = segs[j], tab = tables[sg.k]; if (!tab) continue;
          for (var n = lowerBound(tab, Math.max(sg.p0, P0 - c)); n < tab.length && tab[n] < sg.p1; n++) {
            var t = tAt(c + tab[n]); if (t >= t0) { if (t < best) best = t; break; }
          }
        }
        if (best < Infinity) return best;
      }
      return Infinity;
    }
    function vExtend(b) {               // 時間表排到 b 之後一次
      var sc = Tof(ctx.currentTime) / 12, guard = 0;
      while ((!vEv.length || vEv[vEv.length - 1].t < b) && guard++ < 64) {
        var last = vEv.length ? vEv[vEv.length - 1] : null, from = last ? last.t : vFrom;
        var target = from + sc * (C.V_GAP_MIN + (C.V_GAP_MAX - C.V_GAP_MIN) * vRand());
        var t = alignAfter(target), r = vRand();
        var fake = !(last && last.fake) && r < C.V_FAKE_P;
        var n = 0, q = from + 1e-4; while (n < 200) { q = alignAfter(q); if (!(q < t - 1e-4)) break; n++; q += 1e-4; }
        vEv.push({ t: t, fake: fake, gap: n + 1, dt: t - from });
        if (log) log.push({ type: 'vEvent', t: t, fake: fake, target: target, gap: n + 1 });
      }
    }
    function vReal(e) { return !(ill.fake && e.fake); }
    function vEventAt(t) {              // t 落在哪一次預告裡（[那一擊 − V_ROLL_LEAD, 那一擊)）
      vExtend(t + C.V_ROLL_LEAD + 1);
      for (var i = 0; i < vEv.length; i++) if (t >= vEv[i].t - C.V_ROLL_LEAD && t < vEv[i].t) return vEv[i];
      return null;
    }
    function vNear(t, a, b) {           // 前後 [t−a, t+b) 內有沒有真的那一擊
      vExtend(t + a + 1);
      for (var i = 0; i < vEv.length; i++) if (vReal(vEv[i]) && t >= vEv[i].t - a && t < vEv[i].t + b) return vEv[i];
      return null;
    }
    // 預告：最快那條在那一擊之前 V_ROLL_LEAD 秒起，依 dB 等速從原本的音量漸強到終點；假的到最後 V_FAKE_BACK 秒退回原本的音量
    function vGain(t, k, p, g) {
      var nL = layerCount(st.hunted), e;
      if (ill.v3 && k !== nL - 1) {      // V3：那一擊前 V3_CLEAR 秒讓開；前後一秒內退 V3_AROUND_DB
        if (vNear(t, C.V3_CLEAR, 0)) return 0;
        if (vNear(t, 1, 1)) g *= Math.pow(10, C.V3_AROUND_DB / 20);
      }
      if (ill.v3 && k === nL - 1 && vNear(t, C.V3_CLEAR, 0)) return 0;
      if (k !== nL - 1 || !(e = vEventAt(t))) return g;
      var gs = uGains(p, st.hunted), S = 0, gm = 0;
      for (var j = 0; j < gs.length; j++) { S += gs[j]; gm = Math.max(gm, gs[j]); }
      var tgt = Math.min(gm, C.V_ROLL_CAP * S) * (ill.v3 ? C.V3_ROLL_MUL : 1), u = (t - (e.t - C.V_ROLL_LEAD)) / C.V_ROLL_LEAD;
      if (!vReal(e)) { var uf = (C.V_ROLL_LEAD - C.V_FAKE_BACK) / C.V_ROLL_LEAD; if (u > uf) u = uf * (1 - (t - (e.t - C.V_FAKE_BACK)) / C.V_FAKE_BACK); }
      if (tgt <= g) return g;
      return g > 0 ? g * Math.pow(tgt / g, u) : tgt * u;
    }
    // V4 三對二：第 k 條鼓每六拍一組，第 0、2、4 拍多一下低鼓（強拍 A，一組三下），第 0、3 拍多一下拍手（強拍 B，一組兩下）；
    // 音量＝那條鼓本身照鐘形的音量 × 係數（不吃預告的漸強），所以跟著那條鼓一起加速、進退場，也不會比最大聲那條主鼓大
    function v4Accents(key, P, t, k, n, p, nL) {
      var g0 = beatGain(k, p, st.hunted) * C.V4_SCALE, gMin = C.ILL_U_MIN_GAIN, m = n % 6, dest = movesOn() ? beatBus : rhythmBus;
      if (ill.v3 && vNear(t, C.V3_CLEAR, 0)) return;
      var specs = [];
      if (m % 2 === 0) specs.push(['A', C.V4_ACC_A_X, g0 * C.V4_ACC_A, C.V4_ACC_A_PM]);
      if (m % 3 === 0) specs.push(['B', C.V4_ACC_B_X, g0 * C.V4_ACC_B, 0]);
      specs.forEach(function (sp) {
        if (sp[2] < gMin || evs[key + sp[0]]) return;
        var le = log ? { type: 'accent', which: sp[0], k: k, n: n, t: t, g: sp[2] } : null; if (le) log.push(le);
        addEvent(key + sp[0], P, dest, function (tt, out) { playHit(out, sp[1], tt, sp[2] * accelUp(), sp[3]); }, true, le);
      });
    }
    function vWindows(a, b) {
      vExtend(b + 1); var out = [];
      for (var i = 0; i < vEv.length; i++) { var e = vEv[i]; if (vReal(e) && e.t + BL > a && e.t < b) out.push({ s: e.t, e: e.t + BL }); }
      return out;
    }
    // U2／U3：每條鼓的音高倍數。第 c 輪的第 k 層到下一輪變成第 k+1 層，所以「同一條鼓」＝ c − k 不變；新進場的那條拿下一個音高
    function illPitch(c, k, p, nL) {
      var m = 1;
      if (ill.pitch) { var i = ((c - k) % 3 + 3) % 3; m *= C.ILL_PITCH[i]; }
      if (ill.rise) m *= Math.pow(2, C.ILL_RISE_ST / 12 * (k + p) / nL);
      return m;
    }
    function illusionInfo(t) {           // 面板讀數：最大聲那一層、聽得到的最快那一層的速度（每分鐘幾拍），以及各層 dB
      t = t == null ? ctx.currentTime : t;
      var T = Tof(t), p = frac(Pof(t)), nL = layerCount(st.hunted), f0 = ruleM() * Math.LN2 / T, gs = [], mx = 0, iMax = 0, k;
      for (k = 0; k < nL; k++) { var g = beatGain(k, p, st.hunted); gs.push(g); if (g > mx) { mx = g; iMax = k; } }
      var thr = mx * Math.pow(10, C.ILL_AUDIBLE_DB / 20), iFast = iMax;
      for (k = 0; k < nL; k++) if (gs[k] >= thr && k > iFast) iFast = k;
      var bpm = function (kk) { return 60 * f0 * Math.pow(2, kk + p); };
      var nAud = 0; for (k = 0; k < nL; k++) if (gs[k] >= thr && gs[k] > 0) nAud++;
      var pe = 1 - 1e-6, ge = [], me = 0; for (k = 0; k < nL; k++) { ge.push(beatGain(k, pe, st.hunted)); me = Math.max(me, ge[k]); }
      var endDb = me > 0 && ge[nL - 1] > 0 ? +(20 * Math.log10(ge[nL - 1] / me)).toFixed(1) : -99;   // 循環結尾那一刻最快那條（相對最大聲那條）
      return { T: +T.toFixed(2), p: +p.toFixed(3), loudBpm: Math.round(bpm(iMax)), fastBpm: Math.round(bpm(iFast)), audible: nAud, endDb: endDb, layers: nL,
        layersDb: gs.map(function (g) { return mx > 0 && g > 0 ? +(20 * Math.log10(g / mx)).toFixed(1) : -99; }),
        timbre: ill.timbre, bell: ill.bell, v: ill.v ? vInfo(t) : null, free: ill.free ? fInfo(t) : null };
    }
    function vInfo(t) {                 // 下一次最響一擊（或假的）還有幾秒、真假、隔幾個對齊點；上一次的時間
      vExtend(t + 30); var nx = null, last = null;
      for (var i = 0; i < vEv.length; i++) { if (vEv[i].t > t) { nx = vEv[i]; break; } last = vEv[i]; }
      return { nextIn: nx ? +(nx.t - t).toFixed(2) : null, nextReal: nx ? vReal(nx) : null, nextGap: nx ? nx.gap : null, nextDt: nx ? +nx.dt.toFixed(2) : null,
        lastT: last ? last.t : null, lastReal: last ? vReal(last) : null };
    }
    function beatGain(k, p, hunted) {
      if (ill.u) return uGain(k, p, hunted);         // 第二輪試聽 U1～U4（只有聲音測試頁會開）
      if (ill.bell) return illGain(k, p, hunted);   // 加速感試聽 S2／S3（只有聲音測試頁會開）
      return curGain(k, p, hunted);
    }
    function curGain(k, p, hunted) {                 // 現行：規則的 layerGain，層數用規則的（不受 U 版改層數影響）
      var Rr = getRules(), K = RK();
      if (Rr && typeof Rr.layerGain === 'function') { try { var g = Rr.layerGain(k, p, hunted, K || undefined); if (isFinite(g)) return g; } catch (e) {} }
      var nL = baseLayerCount(hunted), sig = (K && K.BELL_SIGMA) || C.BELL_SIGMA;
      return bell((k + p) / nL, sig * baseLayerCount(false) / nL);         // 備援：層距隨層數縮，σ 同比例
    }
    var tables = [], tabFromRules = false, tabTried = null, tabTriedT = null, tabTriedK = null;   // tabTried：上次試過的規則物件（規則沒給拍點表時不要每幀重試）
    function ownTable(k, M) { var K = RK(), ret = !!(K && K.BAR_RETURN), Mk = (M || ruleM()) * Math.pow(2, k), a = []; for (var n = 0; n < Mk; n++) a.push(ret ? Math.sqrt(1 + 3 * n / Mk) - 1 : log2(1 + n / Mk)); return a; }
    function validTab(a) {
      if (!a || a.length < 2) return false;
      for (var i = 0; i < a.length; i++) if (!(isFinite(a[i]) && a[i] >= 0 && a[i] < 1) || (i && a[i] <= a[i - 1])) return false;
      return true;
    }
    function rulesTables(nk) {
      var Rr = getRules(), out = [], i, k;
      if (!Rr) return null;
      try {
        if (typeof Rr.beatPhases === 'function') {
          for (k = 0; k < nk; k++) {
            var r = Rr.beatPhases(k, undefined, RK() || undefined), tab;   // 帶遊戲狀態：每圈拍數讀 state.T.RISSET_M（新鼓聲第二步是 6）
            if (r && typeof r === 'object' && typeof r.length === 'number') tab = Array.prototype.slice.call(r);
            else { tab = []; for (i = 0; i < 8192; i++) { var v = Rr.beatPhases(k, i); if (typeof v !== 'number' || !isFinite(v) || v >= 1 - 1e-12) break; tab.push(v); } }
            out.push(validTab(tab) ? tab : null);
          }
          if (out[0]) return out;
        }
        if (typeof Rr.beatsBetween === 'function') {
          var fake = { time: 0, phase: 'play', alarm: 0, hunted: true, T: Rr.T || {},   // hunted：連追殺的第 5 層一起問
                       cycle: { T: 1, targetT: 1, t0: 0, p: 0, index: 0, blind: false, anchor: { t: 0, p: 0, T: 1 } } };
          var list = Rr.beatsBetween(0, 1 - 1e-9, fake, { includeQuiet: true, includeBlind: true }) || [];
          out = []; for (k = 0; k < nk; k++) out.push([]);
          for (i = 0; i < list.length; i++) {
            var b = list[i]; if (!b) continue;
            var kk = b.k != null ? b.k : b.layer, ph = isFinite(b.p) ? b.p : (isFinite(b.phase) ? b.phase : b.t);
            if (kk >= 0 && kk < nk && isFinite(ph)) out[kk].push(frac(ph));
          }
          for (k = 0; k < nk; k++) { out[k].sort(function (x, y) { return x - y; }); if (!validTab(out[k])) out[k] = null; }
          if (out[0]) return out;
        }
      } catch (e) {}
      return null;
    }
    function refreshTables() {
      if (ill && ill.u) { tabFromRules = false; tables = []; var nU = layerCount(false), MU = ruleM(); for (var ku = 0; ku < nU; ku++) tables.push(ownTable(ku, MU)); return; }   // 試聽版：自己的表（V4 六拍、8 層減半）
      var nk = Math.max(layerCount(true), nLayers()), rt = rulesTables(nk) || [];   // 含追殺的額外層
      tabFromRules = !!rt[0];
      var M0 = rt[0] ? rt[0].length : ruleM();          // 規則沒給的層照最慢層拍數擴展
      tables = [];
      for (var k = 0; k < nk; k++) tables.push(rt[k] || ownTable(k, M0));
    }
    refreshTables();
    function lowerBound(a, v) { var lo = 0, hi = a.length; while (lo < hi) { var m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; }

    // ---------- 盲區預測 ----------
    // 巡邏／追殺：每個循環開頭（相位跳回 0）起 BL 秒。警戒（bassMode）：兩個低音拍正中央 BLB 秒。
    // 規則若匯出 blindWindows(a, b, game) 就以它為準。suppress：規則說「不是盲區」而預測說是的時段（以規則為準，排除）。
    var BLB = BL, bassMode = false, lastState = null, suppress = [], mismN = 0;
    var fakeC = {};                           // 假驟降：累計相位的循環編號 c → 那一輪開頭的交接是假的（沒有盲區）
    function windowsBetween(a, b) {
      if (ill && ill.noHit) return [];      // V0（第 12 節）：不放最響的一擊——沒有窗，就沒有重合擊、迴盪、變亮，鼓也不會被窗擋掉
      if (ill && ill.v) return vWindows(a, b);     // 第三輪試聽：最響的一擊照 V 的時間表，不在循環起點
      if (ill && ill.free && dnOn() && !st.hunted) return fWindows(a, b);   // 第三步試聽 G2、G3：最響一擊照自己的時間表
      var out = [], i, Rr = getRules();
      if (Rr && typeof Rr.blindWindows === 'function' && lastState) {
        try {
          var r = Rr.blindWindows(a, b, lastState);
          if (r && r.length != null) {
            for (i = 0; i < r.length; i++) {
              var w = r[i]; if (!w) continue;
              // 規則的格式是 {from, to, kind}（11/10 才匯出）；以前只認 s/e、start/end、陣列，from/to 全被丟掉，
              // 結果整份清單是空的：舊版的靜音只能等 cycle.blind 連兩幀不一致才強制（晚、T 在變時還會漏），掩護版的重合擊與殘響從沒排上。
              var s0 = w.from != null ? w.from : (w.s != null ? w.s : (w.start != null ? w.start : w[0]));
              var e0 = w.to != null ? w.to : (w.e != null ? w.e : (w.end != null ? w.end : w[1]));
              if (isFinite(s0) && isFinite(e0) && e0 > s0) out.push({ s: +s0, e: +e0, kind: w.kind || null });
            }
            if (out.length || !r.length) return filterSup(out);
            // 規則回了東西但一筆都讀不懂：退回本檔自己的預測，不要變成「沒有盲區」
          }
        } catch (e) {}
      }
      if (bassMode) {
        var per = st.bassPeriod, an = st.gridAnchor, half = BLB / 2;
        for (var m = Math.max(0, Math.floor((a - an) / per - 0.5) - 1); out.length < 64; m++) {
          var mid = an + (m + 0.5) * per;
          if (mid - half >= b) break;
          if (mid + half > a) out.push({ s: mid - half, e: mid + half });
        }
      } else {
        for (var c = Math.floor(Pof(a - BL)); out.length < 64; c++) {
          var s1 = tAt(c);
          if (s1 >= b) break;
          if (fakeC[c]) continue;                // 假驟降：照常交接，沒有盲區
          if (s1 + BL > a) out.push({ s: s1, e: s1 + BL });
        }
      }
      // 規則給的目前／下一段盲區（cycle.blindFrom／blindTo）最準：和它重疊的預測時段換成規則的值
      var cy = lastState && lastState.cycle;
      if (cy && isFinite(cy.blindFrom) && isFinite(cy.blindTo) && cy.blindTo > cy.blindFrom) {
        for (i = 0; i < out.length; i++) if (Math.abs(out[i].s - cy.blindFrom) < 0.3) { out[i] = { s: +cy.blindFrom, e: +cy.blindTo }; break; }
      }
      return filterSup(out);
    }
    function filterSup(ws) {
      if (!suppress.length) return ws;
      return ws.filter(function (w) { for (var i = 0; i < suppress.length; i++) if (w.s < suppress[i].e && w.e > suppress[i].s) return false; return true; });
    }
    function inWins(t, ws, pad) {
      pad = pad || 0;
      for (var i = 0; i < ws.length; i++) if (t >= ws[i].s - pad && t < ws[i].e + pad) return ws[i];
      return null;
    }

    // ---------- 盲區 gate：照預測的時段精準排程，時段變了就從安全點起重排 ----------
    // base：平時的值（預設 1；亮度濾波的 gain 平時 0、盲區前升到 floor = BRIGHT_DB）
    function Gate(param, floor, fall, rise, base) { this.p = param; this.floor = floor; this.fall = fall; this.rise = rise; this.base = base == null ? 1 : base; this.done = []; this.forced = false; }
    Gate.prototype.plan = function (ws, now) {
      if (this.forced) return;
      var g = this, cut = now + 0.02, i;
      for (i = 0; i < g.done.length; i++) {        // 進行中的時段不動，從它結束（含回升）之後才重排
        var d = g.done[i];
        if (d.s - g.fall <= cut && cut < d.e + g.rise) cut = d.e + g.rise + 0.001;
      }
      var A = g.done.filter(function (w) { return w.s - g.fall >= cut; });
      var B = ws.filter(function (w) { return w.s - g.fall >= cut; });
      var same = A.length === B.length;
      for (i = 0; same && i < A.length; i++) same = Math.abs(A[i].s - B[i].s) < C.RESCHED_TOL && Math.abs(A[i].e - B[i].e) < C.RESCHED_TOL;
      if (same) return;
      var p = g.p, base = g.base;
      p.cancelScheduledValues(cut); p.setValueAtTime(base, cut);
      for (i = 0; i < B.length; i++) {
        p.setValueAtTime(base, B[i].s - g.fall); p.linearRampToValueAtTime(g.floor, B[i].s);
        p.setValueAtTime(g.floor, B[i].e); p.linearRampToValueAtTime(base, B[i].e + g.rise);
      }
      g.done = g.done.filter(function (w) { return w.s - g.fall < cut && w.e + g.rise > now - 2; }).concat(B);
    };
    Gate.prototype.force = function (blind, now) {   // 以規則的 cycle.blind 為準：立刻靜音／打開
      var p = this.p;
      if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(now); else p.cancelScheduledValues(now);
      p.setTargetAtTime(blind ? this.floor : this.base, now, blind ? 0.015 : this.rise / 3);
      this.forced = blind;
      this.done = blind ? [] : [{ s: now - 1, e: now + this.rise }];
    };
    var gateR = new Gate(gate.gain, C.GATE_FLOOR, C.GATE_FALL, C.GATE_RISE);
    // 盲區前的亮度（11/08）：和 gateR 同一份預測時段，所以假驟降（沒有盲區）不會變亮；盲區結束後 10 ms 內回 0 dB
    var gateB = new Gate(bright.gain, C.BRIGHT_DB, C.BRIGHT_LEAD, 0.01, 0);
    // 殘響掩護（11/10）：同一個 Gate，只是「窗內值」比平時高——掩護窗內把節奏殘響的送量與輸出推上去，窗結束 COVER_VERB_RELEASE 秒內收回。
    // 現行盲區版傳空時段，兩個都停在平時值。
    var gateVS = new Gate(verbSend.gain, C.COVER_VERB_SEND, C.COVER_VERB_LEAD, C.COVER_VERB_RELEASE, verbSend.gain.value);
    var gateVO = new Gate(verbOut.gain, C.COVER_VERB_OUT, C.COVER_VERB_LEAD, C.COVER_VERB_RELEASE, verbOut.gain.value);
    var gateVD = new Gate(verbDuck.gain, C.COVER_VERB_DUCK, 0.06, C.COVER_VERB_DUCK_RISE, 1);   // 時段＝[窗結束, 窗結束 + DUCK_SEC]
    var lastCover = false;
    // 新訊號強調（裁決 7.9）：區號一律讀規則的 state.zone；換了一局（state 換成新物件）就重來
    var intro = { game: null, zone: -1, hitsLeft: 0, bassDone: false, bassFrom: Infinity, bassUntil: -Infinity };
    function introGain() { return Math.pow(10, (+C.INTRO_BOOST_DB || 0) / 20); }
    // ---------- 木馬（HORSE_MODE）：腹中低通、木馬共鳴 ----------
    function horseOn() { var K = RK(); return !!(K && K.HORSE_MODE === true); }
    var horse = { inBelly: false, dist: Infinity, lp: 'off', lpForce: null, lastBoom: null, posSet: false, deep: false, introStep: 0 };
    var horseBus = ctx.createGain(); horseBus.gain.value = 1;
    var horsePan = ctx.createPanner(); horsePan.panningModel = 'HRTF'; horsePan.distanceModel = 'linear'; horsePan.rolloffFactor = 0;   // 只管方向，距離衰減由 horseBoomGain 算
    horseBus.connect(horsePan); horsePan.connect(master);   // 接 master（經總輸出壓縮器，防爆音；試過繞過壓縮器，量起來沒差）
    function horseBoom(dest, t, g) {      // 空心木馬跟著那一擊「轟」：木質低鳴 180～400 Hz＋600～900 Hz 木板聲
      g *= C.HORSE_BOOM_MIX; t += C.HORSE_BOOM_DELAY;   // 空心木箱被敲之後才共振起來：晚一點響，不和重合擊搶同一個峰值
      // 11/11 錄音工具實測：指數衰減的「轟」峰值高、平均低，要守「不比重擊響」就厚不起來（兩次錄音峰值差到 1.4 dB，餘裕太薄）。
      // 改成平的包絡：HORSE_BOOM_RISE 秒推上去、維持到 HORSE_BOOM_HOLD、HORSE_BOOM_END 收掉。同樣的峰值，量「那一擊後 0.5 秒」的能量多很多。
      var w = ctx.createGain(); w.connect(dest);
      w.gain.setValueAtTime(0, t); w.gain.linearRampToValueAtTime(g, t + C.HORSE_BOOM_RISE);
      w.gain.setValueAtTime(g, t + C.HORSE_BOOM_HOLD); w.gain.linearRampToValueAtTime(0, t + C.HORSE_BOOM_END);
      var L = 3;   // 各成分自己慢慢衰減（3 秒才到 −80 dB），形狀交給外層平包絡 w 決定
      tone(w, t, 'sine', 330, 200, 0.45, 0.6, 0.004, L);
      tone(w, t, 'triangle', 380, 300, 0.35, 0.45, 0.004, L);
      noise(w, t, 'bandpass', 380, 1.0, 0.5, 0.004, L);
      noise(w, t, 'bandpass', 750, 1.4, 0.5, 0.004, L);   // 木板 600～900 Hz
      tone(w, t, 'sine', 820, 760, 0.05, 0.12, 0.004, L);
    }
    // C3 結尾：horse_signal 的聲音（共鳴、落地、主題）全走 sigBus，演出被跳過時 stopHorseSignal() 一次收掉；那一擊本身照常走節奏線
    var sigBus = ctx.createGain(); sigBus.gain.value = 1; sigBus.connect(master);
    function stopHorseSignal(fade) {
      var now = ctx.currentTime, d = fade == null ? C.HORSE_SIGNAL_FADE : Math.max(0.01, +fade);
      sigBus.gain.cancelScheduledValues(now); sigBus.gain.setValueAtTime(sigBus.gain.value, now); sigBus.gain.linearRampToValueAtTime(0, now + d);
      if (log) log.push({ type: 'horseSignalStop', t: now });
    }
    function horseLand(t, k) {            // 一個人從暗門落到石地上：悶的一聲＋一點碎石（輕，k 越後面越輕一點）
      noise(sigBus, t, 'lowpass', 420, 0.8, 0.22 * k, 0.003, 0.14);
      tone(sigBus, t, 'sine', 130, 80, 0.08, 0.2 * k, 0.002, 0.16);
      noise(sigBus, t + 0.03, 'bandpass', 2200, 1.5, 0.05 * k, 0.002, 0.05);
    }
    function bellyCut() { return horse.deep ? C.BELLY_DEEP_HZ : C.BELLY_LOWPASS_HZ; }   // 目前該用的腹中截止頻率（只剩低鼓／隔著木板）
    function bellyDeep(on, now) {         // 腹中導覽第 1、2 步：只剩低鼓；第 3 步起放回隔著木板的 1200 Hz
      on = !!on; if (on === horse.deep) return;
      horse.deep = on;
      if (horse.lp === 'on') {
        var d = on ? C.BELLY_DEEP_IN : C.BELLY_DEEP_RELAX;
        [bellyLP.frequency, bellyLP2.frequency].forEach(function (f) { f.cancelScheduledValues(now); f.setValueAtTime(f.value, now); f.exponentialRampToValueAtTime(bellyCut(), now + d); });
      }
      if (log) log.push({ type: 'bellyDeep', t: now, on: on });
    }
    function bellyLPOn(now) {
      if (horse.lp === 'on') return;
      horse.lp = 'on';
      [bellyLP.frequency, bellyLP2.frequency].forEach(function (f) { f.cancelScheduledValues(now); f.setValueAtTime(bellyCut(), now); });
      rhythmDry.gain.cancelScheduledValues(now); rhythmDry.gain.setTargetAtTime(0, now, 0.02);
      bellyWet.gain.cancelScheduledValues(now); bellyWet.gain.setTargetAtTime(1, now, 0.02);
    }
    function bellyLPOpen(t) {             // 暗門打開：低通在 BELLY_OPEN_SEC 內打開，全頻的鼓聲湧進來，之後切回乾路徑
      if (horse.lp !== 'on') return;
      horse.lp = 'off';
      var now = ctx.currentTime, t0 = Math.max(now, t || now), te = t0 + C.BELLY_OPEN_SEC;
      var from = bellyCut(); horse.deep = false;   // 從目前的截止頻率打開（第 1、2 步就被打開時從只剩低鼓直接湧進來）
      [bellyLP.frequency, bellyLP2.frequency].forEach(function (f) { f.cancelScheduledValues(now); f.setValueAtTime(from, now); f.setValueAtTime(from, t0); f.exponentialRampToValueAtTime(18000, te); });
      rhythmDry.gain.cancelScheduledValues(now); rhythmDry.gain.setValueAtTime(rhythmDry.gain.value, now); rhythmDry.gain.setValueAtTime(0, te); rhythmDry.gain.linearRampToValueAtTime(1, te + 0.05);
      bellyWet.gain.cancelScheduledValues(now); bellyWet.gain.setValueAtTime(bellyWet.gain.value, now); bellyWet.gain.setValueAtTime(1, te); bellyWet.gain.linearRampToValueAtTime(0, te + 0.05);
      if (log) log.push({ type: 'bellyOpen', t: t0 });
    }
    function horseUpdate(s, now) {        // 每幀：木馬位置、玩家距離、在不在腹中、低通狀態（只讀規則的 state，不自己算）
      var on = horseOn(), pl = s.player, H = s.level && s.level.horse;
      horse.inBelly = !!(on && pl && pl.inBelly);
      if (on && H && pl && isFinite(pl.x) && isFinite(pl.z)) {
        var hx = (H.x0 + H.x1) / 2, hz = (H.z0 + H.z1) / 2;
        horse.dist = Math.hypot(pl.x - hx, pl.z - hz);
        if (!horse.posSet) { setPos(horsePan, hx, 1.5, hz, now, true); horse.posSet = true; }
      } else horse.dist = Infinity;
      var want = horse.lpForce != null ? !!horse.lpForce : (horse.inBelly && !(s.belly && s.belly.open));
      if (want) bellyLPOn(now); else if (horse.lp === 'on') bellyLPOpen(now);
    }
    // 交接重合擊：各層第一拍同時落下（不照鐘形曲線）＋一聲 300～1200 Hz 的厚擊（筆電喇叭聽得到）＋一點低頻身體（耳機）。
    // 走節奏匯流排：吃 gateVS（窗前半推高送量）／gateVO（窗內推高輸出）的殘響，窗結束時 gateVD 把殘響壓低，尾巴和窗一起收掉。
    function coverHit(out, t, alertWin) {
      var nL = layerCount(st.hunted), G = C.COVER_HIT_GAIN, k, cc = ill.u ? Math.round(Pof(t)) : 0;   // cc：這一擊開始的那一輪（U2 音高用）
      if (alertWin) {
        // 警戒時（掩護窗夾在兩個低音拍中間）：厚擊往上移到 0.9～1.4 kHz、不加低頻與 300～600 Hz，200～600 Hz 讓給要跟的低音拍
        // （11/10 錄音：照一般版打，警戒低音拍相對背景從 +14 掉到 +8.6 dB）
        // 11/10 晚（裁決 7.5）：係數 COVER_ALERT_GAIN 套整記輕版。只調層的係數沒用（上半層是手拍、金屬，能量多在 1200 Hz 以上，
        // 離線量 0.6→0.85 突出只從 2.8 到 3 dB），所以把 700～1200 Hz 的主體加重：在低音拍中頻（200～600 Hz）之上，不蓋低音。
        var ag = C.COVER_ALERT_GAIN;
        for (k = Math.floor(nL / 2); k < nL; k++) playHit(out, illTimbre(k / nL), t, C.COVER_LAYER_GAIN * ag, ill.u ? illPitch(cc, k, 0, nL) : 0);
        tone(out, t, 'triangle', 900, 760, 0.08, C.COVER_ALERT_BODY * G * ag, 0.002, 0.18);
        tone(out, t, 'sine', 1150, 1080, 0.05, 0.5 * C.COVER_ALERT_BODY * G * ag, 0.002, 0.14);
        noise(out, t, 'bandpass', 950, 1.1, 1.2 * C.COVER_ALERT_BODY * G * ag, 0.001, 0.09);
        tone(out, t, 'sine', 1380, 1300, 0.05, 0.12 * G * ag, 0.002, 0.14);
        return;
      }
      for (k = 0; k < nL; k++) playHit(out, illTimbre(k / nL), t, C.COVER_LAYER_GAIN, ill.u ? illPitch(cc, k, 0, nL) : 0);
      var lowV = drumVoice();
      if (lowV) { jit = lowV.cover; tone(out, t, 'sine', 62 / jit, 42 / jit, 0.18, 0.3 * G, 0.003, 0.6); }   // 低沉鼓聲試玩版：這一擊的「咚」與餘韻跟著往下移，底下多一聲 62→42 Hz
      tone(out, t, 'triangle', 420, 260, 0.12, 0.32 * G, 0.002, 0.35);   // 鼓皮的「咚」：中頻主體
      tone(out, t, 'sine', 640, 520, 0.08, 0.18 * G, 0.002, 0.25);
      noise(out, t, 'bandpass', 700, 0.9, 0.45 * G, 0.002, 0.18);       // 皮面拍擊的寬頻成分
      noise(out, t, 'bandpass', 1100, 1.2, 0.2 * G, 0.001, 0.06);
      if (!lowV) tone(out, t, 'sine', 95, 60, 0.15, 0.35 * G, 0.002, 0.4);   // 低頻身體（喇叭聽不到，耳機補厚度）
      // 中頻餘韻（11/10 錄音工具回報：殘響多在 200 Hz 以下，喇叭模擬下只剩 0.10 秒）：寬帶通雜訊慢慢收掉，像大廳牆面的回聲，
      // 撐滿 0.6 秒的窗；走節奏匯流排，也進殘響。
      var TG = C.COVER_TAIL_GAIN;
      var TS = hm.mode === 'escape' ? C.HUNT_VERB : C.COVER_TAIL_SEC;   // 第 18 節「逃」：餘韻縮短（平常照舊）
      if (dnOn() && !st.hunted) TG *= C.DN_TAIL_MUL;                     // 新鼓聲平常：餘韻加大，蓋過較密的鼓
      noise(out, t + 0.015, 'bandpass', 850, 0.6, TG, 0.04, TS);
      noise(out, t + 0.02, 'bandpass', 1700, 0.8, TG * 0.5, 0.05, TS * 0.75);
      jit = 1;
    }
    function bigHit(out, t) {             // 外部音檔的最響一擊（小節制）：平常（一圈 16 拍）帶餘韻，其他時候用短的，尾巴才不會疊在一起
      var b = barAt(ctx.currentTime), nm = SMP.on.gong && calmNow() && b && b.len >= 16 ? 'big-gong' : 'big';
      return smp(nm, out, t, smpGain(nm) * (nm === 'big-gong' ? C.SMP_TRIM.gong : 1));
    }
    function scheduleCoverHits(from, end, ws) {
      for (var i = 0; i < ws.length; i++) {
        var t = ws[i].s, aw = ws[i].kind ? ws[i].kind === 'alert' : !!bassMode;   // 警戒的掩護窗（在兩個低音拍正中央）：規則有標 kind 就照它
        if (t < from || t >= end) continue;
        var P = Pof(t), key = 'cov' + Math.round(P * 1000);
        if (evs[key]) continue;
        var le = log ? { type: 'coverHit', t: t, p: frac(P), alert: aw } : null;
        if (le) log.push(le);
        var bst = ill.v3 ? C.V3_HIT_MUL : 1;
        if (!aw && intro.hitsLeft > 0 && introZone(lastState, intro.zone)) { intro.hitsLeft--; bst = introGain(); if (le) le.boost = bst; }
        // 木馬共鳴（C2）：一般掩護窗那一擊，從木馬的位置發一聲（音量隨玩家距離；腹中、警戒窗不發——警戒窗讓出 200～600 Hz 給低音拍）
        var hg = (!aw && horseOn() && !horse.inBelly) ? horseBoomGain(horse.dist) : 0;
        if (le && hg > 0) le.boom = hg;
        if (hg > 0) horse.lastBoom = { t: t, gain: +hg.toFixed(3), dist: +horse.dist.toFixed(2) };
        (function (aw, bst, hg) { addEvent(key, P, movesOn() ? hideSplit : rhythmBus, function (tt, out) { out.gain.value = bst; if (!(SMP.on.big && !aw && barAt(tt) && bigHit(out, tt))) coverHit(out, tt, aw); if (hg > 0) horseBoom(horseBus, tt, hg); }, false, le); })(aw, bst, hg);
      }
    }

    // ---------- 預排事件：以累計相位定位，可取消重排 ----------
    // 每一拍（以及跟著拍點的主題音）是一筆 rec = {key, P, t, dest, play, gated}；play(t, out) 把聲音接到 out。
    var evs = {}, pending = [];
    function fire(rec) {
      var out = ctx.createGain(); out.connect(rec.dest);
      collect = [];
      try { rec.play(rec.t, out); } finally { rec.nodes = collect; collect = null; }
      rec.out = out;
      if (rec.logRef) rec.logRef.t = rec.t;
    }
    function kill(rec, now) {
      for (var i = 0; i < rec.nodes.length; i++) { try { rec.nodes[i].stop(now); } catch (e) {} }   // 還沒開始的音源：停止時間早於開始＝不發聲
      try { rec.out.gain.setValueAtTime(0, now); rec.out.disconnect(); } catch (e) {}
      rec.nodes = [];
    }
    function addEvent(key, P, dest, play, gated, logRef, beat) {   // beat：P 是鼓拍時鐘的相位（加速拉長時和 seg 不同）
      var rec = { key: key, P: P, beat: !!beat, t: beat ? tBeat(P) : tAt(P), dest: dest, play: play, gated: !!gated, logRef: logRef || null, nodes: [] };
      evs[key] = rec; fire(rec); pending.push(rec);
      return rec;
    }
    // 新的外推（或盲區改變）之後：還沒響的拍若時間差超過 RESCHED_TOL 就取消重排；落進盲區的取消
    var stats = { resched: 0, dropped: 0, jumps: 0 };
    function replan(now) {
      var ws = windowsBetween(now - 1, now + C.LOOKAHEAD + 1.5), keep = [];
      for (var i = 0; i < pending.length; i++) {
        var r = pending[i];
        if (r.t < now - 0.05) continue;                       // 已響過：不再追蹤（evs 留著做去重）
        if (r.fixed) { keep.push(r); continue; }              // 第 18 節「逃」的脈衝拍：時間是自己算的，不跟循環外推搬
        if (r.t < now + C.RESCHED_MARGIN) { keep.push(r); continue; }
        var t2 = r.beat ? tBeat(r.P) : tAt(r.P), blocked = r.gated && !coverMode() && (inWins(t2, ws) || gateR.forced);
        if (Math.abs(t2 - r.t) <= C.RESCHED_TOL && !blocked) { keep.push(r); continue; }
        kill(r, now);
        if (!blocked && t2 > now + 0.004) { r.t = t2; fire(r); keep.push(r); stats.resched++; }
        else { delete evs[r.key]; stats.dropped++; }
      }
      pending = keep;
    }

    // ---------- 收到規則的 anchor ----------
    function takeAnchor(cy, now) {
      var an = cy.anchor, t, p, TT;
      if (an && isFinite(an.t) && isFinite(an.p) && isFinite(an.T) && an.T > 0) { t = +an.t; p = +an.p; TT = +an.T; }
      else if (isFinite(cy.T) && cy.T > 0 && isFinite(cy.t0)) { t = +cy.t0; p = 0; TT = +cy.T; }   // 舊規則：固定 T 與 t0
      else return false;
      if (segLast && Math.abs(t - segLast.t) < 1e-9 && Math.abs(p - segLast.p) < 1e-9 && Math.abs(TT - segLast.T) < 1e-9) return false;
      var Tt = isFinite(cy.targetT) && cy.targetT > 0 ? +cy.targetT : null, a = 0;
      if (segLast && t - segLast.t > 0.004 && t - segLast.t < 0.6) {
        var raw = (TT - segLast.T) / (t - segLast.t);
        a = 0.6 * raw + 0.4 * (segLast.a || 0);
      }
      if (Tt != null && (Math.abs(Tt - TT) < 1e-4 || a * (Tt - TT) <= 0)) a = 0;   // 已到目標、或不往目標走：不外推變化
      a = clamp(a, -0.35 * TT, 0.35 * TT);
      // 和目前外推接上：取和預測最接近的循環編號（不依賴規則的 p 是 0..1 還是累計）
      var Pp = Pof(t), f = frac(p), Pn = Math.round(Pp - f) + f;
      var jump = Math.abs(Pn - Pp) > C.JUMP;
      seg = { t: t, P: Pn, T: TT, a: a, Tt: Tt };
      segLast = { t: t, p: p, T: TT, a: a };
      if (jump) {                                  // 重開局、檢查點：清掉預排，從新的節拍重來
        stats.jumps++;
        for (var i = 0; i < pending.length; i++) if (pending[i].t > now + C.RESCHED_MARGIN) kill(pending[i], now);
        pending = pending.filter(function (r) { return r.t <= now + C.RESCHED_MARGIN; });
        evs = {}; themePlan = {}; chorusDone = {}; fakeC = {};
        if (log) log.push({ type: 'jump', t: now, from: Pp, to: Pn });
      }
      return true;
    }

    // ---------- 謝帕德音階（跟著外推相位連續控制）----------
    // SHEP_VOICES 個八度的柔和音色（正弦＋少量 2、3、4 次泛音），每聲部兩條振盪器略走音（合唱感）。
    // 第 i 聲部頻率 = SHEP_BASE · 2^(i + p)，音量 = 鐘形(x)，x = (i + p) ÷ SHEP_VOICES。p 從 0 到 1 每聲部剛好升一個八度，
    // p = 1 時第 i 聲部接上第 i+1 聲部 → 無限上升。振盪器常駐，每 SHEP_STEP 秒排一個控制點：
    // 共用 detune = 1200·p（ConstantSource 一條推全部振盪器），所以循環長度變了，上滑速度跟著變。
    // 循環開頭到盲區結束（＋0.2 秒淡入）、循環尾前 0.06 秒都靜音：音高在靜音時跳回底部，從底部重來。
    var shepWave = ctx.createPeriodicWave(new Float32Array([0, 0, 0, 0, 0]), new Float32Array([0, 1, 0.18, 0.07, 0.03]));
    var shepLP = ctx.createBiquadFilter(); shepLP.type = 'lowpass'; shepLP.frequency.value = 1400; shepLP.Q.value = 0.5;
    shepLP.connect(shepBus);
    function shepBell(x) { var d = (x - 0.5) / C.SHEP_SIGMA; return Math.exp(-d * d); }
    var shep = null;
    function ensureShep() {
      if (shep) return shep;
      shep = { gains: [], det: [], planned: -1 };
      var cs = ctx.createConstantSource ? ctx.createConstantSource() : null;
      if (cs) { cs.offset.value = 0; cs.start(); persist.push(cs); shep.det.push(cs.offset); }
      for (var i = 0; i < C.SHEP_VOICES; i++) {
        var g = ctx.createGain(); g.gain.value = 0; g.connect(shepLP); shep.gains.push(g.gain);
        [-C.SHEP_DETUNE, C.SHEP_DETUNE].forEach(function (cents) {
          var o = ctx.createOscillator(); o.setPeriodicWave(shepWave); o.frequency.value = C.SHEP_BASE * Math.pow(2, i);
          o.detune.value = cents;
          if (cs) cs.connect(o.detune); else shep.det.push({ param: o.detune, off: cents });
          o.connect(g); o.start(); persist.push(o);
        });
      }
      return shep;
    }
    function shepValues(t) {
      var P = Pof(t), c = Math.floor(P), f = P - c;
      var since = t - tAt(c), to = tAt(c + 1) - t;
      var edge = clamp((since - (fakeC[c] ? 0 : BL)) / 0.2, 0, 1) * clamp((to - 0.06) / 0.1, 0, 1);   // 假驟降不留空
      var g = [];
      for (var i = 0; i < C.SHEP_VOICES; i++) g.push(C.SHEP_GAIN * shepBell((i + f) / C.SHEP_VOICES) * (0.5 + 0.5 * f) * edge);
      return { det: 1200 * f, g: g, lp: C.SHEP_LP_LO * Math.pow(C.SHEP_LP_HI / C.SHEP_LP_LO, f) };
    }
    function shepSet(t, v, ramp) {
      for (var i = 0; i < shep.det.length; i++) {
        var d = shep.det[i], prm = d.param || d, val = v.det + (d.off || 0);
        if (ramp) prm.linearRampToValueAtTime(val, t); else prm.setValueAtTime(val, t);
      }
      for (i = 0; i < shep.gains.length; i++) { if (ramp) shep.gains[i].linearRampToValueAtTime(v.g[i], t); else shep.gains[i].setValueAtTime(v.g[i], t); }
      if (ramp) shepLP.frequency.linearRampToValueAtTime(v.lp, t); else shepLP.frequency.setValueAtTime(v.lp, t);
    }
    function planShep(end, now) {
      if (!layerOn.shepard || mute.music) return;
      if (!(mz.mix.shep > 0 || shepBus.gain.value > 0.005 || ill.shep)) { if (shep) shep.planned = -1; return; }
      ensureShep();
      if (shep.planned < now) { shep.planned = now + 0.01; shepSet(shep.planned, shepValues(shep.planned), false); }
      while (shep.planned < end) { shep.planned += C.SHEP_STEP; shepSet(shep.planned, shepValues(shep.planned), true); }
    }

    // 合唱和弦：三個鋸齒聲部（多利安的 i 級 Dm 與 IV 級 G，輪流），經「ㄛ」共振峰，在循環中段（p 0.25～0.75）浮起又退去，
    // 避開盲區與 p 最高的緊繃段。
    var CHORDS = [[50, 57, 65], [55, 59, 62]];       // D3 A3 F4 ／ G3 B3 D4
    function chorusChord(t, dur, notes, dest) {
      var env = ctx.createGain(); env.gain.value = 0; env.connect(dest);
      var f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(), g2 = ctx.createGain();
      f1.type = f2.type = 'bandpass'; f1.frequency.value = 570; f1.Q.value = 5; f2.frequency.value = 840; f2.Q.value = 7; g2.gain.value = 0.6;
      f1.connect(env); f2.connect(g2); g2.connect(env);
      var att = Math.min(1.8, dur * 0.4);
      env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(C.CHORUS_GAIN, t + att);
      env.gain.setValueAtTime(C.CHORUS_GAIN, t + dur - att); env.gain.linearRampToValueAtTime(0, t + dur);
      notes.forEach(function (m) {
        var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midiHz(m); o.detune.value = (Math.random() - 0.5) * 10;
        o.connect(f1); o.connect(f2); o.start(t); o.stop(t + dur + 0.05);
      });
    }

    // ---------- 音樂層排程（主題、合唱）----------
    // 主題動機：盲區剛結束、低頻時段。音符落在第 3 層（k=3）Risset 拍點上（從 THEME_N0 起，找第一個在盲區＋回升之後的拍，
    // 再依時值往後數拍），和鼓同時起音；每個音是一筆可重排的事件，循環長度變了也跟著拍點走。
    var themePlan = {}, chorusDone = {};
    function planTheme(c) {
      var m = mz.mix, tab = tables[3];
      if (mute.music || !layerOn.theme || !(m.theme > 0) || mz.won || st.alarm > 0.3 || st.hunted || !tab) return null;
      var cs = tAt(c), n = C.THEME_N0;
      while (n < tab.length && tAt(c + tab[n]) - cs < BL + C.MUSIC_RISE) n++;
      var ns = [];
      for (var i = 0; i < m.theme && n < tab.length; i++) { ns.push(n); n += THEME.notes[i].units; }
      return ns.length ? ns : null;
    }
    function scheduleMusic(from, end) {
      if (mute.music) return;
      var Pa = Pof(from), Pb = Pof(end), m = mz.mix;
      for (var c = Math.floor(Pa); c <= Math.floor(Pb); c++) {
        if (!(c in themePlan)) {
          themePlan[c] = planTheme(c);
          if (themePlan[c] && log) log.push({ type: 'theme', c: c, t: tAt(c + tables[3][themePlan[c][0]]), notes: themePlan[c].length,
                                              times: themePlan[c].map(function (n) { return tAt(c + tables[3][n]); }) });
        }
        var tp = themePlan[c];
        if (tp) for (var i = 0; i < tp.length; i++) {
          var P = c + tables[3][tp[i]], key = 'th' + c + ':' + i;
          if (P < Pa || P >= Pb || evs[key]) continue;
          (function (midi, vel) { addEvent(key, P, themeBus, function (t, out) { lyre(out, t, midi, vel); }, false); })(THEME.notes[i].midi, C.LYRE_VEL * (i === 0 ? 1.1 : 1));
        }
        // 合唱和弦：偶爾（每 chorusEvery 個循環），循環 1/4 處浮起、3/4 處退去
        if (layerOn.chorus && m.chorusEvery > 0 && ((c % m.chorusEvery) + m.chorusEvery) % m.chorusEvery === 0 && !chorusDone[c]) {
          var ta = tAt(c + 0.25);
          if (ta >= from && ta < end) {
            chorusDone[c] = true;
            chorusChord(ta, tAt(c + 0.75) - ta, CHORDS[mz.chorusN++ % CHORDS.length], chorusBus);
            if (log) log.push({ type: 'chorus', c: c, t: ta });
          }
        }
      }
      for (var k in themePlan) if (+k < Math.floor(Pa) - 3) { delete themePlan[k]; delete chorusDone[k]; }
    }
    // 勝利：號角完整奏一次主題，底下一個長長的 Dm 合唱。走 cueBus（不經 musicGate），盲區不會把號角切斷
    function winTheme(t) {
      // 外部音檔的過關樂句（9.5 秒）：結尾字卡會在 3 秒內把 master 收到全靜，所以繞過 master、自己乘總音量，才聽得完
      if (SMP.on.win) { winG = ctx.createGain(); winG.gain.value = master.gain.value; winG.connect(failG); winSrc = smp('win', winG, t, smpGain('win') * C.SMP_TRIM.win); if (winSrc) { if (log) log.push({ type: 'winTheme', t: t, until: t + 9.5 }); return; } }
      var end = playTheme('horn', t, { dest: cueBus });
      chorusChord(t - 0.6, end - t + 2.6, CHORDS[0], cueBus);
      if (log) log.push({ type: 'winTheme', t: t, until: end });
    }

    var winSrc = null, winG = null, winHold = null;
    // 三種狀態的音樂（外部音檔，各 32 拍循環，不含主鼓）：只在最響一擊那一下起播或換段；一被追就先收掉平常的旋律，等下一個最響一擊進被追的
    var sm = { mode: null, t0: 0, bar: null, srcs: [], g: null };
    function smStop(now) {
      if (sm.g) { var g = sm.g.gain, old = sm.srcs; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + 0.4); old.forEach(function (x) { try { x.stop(now + 0.45); } catch (e) {} }); }
      sm.g = null; sm.srcs = []; sm.mode = null;
    }
    function smUpdate(s, now) {
      var b = SMP.on.music && !mute.music && music.mode === 'synth' && s.phase === 'play' && !s.story && !(s.player && s.player.inBelly) ? barAt(now) : null;
      if (!b) { if (sm.bar != null) { smStop(now); sm.bar = null; rampTo(synMusic.gain, 1, 0.6); } return; }
      if (s.hunted && sm.mode && sm.mode !== 'hunt') smStop(now);
      if (sm.bar != null && Math.abs(b.start - sm.bar) < 0.01) return;
      sm.bar = b.start;
      if (now - b.start > 0.15) return;   // 一圈中途才開：等下一個最響一擊
      var mode = s.hunted ? 'hunt' : b.len >= 16 ? 'calm' : 'alert', M = SMP.music[mode];
      var per = b.len * b.period, off = (b.start - sm.t0) / per;
      if (sm.mode === mode && Math.abs(off - Math.round(off)) * per < 0.02) return;   // 還在同一段、拍子對得齊：讓它繼續循環
      smStop(now); if (!M || !M.mel) { rampTo(synMusic.gain, 1, 0.6); return; }
      var g = ctx.createGain(); g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(M.gain * C.SMP_TRIM[mode], now + 0.01); g.connect(musicHP);
      sm.srcs = [M.mel].concat(SMP.on.perc && M.perc ? [M.perc] : []).map(function (buf) { var x = ctx.createBufferSource(); x.buffer = buf; x.loop = true; x.connect(g); x.start(now, Math.max(0, now - b.start)); return x; });   // 晚了幾毫秒就從檔案的那裡開始，拍子仍對齊
      sm.g = g; sm.mode = mode; sm.t0 = b.start; rampTo(synMusic.gain, 0, 0.4);
      if (log) log.push({ type: 'smpMusic', mode: mode, t: b.start });
    }
    // 連續踩準的獎勵：平常狀態每踩準一步里拉往上一個音，第 8 步收一句；踩歪悶一聲歸零，停超過 2 拍默默歸零
    var STREAK = [62, 64, 65, 67, 69, 71, 72, 74], sk = { n: 0, last: -1e9 };
    function streakStep(t, ok) {
      if (!SMP.on.streak) return;
      var b = barAt(t), gap = 2 * (b ? b.period : C.BASS_PERIOD / 2);
      if (!b || t - sk.last > gap + 0.1 || !calmNow() || horse.inBelly) sk.n = 0;
      if (!b || !calmNow() || horse.inBelly) return;
      if (!ok) { if (sk.n > 0) smp('miss', cueBus, t, smpGain('miss')); sk.n = 0; return; }
      sk.last = t; lyre(cueBus, t + 0.01, STREAK[sk.n++], C.BELLY_STEP_VEL);
      if (sk.n >= STREAK.length) { sk.n = 0; var E = SMP.groups['streak-end']; if (E) smp('streak-end', cueBus, t + 0.01, C.BELLY_STEP_VEL * E.gain_per_vel); }
    }

    // ---------- 狀態 ----------
    var st = { alarm: 0, hunted: false, bassPeriod: C.BASS_PERIOD, bassAnchor: t0, gridAnchor: t0,
               alarmStart: null, alarmNext: 0, lastBass: -1e9, panic: 0, lastCreak: -1e9, panicOn: false };
    var linEnd = ctx.currentTime;            // 失控層、低音已排到哪個時間（不含）
    var timer = null, dead = false;
    var gateM = new Gate(musicGate.gain, C.MUSIC_BLIND_FLOOR, C.MUSIC_FALL, C.MUSIC_RISE);
    var guardOut = ctx.createGain(); guardOut.gain.value = 1; guardOut.connect(master);   // 衛兵 3D 聲音（盲區壓低、不全靜音）
    // 搭配動作（MOVES_MODE）。C1 屏息聽：一般鼓拍改走 beatBus（屏息時退後），最響的一擊（重合擊）照舊直接進 rhythmBus、不退；
    // 衛兵的 panner 改接 guardListen（屏息時提高）。開關關著時鼓拍和衛兵照舊直接接 rhythmBus／guardOut，路徑和以前一模一樣
    function movesOn() { var K = lastState && lastState.T; return !!(K && typeof K === 'object' && K.MOVES_MODE === true); }   // 同 dnOn：只看遊戲傳進來的狀態
    var beatBus = ctx.createGain(); beatBus.gain.value = 1;
    // 第 18 節「躲」：鼓拍與最響一擊進 hideSplit → 乾路徑（平時 1）＋兩級低通（同木馬腹中，平時 0）並聯，躲的時候換成悶的那條、退 HIDE_DUCK_DB
    var hideSplit = ctx.createGain(); hideSplit.gain.value = 1; beatBus.connect(hideSplit);
    var hideDry = ctx.createGain(); hideDry.gain.value = 1; hideSplit.connect(hideDry); hideDry.connect(rhythmBus);
    var hideLP1 = ctx.createBiquadFilter(); hideLP1.type = 'lowpass'; hideLP1.frequency.value = C.BELLY_LOWPASS_HZ; hideLP1.Q.value = 0.7;
    var hideLP2 = ctx.createBiquadFilter(); hideLP2.type = 'lowpass'; hideLP2.frequency.value = C.BELLY_LOWPASS_HZ; hideLP2.Q.value = 0.7;
    var hideWet = ctx.createGain(); hideWet.gain.value = 0; hideSplit.connect(hideLP1); hideLP1.connect(hideLP2); hideLP2.connect(hideWet); hideWet.connect(rhythmBus);
    var guardListen = ctx.createGain(); guardListen.gain.value = 1; guardListen.connect(guardOut);
    var listen = { on: false, amt: 0, db: 0 };   // amt：側向放大用（0 或 1，panner 自己有 0.03 秒平滑）
    function guardHear() { return C.GUARD_HEAR_LEVELS[C.GUARD_HEAR | 0] || null; }   // 沒開（0 或不在表上）＝null，照現行
    function listenDb() { var gh = guardHear(); if (gh) return gh.duck; var K = RK(); return (K && isFinite(K.LISTEN_DUCK_DB)) ? +K.LISTEN_DUCK_DB : C.LISTEN_DUCK_DB; }
    function setListen(on, now) {
      var db = listenDb();
      if (on === listen.on && (!on || db === listen.db)) return;   // 屏息中換檔（?hear=）也要立刻換音量
      listen.on = on; listen.amt = on ? 1 : 0; listen.db = db;
      var k = Math.pow(10, db / 20), tc = on ? C.LISTEN_ATTACK : C.LISTEN_RELEASE;
      beatBus.gain.cancelScheduledValues(now); beatBus.gain.setTargetAtTime(on ? 1 / k : 1, now, tc);
      guardListen.gain.cancelScheduledValues(now); guardListen.gain.setTargetAtTime(on ? k : 1, now, tc);
      if (log) log.push({ type: 'listen', on: on, t: now });
    }
    var run = { on: false, nextPant: 0 };
    var gateG = new Gate(guardOut.gain, C.GUARD_BLIND_FLOOR, C.MUSIC_FALL, C.MUSIC_RISE);

    // ---------- 暗示聲（設計文件 2026-11-07-hint-guidance.md 第 2.1、2.2 節）【改編】 ----------
    // 新加的暗示聲（同伴倒吸氣與低語、碎石滾動、衛兵起疑低吼、推門閂前的「喀」、風、號角、門外低語）全部走
    // hintBus → hintOut（盲區 gate，壓到 HINT_BLIND_FLOOR）→ master，不送進共用殘響（殘響尾巴會拖進盲區）。
    // 單發的暗示聲另外用 hintFree(t, 長度) 檢查：和預測的盲區重疊就不發。聲音暗示一直都在，不乘 visualAid。
    var hintOut = ctx.createGain(); hintOut.gain.value = 1; hintOut.connect(master);
    var gateH = new Gate(hintOut.gain, C.HINT_BLIND_FLOOR, C.MUSIC_FALL, C.MUSIC_RISE);
    var hintBus = ctx.createGain(); hintBus.gain.value = C.HINT_GAIN; hintBus.connect(hintOut);
    var routeDuck = ctx.createGain(); routeDuck.gain.value = 1; routeDuck.connect(hintBus);   // 路線環境聲：警戒時退後，讓慢低音最清楚
    function hintFree(t, dur) {
      if (gateR.forced) return false;
      var ws = windowsBetween(t - 1, t + dur + 1);
      for (var i = 0; i < ws.length; i++) if (ws[i].s < t + dur + 0.05 && ws[i].e > t - 0.05) return false;
      return true;
    }
    // 3D 位置的暗示聲：輪流用幾個 panner（HRTF 很吃 CPU，不每次新建）
    var hintPans = [], hintPanI = 0;
    function hintAt(x, z, y) {
      if (!isFinite(x) || !isFinite(z)) return hintBus;
      if (hintPans.length < 4) { var np = makePanner(); np.refDistance = 2; np.rolloffFactor = 1; np.connect(hintBus); hintPans.push(np); }
      var p = hintPans[hintPanI++ % hintPans.length];
      setPos(p, x, y == null ? 1 : y, z, ctx.currentTime, true);
      return p;
    }
    // 同伴的氣聲低語：程式合成的耳語（沒有聲帶振動，只有氣流經過「口腔共振峰」），字幕由畫面層顯示。
    // 一個音節 = 子音（短的高頻氣聲）＋母音（兩個窄帶通噪音當 F1、F2，可以滑動）。
    var CONS_F = { b: 1400, d: 2900, j: 4300, sh: 3300, x: 5400, z: 5800 };
    function whisperSyl(dest, t, syl, pk) {
      var c = syl.c, d = syl.d || 0.16, tv = t;
      if (c) {
        var long = c === 'sh' || c === 'x';
        noise(dest, t, 'bandpass', CONS_F[c], 2.2, pk * (long ? 0.45 : 0.6), 0.004, long ? 0.07 : 0.025);
        tv = t + (long ? 0.06 : 0.025);
      }
      var f1 = noise(dest, tv, 'bandpass', syl.v[0], 6, pk, 0.025, d);
      var f2 = noise(dest, tv, 'bandpass', syl.v[1], 8, pk * 0.55, 0.025, d);
      if (syl.v[2]) f1.frequency.linearRampToValueAtTime(syl.v[2], tv + d);
      if (syl.v[3]) f2.frequency.linearRampToValueAtTime(syl.v[3], tv + d);
      return tv + d + 0.03 - t;
    }
    function whisper(dest, t, syls, pk) {
      var tt = t;
      for (var i = 0; i < syls.length; i++) tt += whisperSyl(dest, tt, syls[i], pk * (i === 0 ? 1 : 0.9)) + 0.02;
      return tt - t;
    }
    // 「別動」bié dòng、「就是現在」jiù shì xiàn zài（母音 [F1, F2, F1 終, F2 終]）
    var SAY = {
      dontMove: [{ c: 'b', v: [320, 2250, 520, 1850], d: 0.14 }, { c: 'd', v: [460, 820, 420, 760], d: 0.2 }],
      now: [{ c: 'j', v: [320, 2200, 460, 950], d: 0.1 }, { c: 'sh', v: [420, 1550], d: 0.07 },
            { c: 'x', v: [320, 2250, 620, 1850], d: 0.1 }, { c: 'z', v: [760, 1250, 420, 2000], d: 0.11 }]
    };
    var companionPan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;   // 同伴在左手邊
    if (companionPan) { companionPan.pan.value = -0.45; companionPan.connect(hintBus); }
    var companionOut = companionPan || hintBus;

    // 路線的環境聲（2.2 節）：風（暗門外／城門方向／巷尾）、城門外大軍的低語；號角另外單發
    var routeLive = [];
    function routePanner(ref) { var p = ctx.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 0.6; p.maxDistance = 200; p.connect(routeDuck); return p; }
    var windPan = routePanner(6), windGain = ctx.createGain(); windGain.gain.value = 0; windGain.connect(windPan);
    var murmurPan = routePanner(8), murmurGain = ctx.createGain(); murmurGain.gain.value = 0; murmurGain.connect(murmurPan);
    var hornPan = routePanner(14);
    if (!mute.ambient) {
      var ws0 = ctx.createBufferSource(); ws0.buffer = noiseBuf; ws0.loop = true;
      var wbp = ctx.createBiquadFilter(); wbp.type = 'bandpass'; wbp.frequency.value = 520; wbp.Q.value = 0.7;
      var wlfo = ctx.createOscillator(); wlfo.frequency.value = 0.13; var wlg = ctx.createGain(); wlg.gain.value = 260; wlfo.connect(wlg); wlg.connect(wbp.frequency);
      var gust = ctx.createGain(); gust.gain.value = C.WIND_GAIN;
      var glfo = ctx.createOscillator(); glfo.frequency.value = 0.09; var glg = ctx.createGain(); glg.gain.value = C.WIND_GAIN * 0.5; glfo.connect(glg); glg.connect(gust.gain);
      ws0.connect(wbp); wbp.connect(gust); gust.connect(windGain); ws0.start(); wlfo.start(); glfo.start();
      routeLive.push(ws0, wlfo, glfo);
      // 低語：三個「母音」共振峰的噪音，音量被兩條不同速的 LFO 隨機起伏，像很多人壓低聲音說話
      var ms = ctx.createBufferSource(); ms.buffer = noiseBuf; ms.loop = true; ms.playbackRate.value = 0.8;
      var mAmp = ctx.createGain(); mAmp.gain.value = C.MURMUR_GAIN;
      [[380, 5, 1], [820, 6, 0.6], [1500, 7, 0.25]].forEach(function (fm) {
        var f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.frequency.value = fm[0]; f.Q.value = fm[1]; g.gain.value = fm[2];
        ms.connect(f); f.connect(g); g.connect(mAmp);
      });
      [[3.1, 0.45], [4.7, 0.3], [0.6, 0.35]].forEach(function (l) {
        var o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = l[0]; g.gain.value = C.MURMUR_GAIN * l[1];
        o.connect(g); g.connect(mAmp.gain); o.start(); routeLive.push(o);
      });
      mAmp.connect(murmurGain); ms.start(); routeLive.push(ms);
    }
    // 每區的風從哪裡來（世界座標；y 是高度）
    function windOf(s, z) { return zoneSound(s && s.level, z).wind; }   // 每區的風從哪裡來（世界座標；y 是高度）：zoneSound 決定
    var route = { zone: -1, nextHorn: ctx.currentTime + 6, prog: -1 };
    function updateRoute(s, now) {
      var z = Math.max(0, (+s.zone || 0) | 0), won = s.phase === 'win', far = zoneTierOf(s, z) >= 2;   // far：離開木馬、在城裡（號角聽得到）
      if (z !== route.zone) {
        route.zone = z;
        var W = windOf(s, z);
        if (W) setPos(windPan, W.x, W.y, W.z, now, true);
        windGain.gain.setTargetAtTime(W ? W.g : 0, now, 1.2);
        // 人群聲、號角在城門外：位置從關卡的 gate 算（原地圖 gate.x1 = 60、中線 z = 15 → (63, 15)、(75, 15)，結果不變）；沒有 gate 資料時照舊
        var GT = s.level && s.level.gate, gx = GT && isFinite(GT.x1) ? +GT.x1 : 60, gz = GT && isFinite(GT.z0) && isFinite(GT.z1) ? (+GT.z0 + +GT.z1) / 2 : 15;
        setPos(murmurPan, gx + 3, 1.5, gz, now, true); setPos(hornPan, gx + 15, 6, gz, now, true);
        if (far && route.nextHorn < now + 4) route.nextHorn = now + 4 + Math.random() * 4;
      }
      var prog = s.gate && s.gate.need ? clamp(s.gate.progress / s.gate.need, 0, 1) : 0;
      var mg = won ? 0 : (isGateZoneOf(s, z) ? 0.25 + 0.75 * prog : 0);   // 城門外的人群聲：城門區才有
      if (Math.abs(mg - route.prog) > 0.01) { route.prog = mg; murmurGain.gain.setTargetAtTime(mg, now, 0.8); }
      var al = clamp(+s.alarm || 0, 0, 1);
      routeDuck.gain.setTargetAtTime(s.hunted ? 0.35 : 1 - 0.75 * al, now, 0.3);
      // 號角：只在盲區剛結束、整段吹完都碰不到下一段盲區時吹（警戒、追殺不吹）
      var cy = s.cycle || {};
      if (far && !won && s.phase === 'play' && !s.hunted && !cy.alertBlind && now >= route.nextHorn && !cy.blind) {
        var t = now + 0.05;
        if (hintFree(t, 2.9)) {
          horn(hornPan, t, 146.83, 1.3, C.HORN_GAIN); horn(hornPan, t + 1.15, 220, 1.5, C.HORN_GAIN * 0.85);
          route.nextHorn = now + C.HORN_EVERY * (0.8 + Math.random() * 0.4);
          if (log) log.push({ type: 'horn', t: t });
        }
      }
    }
    var hintSig = null;                      // 規則的 hintSignals(state)：可暗殺的衛兵、離盲區幾秒

    // Risset 打擊：[from, end) 內每層每拍，已排過的（evs 有）跳過，盲區不排。
    // 拍點時間用本檔的外推（tAt），音量用規則的 layerGain（A2），追殺時 5 層、音色位置 x = (k + p) ÷ 層數。
    // ---------- 第 18 節：追殺時的聲音（MOVES_MODE）----------
    // mode：none（平常、查看）／escape（逃：追兵知道你在哪）／hide（躲：影子裡、追兵在搜）。
    // 逃：鼓改成「脈衝」——相位 pv 從進入那一刻的 p0 在 HUNT_ACCEL 內推到一圈尾端（最快的那一刻）後停住，各條速度照 pv 算、拍子靠積分排，
    // 所以真的加速、停在最快，不會 3 秒一輪又起伏。躲：照常排規則的拍，但踩得上的拍多留 HIDE_KEEP_DB、整體走悶的那條路。
    var hm = { mode: 'none', callT: -1e9, callId: null, pulse: null, back: null, glide: null, huntT0: null, urge0: 0 };   // huntT0／urge0：被追時無限加速的催促起點
    function huntPv(t) { var P = hm.pulse; if (!P) return 1; if (P.dur <= 0) return P.p1; return P.p0 + (P.p1 - P.p0) * clamp((t - P.t0) / P.dur, 0, 1); }
    function pulseGains(pv) {           // 脈衝各條音量（新鼓聲：規則層 ± 1；舊：規則層），照 pv 那一刻的鐘形
      var nL = baseLayerCount(true), out = [], k;
      if (dnOn()) { var g = newDrumGains(pv, nL, function (kk, pp) { return curGain(kk, pp, true); }); for (k = 0; k < g.length; k++) out.push({ k: k - 1, g: g[k] }); }
      else for (k = 0; k < nL; k++) out.push({ k: k, g: curGain(k, pv, true) });
      return out;
    }
    function killBeatsAfter(t0, now, withHits) {  // 進入／離開脈衝：還沒響、t0 之後的拍收掉（只收鼓拍，最響一擊照留；withHits＝連最響一擊一起收）
      var keep = [];
      for (var i = 0; i < pending.length; i++) {
        var r = pending[i];
        if (r.t > t0 && r.t > now + 0.004 && (r.key.charAt(0) === 'b' || r.key.charAt(0) === 'u' || (withHits && r.key.indexOf('cov') === 0))) { kill(r, now); delete evs[r.key]; } else keep.push(r);
      }
      pending = keep;
    }
    function startPulse(t0, p0, p1, dur, now) {
      killBeatsAfter(t0, now);
      var M = tables[0] ? tables[0].length : ruleM();
      hm.pulse = { t0: t0, p0: p0, p1: p1, dur: dur, t: t0, B: M * (Math.pow(2, frac(Pof(t0))) - 1), n: 0, M: M };   // B：第 0 層的拍數（接著原本的格子走）
    }
    function schedulePulse(from, end) {
      var P = hm.pulse; if (!P) return;
      var dt = 0.004, t = Math.max(P.t, from - dt);
      while (t < end) {
        var pv = Math.min(huntPv(t), 1 - 1e-3), T = Tof(t), rate = P.M * Math.LN2 * Math.pow(2, pv) / T;   // 第 0 層每秒幾拍
        var B0 = P.B, B1 = pulseB(t + dt, t, rate * dt), gs = null;   // 18.7：加速到頂後鎖在規則的追殺循環上
        for (var kk = -1; kk <= baseLayerCount(true); kk++) {
          var sc = Math.pow(2, kk), a = Math.floor(B0 * sc + 1e-9), b = Math.floor(B1 * sc + 1e-9);
          if (b > a) {
            if (!gs) gs = pulseGains(pv);
            var gi = null; for (var q = 0; q < gs.length; q++) if (gs[q].k === kk) { gi = gs[q]; break; }
            if (!gi) continue;
            var tb = t + dt * ((b / sc) - B0) / (B1 - B0), g = gi.g * pulseFade(tb);
            if (tb < from || g < C.DN_MIN_GAIN) continue;
            var key = 'u' + (P.n++), le = log ? { type: 'beat', k: kk, t: tb, p: pv, g: g, pulse: true } : null;
            if (le) log.push(le);
            (function (g, tb) { var r = addEvent(key, Pof(tb), movesOn() ? beatBus : rhythmBus, function (tt, out) { playHit(out, illTimbre(0.5), tt, g * accelUp()); }, false, le); r.t = tb; r.fixed = true; })(g, tb);
          }
        }
        P.B = B1; t += dt;
      }
      P.t = t;
    }
    // 18.7：加速到頂後，脈衝把規則的追殺循環等分（第 0 層每圈 N0 下、N0 取偶數，最慢那條也對得上），最響的一擊（循環起點，規則決定）落在一下脈衝上。
    // 到頂那一刻先用一小段把速度微調到「下一個循環起點剛好是偶數拍」，之後 B 照循環的相位走（T 變了也跟著）。
    function pulseB(t1, t0, dB) {
      var P = hm.pulse;
      if (P.lock) return P.lock.B + P.N0 * (Pof(t1) - P.lock.P);
      if (!P.seg && t0 >= P.t0 + P.dur) {
        var c1 = Math.floor(Pof(t0)) + 1, tc = tAt(c1);
        if (tc - t0 < 0.8 * Tof(t0)) { c1++; tc = tAt(c1); }   // 微調這一段至少 0.8 圈，速度變化才小（差最多 1 拍／約 10 拍）
        var rate = dB / Math.max(1e-6, t1 - t0), Bc = P.B + rate * (tc - t0);
        P.N0 = 2 * Math.max(1, Math.round(P.M * Math.LN2));   // 到頂時第 0 層每圈約 2·M·ln2 下（M = 7 → 9.7），取最近的偶數（10）
        P.seg = { t0: t0, B0: P.B, tc: tc, Bc: 2 * Math.round(Bc / 2), c: c1 };
        if (log) log.push({ type: 'pulseLock', t: tc, c: c1, B: P.seg.Bc, N0: P.N0 });
      }
      if (P.seg) {
        if (t1 >= P.seg.tc) { P.lock = { B: P.seg.Bc, P: P.seg.c }; return P.lock.B + P.N0 * (Pof(t1) - P.lock.P); }
        return P.seg.B0 + (P.seg.Bc - P.seg.B0) * (t1 - P.seg.t0) / (P.seg.tc - P.seg.t0);
      }
      return P.B + dB;
    }
    function pulseFade(t) { return hm.back ? clamp(1 - (t - hm.back.t0) / C.ESCAPED_BACK, 0, 1) : 1; }   // 甩掉：脈衝 2 秒淡出
    function rissetFade(t) { return hm.back ? clamp((t - hm.back.t0) / C.ESCAPED_BACK, 0, 1) : 1; }      // 甩掉：循環的鼓 2 秒淡入
    function hideKeep(k, p, hunted) {   // 躲：規則認定踩得上的拍照留，其他拍再退 HIDE_KEEP_DB
      if (hm.mode !== 'hide') return 1;
      var K = RK(), mg = (K && isFinite(K.MASK_GAIN)) ? +K.MASK_GAIN : 0.3;
      return (k >= 0 && k < baseLayerCount(hunted) && curGain(k, p, hunted) >= mg) ? 1 : Math.pow(10, -C.HIDE_KEEP_DB / 20);
    }
    function glideOn(now, fromTop) {    // 逃：往上滑的長音（800 Hz 以上），HUNT_ACCEL 內到頂後停住；被找到時直接從頂端開始
      if (hm.glide || !(C.HUNT_GLIDE_GAIN > 0)) return;
      var o = ctx.createOscillator(), g = ctx.createGain(), te = now + (fromTop ? 0.02 : C.HUNT_ACCEL);
      o.type = 'triangle'; o.frequency.setValueAtTime(fromTop ? C.HUNT_GLIDE_HI : C.HUNT_GLIDE_LO, now); o.frequency.exponentialRampToValueAtTime(C.HUNT_GLIDE_HI, te);
      g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(C.HUNT_GLIDE_GAIN, now + 0.3);
      o.connect(g); g.connect(cueBus); o.start(now); hm.glide = { o: o, g: g };
    }
    function glideOff(now, dur) {
      var G = hm.glide; if (!G) return; hm.glide = null;
      G.g.gain.cancelScheduledValues(now); G.g.gain.setValueAtTime(G.g.gain.value, now); G.g.gain.linearRampToValueAtTime(0, now + dur);
      try { G.o.stop(now + dur + 0.05); } catch (e) {}
    }
    function hideFilter(on, now, dur) {
      var k = Math.pow(10, C.HIDE_DUCK_DB / 20), tc = dur / 4;
      hideDry.gain.cancelScheduledValues(now); hideDry.gain.setTargetAtTime(on ? 0 : 1, now, tc);
      hideWet.gain.cancelScheduledValues(now); hideWet.gain.setTargetAtTime(on ? k : 0, now, tc);
    }
    function huntMix(mode, now, tc) {   // 失控層與失真：逃降、躲收、平常照規則的失控程度
      var al = st.alarm, hu = st.hunted;
      var a = mode === 'escape' ? C.HUNT_ALARM_ESCAPE : mode === 'hide' ? C.HUNT_ALARM_HIDE : Math.max(al * 0.9, hu ? 0.6 : 0);
      var d = mode === 'escape' ? C.HUNT_DIST_ESCAPE : mode === 'hide' ? C.HUNT_DIST_HIDE : al * 0.55 + (hu ? 0.25 : 0);
      alarmGain.gain.cancelScheduledValues(now); alarmGain.gain.setTargetAtTime(a, now, tc);
      distWet.gain.cancelScheduledValues(now); distWet.gain.setTargetAtTime(d, now, tc);
    }
    function huntUpdate(s, now) {       // 每幀：從規則狀態判斷是逃、躲還是平常（開關關著時什麼都不動）
      var hu = !!s.hunted, pl = s.player, searching = false;
      (s.guards || []).forEach(function (q) { if (q && q.active !== false && q.search && !q.search.done) searching = true; });
      var want = !hu ? 'none' : (searching && pl && pl.hidden ? 'hide' : 'escape'), was = hm.mode;
      if (hm.back && now > hm.back.t0 + C.ESCAPED_BACK + 0.6) { hm.back = null; hm.pulse = null; }
      if (want === was) { if (want !== 'none') huntMix(want, now, 0.1); return; }   // 每幀蓋過 update 裡照失控程度設的值
      hm.mode = want;
      huntMix(want, now, want === 'hide' ? C.HIDE_DUCK_TIME / 4 : 0.1);
      if (log) log.push({ type: 'huntMode', mode: want, from: was, t: now });
      var inf = huntInf();
      if (was === 'none' && want !== 'none') {            // 催促起點：被發現那一刻（從那一刻的 DRIVE 開始，不往下掉）
        var d0 = lastState && typeof lastState.drive === 'number' && isFinite(lastState.drive) ? clamp(lastState.drive, 0, 1) : 0;
        hm.huntT0 = now; hm.urge0 = Math.max(C.HUNT_URGE_FROM, d0);
      }
      if (want === 'none') hm.huntT0 = null;
      if (inf && want === 'escape') {                     // 被追時無限加速：不衝頂停住，照常循環（6 條＋催促）；換層時機照舊
        var callT2 = now - hm.callT < 1 ? hm.callT : now, t02 = Math.max(now + 0.02, callT2 + C.HUNT_ORDER_GAP);
        if (was === 'hide') { hideFilter(false, now, C.FOUND_OPEN); CUES.huntCall(now + 0.01, { id: hm.callId, delay: 0.3 }); t02 = now + 0.02; }
        hm.back = null; hm.pulse = null; killBeatsAfter(t02, now, true);   // 還沒響的拍收掉，下一次預排照被追的 6 條重排
        huntVerbG.gain.setTargetAtTime(C.HUNT_VERB_GAIN, now, was === 'hide' ? 0.05 : 0.1); glideOn(now, was === 'hide');
      } else if (want === 'escape' && was === 'none') {   // 被發現：喊聲＋一擊 → 0.3 秒後鼓開始加速，喊聲起 HUNT_ACCEL 內到最快
        var callT = now - hm.callT < 1 ? hm.callT : now, t0 = Math.max(now + 0.02, callT + C.HUNT_ORDER_GAP);
        hm.back = null; startPulse(t0, frac(Pof(t0)), 1, Math.max(0.2, callT + C.HUNT_ACCEL - t0), now);
        huntVerbG.gain.setTargetAtTime(C.HUNT_VERB_GAIN, now, 0.1); glideOn(now, false);
      } else if (want === 'escape' && was === 'hide') {   // 被找到：濾波 0.1 秒打開、回最快、一聲短喊、長音從頂端開始
        hideFilter(false, now, C.FOUND_OPEN); startPulse(now + 0.02, 1, 1, 0, now);
        huntVerbG.gain.setTargetAtTime(C.HUNT_VERB_GAIN, now, 0.05); glideOn(now, true);
        CUES.huntCall(now + 0.01, { id: hm.callId, delay: 0.3 });
      } else if (want === 'hide') {                       // 躲：鼓 0.5 秒內悶下去，回到照規則排拍（踩得上的拍要在），長音收掉
        hideFilter(true, now, C.HIDE_DUCK_TIME); killBeatsAfter(now + 0.02, now); hm.pulse = null;
        huntVerbG.gain.setTargetAtTime(1, now, 0.1); glideOff(now, 0.4);
      } else if (want === 'none') {                       // 甩掉：濾波打開，脈衝 2 秒淡出、循環的鼓 2 秒淡入（無限加速時沒有脈衝，鼓直接回巡邏的條數）
        hideFilter(false, now, 0.3); if (inf && !hm.pulse) killBeatsAfter(now + 0.02, now); huntVerbG.gain.setTargetAtTime(1, now, 0.3); glideOff(now, 1);
        if (hm.pulse) { hm.pulse.p0 = hm.pulse.p1 = 1 - 1e-3; hm.pulse.dur = 0; hm.back = { t0: now + 0.02 }; killBeatsAfter(now + 0.02, now); hm.pulse.t = now + 0.02; }
      }
    }
    function scheduleBeats(from, end, ws) {
      if (movesOn() && hm.pulse) { schedulePulse(from, end); if (!hm.back) return; }   // 第 18 節「逃」：只排脈衝（甩掉的 2 秒內脈衝和循環並排、交叉淡換）
      if (dnOn()) { scheduleBeatsNew(from, end, ws); scheduleFakeTails(from, end); return; }   // 新鼓聲（T.DRUMS）
      var Pa = Pof(from), Pb = Pof(end), nL = layerCount(st.hunted), gMin = ill.u ? C.ILL_U_MIN_GAIN : minGain();   // 追殺 5 層、巡邏 4 層（規則決定）
      if (tables.length < nL) refreshTables();
      for (var k = 0; k < nL; k++) {
        if (solo != null && k !== solo) continue;
        var tab = tables[k];
        if (!tab) continue;
        for (var c = Math.floor(Pa); c <= Math.floor(Pb); c++) {
          for (var n = lowerBound(tab, Pa - c); n < tab.length && c + tab[n] < Pb; n++) {
            var key = 'b' + c + ':' + k + ':' + n;
            if (evs[key]) continue;
            var p = tab[n], P = c + p, t = tAt(P);
            if (t < from || t >= end || inWins(t, ws) || gateR.forced) continue;   // 盲區不排拍
            var x = (k + p) / nL, g = beatGain(k, p, st.hunted);
            if (ill.v) g = vGain(t, k, p, g);
            if (ill.v4) g *= C.V4_SCALE;
            if (movesOn() && (hm.mode !== 'none' || hm.back)) { var hk2 = hideKeep(k, p, st.hunted); g *= hk2 * rissetFade(t); if (hk2 < 1 && g < C.HIDE_OTHER_MIN) continue; }   // 第 18 節：躲、甩掉（開關關著不走）
            if (g < gMin) continue;                             // 音量不抖（A3）：實際響度 ∝ 規則 gain
            var le = log ? { type: 'beat', k: k, n: n, c: c, t: t, p: p, g: g } : null;
            if (le) log.push(le);
            (function (x, g, pm) { addEvent(key, P, movesOn() ? beatBus : rhythmBus, function (tt, out) { playHit(out, x, tt, g * accelUp(), pm); }, true, le); })(illTimbre(x), g, ill.u ? illPitch(c, k, p, nL) : 0);
            if (ill.v4) v4Accents(key, P, t, k, n, p, nL);
          }
        }
      }
      scheduleFakeTails(from, end);
    }
    // 假驟降的金屬尾音（A4）：規則 beatsBetween(..., { includeFakeTail: true }) 回傳 tail: true 的拍，這裡只排程。
    // 規則的時間是線性外推；這裡用拍的 cycle/p 換成本檔外推的時間（和其他拍同一個時鐘），
    // 循環編號用本檔累計相位對齊（規則的 index 和本檔的 c 可能差一個常數）。
    function scheduleFakeTails(from, end) {
      var Rr = getRules();
      if (!lastState || !Rr || typeof Rr.beatsBetween !== 'function' || !lastState.cycle) return;
      var list;
      try { list = Rr.beatsBetween(from - 0.1, end + 0.1, lastState, { includeFakeTail: true }) || []; } catch (e) { return; }
      var K = RK(), gTail = (K && isFinite(K.FAKE_TAIL_GAIN)) ? +K.FAKE_TAIL_GAIN : C.FAKE_TAIL_GAIN;
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        if (!b || !b.tail || !isFinite(b.t)) continue;
        var ph = isFinite(b.p) ? frac(b.p) : 0, c = Math.round(Pof(b.t) - ph);   // 交接處：整數相位附近
        var P = c + ph, t = tAt(P), key = 'tail' + c + ':' + (b.k | 0) + ':' + (b.n | 0);
        if (evs[key] || t < from || t >= end || gateR.forced) continue;
        var g = isFinite(b.gain) ? +b.gain : gTail;
        if (!(g > 0)) continue;
        var le = log ? { type: 'beat', tail: true, k: b.k | 0, n: b.n | 0, c: c, t: t, p: ph, g: g } : null;
        if (le) log.push(le);
        (function (g) { addEvent(key, P, rhythmBus, function (tt, out) { playHit(out, 1, tt, g); }, true, le); })(g);   // x = 1：純金屬
      }
    }

    // 失控層與低音：照時間往前推（不跟循環相位）
    function scheduleLinear(a, b, ws) {
      var nowT = ctx.currentTime - 0.002;
      // 失控層：不規則、越來越快（警戒或追殺時）
      var eff = Math.max(st.alarm, st.panic * 0.8, st.hunted ? 0.6 : 0);
      if (eff > 0.02 && C.CHAOS_MODE > 0) {
        var low = C.CHAOS_MODE === 2;
        if (st.alarmStart == null) { st.alarmStart = a; st.alarmNext = Math.max(a, ctx.currentTime); }
        while (st.alarmNext < b) {
          var ta = st.alarmNext, el = ta - st.alarmStart;
          if (!inWins(ta, ws) && ta >= nowT) {
            var xa = low ? 0.05 + Math.random() * 0.25 : 0.45 + Math.random() * 0.5, ga = (0.5 + Math.random() * 0.5) * (low ? 0.12 : 1);
            playHit(alarmBus, xa, ta, ga);
            if (Math.random() < 0.25) playHit(alarmBus, xa, ta + 0.018 + Math.random() * 0.02, ga * 0.6);  // 亂拍、雙擊
            if (log) log.push({ type: 'alarm', t: ta });
          }
          var rate = (4 + 8 * eff + 6 * st.panic + Math.min(12, el * 1.6)) * (low ? 0.5 : 1);
          st.alarmNext = ta + (1 / rate) * (0.5 + Math.random());
        }
      } else st.alarmStart = null;

      // 低音：拍點 = anchor + n·period（規則給的 nextBeat）
      var per = st.bassPeriod, an = st.bassAnchor;
      for (var m = Math.ceil((a - an) / per - 1e-9); ; m++) {
        var tb = an + m * per;
        if (tb >= b) break;
        if (tb < a || tb < nowT || tb < st.bassAnchor - 1e-4 || tb < st.lastBass + 0.25) continue;
        // 一般盲區（不是警戒、不是追殺）：會落進盲區、或餘音拖進盲區的低音拍不排，讓盲區真的空掉。
        // 警戒時保留：那時低音是安撫要跟的拍子（盲區改在兩拍正中央，餘音 1.1 秒碰不到）。
        if (!bassMode && !st.hunted) {
          var skip = false;
          for (var i = 0; i < ws.length; i++) if (tb > ws[i].s - C.BASS_TAIL && tb < ws[i].e) { skip = true; break; }
          if (skip) continue;
        }
        var ib = tb < intro.bassUntil && tb >= intro.bassFrom - 1e-3 ? introGain() : 1;
        bassHit(tb, ib); st.lastBass = tb;
        if (log && ib !== 1) log.push({ type: 'introBoost', what: 'bass', t: tb, gain: ib });
        if (log) log.push({ type: 'bass', t: tb });
      }
    }

    function scheduleTo(end, now) {
      if (dead) return;
      drainCalib(end, now);             // 開場校準的拍（和遊戲狀態無關，先排）
      var ws = windowsBetween(now - 1, end + C.BASS_TAIL + 0.2);
      // 殘響掩護：靜音用的時段傳空（節奏、音樂、衛兵、暗示、失控層、低音都照常），殘響 gate 改用這份時段在窗內推高
      var cov = coverMode(), wq = cov ? [] : ws;
      var wh = (cov && st.hunted && huntInf() && !barOn()) ? [] : ws;   // 1/1 小節制照打（被追每 4 拍一次）；其他：12/15 被追時無限加速：不打最響一擊（也不推它前後的變亮、殘響），聽不出一圈從哪裡重來；規則的窗照舊
      if (cov !== lastCover) {          // 模式切換：已排的靜音全部收回、殘響回平時
        lastCover = cov;
        if (cov) { gateR.force(false, now); gateM.force(false, now); gateG.force(false, now); gateH.force(false, now); }
        replan(now);
      }
      // 窗前變亮：殘響掩護用 COVER_BRIGHT_DB（可即時改，改了就重排）
      var bf = cov ? +C.COVER_BRIGHT_DB || 0 : C.BRIGHT_DB;
      if (bf !== gateB.floor) { gateB.floor = bf; gateB.done = []; }
      gateR.plan(wq, now); gateM.plan(wq, now); gateG.plan(wq, now); gateH.plan(wq, now); gateB.plan(cov ? wh : ws, now);
      var wv = (cov && !bassMode) ? wh : [];   // 警戒窗不推殘響：尾巴會墊高下一個低音拍前的背景
      // 送量只推前 COVER_VERB_HOLD 秒（之後的拍不再大量進殘響），輸出到窗結束、COVER_VERB_RELEASE 秒內收回
      var hold = Math.max(0, +C.COVER_VERB_HOLD || 0);
      gateVS.plan(wv.map(function (w) { return { s: w.s, e: Math.min(w.e, w.s + hold) }; }), now); gateVO.plan(wv, now);
      gateVD.plan(wv.map(function (w) { return { s: w.e, e: w.e + C.COVER_VERB_DUCK_SEC }; }), now);
      var from = now + 0.004;
      if (cov) scheduleCoverHits(from, end, wh);
      scheduleBeats(from, end, wq);
      scheduleSteady(end, now);
      scheduleLead(from, end);
      scheduleMusic(from, end);
      planShep(end, now);
      // 落後太久（分頁休眠）就不回頭補，直接從現在接上；已經過的拍各自跳過，不累積誤差
      if (linEnd < now - C.CATCHUP_MAX) linEnd = now - C.CATCHUP_MAX;
      if (end > linEnd) { scheduleLinear(linEnd, end, wq); linEnd = end; }
      // 去重表清理
      if (pending.length > 400 || Math.random() < 0.05) {
        for (var key in evs) if (evs[key].t < now - 2) delete evs[key];
        pending = pending.filter(function (r) { return r.t >= now - 0.05; });
      }
    }
    function tick() {
      if (dead) return;
      var now = ctx.currentTime;
      scheduleTo(now + C.LOOKAHEAD, now);
    }
    // 計時器：Worker 送 tick（不受主執行緒 rAF 與背景分頁降速影響），失敗就用主執行緒 setInterval
    var worker = null, workerURL = null;
    function startTimer() {
      var forceMain = opts.timer === 'main';
      if (!forceMain && typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
        try {
          workerURL = URL.createObjectURL(new Blob(['setInterval(function(){postMessage(0)},' + C.TICK_MS + ');'], { type: 'text/javascript' }));
          worker = new Worker(workerURL);
          worker.onmessage = tick;
          worker.onerror = function () { stopWorker(); if (!timer && !dead) timer = setInterval(tick, C.TICK_MS); };
        } catch (e) { stopWorker(); }
      }
      // 主執行緒計時器一直保留當備援（Worker 正常時兩邊都只是補排，重複呼叫沒有副作用）
      timer = setInterval(tick, C.TICK_MS);
    }
    function stopWorker() {
      if (worker) { try { worker.terminate(); } catch (e) {} worker = null; }
      if (workerURL) { try { URL.revokeObjectURL(workerURL); } catch (e) {} workerURL = null; }
    }

    // ---------- 3D 聽聲辨位（設計文件 8.3）----------
    // 聽者：setListener({x, z, yaw})，yaw = 0 面向 −z（和規則的 forward 一樣：前方 = (−sin yaw, −cos yaw)）。
    // 每名衛兵一個 HRTF PannerNode（反比距離衰減），同時最多 MAX_GUARD_VOICES 名（最近的優先），其餘不出聲；
    // 超出 GUARD_FAR 的不出聲、最後 8 公尺淡出；倒下或非作用中的 0.15 秒內淡掉。
    // 衛兵移動時依速度踩出腳步，停著時有低沉的呼吸（起疑、追殺時呼吸較急）。
    var lis = { x: 0, z: 0, yaw: 0 };
    function makePanner() {
      var p = ctx.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse';
      p.refDistance = 1.5; p.rolloffFactor = 1.3; p.maxDistance = 60;
      return p;
    }
    function setPos(p, x, y, z, now, snap) {
      if (p.positionX) {
        if (snap) { p.positionX.setValueAtTime(x, now); p.positionY.setValueAtTime(y, now); p.positionZ.setValueAtTime(z, now); }
        else { p.positionX.setTargetAtTime(x, now, 0.03); p.positionY.setTargetAtTime(y, now, 0.03); p.positionZ.setTargetAtTime(z, now, 0.03); }
      } else p.setPosition(x, y, z);
    }
    function setListener(o) {
      if (!o || dead) return;
      var x = +o.x, z = +o.z, yaw = +o.yaw;
      if (!isFinite(x) || !isFinite(z)) return;
      if (!isFinite(yaw)) yaw = lis.yaw;
      var first = !lis.set, now = ctx.currentTime, L = ctx.listener, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      lis.x = x; lis.z = z; lis.yaw = yaw; lis.set = true;
      if (L.positionX) {
        if (first) { L.positionX.setValueAtTime(x, now); L.positionZ.setValueAtTime(z, now); }
        else { L.positionX.setTargetAtTime(x, now, 0.03); L.positionZ.setTargetAtTime(z, now, 0.03); }
        L.positionY.setValueAtTime(C.EAR_Y, now);
        // 方向不用平滑：分量各自內插會在大轉身時經過零向量
        L.forwardX.setValueAtTime(fx, now); L.forwardY.setValueAtTime(0, now); L.forwardZ.setValueAtTime(fz, now);
        L.upX.setValueAtTime(0, now); L.upY.setValueAtTime(1, now); L.upZ.setValueAtTime(0, now);
      } else {
        L.setPosition(x, C.EAR_Y, z); L.setOrientation(fx, 0, fz, 0, 1, 0);
      }
    }
    var voices = [];
    function newVoice() {
      var g = ctx.createGain(); g.gain.value = 0;
      var p = makePanner(); g.connect(p); p.connect(movesOn() ? guardListen : guardOut);
      var v = { id: null, input: g, p: p, freeAt: 0, lx: 0, lz: 0, lt: 0, speed: 0, nextStep: 0, nextBreath: 0 };
      voices.push(v);
      return v;
    }
    function guardStep(v, t, heavy, mk) {   // 衛兵的皮靴踩石板＋青銅脛甲輕碰（mk：MOVES_MODE 的加大倍數，沒給＝1）
      var k = (heavy ? 1.4 : 1) * (mk || 1), gh = guardHear(), br = gh ? gh.bright : 1;   // br：脛甲碰撞聲加亮（GUARD_HEAR）
      var gk = k * C.SMP_TRIM.guard;
      if (SMP.on.guard && smp('step', v.input, t, smpGain('step') * gk)) {   // 外部音檔：真腳步，皮件先響一點、脛甲晚一點
        smp('leather', v.input, Math.max(ctx.currentTime, t - 0.1), smpGain('leather') * gk); smp('armor', v.input, t + 0.05, smpGain('armor') * gk * br); return;
      }
      noise(v.input, t, 'lowpass', 320 + Math.random() * 120, 1, 0.5 * k, 0.003, 0.09);
      noise(v.input, t + 0.006, 'bandpass', 1800, 1.5, 0.08 * k * br, 0.002, 0.04);
      if (Math.random() < 0.6) tone(v.input, t + 0.01, 'sine', 2350 + Math.random() * 300, 0, 0, 0.018 * k * br, 0.001, 0.12);
    }
    function guardBreath(v, t, fast) {      // 低沉的呼吸：吸（帶通上滑）→ 吐（低通下滑）＋一絲喉音
      var inh = fast ? 0.45 : 0.8, k = fast ? 1.3 : 1;
      var f = noise(v.input, t, 'bandpass', 380, 1.3, 0.07 * k, inh * 0.6, inh * 0.5); f.frequency.exponentialRampToValueAtTime(700, t + inh);
      var f2 = noise(v.input, t + inh + 0.1, 'lowpass', 650, 0.8, 0.09 * k, 0.08, fast ? 0.6 : 1.1);
      f2.frequency.exponentialRampToValueAtTime(260, t + inh + 1.1);
      tone(v.input, t + inh + 0.1, 'sawtooth', 96, 82, 0.8, 0.008 * k, 0.1, fast ? 0.5 : 0.9);
    }
    var guardP = 0;
    var stepMarks = [];                     // 搭配動作：最近 64 步衛兵腳步 {x, z, t（音訊時間，聲音實際落下的時刻）, id}；只有 MOVES_MODE 開時記
    function guardPos(x, z) {               // C1 屏息聽：把衛兵相對你的側向距離放大 LISTEN_WIDEN 倍（右方向＝(cos yaw, −sin yaw)）
      if (!listen.amt) return [x, z];
      var rx = Math.cos(lis.yaw), rz = -Math.sin(lis.yaw), lat = (x - lis.x) * rx + (z - lis.z) * rz, w = (C.LISTEN_WIDEN - 1) * listen.amt;
      var nx = x + w * lat * rx, nz = z + w * lat * rz;
      if (guardHear()) {                    // GUARD_HEAR：方向照放大後的角度，距離拉回原本的（不然旁邊的衛兵變遠、變小聲）
        var d0 = Math.sqrt((x - lis.x) * (x - lis.x) + (z - lis.z) * (z - lis.z)), d1 = Math.sqrt((nx - lis.x) * (nx - lis.x) + (nz - lis.z) * (nz - lis.z));
        if (d1 > 1e-6) { nx = lis.x + (nx - lis.x) * d0 / d1; nz = lis.z + (nz - lis.z) * d0 / d1; }
      }
      return [nx, nz];
    }
    function updateGuards(list, now) {
      var cand = [], i;
      for (i = 0; i < list.length; i++) {
        var q = list[i];
        if (!q || !isFinite(q.x) || !isFinite(q.z) || q.active === false || q.state === 'down') continue;
        var d = Math.sqrt((q.x - lis.x) * (q.x - lis.x) + (q.z - lis.z) * (q.z - lis.z));
        if (d > C.GUARD_FAR) continue;
        cand.push({ q: q, d: d, id: q.id != null ? String(q.id) : 'i' + i });
      }
      cand.sort(function (a, b) { return a.d - b.d; });
      cand = cand.slice(0, C.MAX_GUARD_VOICES);
      var want = {};
      cand.forEach(function (c) { want[c.id] = c; });
      voices.forEach(function (v) {
        if (v.id != null && !want[v.id]) { v.input.gain.setTargetAtTime(0, now, 0.15); v.id = null; v.freeAt = now + 0.8; }
      });
      cand.forEach(function (c) {
        var v = null, j;
        for (j = 0; j < voices.length; j++) if (voices[j].id === c.id) { v = voices[j]; break; }
        if (!v) {
          for (j = 0; j < voices.length; j++) if (voices[j].id == null && now >= voices[j].freeAt) { v = voices[j]; break; }
          if (!v && voices.length < C.MAX_GUARD_VOICES) v = newVoice();
          if (!v) return;
          v.id = c.id; v.lx = c.q.x; v.lz = c.q.z; v.lt = now; v.speed = 0;
          v.nextStep = now + Math.random() * 0.3; v.nextBreath = now + 0.4 + Math.random() * 2;
          var gp0 = guardPos(c.q.x, c.q.z); setPos(v.p, gp0[0], 1, gp0[1], now, true);
        } else { var gp1 = guardPos(c.q.x, c.q.z); setPos(v.p, gp1[0], 1, gp1[1], now, false); }
        var dt = now - v.lt;
        if (dt > 0.03) {
          var sp = Math.sqrt((c.q.x - v.lx) * (c.q.x - v.lx) + (c.q.z - v.lz) * (c.q.z - v.lz)) / dt;
          if (sp > 15) sp = 0;                                  // 瞬移（重來、換區）不算走路
          v.speed = v.speed * 0.5 + sp * 0.5; v.lx = c.q.x; v.lz = c.q.z; v.lt = now;
        }
        // 越快越近，衛兵的呼吸與腳步越清楚；背對你、可暗殺的衛兵在盲區前呼吸特別清楚（2.1 節）
        var kill = hintSig && hintSig.kill && hintSig.kill[c.id];
        var gk = (1 - C.GUARD_P_GAIN / 2 + C.GUARD_P_GAIN * guardP) * (kill ? C.KILL_BREATH_MUL : 1);
        var vm = movesOn() ? ((c.q.state === 'hunted' || c.q.state === 'checking' || c.q.search) ? C.MOVES_VOICE_ALERT_MUL : (guardHear() ? guardHear().voice : C.MOVES_VOICE_MUL)) : 1;   // 開關關著＝1，照舊
        if (movesOn() && hm.mode === 'hide' && c.q.search) vm *= C.HIDE_GUARD_MUL;   // 第 18 節「躲」：追兵的腳步是主角
        v.input.gain.setTargetAtTime(clamp((C.GUARD_FAR - c.d) / 8, 0, 1) * gk * vm, now, 0.2);
        var alert = c.q.state === 'hunted' || c.q.state === 'suspicious';
        // 可暗殺：盲區前 0.7 秒內吸一口氣，吐氣正好蓋過盲區開頭（衛兵聲在盲區照樣被 gateG 壓低）
        if (kill && hintSig.blindIn != null && hintSig.blindIn < 0.7 && hintSig.blindIn > 0.2 && now >= v.nextBreath - 1.2) v.nextBreath = now;
        if (v.speed > 0.25) {
          if (now >= v.nextStep - 0.05) {
            var ts = Math.max(now + 0.01, v.nextStep);
            var mk = movesOn() ? ((c.q.state === 'hunted' || c.q.state === 'checking' || c.q.search) ? C.MOVES_GUARD_STEP_ALERT_MUL : C.MOVES_GUARD_STEP_MUL) : 1;
            if (movesOn() && c.q.state === 'checking') mk *= C.CHECK_STEP_MUL * clamp(c.d / C.CHECK_STEP_DIST_REF, 1, C.CHECK_STEP_DIST_MAX);   // 查看中：再加大，遠一點按距離補回來
            guardStep(v, ts, c.q.state === 'hunted', mk);
            if (movesOn()) { stepMarks.push({ x: c.q.x, z: c.q.z, t: ts, id: c.id }); if (stepMarks.length > 64) stepMarks.shift(); }   // 給畫面的淡圈（屏息聽）
            var sf = movesOn() && isFinite(c.q.susp) ? 1 - C.SUSP_STEP_FAST * clamp(+c.q.susp, 0, 1) : 1;   // 疑心越高步子越急（開關關著＝1）
            v.nextStep = ts + clamp(0.7 / v.speed, 0.26, 0.8) * (0.95 + Math.random() * 0.1) * sf;
          }
          v.nextBreath = Math.max(v.nextBreath, now + 0.8);
        } else {
          v.nextStep = Math.max(v.nextStep, now + 0.15);
          if (now >= v.nextBreath) {
            var su = movesOn() && isFinite(c.q.susp) ? clamp(+c.q.susp, 0, 1) : 0;   // 疑心越高呼吸越急（開關關著＝0，照舊）
            guardBreath(v, now + 0.02, alert || su >= 0.3);
            v.nextBreath = now + ((alert || su >= 0.3) ? 2.2 : 3.6) * (1 - C.SUSP_BREATH_FAST * su) + Math.random() * 0.9;
          }
        }
      });
    }
    // 不合拍的腳步被聽到（11/08）：最近 8 公尺內出聲中的衛兵短促吸一口氣、喉嚨「嗯？」，呼吸與腳步節奏被打斷；
    // 走衛兵自己的 3D 聲道（有方向、隨距離變小，盲區照 gateG 壓低）
    function guardVoiceAt(id, x, z) {
      for (var i = 0; i < voices.length; i++) if (voices[i].id != null && id != null && voices[i].id === String(id)) return voices[i].input;
      if (!isFinite(x) || !isFinite(z)) return guardListen;
      var pn = makePanner(); setPos(pn, +x, 1, +z, ctx.currentTime, true); pn.connect(movesOn() ? guardListen : guardOut);
      var g = ctx.createGain(); g.gain.value = C.MOVES_VOICE_ALERT_MUL; g.connect(pn); return g;   // 和查看中的衛兵同樣大
    }
    function guardHuh(out, t, k, rise) {   // 喉嚨裡短促的「嗯？」（尾音上揚 rise 倍）
      var f = noise(out, t, 'bandpass', 700, 1.6, 0.14 * k, 0.04, 0.12); f.frequency.exponentialRampToValueAtTime(1500, t + 0.15);
      tone(out, t + 0.03, 'sawtooth', 112, 112 * rise, 0.2, 0.03 * k, 0.03, 0.18);
      tone(out, t + 0.03, 'sine', 330, 330 * rise, 0.2, 0.05 * k, 0.03, 0.16);   // 鼻音的共振（喇叭聽得到）
    }
    var pantBus = ctx.createGain(); pantBus.gain.value = 1; pantBus.connect(cueBus);
    function guardStartle(t, maxD) {
      var best = null, bd = maxD > 0 ? maxD : 8;
      for (var i = 0; i < voices.length; i++) {
        var v = voices[i]; if (v.id == null) continue;
        var d = Math.sqrt((v.lx - lis.x) * (v.lx - lis.x) + (v.lz - lis.z) * (v.lz - lis.z));
        if (d < bd) { bd = d; best = v; }
      }
      if (!best) return;
      var f = noise(best.input, t, 'bandpass', 700, 1.6, 0.16, 0.05, 0.14); f.frequency.exponentialRampToValueAtTime(1600, t + 0.18);
      tone(best.input, t + 0.02, 'sawtooth', 110, 125, 0.15, 0.012, 0.03, 0.12);
      best.nextBreath = Math.max(best.nextBreath, t + 1.2); best.nextStep = Math.max(best.nextStep, t + 0.35);
    }
    // 玩家自己的清楚腳步：一個常駐的 panner，放在腳步的位置（不經盲區 gate：盲區裡移動也要聽得到自己）
    var selfPan = null;
    function selfPanner() { if (!selfPan) { selfPan = makePanner(); selfPan.refDistance = 1; selfPan.connect(master); } return selfPan; }

    // ---------- 安撫哼唱（8.3）：男聲低吟唱主題的一個音 ----------
    // 低八度（D3～B3，在低音拍頻段之上）。鋸齒＋三角經「ㄇ／ㄨ」鼻音共振峰（300、900、2300 Hz），0.15 秒後加微顫音。
    // opt.cents：走音（calm_bad 用 ±30～60 音分）；opt.crack：破音（中途往上翻五度一下、帶氣聲、略失真）。
    var humCurve = shaperCurve(3);
    function hum(t, midi, opt) {
      opt = opt || {};
      var f = midiHz(midi - 12) * Math.pow(2, (opt.cents || 0) / 1200), dur = 0.85;
      var out = ctx.createGain(); out.gain.value = 0; out.connect(cueBus);
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1900; lp.connect(out);
      var src = ctx.createGain(); src.gain.value = 1;
      [[300, 4, 1], [900, 6, 0.35], [2300, 8, 0.08]].forEach(function (fm) {
        var bp = ctx.createBiquadFilter(), g = ctx.createGain();
        bp.type = 'bandpass'; bp.frequency.value = fm[0]; bp.Q.value = fm[1]; g.gain.value = fm[2] * 3;
        src.connect(bp); bp.connect(g); g.connect(lp);
      });
      var dry = ctx.createGain(); dry.gain.value = 0.25; src.connect(dry); dry.connect(lp);   // 一點原聲，讓音高清楚
      var vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 5.2;
      vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.004, t + 0.35); vib.connect(vg);
      var sh = null;
      if (opt.crack) {                      // 破音帶一點失真（每次自己一個 shaper，不共用）
        sh = ctx.createWaveShaper(); sh.curve = humCurve;
        var hs = ctx.createGain(); hs.gain.value = 0.6; sh.connect(hs); hs.connect(src);
      }
      var oscs = [['sawtooth', 1, 0], ['triangle', 0.7, 4]].map(function (w) {
        var o = ctx.createOscillator(), g = ctx.createGain(); o.type = w[0]; o.detune.value = w[2]; g.gain.value = w[1];
        o.frequency.setValueAtTime(f * (opt.crack ? 0.985 : 1), t);
        if (opt.crack) {                    // 起音偏低滑上來，0.2 秒處破音往上翻、再掉回走音的音
          o.frequency.linearRampToValueAtTime(f, t + 0.12);
          o.frequency.setValueAtTime(f * 1.5, t + 0.2); o.frequency.setValueAtTime(f * 0.97, t + 0.27);
          o.frequency.linearRampToValueAtTime(f * 0.94, t + dur);
        }
        vg.connect(o.frequency); o.connect(g);
        g.connect(opt.crack ? sh : src);
        o.start(t); o.stop(t + dur + 0.05);
        return o;
      });
      if (opt.crack) {
        noise(out, t + 0.2, 'bandpass', 1500, 1.5, 0.35, 0.005, 0.07);   // 破音時的氣聲
      }
      vib.start(t); vib.stop(t + dur + 0.05);
      var pk = C.HUM_GAIN * (opt.crack ? 0.9 : 1);
      out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(pk, t + 0.07);
      out.gain.setValueAtTime(pk, t + dur - 0.3); out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      return oscs;
    }
    // 安撫是第幾個音：規則給 index 就用它（calm_ok 0～3＝第幾個對拍；calm_bad＝當下已對拍次數，也就是「本來要唱的那個音」），
    // 沒給就自己數（間隔超過 3 秒從頭）
    var calmSeq = { n: 0, lastT: -1e9 };
    function calmNoteIndex(d, ok, now) {
      var idx = d && isFinite(d.index) ? +d.index : null, i;
      if (idx != null) i = Math.round(idx);
      else { if (now - calmSeq.lastT > 3) calmSeq.n = 0; i = calmSeq.n; }
      if (ok) { calmSeq.n = i + 1; calmSeq.lastT = now; }
      var L = THEME.notes.length;
      return ((i % L) + L) % L;
    }
    // 門閂：推進每 1/8 奏主題的一個音。主題 7 音，第 8 步擴展成收尾的和弦（D4＋A4＋D5 撥奏）；超過 8 就循環
    var latchSeq = { n: 0, lastT: -1e9 };
    function latchNote(t, d) {
      var now = ctx.currentTime, idx;
      if (d && isFinite(d.index)) idx = +d.index;
      else { if (now - latchSeq.lastT > 12) latchSeq.n = 0; idx = latchSeq.n; }
      latchSeq.n = idx + 1; latchSeq.lastT = now;
      idx = ((Math.round(idx) % 8) + 8) % 8;
      if (idx < THEME.notes.length) lyre(cueBus, t, THEME.notes[idx].midi, C.LATCH_VEL * (idx === 0 ? 1.1 : 1));
      else [62, 69, 74].forEach(function (m, i) { lyre(cueBus, t + i * 0.035, m, C.LATCH_VEL * 0.9); });
      tone(cueBus, t, 'sine', 170, 120, 0.06, 0.12, 0.002, 0.1);          // 門閂木頭輕輕一頓
      noise(cueBus, t, 'bandpass', 900, 1.5, 0.06, 0.002, 0.04);
      return idx;
    }
    // 三擊落閂（12/08）：一擊＝一記木頭重擊＋主題的一句；最後一擊收尾和弦疊在句首（和城門打開同一刻）
    function latchHitPhrase(t, d) {
      var r = latchHitSteps(d && d.index, d && d.of), G = C.LATCH_HIT_GAIN, at = 0, U = C.LATCH_HIT_UNIT, acc = r.last ? 1.2 : 1;
      tone(cueBus, t, 'sine', 150, 70, 0.2, 0.28 * G * acc, 0.002, 0.25);        // 門閂撞進槽裡：低沉一頓
      noise(cueBus, t, 'bandpass', 700, 1.2, 0.22 * G * acc, 0.001, 0.07);       // 木頭撞擊
      noise(cueBus, t + 0.01, 'lowpass', 260, 0.8, 0.18 * G * acc, 0.003, 0.18);
      var times = [];
      for (var s = r.from; s < r.to; s++) {
        if (s < THEME.notes.length) {
          var nt = THEME.notes[s];
          lyre(cueBus, t + at, nt.midi, C.LATCH_VEL * G * (s === 0 ? 1.1 : 1) * acc); times.push(at);
          at += nt.units * U;
        } else { [62, 69, 74].forEach(function (m, j) { lyre(cueBus, t + j * 0.035, m, C.LATCH_VEL * G * 0.9 * acc); }); times.push(0); }
      }
      return { from: r.from, to: r.to, times: times };
    }
    function smpStep(dest, t, k) {          // 外部音檔的清楚腳步（k＝不合拍那一步的幾倍），另留一點合成碎石的摩擦聲（只用擬音，1～4 kHz 少 8 dB，筆電喇叭會聽不清楚踩歪了）；沒開回 false
      var G = SMP.on.step && SMP.groups.step;
      if (!G || !smp('step', dest, t, Math.min(G.gain_max, G.gain_loud * C.SMP_TRIM.loud * k), st.hunted ? { hp: 500 } : null)) return false;   // 被追時腳步很密，切掉低的那段，讓給無限加速的鼓
      var cg = C.STEP_CRUNCH_GAIN * C.SMP_TRIM.crunch * k;
      noise(dest, t + 0.004, 'bandpass', 1800, 0.8, cg * 2.2, 0.001, 0.05); noise(dest, t + 0.012, 'bandpass', 2800, 1.0, cg * 1.8, 0.001, 0.07);
      return true;
    }
    function stepSound(dest, t, k) {        // 赤腳／皮鞋踩石板（k＝音量倍數）
      noise(dest, t, 'lowpass', 380 + Math.random() * 120, 1, 0.45 * k, 0.002, 0.07);
      noise(dest, t + 0.004, 'bandpass', 2500, 2, 0.06 * k, 0.001, 0.02);
    }

    // ---------- 高度警覺嗡鳴（alerted，持續至 alert_over / hunt / caught）----------
    // 11/10 審查修正：
    //   - 走 hintBus（盲區 gate 壓到約 −46 dB），不走 cueBus：持續音走 cueBus 會整段灌進盲區，盲區就不是空檔。
    //   - 開關以規則狀態為準（update 讀 state.alerted、hunted、panic.active、phase），cue 只是提早觸發：
    //     多名衛兵輪流警覺、重開局、失敗畫面都不會留下嗡鳴。
    //   - 警戒（panic，要跟慢低音按 Q）時先停：嗡鳴 220～330 Hz 會蓋住低音拍 200～600 Hz 的中頻敲擊。
    var alertedDrone = null;
    function droneWanted(s) {
      if (!s) return false;
      var pa = !!(s.panic && typeof s.panic === 'object' && s.panic.active);
      return !!s.alerted && !s.hunted && !pa && (s.phase == null || s.phase === 'play');
    }
    function stopAlertedDrone(t) {
      if (!alertedDrone) return;
      var d = alertedDrone;
      alertedDrone = null;
      var now = t != null ? t : ctx.currentTime;
      var fade = 0.15;
      try {
        d.gain.cancelScheduledValues(now);
        d.gain.setValueAtTime(Math.max(0.0001, d.gain.value), now);
        d.gain.exponentialRampToValueAtTime(0.0001, now + fade);
        d.nodes.forEach(function (n) { try { n.stop(now + fade + 0.05); } catch (e) {} });
      } catch (e) {}
    }
    function startAlertedDrone(t) {
      var now = t != null ? t : ctx.currentTime;
      if (alertedDrone && alertedDrone.until > now + 2) return;   // 已經在響（另一名衛兵也警覺了）：不重來，免得音量掉一下
      stopAlertedDrone(t);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(C.ALERTED_DRONE_GAIN, now + 0.35);
      var o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
      o1.type = 'triangle'; o1.frequency.setValueAtTime(220, now);
      o2.type = 'sine'; o2.frequency.setValueAtTime(223, now);
      var f = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 280; f.Q.value = 1.4;
      var o3 = ctx.createOscillator(), g3 = ctx.createGain();
      o3.type = 'sine'; o3.frequency.setValueAtTime(330, now);
      g3.gain.value = 0.25;
      o3.connect(g3); g3.connect(f);
      o1.connect(f); o2.connect(f);
      f.connect(g); g.connect(hintBus);
      var until = now + 60;   // 保險上限；正常由 update 依規則狀態停掉，快到上限還在警覺就重開一條
      o1.start(now); o2.start(now); o3.start(now);
      o1.stop(until); o2.stop(until); o3.stop(until);
      alertedDrone = { gain: g.gain, nodes: [o1, o2, o3], until: until };
    }

    // ---------- 音效 ----------
    var CUES = {
      breathIn: function (t) {            // 屏息：急吸一口氣
        var f = noise(cueBus, t, 'bandpass', 600, 1.2, 0.35, 0.25, 0.25);
        f.frequency.exponentialRampToValueAtTime(1700, t + 0.4);
      },
      breathOut: function (t) {           // 憋氣結束：緩緩吐氣
        var f = noise(cueBus, t, 'bandpass', 1300, 0.9, 0.28, 0.05, 0.55);
        f.frequency.exponentialRampToValueAtTime(500, t + 0.55);
      },
      gasp: function (t) {                // 喘氣：大口、連續，故意很響
        for (var i = 0; i < 3; i++) {
          var f = noise(cueBus, t + i * 0.38, 'bandpass', 900, 1, 0.75, 0.04, 0.26);
          f.frequency.exponentialRampToValueAtTime(i % 2 ? 1800 : 450, t + i * 0.38 + 0.28);
          tone(cueBus, t + i * 0.38, 'sawtooth', 140, 110, 0.2, 0.05, 0.03, 0.2);   // 喉音
        }
      },
      step: function (t) { if (!(SMP.on.step && smp('step', cueBus, t, smpGain('step')))) stepSound(cueBus, t, 1); },   // 腳步：赤腳／皮鞋踩石板
      stepMasked: function (t, d) {       // 合拍的腳步：被鼓聲蓋過，極小聲、更悶
        var ck = movesOn() && d && d.crouch === true;   // 蹲走（MOVES_MODE）：再輕一半、更悶
        if (!(SMP.on.step && SMP.groups.step && smp('step', cueBus, t, SMP.groups.step.gain_masked * C.SMP_TRIM.masked * (ck ? C.CROUCH_STEP_MUL : 1), { lp: 700 })))
          noise(cueBus, t, 'lowpass', (ck ? 200 : 260) + Math.random() * 60, 0.8, C.STEP_MASKED_GAIN * (ck ? C.CROUCH_STEP_MUL : 1), 0.003, 0.06);
        // 12/20 手感 D：踩準時鼓多應一記很低、很短的皮鼓音（80→55 Hz），聽得出「腳步被鼓蓋過了」；不在空間裡定位，不像衛兵聽到的聲音
        if (C.STEP_ANSWER_GAIN > 0) tone(cueBus, t + 0.005, 'sine', 80, 55, 0.09, C.STEP_ANSWER_GAIN * (ck ? 0.6 : 1), 0.004, 0.14);
        streakStep(t, true);
        // 木馬腹中練習（方向 A）：起步踩準亮一格（start: true、n＝第幾格），多一個往上的里拉琴音；續步不加
        if (horseOn() && d && d.start === true && isFinite(d.n) && d.n > 0) {
          var ns = C.BELLY_STEP_NOTES; lyre(cueBus, t + 0.01, ns[clamp(d.n | 0, 1, ns.length) - 1], C.BELLY_STEP_VEL);
        }
      },
      bellyHush: function (t) {           // 腹中起步踩歪：同伴按住你——木板空心的「咚」＋短促的氣音「噓」
        tone(cueBus, t, 'sine', 150, 110, 0.12, 0.35, 0.003, 0.25);
        tone(cueBus, t, 'triangle', 420, 330, 0.06, 0.12, 0.002, 0.12);
        noise(cueBus, t, 'bandpass', 600, 1.4, 0.18, 0.002, 0.08);
        noise(cueBus, t + 0.12, 'bandpass', 2600, 0.9, 0.1, 0.03, 0.3);
      },
      companionKnock: function (t) {
        if (SMP.on.knock && smp('knock-wood', cueBus, t, smpGain('knock-wood') * C.SMP_TRIM.knock)) { smp('knock-cajon', cueBus, t, smpGain('knock-cajon') * 0.7 * C.SMP_TRIM.knock); return; }   // 外部音檔：真木頭＋木箱鼓
        // 12/20 教學 A 第二版：起步踩歪後，同伴在下一個最響的鼓點敲一下木板示範（只有「咚」，沒有「噓」）
        tone(cueBus, t, 'sine', 150, 110, 0.12, 0.3, 0.003, 0.22);
        tone(cueBus, t, 'triangle', 420, 330, 0.06, 0.1, 0.002, 0.1);
      },
      bellyReady: function (t) {          // 刻痕亮滿：四個音連成主題動機的開頭（里拉琴）
        for (var i = 0; i < 4; i++) lyre(cueBus, t + i * 0.2, THEME.notes[i].midi, C.LATCH_VEL);
      },
      horseSignal: function (t, d) {      // C3 結尾：城門開後的下一擊，木馬共鳴（固定最大音量，鏡頭正看著木馬）＋同伴依序落地＋主題動機
        if (!horseOn()) return;
        var now = ctx.currentTime;
        sigBus.gain.cancelScheduledValues(now); sigBus.gain.setValueAtTime(1, now);   // 上一次被收掉的話重新打開
        // 玩家在城門口、遠超過 HORSE_BOOM_R，距離算出來是 0；這一次照「站在木馬旁 HORSE_SIGNAL_REF_M 公尺」發。
        // 不用最大音量（貼著中心 0.5）：11/11 錄音貼近 2.5 m 時共鳴只比重擊低 1.7 dB，0.5 會反過來比重擊響（守「共鳴不比重擊響」）
        horseBoom(sigBus, t, horseBoomGain(C.HORSE_SIGNAL_REF_M));
        // C3 補充裁決：暗門 8 公尺內的衛兵在這一擊同時倒下（畫面做）。倒地悶響和那一擊同一刻、只留 250 Hz 以下、音量小，
        // 被重擊與共鳴蓋住，不另外突出（像遠遠一聲悶倒，不是單獨的音效）
        tone(sigBus, t, 'sine', 75, 40, 0.25, C.HORSE_SIGNAL_DOWN_GAIN, 0.004, 0.35);
        noise(sigBus, t + 0.01, 'lowpass', 250, 0.7, C.HORSE_SIGNAL_DOWN_GAIN * 0.8, 0.004, 0.18);
        var t0 = t + (d && isFinite(d.delay) ? Math.max(0, +d.delay) : 0);
        for (var i = 0; i < C.HORSE_LAND_N; i++) horseLand(t0 + C.HORSE_LAND_FALL + i * C.HORSE_LAND_GAP, 1 - i * 0.08);
        for (var j = 0; j < 4; j++) lyre(sigBus, t + C.HORSE_SIGNAL_THEME_AT + j * 0.2, THEME.notes[j].midi, C.LATCH_VEL);
        if (log) log.push({ type: 'horseSignal', t: t });
      },
      trapdoorOpen: function (t) {        // 同伴趁那一擊拉開木栓：木栓滑開（摩擦往上掃）＋卡到底一聲；低通在 BELLY_OPEN_SEC 內打開
        var f = noise(cueBus, t, 'bandpass', 500, 2, 0.25, 0.01, 0.35); f.frequency.exponentialRampToValueAtTime(1400, t + 0.35);
        tone(cueBus, t + 0.36, 'triangle', 260, 180, 0.05, 0.3, 0.002, 0.15);
        CUES._creak(t + 0.1, 0.18);
        bellyLPOpen(t);
      },
      // ---------- 搭配動作（MOVES_MODE；規則只在開關開著時發這些事件） ----------
      _crouchLoud: function (t, d) {      // 蹲走離拍：同一種腳步＋碎石，整體 −6 dB；衛兵吸氣只在 CROUCH_R 內（規則的聲音半徑）
        var dest = cueBus, k = C.CROUCH_STEP_MUL, K = RK();
        if (d && isFinite(d.x) && isFinite(d.z)) { var p = selfPanner(); setPos(p, +d.x, 0.05, +d.z, ctx.currentTime, true); dest = ctx.createGain(); dest.gain.value = 1; dest.connect(p); }
        if (smpStep(cueBus, t, k)) { guardStartle(t + 0.12, (K && isFinite(K.CROUCH_R)) ? +K.CROUCH_R : C.CROUCH_STARTLE_R); return; }
        stepSound(dest, t, k * C.STEP_LOUD_GAIN / 0.45);
        var cg = C.STEP_CRUNCH_GAIN * k;
        for (var i = 0; i < 3; i++) tone(cueBus, t + 0.004 + i * 0.012, 'sine', 1500 + Math.random() * 2000, 0, 0, cg * 0.5, 0.001, 0.03);
        noise(cueBus, t + 0.004, 'bandpass', 1800, 0.8, cg * 2.2, 0.001, 0.05);
        noise(cueBus, t + 0.012, 'bandpass', 2800, 1.0, cg * 1.8, 0.001, 0.07);
        guardStartle(t + 0.12, (K && isFinite(K.CROUCH_R)) ? +K.CROUCH_R : C.CROUCH_STARTLE_R);
      },
      runStep: function (t, d) {          // 跑步：masked＝在最響的一擊的掩護窗內，被蓋住（悶的一下）；否則重重一步＋碎石＋最近的衛兵吸氣
        if (!movesOn()) return;
        if (d && d.masked === true) {
          noise(cueBus, t, 'lowpass', 300 + Math.random() * 60, 0.8, C.RUN_MASKED_GAIN, 0.003, 0.07);
          return;
        }
        var dest = cueBus;
        if (d && isFinite(d.x) && isFinite(d.z)) { var p = selfPanner(); setPos(p, +d.x, 0.05, +d.z, ctx.currentTime, true); dest = ctx.createGain(); dest.gain.value = 1; dest.connect(p); }
        if (smpStep(cueBus, t, C.RUN_LOUD_MUL)) { tone(dest, t, 'sine', 120, 70, 0.06, 0.25, 0.002, 0.1); guardStartle(t + 0.12); return; }
        stepSound(dest, t, C.RUN_LOUD_MUL * C.STEP_LOUD_GAIN / 0.45);
        tone(dest, t, 'sine', 120, 70, 0.06, 0.25, 0.002, 0.1);             // 腳跟砸地的低悶一下
        var cg = C.STEP_CRUNCH_GAIN * C.RUN_LOUD_MUL;
        for (var i = 0; i < 5; i++) tone(cueBus, t + 0.004 + i * 0.01, 'sine', 1500 + Math.random() * 2000, 0, 0, cg * 0.5, 0.001, 0.03);
        noise(cueBus, t + 0.004, 'bandpass', 1800, 0.8, cg * 2.2, 0.001, 0.05);
        noise(cueBus, t + 0.012, 'bandpass', 2800, 1.0, cg * 1.8, 0.001, 0.07);
        guardStartle(t + 0.12);
      },
      // ---------- 查看（第 13 節）與追殺重做（第 12 節），只在 MOVES_MODE ----------
      checkStart: function (t, d) {       // 衛兵聽到或看到了：一聲疑問的「嗯？」＋轉身時皮甲與青銅脛甲的聲音（從衛兵的位置）
        if (!movesOn()) return;
        var out = guardVoiceAt(d && d.id, d && d.x, d && d.z);
        var cv = C.CHECK_VOICE_MUL;
        if (t - hm.callT < C.HUNT_ORDER_GAP && !(d && d.id != null && d.id === hm.callId)) { t = hm.callT + C.HUNT_ORDER_GAP; cv *= C.HUNT_OTHERS_MUL; }   // 18.3：被喊聲叫到的衛兵晚 0.3 秒、小 6 dB
        guardHuh(out, t, 1.3 * cv, 1.25);
        noise(out, t + 0.2, 'bandpass', 1400, 1.2, 0.08 * cv, 0.02, 0.18);
        tone(out, t + 0.28, 'sine', 2600, 0, 0, 0.02 * cv, 0.001, 0.15);
      },
      checkArrive: function (t, d) {      // 走到了：停下來，屏住一口氣聽（短吸氣）＋盔甲靜下來的一聲輕碰
        if (!movesOn()) return;
        var out = guardVoiceAt(d && d.id, d && d.x, d && d.z);
        var f = noise(out, t, 'bandpass', 500, 1.3, 0.27 * C.CHECK_VOICE_MUL, 0.08, 0.25); f.frequency.exponentialRampToValueAtTime(900, t + 0.3);
        tone(out, t + 0.35, 'sine', 2350, 0, 0, 0.045 * C.CHECK_VOICE_MUL, 0.001, 0.1);
      },
      checkOver: function (t, d) {        // 沒找到：放鬆的長呼氣，轉身走回去
        if (!movesOn()) return;
        var out = guardVoiceAt(d && d.id, d && d.x, d && d.z);
        var ko = C.CHECK_OVER_MUL;   // 呼氣主體放在 300～1200 Hz（喇叭聽得到），不是只有低頻
        var f = noise(out, t, 'bandpass', 900, 0.8, 0.12 * ko, 0.06, 0.7); f.frequency.exponentialRampToValueAtTime(400, t + 0.75);
        tone(out, t + 0.05, 'sawtooth', 100, 80, 0.6, 0.012 * ko, 0.08, 0.6);
      },
      huntCall: function (t, d) {         // 發現你的那一名喊一聲（「嘿！」）：鋸齒聲帶＋三個共振峰，從他的位置，夠響讓 12 公尺內的人聽到
        if (!movesOn()) return;
        hm.callT = t; hm.callId = d && d.id != null ? d.id : hm.callId;
        var out = guardVoiceAt(d && d.id, d && d.x, d && d.z), G = C.SHOUT_GAIN;
        var hold = d && isFinite(d.delay) ? clamp(+d.delay, 0.3, 1.2) : 0.5;   // 第 17.2 節：喊聲撐滿追兵站著不動的空檔
        var src = ctx.createGain(); src.gain.setValueAtTime(0, t); src.gain.linearRampToValueAtTime(1, t + 0.03); src.gain.setValueAtTime(1, t + hold * 0.7); src.gain.linearRampToValueAtTime(0, t + hold);
        [[700, 6, 1], [1150, 8, 0.6], [2500, 10, 0.25]].forEach(function (fm) { var bp = ctx.createBiquadFilter(), g = ctx.createGain(); bp.type = 'bandpass'; bp.frequency.value = fm[0]; bp.Q.value = fm[1]; g.gain.value = fm[2] * G * 4; src.connect(bp); bp.connect(g); g.connect(out); });
        var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(190, t); o.frequency.linearRampToValueAtTime(250, t + 0.12); o.frequency.linearRampToValueAtTime(170, t + hold);
        o.connect(src); o.start(t); o.stop(t + hold + 0.05);
        noise(out, t, 'highpass', 2500, 0.7, 0.1 * G, 0.005, 0.06);   // 開頭的氣聲
      },
      searchStart: function (t, d) {      // 追兵走進影子開始搜：吸鼻子聞兩下＋一聲低低的悶哼
        if (!movesOn()) return;
        var out = guardVoiceAt(d && d.id, d && d.x, d && d.z);
        var sv = C.SEARCH_VOICE_MUL * C.SEARCH_START_MUL;
        for (var i = 0; i < 2; i++) noise(out, t + i * 0.18, 'bandpass', 1600, 2, 0.24 * sv, 0.02, 0.08);
        tone(out, t + 0.45, 'sawtooth', 95, 85, 0.3, 0.06 * sv, 0.04, 0.3);
      },
      searchDone: function (t, d) {       // 搜完了沒找到：不甘心的吐氣
        if (!movesOn()) return;
        var out = guardVoiceAt(d && d.id, d && d.x, d && d.z);
        var f = noise(out, t, 'bandpass', 700, 1, 0.36 * C.SEARCH_VOICE_MUL, 0.03, 0.4); f.frequency.exponentialRampToValueAtTime(350, t + 0.4);
      },
      checkRetarget: function (t, d) {    // 查看中又聽到你（踩歪的腳步或呼吸）、改朝新的位置：更確定的「嗯」，不上揚
        if (!movesOn()) return;
        guardHuh(guardVoiceAt(d && d.id, d && d.x, d && d.z), t, 1.6 * C.CHECK_VOICE_MUL, 0.92);
      },
      huntHeard: function (t, d) {        // 追兵聽到你（呼吸或踩歪的腳步）：短促上揚的「嗯？」，比查看開始那一聲急
        if (!movesOn()) return;
        guardHuh(guardVoiceAt(d && d.id, d && d.x, d && d.z), t, 1.5, 1.4);
      },
      pantStart: function (t, d) {        // 跑完喘：dur 秒內每 PANT_GAP 秒一口（吸＋吐），越喘越輕；pant_end 提早收掉
        if (!movesOn()) return;
        var dur = d && isFinite(d.dur) ? +d.dur : 2.5, n = Math.max(1, Math.round(dur / C.PANT_GAP));
        pantBus.gain.cancelScheduledValues(t); pantBus.gain.setValueAtTime(1, t);
        for (var i = 0; i < n; i++) {
          var ti = t + i * C.PANT_GAP, k = C.PANT_GAIN * (1 - 0.6 * i / n);
          var f = noise(pantBus, ti, 'bandpass', 1100, 1, k, 0.03, 0.14); f.frequency.exponentialRampToValueAtTime(1600, ti + 0.15);
          var f2 = noise(pantBus, ti + 0.18, 'bandpass', 850, 0.9, k * 0.9, 0.02, 0.18); f2.frequency.exponentialRampToValueAtTime(500, ti + 0.36);
        }
      },
      pantEnd: function (t) {
        if (!movesOn()) return;
        var now = ctx.currentTime; pantBus.gain.cancelScheduledValues(now); pantBus.gain.setValueAtTime(pantBus.gain.value, now); pantBus.gain.linearRampToValueAtTime(0, now + 0.15);
      },
      runStart: function (t) {            // 開始跑：短促用力吸一口氣＋衣擺甩動
        if (!movesOn()) return;
        var f = noise(cueBus, t, 'bandpass', 900, 1.2, 0.12, 0.02, 0.16); f.frequency.exponentialRampToValueAtTime(1700, t + 0.16);
        noise(cueBus, t + 0.05, 'bandpass', 3200, 0.8, 0.04, 0.03, 0.18);
        run.on = true; run.nextPant = t + C.RUN_PANT_GAP;
      },
      runStop: function (t) {             // 停下：吐一口長氣
        if (!movesOn()) return;
        var f = noise(cueBus, t, 'lowpass', 1200, 0.8, 0.1, 0.03, 0.45); f.frequency.exponentialRampToValueAtTime(420, t + 0.45);
        run.on = false;
      },
      crouchOn: function (t) {            // 蹲下：衣料摩擦、膝蓋輕觸地（很輕）
        if (!movesOn()) return;
        noise(cueBus, t, 'bandpass', 2200, 0.9, 0.035, 0.02, 0.14);
        noise(cueBus, t + 0.1, 'lowpass', 300, 0.8, 0.05, 0.003, 0.05);
      },
      crouchOff: function (t) {           // 站起：衣料摩擦往上
        if (!movesOn()) return;
        var f = noise(cueBus, t, 'bandpass', 1800, 0.9, 0.03, 0.03, 0.15); f.frequency.exponentialRampToValueAtTime(2800, t + 0.15);
      },
      stepLoud: function (t, d) {         // 不合拍的腳步：清楚，有 {x, z} 就放在那個位置（3D）
        if (movesOn() && d && d.crouch === true) { streakStep(t, false); CUES._crouchLoud(t, d); return; }   // 蹲走離拍：輕一半，只有很近的衛兵聽到
        var dest = cueBus;
        if (d && isFinite(d.x) && isFinite(d.z)) {
          var p = selfPanner(); setPos(p, +d.x, 0.05, +d.z, ctx.currentTime, true);
          dest = ctx.createGain(); dest.gain.value = 1; dest.connect(p);
        }
        var mm = d && d.mash === true ? C.STEP_MASH_MUL : 1;   // 12/18 亂按大聲一點
        streakStep(t, false);
        if (smpStep(cueBus, t, mm)) { CUES.gravel(t + 0.05, d); guardStartle(t + 0.12); return; }
        stepSound(dest, t, mm * C.STEP_LOUD_GAIN / 0.45);
        // 碎石被踩碎的「喀嚓」（11/08）：1～4 kHz 為主、要比鼓點亮，筆電喇叭也聽得清楚。
        // 腳就在自己腳下，不走 HRTF（會損失約 6 dB），直接進 cueBus；幾顆小石子互相碰的短促「叮」錯開 12 ms，加三段摩擦噪音
        var cg = C.STEP_CRUNCH_GAIN * mm;
        for (var i = 0; i < 5; i++) tone(cueBus, t + 0.004 + i * 0.012, 'sine', 1500 + Math.random() * 2000, 0, 0, cg * 0.5, 0.001, 0.03);
        noise(cueBus, t + 0.004, 'bandpass', 1800, 0.8, cg * 2.2, 0.001, 0.05);
        noise(cueBus, t + 0.012, 'bandpass', 2800, 1.0, cg * 1.8, 0.001, 0.07);
        noise(cueBus, t + 0.03, 'bandpass', 2200, 1.5, cg * 1.1, 0.002, 0.1);
        CUES.gravel(t + 0.05, d);           // 暗示：碎石滾動一聲（走暗示匯流排，盲區不響）
        guardStartle(t + 0.12);             // 最近的衛兵短促吸氣：你被聽到了
      },
      // ---------- 暗示聲（2.1 節）：全部走 hintBus，和盲區重疊就不發 ----------
      gravel: function (t, d) {           // 碎石滾動：幾顆小石子一路滾開，越來越輕
        if (!hintFree(t, 0.45)) return;
        var out = d && isFinite(d.x) ? hintAt(+d.x + 0.4, +d.z + 0.3, 0.05) : hintBus;
        for (var i = 0; i < 6; i++) {
          var ti = t + i * (0.045 + Math.random() * 0.04), k = 1 - i / 7;
          noise(out, ti, 'bandpass', 2400 + Math.random() * 2000, 3, C.GRAVEL_GAIN * k, 0.001, 0.018);   // 2.4～4.4 kHz：喇叭最清楚的那一帶
          tone(out, ti, 'sine', 2200 + Math.random() * 1800, 0, 0, C.GRAVEL_GAIN * 0.12 * k, 0.001, 0.03);
        }
      },
      companionGasp: function (t) {       // 同伴倒吸一口氣，壓低聲音說「別動」（字幕由畫面層顯示）
        if (!hintFree(t, 0.85)) return;
        var f = noise(companionOut, t, 'bandpass', 1100, 1.4, C.WHISPER_GAIN * 0.35, 0.05, 0.16);
        f.frequency.exponentialRampToValueAtTime(2600, t + 0.2);
        whisper(companionOut, t + 0.3, SAY.dontMove, C.WHISPER_GAIN);
      },
      whisperNow: function (t) {          // 同伴低聲說「就是現在」：排在盲區之前結束（盲區開始時正好說完）
        if (!hintFree(t, 0.62)) return;
        whisper(companionOut, t, SAY.now, C.WHISPER_GAIN * 0.85);
      },
      growl: function (t, d) {            // 衛兵起疑：喉嚨裡一聲低吼（「嗯？」），從衛兵的位置傳來
        if (!hintFree(t, 0.8)) return;
        var out = d && isFinite(d.x) ? hintAt(+d.x, +d.z, 1.6) : hintBus;
        var o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), tr = ctx.createOscillator(), tg = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(92, t); o.frequency.linearRampToValueAtTime(118, t + 0.35); o.frequency.linearRampToValueAtTime(84, t + 0.7);
        lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 2;
        tr.frequency.value = 17; tg.gain.value = 0.35; tr.connect(tg); tg.connect(g.gain);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(C.GROWL_GAIN, t + 0.08);
        g.gain.setValueAtTime(C.GROWL_GAIN, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
        o.connect(lp); lp.connect(g); g.connect(out); o.start(t); tr.start(t); o.stop(t + 0.8); tr.stop(t + 0.8);
        noise(out, t, 'lowpass', 600, 0.8, C.GROWL_GAIN * 0.5, 0.05, 0.5);   // 鼻息
      },
      latchClick: function (t) {          // 門閂快要發出聲音：鐵環輕輕「喀」一下（節奏正往快走，該放手了）
        if (!hintFree(t, 0.15)) return;
        tone(hintBus, t, 'square', 2900, 2100, 0.01, 0.025, 0.001, 0.03);
        noise(hintBus, t, 'highpass', 4500, 1, 0.08, 0.001, 0.02);
      },
      latchStep: function (t, d) { latchNote(t, d); },
      latchHit: function (t, d) { latchHitPhrase(t, d); },
      latch: function (t) {               // 門閂：木頭摩擦 + 撞擊；開頭一聲刺耳的「喀」（高頻推只會在 p > 0.5，碰不到盲區）
        tone(cueBus, t, 'square', 2600, 1900, 0.02, 0.06, 0.001, 0.04);
        noise(cueBus, t, 'highpass', 4200, 1, 0.22, 0.001, 0.03);
        var o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.value = 85; lfo.frequency.value = 23; lg.gain.value = 25;
        lfo.connect(lg); lg.connect(o.frequency);
        f.type = 'bandpass'; f.frequency.value = 650; f.Q.value = 3;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.06);
        g.gain.setValueAtTime(0.25, t + 0.32); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
        o.connect(f); f.connect(g); g.connect(cueBus); o.start(t); lfo.start(t); o.stop(t + 0.45); lfo.stop(t + 0.45);
        tone(cueBus, t + 0.42, 'sine', 180, 120, 0.08, 0.5, 0.002, 0.18);
        noise(cueBus, t + 0.42, 'bandpass', 1100, 1.5, 0.4, 0.001, 0.05);
      },
      down: function (t, d, dest) {       // 倒地：悶響 + 遠遠一點青銅碰撞；dest 給放倒用（走放倒的匯流排）
        var out = dest || cueBus;
        tone(out, t, 'sine', 75, 38, 0.4, 0.9, 0.004, 0.6);
        noise(out, t, 'lowpass', 220, 0.8, 0.6, 0.003, 0.25);
        tone(out, t + 0.09, 'sine', 820, 0, 0, 0.04, 0.001, 0.25);
        tone(out, t + 0.09, 'sine', 1310, 0, 0, 0.025, 0.001, 0.18);
      },
      bell: function (t, d, dest) {       // 警鐘：青銅鐘，敲三下（追殺開始時停掉高度警覺嗡鳴）；dest 給被抓用（走被抓的匯流排）
        stopAlertedDrone(t);
        var out = dest || cueBus;
        var part = [0.56, 0.92, 1.19, 1.71, 2, 2.74, 3, 3.76], amp = [1, 0.7, 0.6, 0.45, 0.4, 0.25, 0.2, 0.15];
        for (var s = 0; s < 3; s++) for (var i = 0; i < part.length; i++)
          tone(out, t + s * 0.55, 'sine', 330 * part[i], 0, 0, 0.12 * amp[i], 0.002, 2.6 - i * 0.22);
      },
      preBlind: function (t) {            // 盲區快到了（11/08 改）：木魚「叩、叩」兩聲，短促、木質，1～3 kHz 為主，喇叭上也聽得出來
        function tok(tt, g) {             // 木魚：空腔共鳴 1.35 kHz 為主＋兩個不諧和泛音，木槌敲到的「嗒」；0.1 秒內收掉
          tone(cueBus, tt, 'sine', 1350, 1280, 0.05, 0.55 * g, 0.001, 0.11);
          tone(cueBus, tt, 'sine', 2050, 2000, 0.04, 0.3 * g, 0.001, 0.07);
          tone(cueBus, tt, 'sine', 2780, 0, 0, 0.16 * g, 0.001, 0.045);
          noise(cueBus, tt, 'bandpass', 1900, 1.4, 0.5 * g, 0.001, 0.02);
        }
        // 殘響掩護：木魚降為教學輔助，跟規則的 visualAid 一起淡出（第 0、1 區有，之後沒有）
        var va = 1;
        if (coverMode()) { va = lastState && isFinite(lastState.visualAid) ? clamp(+lastState.visualAid, 0, 1) : 1; if (va < 0.02) return; }
        if (SMP.on.lead && SMP.groups['lead-1'] && barOn() && steadyOn() && !st.hunted) return;   // 這一擊前已經有鋪陳三下，不再疊預告
        if (SMP.on.pre && smp('pre', cueBus, t, smpGain('pre') * va)) return;   // 外部音檔：兩聲悶鼓，間隔一樣是 0.095 秒
        tok(t, C.PRE_BLIND_GAIN * va); tok(t + 0.095, C.PRE_BLIND_GAIN * 0.7 * va);   // 兩聲在 0.2 秒內結束，離盲區還有 0.2 秒
      },
      blind: function (t) {               // 盲區提示：很輕、很悶的一下（殘響掩護下由重合擊取代，不另外響）
        if (coverMode()) return;
        tone(cueBus, t, 'sine', 300, 220, 0.06, 0.05, 0.003, 0.12);
        noise(cueBus, t, 'lowpass', 700, 0.7, 0.03, 0.01, 0.15);
      },
      win: function (t) {                 // 勝利：城門大開（轟隆、木頭呻吟）＋號角
        noise(cueBus, t, 'lowpass', 120, 0.7, 0.8, 0.6, 2.6);
        tone(cueBus, t, 'sine', 45, 38, 2.5, 0.6, 0.5, 2.8);
        CUES.latch(t + 0.1); CUES.latch(t + 0.7);
        // 號角奏主題：在 update 看到 phase === 'win' 時排（音樂層，見 winTheme），這裡只留城門與鼓
        if (SMP.on.win && SMP.groups.win) return;   // 過關樂句自己有鼓，這串拍子不同，疊上去會亂
        for (var i = 0; i < 8; i++) CUES._drum(t + 3.9 + i * 0.32, i % 4 === 0 ? 1 : 0.6);
      },
      alert: function (t) {               // 起疑：衛兵猛然轉身，短促的青銅刮擦＋低鼓一擊
        tone(cueBus, t, 'sine', 70, 45, 0.25, 0.6, 0.003, 0.4);
        var f = noise(cueBus, t, 'bandpass', 2400, 6, 0.35, 0.01, 0.35); f.frequency.exponentialRampToValueAtTime(3600, t + 0.3);
        tone(cueBus, t + 0.02, 'sine', 990, 1180, 0.3, 0.05, 0.01, 0.4);
        tone(cueBus, t + 0.02, 'sine', 1050, 1240, 0.3, 0.04, 0.01, 0.4);   // 兩條略不和諧
      },
      alerted: function (t) {             // 衛兵進入高度警覺（10 秒）：低沉嗡鳴 200～400 Hz，持續到 alert_over 或 hunt 為止
        if (st.hunted || st.panicOn) return;   // 追殺、警戒中不響（update 會在條件解除後依規則狀態補開）
        startAlertedDrone(t);
      },
      alertOver: function (t) {           // 高度警覺結束：停掉嗡鳴，輕的下行兩音表示鬆口氣
        // 還有別的衛兵在警覺（lastState 是規則的同一個 game 物件，送音效時已是這一幀的結果）：不停、不放鬆口氣的音
        if (lastState && lastState.guards && lastState.guards.some(function (q) { return q && q.active !== false && q.state === 'alerted'; })) return;
        stopAlertedDrone(t);
        tone(cueBus, t, 'triangle', 440, 415, 0.12, 0.08, 0.01, 0.22);
        tone(cueBus, t, 'sine', 880, 0, 0, 0.02, 0.01, 0.15);
        tone(cueBus, t + 0.16, 'triangle', 330, 310, 0.14, 0.07, 0.01, 0.32);
        tone(cueBus, t + 0.16, 'sine', 660, 0, 0, 0.02, 0.01, 0.2);
        noise(cueBus, t + 0.04, 'bandpass', 700, 1.2, 0.06, 0.04, 0.38);
      },
      caught: function (t) {              // 被抓：重擊＋警鐘（停掉高度警覺嗡鳴）；走被抓的匯流排（FAIL_CUE_GAIN＋限制器），遊戲各層由 failUpdate 退下去
        stopAlertedDrone(t);
        var out = failCueBus();
        tone(out, t, 'sine', 90, 35, 0.5, 1.0, 0.002, 0.9);
        noise(out, t, 'lowpass', 600, 0.8, 0.7, 0.002, 0.3);
        CUES.bell(t + 0.15, null, out);
      },
      takedown: function (t) {            // 暗殺成功：保留原本倒地聲，疊加短的低頻悶擊
        var out = takedownBus();   // 12/01：整體壓到 TAKEDOWN_GAIN＋限制器（背刺定格時峰值不超過被抓的 −9.6 dB）
        CUES.down(t, null, out);
        // 11/10：草稿 0.75／低通 140 Hz 讓峰值到 −0.9 dB，卻全在 200 Hz 以下（筆電喇叭聽不到）；低頻降到 0.22、雜訊層改 320 Hz 帶通（喇叭聽得到的一聲悶「噗」）
        tone(out, t, 'sine', 58, 32, 0.1, 0.22, 0.002, 0.15);
        noise(out, t + 0.003, 'bandpass', 320, 1.1, 0.3, 0.002, 0.07);
      },
      takedownFail: function (t) {        // 暗殺失手：扭打、青銅碰撞
        noise(cueBus, t, 'bandpass', 700, 1, 0.4, 0.01, 0.2);
        tone(cueBus, t + 0.12, 'sine', 760, 0, 0, 0.08, 0.001, 0.4);
        tone(cueBus, t + 0.12, 'sine', 1137, 0, 0, 0.06, 0.001, 0.3);
        CUES.step(t + 0.25); CUES.step(t + 0.4);
      },
      calmOk: function (t, d) {           // 安撫成功一次：低吟唱主題動機的下一個音（4 次＝唱完前 4 音的短句）
        var i = calmNoteIndex(d, true, ctx.currentTime);
        hum(t, THEME.notes[i].midi);
        if (log) log.push({ type: 'hum', t: t, i: i, ok: true });
      },
      calmBad: function (t, d) {          // 安撫失敗：唱歪了——偏 30～60 音分、破音
        var i = calmNoteIndex(d, false, ctx.currentTime);
        var cents = (30 + Math.random() * 30) * (Math.random() < 0.5 ? -1 : 1);
        hum(t, THEME.notes[i].midi, { cents: cents, crack: true });
        noise(cueBus, t, 'lowpass', 300, 0.7, 0.12, 0.003, 0.15);
        if (log) log.push({ type: 'hum', t: t, i: i, ok: false, cents: cents });
      },
      calmDone: function (t) {            // 衛兵回到巡邏：長長吐一口氣＋低吟和聲
        CUES.breathOut(t);
        tone(cueBus, t + 0.1, 'sine', 146.8, 0, 0, 0.07, 0.3, 1.4);
        tone(cueBus, t + 0.1, 'sine', 220, 0, 0, 0.05, 0.3, 1.4);
      },
      checkpoint: function (t) {          // 檢查點：一聲撥弦（像里拉琴），很輕
        [293.7, 440].forEach(function (f, i) {
          tone(cueBus, t + i * 0.12, 'triangle', f, 0, 0, 0.09, 0.002, 1.1);
          tone(cueBus, t + i * 0.12, 'sine', f * 2, 0, 0, 0.03, 0.002, 0.6);
        });
      },
      dash: function (t, d) {             // 衝刺：一陣風聲＋兩步；追殺中盲區衝刺（d.hunt 為真）疊加一層風切
        var f = noise(cueBus, t, 'bandpass', 500, 0.8, 0.3, 0.06, 0.25); f.frequency.exponentialRampToValueAtTime(1600, t + 0.25);
        if (d && d.hunt) {
          var fw = noise(cueBus, t, 'bandpass', 900, 1.8, 0.42, 0.02, 0.28);
          fw.frequency.exponentialRampToValueAtTime(3600, t + 0.22);
          noise(cueBus, t + 0.02, 'highpass', 2400, 1.2, 0.18, 0.01, 0.15);
        }
        CUES.step(t + 0.05); CUES.step(t + 0.2);
      },
      escape: function (t) {              // 甩掉追兵：喘一口氣，節奏退去後的空
        stopAlertedDrone(t);
        var f = noise(cueBus, t, 'bandpass', 1200, 0.8, 0.3, 0.1, 0.8); f.frequency.exponentialRampToValueAtTime(450, t + 0.9);
        tone(cueBus, t, 'sine', 73.4, 0, 0, 0.08, 0.4, 1.8);
      },
      huntStep: function (t, d) {         // 追殺中合拍踩一步：短確認音，音高隨 index 上升
        var idx = (d && d.index) ? d.index : 1;
        var stepFreqs = [587.3, 698.5, 880.0];
        var f0 = stepFreqs[clamp(idx, 1, stepFreqs.length) - 1];   // 規則 HUNT_STEP_ESCAPE = 3，第 3 步後歸零；超過就停在最高音，不繞回低音
        tone(cueBus, t, 'triangle', f0, f0 * 0.96, 0.02, 0.16, 0.001, 0.07);
        tone(cueBus, t, 'sine', f0 * 2.75, 0, 0, 0.05, 0.001, 0.04);
        noise(cueBus, t, 'bandpass', f0 * 1.5, 2.5, 0.12, 0.001, 0.025);
      },
      huntSlip: function (t) {            // 連續合拍甩開一段：金屬「鏗」2～4 kHz，短而亮
        var base = 2400;
        var parts = [1, 1.28, 1.53, 1.67];
        var amps = [0.22, 0.15, 0.12, 0.08];
        for (var i = 0; i < parts.length; i++) {
          tone(cueBus, t, 'sine', base * parts[i], base * parts[i] * 0.98, 0.02, amps[i], 0.001, 0.2 - i * 0.03);
        }
        noise(cueBus, t, 'bandpass', 3200, 3.0, 0.28, 0.001, 0.03);
        noise(cueBus, t + 0.004, 'highpass', 3600, 1.0, 0.15, 0.001, 0.06);
      },
      trapdoor: function (t) {            // 木馬暗門：木頭吱呀＋落地
        CUES._creak(t, 0.3); CUES._creak(t + 0.35, 0.22);
        tone(cueBus, t + 0.8, 'sine', 130, 90, 0.1, 0.4, 0.002, 0.25);
        noise(cueBus, t + 0.8, 'lowpass', 500, 0.8, 0.35, 0.002, 0.1);
      },
      _creak: function (t, g) {           // 木頭摩擦一聲
        var o = ctx.createOscillator(), f = ctx.createBiquadFilter(), gg = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(70 + Math.random() * 30, t); o.frequency.linearRampToValueAtTime(110 + Math.random() * 40, t + 0.3);
        lfo.frequency.value = 18 + Math.random() * 10; lg.gain.value = 20; lfo.connect(lg); lg.connect(o.frequency);
        f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 4;
        gg.gain.setValueAtTime(0.0001, t); gg.gain.exponentialRampToValueAtTime(g, t + 0.05); gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
        o.connect(f); f.connect(gg); gg.connect(cueBus); o.start(t); lfo.start(t); o.stop(t + 0.35); lfo.stop(t + 0.35);
      },
      _drum: function (t, g) { INST[0](cueBus, t, 0.8 * g); }
    };

    if (opts.autoStart !== false) { tick(); startTimer(); }

    // ---------- 開場跟拍校準（2026-11-24）----------
    // calibClicks(n = 8, opts)：先 CALIB_COUNT_IN 下預備（同一種鼓、較輕），再 n 下跟拍鼓點（純框鼓，playHit 同一套音色，疊一聲敲木板）。
    //   - 拍距：calibTempo，先讀規則（state.T → 全域 RissetRules.T；RissetCalib.BPM 優先），不抄常數。
    //   - 排程：拍放進 calibQ，由既有的 scheduleTo（Worker tick、LOOKAHEAD）排到 ctx 絕對時間；呼叫當下先補排一次。
    //   - 匯流排：cueBus（音效匯流排，直接到 master）。不走 rhythmBus：那條有盲區 gate、警戒壓低與腹中低通，校準拍會被吃掉或變悶。
    //     注意 master 在序字卡（game.story === 'intro'）時整條低通 STORY_LP，畫面要在字卡翻完後才呼叫。
    //   - 回傳：n 個跟拍拍點的時間陣列（AudioContext 時間＝排程時間，和規則 beatsBetween 的 b.t 同一把尺）；
    //     陣列另帶 .countIn、.interval、.bpm、.src、.end。
    //   時鐘約定：判定用的敲擊時間是「聽到的時間」＝ ctx.currentTime − (outputLatency || baseLatency || 0)
    //     （index.html pend.actAt、knockTap、telNow 同一算法）。畫面收敲擊也要用這個式子，
    //     RissetCalib.estimate(tapTimesSec, beatTimesSec) 算出來的就是瀏覽器沒回報到的那段延遲（藍牙、喇叭、人的反應偏差）。
    var calibQ = [], calibSrc = [], calibLast = null;
    function calibClicks(n, o) {
      o = o || {};
      if (dead) return null;
      var at = isFinite(o.at) ? Math.max(ctx.currentTime, +o.at) : ctx.currentTime + C.CALIB_LEAD;
      var src = { T: RK(), rules: o.rules, calib: o.calib, interval: o.interval, bpm: o.bpm, countIn: o.countIn };
      if (src.rules === undefined) delete src.rules;
      if (src.calib === undefined) delete src.calib;
      var P = calibPlan(n, at, src);
      calibStop();                      // 再按一次＝重來，舊的拍全部取消
      P.countIn.forEach(function (t, i) { calibQ.push({ t: t, count: true, i: i }); });
      P.beats.forEach(function (t, i) { calibQ.push({ t: t, count: false, i: i }); });
      var ret = P.beats.slice();
      ret.countIn = P.countIn; ret.interval = P.interval; ret.bpm = P.bpm; ret.src = P.src; ret.end = P.end;
      calibLast = ret;
      if (log) log.push({ type: 'calibPlan', t: at, n: P.beats.length, interval: P.interval, src: P.src });
      drainCalib(ctx.currentTime + C.LOOKAHEAD, ctx.currentTime);
      return ret;
    }
    function drainCalib(end, now) {
      if (!calibQ || !calibQ.length) return;   // createAudio 開頭的第一次 tick 比 calibQ 的 var 先跑（此時還是 undefined）
      if (now == null) now = ctx.currentTime;
      while (calibQ.length && calibQ[0].t < end) {
        var e = calibQ.shift();
        if (e.t < now - 0.002) { if (log) log.push({ type: 'calibSkip', t: e.t, count: e.count, i: e.i }); continue; }   // 排程落後（分頁休眠）：過了的拍不補，免得時間錯
        var keep = collect, from = calibSrc.length; collect = calibSrc;
        if (e.count) playHit(cueBus, C.CALIB_COUNT_X, e.t, C.CALIB_COUNT_GAIN);
        else { playHit(cueBus, C.CALIB_X, e.t, C.CALIB_GAIN); if (C.CALIB_WOOD > 0) woodTap(e.t, C.KNOCK_GAIN * C.CALIB_WOOD); }
        collect = keep;
        for (; from < calibSrc.length; from++) calibSrc[from].calibAt = e.t;
        if (log) log.push({ type: 'calib', t: e.t, count: e.count, i: e.i });
      }
      if (calibSrc.length > 200) calibSrc = calibSrc.slice(-120);
    }
    function calibStop(soft) {          // soft：只取消還沒響的，正在響的讓它自己收完（提早敲滿時用）
      calibQ = [];
      var now = ctx.currentTime;
      calibSrc.forEach(function (s) { if (soft && s.calibAt <= now) return; try { s.stop(now); } catch (e) {} });
      calibSrc = [];
    }

    // ---------- 對外 ----------
    // ---------- 敲暗號：指節敲木頭、木馬裡同伴的回應（畫面角色 ?lab=horse 試驗場用）----------
    function knock(t) {                 // 玩家敲一下：指節敲木頭，短而乾（每下音高、亮度略抖，不會像機器）
      t = Math.max(ctx.currentTime, t == null ? ctx.currentTime : +t);
      woodTap(t, C.KNOCK_GAIN);
      if (log) log.push({ type: 'knock', t: t });
      return { t: t };
    }
    function woodTap(t, G) {            // 指節敲木頭的聲音本身：knock 和開場校準共用
      var j = 0.94 + 0.12 * Math.random();
      noise(cueBus, t, 'bandpass', 2600 * j, 3, 0.55 * G, 0.0008, 0.012);          // 指節碰到木頭的「喀」
      tone(cueBus, t, 'sine', 560 * j, 500 * j, 0.03, G, 0.001, 0.06);            // 木板本身短短的一聲
      tone(cueBus, t, 'triangle', 1180 * j, 1100 * j, 0.02, 0.35 * G, 0.001, 0.03);
      noise(cueBus, t, 'lowpass', 300, 0.7, 0.25 * G, 0.001, 0.03);              // 一點點厚度
    }
    // 同伴回應：從木馬的位置傳來（走 horseBus → horsePan，方向照遊戲傳來的木馬位置；opts.x、opts.z 給了就改用那個位置），
    // 隔著木板的悶響、沒有氣音；距離衰減 knockReplyGain（opts.dist 沒給就用聲音層從 state 算的離木馬距離）。count 下，間隔 KNOCK_REPLY_GAP
    function horseReply(t, opts) {
      opts = opts || {}; t = Math.max(ctx.currentTime, t == null ? ctx.currentTime : +t);
      if (isFinite(opts.x) && isFinite(opts.z)) { setPos(horsePan, +opts.x, 1.5, +opts.z, ctx.currentTime, true); horse.posSet = true; }
      var d = opts.dist != null ? +opts.dist : horse.dist, g = knockReplyGain(d), n = Math.max(1, Math.min(4, opts.count | 0 || 1));
      var r = { t: t, gain: +g.toFixed(3), dist: isFinite(d) ? +d.toFixed(2) : null, count: n };
      if (log) log.push(Object.assign({ type: 'horseReply' }, r));
      if (!(g > 0)) return r;
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = C.KNOCK_REPLY_LP; lp.Q.value = 0.8; lp.connect(horseBus);
      for (var i = 0; i < n; i++) {
        var ti = t + i * C.KNOCK_REPLY_GAP, gi = g * (i ? 0.85 : 1);
        tone(lp, ti, 'sine', 170, 120, 0.1, gi, 0.003, 0.22);                    // 空心木箱的「咚」
        tone(lp, ti, 'triangle', 340, 280, 0.06, 0.4 * gi, 0.002, 0.12);
        noise(lp, ti, 'lowpass', 450, 0.8, 0.5 * gi, 0.002, 0.08);               // 指節隔著木板的悶擊
        noise(lp, ti, 'bandpass', 800, 1.2, 0.45 * gi, 0.002, 0.06);             // 木板中頻：讓耳朵聽得出從哪邊來
      }
      return r;
    }
    // ---------- 弓弦（最小原型；docs/design/2026-11-14-style-and-input-ideas.md 第 1.1、1.3 節）----------
    // 走音效匯流排（cueBus，玩家自己的聲音）。只有呼叫 bowDraw／bowRelease／bowPluck 才響；預設版和遊戲都不呼叫，其他聲音不受影響。
    var bow = null;   // 拉弓中：{ t0, osc, lp, g, lfo, lfoG, creak: [音源] }
    function bowStopNodes(b, t) {
      try { b.g.gain.cancelScheduledValues(t); b.g.gain.setValueAtTime(b.g.gain.value || C.BOW_DRAW_GAIN, t); b.g.gain.linearRampToValueAtTime(0, t + 0.02); } catch (e) {}
      [b.osc, b.lfo].forEach(function (o) { try { o.stop(t + 0.03); } catch (e) {} });
      b.creak.forEach(function (o) { try { o.stop(t); } catch (e) {} });
    }
    function bowDraw(t) {               // 按下：上升音開始；拉滿後撐過 BOW_CREAK_AFTER 秒，弓身開始吱嘎（先排好 8 秒，放開時取消）
      t = Math.max(ctx.currentTime, t == null ? ctx.currentTime : +t);
      if (bow) bowStopNodes(bow, t);
      var osc = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lfoG = ctx.createGain();
      osc.type = 'sawtooth'; lp.type = 'lowpass'; lp.Q.value = 2;
      var N = 48, fc = new Float32Array(N), lc = new Float32Array(N);
      for (var i = 0; i < N; i++) { var u = bowTension(C.BOW_FULL * i / (N - 1)); fc[i] = bowPitch(u); lc[i] = bowPitch(u) * 3; }
      osc.frequency.setValueCurveAtTime(fc, t, C.BOW_FULL); lp.frequency.setValueCurveAtTime(lc, t, C.BOW_FULL);
      lfo.frequency.value = 7; lfoG.gain.setValueAtTime(0, t); lfoG.gain.setValueAtTime(0, t + C.BOW_FULL); lfoG.gain.linearRampToValueAtTime(C.BOW_F1 * 0.006, t + C.BOW_FULL + 0.4);   // 拉滿後手開始抖：音高微微顫動
      lfo.connect(lfoG); lfoG.connect(osc.frequency);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(C.BOW_DRAW_GAIN, t + 0.06);
      osc.connect(lp); lp.connect(g); g.connect(cueBus); osc.start(t); lfo.start(t);
      var creak = [], prevC = collect; collect = creak;
      try {
        var tc = t + C.BOW_FULL + C.BOW_CREAK_AFTER, k = 0;
        while (tc < t + C.BOW_FULL + 8 && k < 80) {
          var gk = C.BOW_CREAK_GAIN * Math.min(2, 1 + k / 12);
          noise(cueBus, tc, 'bandpass', 520 + 260 * Math.random(), 6, gk, 0.004, 0.05 + 0.04 * Math.random());
          tone(cueBus, tc, 'square', 150 + 40 * Math.random(), 110, 0.05, 0.25 * gk, 0.003, 0.05);
          tc += 0.12 + 0.14 * Math.random(); k++;
        }
      } finally { collect = prevC; }
      bow = { t0: t, osc: osc, lp: lp, g: g, lfo: lfo, lfoG: lfoG, creak: creak };
      if (log) log.push({ type: 'bow', what: 'draw', t: t });
      return { t: t };
    }
    function bowTwang(t, tension) {     // 放箭的弦聲：短促的「嘣」，張力越大越響、越高，尾端一聲「啾」
      var f = bowPitch(tension) / 2, G = C.BOW_TWANG_GAIN * (0.4 + 0.6 * tension), ch = C.BOW_CHIRP;
      noise(cueBus, t, 'bandpass', 1800, 2, 0.8 * G, 0.001, 0.03);
      tone(cueBus, t, 'triangle', f * 1.02, f, 0.05, G, 0.002, 0.35);
      tone(cueBus, t, 'sine', f * 2, f * 2, 0, 0.35 * G, 0.002, 0.22);
      tone(cueBus, t + 0.01, 'sine', ch[0], ch[1], ch[2], 0.25 * G, 0.003, ch[2] + 0.03);
    }
    function bowRelease(t) {            // 放開：上升音收掉、弦聲。回傳放開的時刻、張力、有沒有在吱嘎（給面板與之後的規則判斷）
      t = Math.max(ctx.currentTime, t == null ? ctx.currentTime : +t);
      if (!bow) return null;
      var b = bow; bow = null;
      var dt = t - b.t0, tension = bowTension(dt), creaking = dt >= C.BOW_FULL + C.BOW_CREAK_AFTER;
      bowStopNodes(b, t); bowTwang(t, tension);
      var r = { t: t, held: +dt.toFixed(3), tension: +tension.toFixed(3), pitch: Math.round(bowPitch(tension)), creaking: creaking };
      if (log) log.push(Object.assign({ type: 'bow', what: 'release' }, r));
      return r;
    }
    function bowPluck(t) {              // 空彈弓弦（1.3 節）：不搭箭彈一下，一個清楚的音。規則要拿回傳的時刻判斷落不落在拍上
      t = Math.max(ctx.currentTime, t == null ? ctx.currentTime : +t);
      var f = C.BOW_PLUCK_HZ, G = C.BOW_PLUCK_GAIN, ch = C.BOW_CHIRP;
      noise(cueBus, t, 'bandpass', 2200, 2.5, 0.5 * G, 0.001, 0.02);
      tone(cueBus, t, 'triangle', f * 1.01, f, 0.04, G, 0.002, 0.7);
      tone(cueBus, t, 'sine', f * 2, f * 2, 0, 0.4 * G, 0.002, 0.45);
      tone(cueBus, t, 'sine', f * 3, f * 3, 0, 0.15 * G, 0.002, 0.25);
      tone(cueBus, t + 0.012, 'sine', ch[0], ch[1], ch[2], 0.3 * G, 0.003, ch[2] + 0.03);
      if (log) log.push({ type: 'bow', what: 'pluck', t: t });
      return { t: t };
    }
    function bowCancel(t) { if (!bow) return; bowStopNodes(bow, Math.max(ctx.currentTime, t == null ? ctx.currentTime : +t)); bow = null; }   // 不放箭直接收弓（沒有弦聲）
    function bowInfo(t) {
      t = t == null ? ctx.currentTime : t;
      if (!bow) return { drawing: false, tension: 0 };
      var dt = Math.max(0, t - bow.t0), u = bowTension(dt);
      return { drawing: true, held: +dt.toFixed(2), tension: +u.toFixed(3), pitch: Math.round(bowPitch(u)), full: dt >= C.BOW_FULL, creaking: dt >= C.BOW_FULL + C.BOW_CREAK_AFTER };
    }
    // ---------- 序的四段聲音（storyCue）：第一次呼叫才建自己的匯流排（乾聲＋一點大廳殘響，直接到輸出），沒呼叫的遊戲完全不經過 ----------
    var sc = { bus: null, nodes: [] };
    function scBus() {
      if (sc.bus) return sc.bus;
      sc.bus = ctx.createGain(); sc.bus.gain.value = C.STORY_CUE_GAIN; sc.bus.connect(comp);
      var v = ctx.createConvolver(); v.buffer = makeIR(3.2, 2.4);
      var send = ctx.createGain(); send.gain.value = 0.4; sc.bus.connect(send); send.connect(v);
      var vo = ctx.createGain(); vo.gain.value = 0.45; v.connect(vo); vo.connect(comp);
      return sc.bus;
    }
    function scEnv(dest, t, dur, aIn, aOut) {   // 一段聲音自己的淡入淡出外層
      var g = ctx.createGain(); g.connect(dest);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + aIn);
      g.gain.setValueAtTime(1, t + dur - aOut); g.gain.linearRampToValueAtTime(0, t + dur);
      return g;
    }
    function scLoop(dest, t, dur, type, f, q, peak, fadeIn, fadeOut) {   // 一直響的濾波雜訊（地鳴、人群），自己淡入淡出
      var src = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = noiseBuf; src.loop = true; flt.type = type; flt.frequency.value = f; flt.Q.value = q;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + fadeIn);
      g.gain.setValueAtTime(peak, t + dur - fadeOut); g.gain.linearRampToValueAtTime(0, t + dur);
      src.connect(flt); flt.connect(g); g.connect(dest); src.start(t, Math.random()); src.stop(t + dur + 0.05);
      if (collect) collect.push(src);
      return { flt: flt, g: g };
    }
    // 外部音檔的字卡聲音（SMP.on.story，清單 story-*）：殘響已經做在檔裡，所以直接到 comp，不進 scBus。沒開、沒有這一段就回 false，呼叫的人退回合成
    var sf = [];
    function storyFileFade(now, f) {     // 還在響的字卡音檔在 f 秒內收掉
      sf.forEach(function (v) { var g = v.g.gain; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + f); try { v.src.stop(now + f + 0.02); } catch (e) {} });
      sf = [];
    }
    function nextSteady(t, per) {        // t 之後穩鼓的下一拍；沒有穩鼓，或穩鼓不是 per 秒一拍，就回 t（不等）
      var Rr = getRules(); if (!steadyOn() || !Rr || typeof Rr.steadyBeats !== 'function') return t;
      var b = Rr.steadyBeats(t + 0.01, t + 2 * per + 0.02, lastState);
      return b.length > 1 && Math.abs(b[1].t - b[0].t - per) < 0.01 ? b[0].t : t;
    }
    function storyFile(name, t, dur) {
      var G = SMP.on.story ? SMP.groups['story-' + name] : null; if (!G) return false;
      storyFileFade(ctx.currentTime, 0.8);   // 上一張的尾音讓給這一張（提早翻頁也一樣）
      var g = ctx.createGain(), at = G.beat_sec ? nextSteady(t, G.beat_sec) : t; g.connect(comp);
      if (G.beat_sec && dur) { g.gain.setValueAtTime(1, Math.max(at, t + dur - 1.8)); g.gain.linearRampToValueAtTime(0, t + dur); }   // 第三張：檔案比字卡長，照字卡的長度淡出
      var src = smp('story-' + name, g, at, smpGain('story-' + name)); if (!src) return false;
      if (G.beat_sec && dur) src.stop(t + dur + 0.05);
      sf.push({ g: g, src: src });
      return true;
    }
    var STORY_PLAY = {
      cart: function (d, t, dur) {      // 木輪拖過石板：低沉的滾動地鳴、輪子壓過石縫一下一下的悶響、木軸吱嘎；由遠而近再過去
        var o = scEnv(d, t, dur, 1.6, 1.4);
        var r = scLoop(o, t, dur, 'lowpass', 140, 0.8, 0.55, 0.8, 0.8);
        r.flt.frequency.setValueAtTime(110, t); r.flt.frequency.linearRampToValueAtTime(220, t + dur * 0.55); r.flt.frequency.linearRampToValueAtTime(130, t + dur);   // 靠近時亮一點
        for (var x = t + 0.25, i = 0; x < t + dur - 0.3; x += 0.42 + 0.12 * Math.sin(i * 1.7), i++) {
          playHit(o, 0.02, x, 0.42 + 0.12 * Math.sin(i));                      // 石縫：低鼓
          noise(o, x + 0.01, 'bandpass', 380, 1.2, 0.12, 0.002, 0.07);         // 石頭碰撞的一點顆粒
        }
        for (var c = t + 0.7; c < t + dur - 0.6; c += 1.25) {                  // 木軸吱嘎：鋸齒波滑音經帶通
          tone(o, c, 'sawtooth', 210, 150, 0.45, 0.05, 0.05, 0.4);
          noise(o, c, 'bandpass', 900, 6, 0.04, 0.05, 0.35);
        }
      },
      gate: function (d, t, dur) {      // 城門關上：厚重的門軸長長一聲吱、轟的一聲撞上、門閂落下
        var o = scEnv(d, t, dur, 0.05, 0.6);
        tone(o, t, 'sawtooth', 330, 170, 1.45, 0.07, 0.15, 1.3);               // 門軸
        noise(o, t, 'bandpass', 520, 8, 0.05, 0.2, 1.25);
        var tb = t + 1.55;                                                      // 撞上
        tone(o, tb, 'sine', 62, 34, 0.5, 0.9, 0.003, 1.2);
        tone(o, tb, 'triangle', 120, 70, 0.25, 0.35, 0.002, 0.6);
        noise(o, tb, 'lowpass', 320, 0.7, 0.7, 0.002, 0.9);
        noise(o, tb, 'bandpass', 900, 1, 0.18, 0.001, 0.15);
        var tc = t + 2.35;                                                      // 門閂：木頭加一點銅
        playHit(o, 0.3, tc, 0.5);
        tone(o, tc + 0.01, 'sine', 1180, 1150, 0.05, 0.05, 0.001, 0.25);
        tone(o, tc + 0.01, 'sine', 1750, 1720, 0.05, 0.03, 0.001, 0.18);
      },
      cheer: function (d, t, dur) {     // 歡呼：一大群人的「啊」（三段母音共振的雜訊）湧上來，零星拍手、跺腳，再慢慢退
        var o = scEnv(d, t, dur, 1.2, 1.6);
        [[700, 4, 0.5], [1150, 5, 0.3], [2500, 6, 0.12]].forEach(function (f) {
          var v = scLoop(o, t, dur, 'bandpass', f[0], f[1], f[2], 1.3, 1.6);
          v.flt.frequency.setValueAtTime(f[0] * 0.92, t); v.flt.frequency.linearRampToValueAtTime(f[0] * 1.06, t + 1.6); v.flt.frequency.linearRampToValueAtTime(f[0], t + dur);   // 聲音往上揚
        });
        scLoop(o, t, dur, 'lowpass', 300, 0.7, 0.25, 1.3, 1.6);                // 人群的低頻厚度
        for (var k = 0; k < 46; k++) {                                          // 拍手與跺腳，中段最密
          var u = Math.random(), x = t + 0.6 + (dur - 1.6) * (0.5 + 0.5 * Math.sin(Math.PI * (u - 0.5)));
          if (k % 4 === 0) playHit(o, 0.05, x, 0.25); else if (drumVoice()) INST[2](o, x, 0.18 + 0.12 * Math.random()); else playHit(o, 0.625, x, 0.18 + 0.12 * Math.random());   // 觀眾拍手：換了低沉的鼓也還是拍手
        }
      },
      feast: function (d, t, dur) {     // 祭典的鼓隔著木板傳進來：外面的節慶鼓（低鼓加框鼓，每分鐘 112 拍）只剩低頻，很遠的人聲
        var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = C.STORY_FEAST_LP; lp.Q.value = 0.9;
        var o = scEnv(lp, t, dur, 1.4, 1.8); lp.connect(d);
        var beat = 60 / 112, pat = [[0, 0.02, 0.8], [0.5, 0.375, 0.35], [1, 0.02, 0.55], [1.5, 0.375, 0.35], [1.75, 0.375, 0.25], [2, 0.02, 0.8], [2.5, 0.375, 0.35], [3, 0.375, 0.45], [3.5, 0.375, 0.3]];
        for (var bar = 0; bar * 4 * beat < dur; bar++) pat.forEach(function (h) { var x = t + (bar * 4 + h[0]) * beat; if (x < t + dur - 0.2) playHit(o, h[1], x, h[2]); });
        scLoop(o, t, dur, 'bandpass', 600, 0.7, 0.12, 2, 1.8);                 // 很遠的人群
        tone(o, t, 'sine', 55, 55, 0, 0.12, 1.5, dur - 1.5);                    // 木板本身的低鳴
      }
    };
    function storyCue(name, t, opts) {   // 序的一段聲音；回傳 { name, t, dur }，不認得的名稱回傳 null
      var spec = STORY_CUES[name], play = STORY_PLAY[name];
      if (!spec || !play) return null;
      t = Math.max(ctx.currentTime, t == null ? ctx.currentTime : +t);
      var dur = (opts && isFinite(opts.dur) && opts.dur > 1) ? +opts.dur : spec.dur;
      if (storyFile(name, t, dur)) { if (log) log.push({ type: 'storyCue', name: name, t: t, dur: dur, file: true }); return { name: name, t: t, dur: dur }; }
      var prev = collect, nodes = []; collect = nodes;
      try { play(scBus(), t, dur); } finally { collect = prev; }
      sc.nodes.push({ t: t, end: t + dur + 3, nodes: nodes });
      sc.nodes = sc.nodes.filter(function (r) { return r.end > ctx.currentTime; });
      if (log) log.push({ type: 'storyCue', name: name, t: t, dur: dur });
      return { name: name, t: t, dur: dur };
    }
    function storyCueStop(fade) {        // 畫面跳過序時：fade 秒內收掉所有還在響的序聲音
      var now = ctx.currentTime, f = fade == null ? 0.3 : Math.max(0.01, +fade);
      storyFileFade(now, f);
      if (!sc.bus) return;
      sc.bus.gain.cancelScheduledValues(now); sc.bus.gain.setValueAtTime(sc.bus.gain.value, now); sc.bus.gain.linearRampToValueAtTime(0, now + f);
      sc.nodes.forEach(function (r) { r.nodes.forEach(function (n) { try { n.stop(now + f + 0.02); } catch (e) {} }); }); sc.nodes = [];
      sc.bus.gain.setValueAtTime(C.STORY_CUE_GAIN, now + f + 0.05);   // 收完回到原音量，下次呼叫照常
      if (log) log.push({ type: 'storyCueStop', t: now });
    }
    var api = {
      CONST: C,
      INSTRUMENTS: INST_NAME,
      drumVoiceNames: ['現在的鼓'].concat(DRUM_VOICES.slice(1).map(function (v) { return v.name; })),
      drumBankReady: function () { var b = drumBank(); return b ? b.ready : Promise.resolve(false); },   // 鼓聲短音錄好了沒（量測、試聽用）
      _lyre: function (midi, t, vel, dest) { lyre(dest || cueBus, t, midi, vel); },   // 單獨撥一聲（新舊對照用）
      _hit: function (x, t, g, dest) { playHit(dest || rhythmBus, x, t, g); },   // 單獨打一聲（新舊波形對照用）
      get T() { return Tof(ctx.currentTime); }, get t0() { return tAt(Math.floor(Pof(ctx.currentTime))); }, get blindLen() { return BL; },
      get beatSource() { return tabFromRules ? 'rules' : 'audio'; },   // 拍點公式來自規則還是本檔
      isFakeAt: function (t) { var c = Math.floor(Pof(t == null ? ctx.currentTime : t)); return !!fakeC[c]; },   // 測試用：t 所在這一輪是不是假驟降
      now: function () { return ctx.currentTime; },
      // 弓弦最小原型（試聽頁用；查看試驗場要接的話由畫面呼叫，見 agent-notes/audio.md）：預設版不呼叫，不改任何既有聲音
      bowDraw: bowDraw, bowRelease: bowRelease, bowPluck: bowPluck, bowCancel: bowCancel, bowInfo: bowInfo,
      // 敲暗號（畫面角色 ?lab=horse 用；預設版不呼叫）
      knock: knock, horseReply: horseReply,
      // 序：黑底一次一句、每句一段聲音（畫面呼叫；名稱 cart／gate／cheer／feast，見 STORY_CUES）
      storyCue: storyCue, storyCueStop: storyCueStop,
      // 催促 DRIVE：試聽頁用 setDrive(0～1) 蓋過 state.drive（可每幀呼叫，不重排已排好的拍，之後的拍照新值）；setDrive(null) 回到照 state。遊戲不呼叫，直接傳 state.drive
      setHuntInf: function (m) { ill.huntInf = (m === 'six' || m === 'old') ? m : null; dCacheKey = ''; }, getHuntInf: function () { return { mode: ill.huntInf != null ? ill.huntInf : C.HUNT_INF_MODE, on: huntInf(), urge: st.hunted && huntInf() ? huntUrge() : null, lines: dnLines(st.hunted) }; },
      setDrive: function (v) { ill.drive = v == null ? null : Math.max(0, Math.min(1, +v || 0)); }, getDrive: function () { return driveNow(); },
      // 衛兵越近鼓越急：setRadar(公尺) 蓋過 state.radarDist；null 回到照 state。getRadar 給面板
      setRadar: function (d) { radar.over = (d == null || !isFinite(+d)) ? null : Math.max(0, +d); },
      getRadar: function () { return { dist: radar.dist, target: radar.target, u: radar.u, step: radarQ(radar.u), drive: driveNow() }; },
      phase: function (t) { return frac(Pof(t == null ? ctx.currentTime : t)); },
      cyclePhase: function (t) { return Pof(t == null ? ctx.currentTime : t); },   // 累計相位（測試用）
      timeAtPhase: function (P) { return tAt(P); },
      isBlind: function (t) { t = (t == null ? ctx.currentTime : t); return !!inWins(t, windowsBetween(t - 1, t + 1)) || gateR.forced; },
      // 12/19 支援（交接總表第 7 項乙 (6)，待 Andy 勾，要聽）：重來時直接回到巡邏的聲音，不走「甩掉追兵」那段（脈衝 2 秒淡出、長音 1 秒收）。
      //   清追殺模式、脈衝、長音、還沒響的拍；濾波和殘響 0.05 秒內回原位。畫面層 retryZone 在規則重來後呼叫。
      resetHunt: function () {
        if (dead) return;
        var now = ctx.currentTime;
        hideFilter(false, now, 0.05); killBeatsAfter(now + 0.02, now);
        hm.mode = 'none'; hm.pulse = null; hm.back = null; hm.huntT0 = null;
        glideOff(now, 0.05); huntVerbG.gain.cancelScheduledValues(now); huntVerbG.gain.setTargetAtTime(1, now, 0.02);
        if (log) log.push({ type: 'huntMode', mode: 'none', from: 'retry', t: now });
      },
      // 讀規則狀態：cycle（anchor、blind）、alarm、hunted、bass、panic、zone、guards（可以直接傳整個 game）
      update: function (s) {
        if (!s || dead) return;
        var now = ctx.currentTime, k = 0.08;
        lastState = s;
        failUpdate(s, now);   // 被抓：遊戲各層退音；重來：回原音量
        radarStep(now);       // 衛兵越近鼓越急
        var tabK = (ill && ill.u ? 'u' : '') + (ill ? (ill.layers | 0) + (ill.v4 ? 'v4' : '') : '') + ',' + ruleM() + ',' + nLayers();   // 試聽模式、層數、每圈拍數也算進來（規則物件被就地改也看得到）
        if (!tabFromRules && getRules() && (getRules() !== tabTried || RK() !== tabTriedT || tabK !== tabTriedK)) { tabTried = getRules(); tabTriedT = RK(); tabTriedK = tabK; refreshTables(); }   // 規則、常數或上面這些狀態換了才重試
        else if (!(ill && ill.u) && tables[0] && tables[0].length !== ruleM()) refreshTables();   // 每圈拍數變了（第二步 7→6）就重建表
        // 規則常數：盲區長度 BLIND_LEN（舊名 BLIND）；警戒時的盲區長度（有專用常數就用，沒有同 BLIND_LEN）
        var K = s.T && typeof s.T === 'object' ? s.T : null;
        var bl = K ? (K.BLIND_LEN != null ? +K.BLIND_LEN : +K.BLIND) : (isFinite(s.blindLen) ? +s.blindLen : NaN);
        if (isFinite(bl) && bl >= 0) BL = bl;
        var blb = K ? [K.ALERT_BLIND_LEN, K.BASS_BLIND_LEN, K.PANIC_BLIND_LEN].filter(function (v) { return isFinite(v) && v > 0; })[0] : null;
        BLB = blb != null ? +blb : BL;
        if (s.bass) {
          if (isFinite(s.bass.period) && s.bass.period > 0) st.bassPeriod = s.bass.period;
          if (isFinite(s.bass.anchor)) st.gridAnchor = +s.bass.anchor;
          // 只看規則給的 nextBeat（起疑時規則會重新對齊），不自己算固定網格
          var nb = isFinite(s.bass.nextBeat) ? s.bass.nextBeat : (isFinite(s.bass.anchor) ? s.bass.anchor : null);
          if (!isFinite(s.bass.anchor) && nb != null) st.gridAnchor = nb;
          if (nb != null && Math.abs(nb - st.bassAnchor) > 1e-4) {
            var per = st.bassPeriod, off = (nb - st.bassAnchor) / per;
            var moved = Math.abs(off - Math.round(off)) * per > 0.01;   // 換了網格（不是單純往下一拍走）
            st.bassAnchor = nb;
            if (moved) {
              // 取消舊網格上已預排、還沒響的拍；並允許新網格第一拍
              bassPending = bassPending.filter(function (b) {
                if (b.t > now && Math.abs((b.t - nb) / per - Math.round((b.t - nb) / per)) * per > 0.01) {
                  b.out.gain.cancelScheduledValues(now); b.out.gain.setValueAtTime(0, now); return false;
                }
                return true;
              });
              if (st.lastBass > now) st.lastBass = -1e9;
            }
          }
          bassPending = bassPending.filter(function (b) { return b.t > now - 2; });
        }
        // 警戒時盲區改在低音拍之間（規則決定；規則有 cycle.blindMode 就照它，沒有就看 panic.active）
        var cy = s.cycle || {};
        var bm = cy.alertBlind != null ? !!cy.alertBlind : !!(s.panic && typeof s.panic === 'object' && s.panic.active && !s.hunted);
        var changed = bm !== bassMode; bassMode = bm;
        // 節拍：讀 anchor 外推；有新 anchor、盲區規則或假驟降改了，就把已預排的拍對到新預測
        takeAccel(cy, now);
        var took = takeAnchor(cy, now);
        if (cy.fake != null || cy.nextFake != null) {   // 假驟降：規則提早一個循環決定，這裡記到累計相位的循環編號上
          var c0 = Math.floor(seg.P + 1e-9), f0 = !!cy.fake, f1 = !!cy.nextFake;
          if (!!fakeC[c0] !== f0 || !!fakeC[c0 + 1] !== f1) { fakeC[c0] = f0; fakeC[c0 + 1] = f1; changed = true; }
          for (var fk in fakeC) if (+fk < c0 - 3) delete fakeC[fk];
        }
        if (took || changed) replan(now);
        // 規則的 cycle.blind 是最後裁決：在規則自己的時間點比對預測，連續兩幀不一致就以規則為準
        if (cy.blind != null) {
          var ts = cy.anchor && isFinite(cy.anchor.t) ? +cy.anchor.t : (isFinite(s.time) ? +s.time : now);
          var sb = !!cy.blind, ws = windowsBetween(ts - 2, ts + 2);
          var w = inWins(ts, ws, -0.03), mis = sb ? !inWins(ts, ws, 0.03) : !!w;
          if (gateR.forced && !sb) { gateR.force(false, now); gateM.force(false, now); gateG.force(false, now); gateH.force(false, now); gateB.force(false, now); mismN = 0; }
          else if (mis && !gateR.forced) {
            if (++mismN >= 2) {
              mismN = 0;
              if (sb && coverMode()) { /* 殘響掩護：掩護窗不靜音，只記錄 */ }
              else if (sb) { gateR.force(true, now); gateM.force(true, now); gateG.force(true, now); gateH.force(true, now); gateB.force(true, now); replan(now); }
              else if (w) {
                suppress.push({ s: w.s, e: w.e });
                gateR.force(false, now); gateM.force(false, now); gateG.force(false, now); gateH.force(false, now); gateB.force(false, now);
              }
              if (log) log.push({ type: 'blindFix', t: now, blind: sb });
            }
          } else mismN = 0;
          suppress = suppress.filter(function (x) { return x.e > now - 3; });
        }
        storyUpdate(s, now);   // 序與終的字卡（沒有 story 旗標時什麼都不做）
        st.panic = clamp(+(typeof s.panic === 'object' ? 0 : s.panic) || 0, 0, 1);
        // 分區編曲：照這一區的混音組（zoneMixIndex，關卡資料決定）；勝利時城門大開，號角完整奏一次主題
        if (s.phase === 'win') {
          if (!mz.won) {
            mz.won = true; applyZone(5);
            if (SMP.on.story && SMP.on.win && SMP.groups['story-outro']) winHold = { at: now + 1.4, card: false }; else winTheme(now + 1.4);
          }
          if (winHold) {                  // 結尾字卡有自己的聲音：過關樂句等字卡關掉才響；1.4 秒內沒有字卡（試驗場等）就照舊響
            if (s.story === 'outro') winHold.card = true;
            else if (winHold.card || now >= winHold.at) { var wt = nextSteady(now + 0.05, 0.75); winHold = null; winTheme(wt); }
          }
        } else if (winSrc || winHold) { winHold = null; if (winSrc) try { winSrc.stop(now + 0.05); } catch (e) {} winSrc = null; }
        if (s.phase !== 'win') applyZone(forcedZone != null ? forcedZone : zoneMixIndex(s, Math.max(0, (+s.zone || 0) | 0)));
        // 推門閂：推的時候每 0.45 秒一聲木頭摩擦（越接近完成越響），高頻時鬆手就不會有聲音
        if (s.gate && s.gate.pushing && !s.gate.open && s.gate.mode !== 'hits' && now - st.lastCreak > 0.45) {   // 三擊模式的每一擊由 latchHit 自己出聲
          st.lastCreak = now;
          var prog = s.gate.need ? clamp(s.gate.progress / s.gate.need, 0, 1) : 0.5;
          CUES._creak(now + 0.01, 0.12 + 0.18 * prog);
        }
        var al = clamp(+s.alarm || 0, 0, 1), hu = !!s.hunted;
        if (Math.abs(al - st.alarm) > 1e-4 || hu !== st.hunted) {
          st.alarm = al; st.hunted = hu;
          if (hu) stopAlertedDrone(now);
          alarmGain.gain.setTargetAtTime(Math.max(al * 0.9, hu ? 0.6 : 0), now, k);
          distWet.gain.setTargetAtTime(al * 0.55 + (hu ? 0.25 : 0), now, k);
          rhythmHP.frequency.setTargetAtTime(30 + al * 220, now, k);
          bassGain.gain.setTargetAtTime(hu ? 0.6 : C.BASS_BASE + (1 - C.BASS_BASE) * al, now, k);
          rhythmBus.gain.setTargetAtTime(mute.rhythm ? 0 : (hu ? 1.3 : 1), now, k);
          // 音樂層：警戒退後＋低切（讓慢低音最清楚），追殺略提高；功能層不受影響
          rampTo(musicDuck.gain, hu ? C.MUSIC_HUNT_GAIN : Math.pow(10, C.MUSIC_ALARM_DB * al / 20), C.MUSIC_RAMP);
          rampTo(musicHP.frequency, hu ? C.MUSIC_HP_BASE : C.MUSIC_HP_BASE * Math.pow(C.MUSIC_HP_ALARM / C.MUSIC_HP_BASE, al), C.MUSIC_RAMP, true);
        }
        // 警戒開始（11/08）：節奏＋失控層先壓低 ALERT_DUCK_GAIN，到低音第一拍（規則 anchor = 起疑 + BASS_LEAD）後 ALERT_DUCK_BEATS 拍，
        // 再用 0.6 秒回來；讓玩家先單獨聽到一兩下低音，知道「要跟的就是這個」。追殺或安撫完成就立刻回 1。
        var pa = !!(s.panic && typeof s.panic === 'object' && s.panic.active) && !hu;
        if (pa !== st.panicOn) {
          st.panicOn = pa;
          var dg = rhythmDuck.gain;
          dg.cancelScheduledValues(now); dg.setValueAtTime(dg.value, now);
          if (pa) {
            var an0 = (s.bass && isFinite(s.bass.anchor)) ? +s.bass.anchor : st.bassAnchor;
            var tEnd = Math.max(now + 0.5, an0 + C.ALERT_DUCK_BEATS * st.bassPeriod);
            dg.linearRampToValueAtTime(C.ALERT_DUCK_GAIN, now + 0.12);
            dg.setValueAtTime(C.ALERT_DUCK_GAIN, tEnd);
            dg.linearRampToValueAtTime(1, tEnd + 0.6);
            if (log) log.push({ type: 'alertDuck', t: now, until: tEnd });
          } else dg.linearRampToValueAtTime(1, now + 0.3);
        }
        // 高度警覺嗡鳴：規則有 alerted 欄位就以它為準（沒有的舊規則只靠 cue）
        if (s.alerted != null) {
          if (droneWanted(s)) { if (!alertedDrone || alertedDrone.until <= now + 2) startAlertedDrone(now); }
          else if (alertedDrone) stopAlertedDrone(now);
        }
        // 新訊號強調（裁決 7.9）：進第 INTRO_COVER_ZONE 區後的前 INTRO_CYCLES 記重合擊；整局第一次起疑後（不限區，安撫第一次出現就是教它的時候），
        // 低音第一拍起 INTRO_CYCLES 個循環（循環長讀規則的 cycle.T）。只調那一個訊號的音量，其他聲音不動。
        if (s !== intro.game) intro = { game: s, zone: -1, hitsLeft: 0, bassDone: false, bassFrom: Infinity, bassUntil: -Infinity };
        var zn = isFinite(s.zone) ? (s.zone | 0) : -1;
        if (zn !== intro.zone) { intro.zone = zn; intro.hitsLeft = introZone(s, zn) ? Math.max(0, C.INTRO_CYCLES | 0) : 0; }
        if (pa && !intro.bassDone) {
          intro.bassDone = true;
          var ib0 = (s.bass && isFinite(s.bass.anchor)) ? +s.bass.anchor : now;
          var icl = (s.cycle && isFinite(s.cycle.T) && s.cycle.T > 0) ? +s.cycle.T : st.bassPeriod * 2;
          intro.bassFrom = Math.max(now, ib0); intro.bassUntil = intro.bassFrom + Math.max(0, C.INTRO_CYCLES | 0) * icl;
        }
        // 暗示：規則的 hintSignals（可暗殺的衛兵、離盲區幾秒）；路線的風、號角、門外低語
        hintSig = null;
        var Rh = getRules();
        if (Rh && typeof Rh.hintSignals === 'function' && s.player) {
          try {
            var hs = Rh.hintSignals(s), km = {};
            (hs.guards || []).forEach(function (gq) { if (gq.killable) km[String(gq.id)] = true; });
            hintSig = { kill: km, blindIn: hs.blindIn };
          } catch (e) { hintSig = null; }
        }
        guardP = s.cycle && isFinite(s.cycle.p) && !s.cycle.blind ? clamp(+s.cycle.p, 0, 1) : 0;
        updateRoute(s, now);
        // 衛兵 3D：倒下、非作用中的靜音；沒有衛兵清單就全部淡掉
        // 搭配動作：屏息聽（屏息中＝state.player.breathing）、跑的時候喘氣；開關關著時兩個都不動
        var mv = movesOn(), pl = s.player;
        setListen(!!(mv && pl && pl.breathing && s.phase !== 'over'), now);
        if (mv && pl && pl.running && run.on && now >= run.nextPant) {
          var pf = noise(cueBus, now + 0.02, 'bandpass', 800, 1.1, C.RUN_PANT_GAIN, 0.03, 0.18); pf.frequency.exponentialRampToValueAtTime(500, now + 0.2);
          run.nextPant = now + C.RUN_PANT_GAP * (0.9 + Math.random() * 0.2);
        }
        if (mv && s.guards && s.guards.length != null && !hu) {   // 查看（第 13 節）：慢低音當氣氛，查看中的衛兵越近越重（不對拍）
          var near = 0;
          s.guards.forEach(function (q) { if (q && q.active !== false && q.state === 'checking' && isFinite(q.x) && pl) near = Math.max(near, clamp(1 - Math.sqrt((q.x - pl.x) * (q.x - pl.x) + (q.z - pl.z) * (q.z - pl.z)) / C.CHECK_BASS_R, 0, 1)); });
          bassGain.gain.setTargetAtTime(Math.max(C.BASS_BASE + (1 - C.BASS_BASE) * al, C.BASS_BASE + (C.CHECK_BASS_MAX - C.BASS_BASE) * near), now, 0.3);
        }
        if (mv) huntUpdate(s, now);       // 第 18 節：逃／躲／被找到／甩掉
        if (s.guards && s.guards.length != null) updateGuards(s.guards, now);
        smUpdate(s, now);      // 外部音檔的音樂：沒開時什麼都不做
        horseUpdate(s, now);   // 木馬：開關關著時只把 dist 設成無限大，什麼都不改
        // 立刻補排一次（新外推、新盲區），不等下一個 tick
        scheduleTo(now + C.LOOKAHEAD, now);
      },
      setListener: setListener,
      // 背刺定格：killFreeze(dur, t?) → { t, dur }；dur 秒內鼓聲悶一下（低通 KILL_LP、壓低 KILL_DB）再平滑回來。倒地聲照舊由 cue('takedown') 響
      killFreeze: function (dur, t) { return dead ? null : killFreeze(dur, t); },
      // 新鼓聲（第 13.3 節）：drumsInfo(p, hunted) 回傳聲音各條的音量（第 j 條＝規則第 j − 1 層），沒套那一擊前後的處理與漸強；on＝現在是不是新鼓聲
      drumsInfo: function (p, hunted) { return { on: dnOn(), gains: dnGains(frac(+p || 0), !!hunted) }; },
      tap: function (node) { comp.connect(node); },   // 試聽頁接分析器量輸出（只多接一條，不改原本的輸出）
      // 搭配動作：t（音訊時間）之後的衛兵腳步 [{x, z, t, id}]，t 是那一步實際響起的時間（可能比現在晚幾十毫秒，畫面等到 t 再畫）；開關關著時是空陣列
      guardStepsSince: function (t) { var a = +t; if (!isFinite(a)) a = -Infinity; return stepMarks.filter(function (m) { return m.t > a; }).map(function (m) { return { x: m.x, z: m.z, t: m.t, id: m.id }; }); },
      // 搭配動作 C1：屏息聽的狀態（試驗場、測試用）：on、鼓拍線音量、衛兵線音量、衛兵 panner 有幾個接在 guardListen
      listenInfo: function () { return { on: listen.on, beat: beatBus.gain.value, guard: guardListen.gain.value, voices: voices.length }; },
      // 木馬（HORSE_MODE）：試驗場面板用。setBellyLowpass(true｜false｜null＝照規則自動)；horseInfo() 讀距離、共鳴音量、低通狀態
      // 加速感試聽（聲音測試頁）：setIllusion({ timbre: true|false, bell: true|false })；null＝回到現行。illusionInfo() 給面板讀數
      // 第二輪：{ u: true, pitch, rise, roll, shep }；u 開時 6 層（ILL_U_LAYERS）、同一種鼓
      setIllusion: function (o) {
        o = o || {}; ill.u = !!o.u; ill.timbre = !!o.timbre || ill.u; ill.bell = !!o.bell;
        ill.layers = ill.u ? (o.layers === 8 ? 8 : C.ILL_U_LAYERS) : 0; ill.pitch = ill.u && !!o.pitch; ill.rise = ill.u && !!o.rise; ill.roll = ill.u && !!o.roll;
        var wasV = ill.v; ill.v = ill.u && !!o.v; ill.fake = ill.v && !!o.fake; ill.v3 = ill.v && !!o.v3; ill.v4 = ill.v && !!o.v4; ill.noHit = ill.u && !ill.v && !!o.noHit;
        tabTried = null; tabFromRules = false;   // 換模式：下一次 update 依目前模式重建表（回到現行時重新讀規則的表）
        if (ill.v && !wasV) vReset(ctx.currentTime);
        var wasF = ill.free; ill.free = !ill.u && !!o.free; if (ill.free && !wasF) fReset();   // 第三步試聽 G2、G3（新鼓聲才有效）
        var sh = !!o.shep; if (sh !== ill.shep) { ill.shep = sh; rampTo(shepBus.gain, layerOn.shepard ? (sh ? 1 : mz.mix.shep) : 0, 0.5); }
        refreshTables(); replan(ctx.currentTime);
      },
      illusionInfo: illusionInfo,
      stopHorseSignal: stopHorseSignal,   // C3 結尾演出被跳過（畫面 cinFinish）時呼叫：0.3 秒內收掉共鳴、落地、主題
      // 腹中導覽第幾步（畫面的 INTRO.step：0 沒有、1 聽、2 跟著同伴敲、3 踩著走、4 暗門開）：1、2 只剩低鼓，其他放回
      setIntroStep: function (n) { n = isFinite(+n) ? +n | 0 : 0; horse.introStep = n; if (!dead) bellyDeep(n === 1 || n === 2, ctx.currentTime); },
      setBellyLowpass: function (v) { horse.lpForce = (v == null) ? null : !!v; if (lastState) horseUpdate(lastState, ctx.currentTime); },
      horseInfo: function () {
        return { on: horseOn(), inBelly: horse.inBelly, lowpass: horse.lp === 'on', lowpassHz: bellyCut(), deep: horse.deep, introStep: horse.introStep, lowpassForce: horse.lpForce,
          dist: isFinite(horse.dist) ? +horse.dist.toFixed(2) : null, boomGain: +horseBoomGain(horse.dist).toFixed(3), boomR: C.HORSE_BOOM_R, lastBoom: horse.lastBoom };
      },
      // cue(name[, when])、cue(name, data)、cue(event)：data／event 可帶 index（calm_ok、calm_bad、latch_step）與 x、z（step_loud）。
      // event 可以是 game.out 的一筆 {type:'sfx', a:'calm_ok', index}（資料也可放在 a 物件或 data 裡）
      cue: function (name, arg) {
        if (dead || !name) return false;
        var data = {}, when = null;
        function take(o) { if (!o || typeof o !== 'object') return; ['index', 'of', 'x', 'z', 'hunt', 'n', 'need', 'start', 'cost', 'delay', 'masked', 'crouch', 'id', 'why', 'dur', 'cause', 'susp'].forEach(function (f) { if (o[f] != null && data[f] == null) data[f] = o[f]; }); }
        if (typeof name === 'object') {
          var ev = name; take(ev); take(ev.data);
          name = ev.a != null ? ev.a : (ev.name || ev.sfx || ev.cue);
          if (name && typeof name === 'object') { take(name); take(name.data); name = name.name || name.sfx || name.type || name.cue; }
        }
        if (typeof arg === 'number') when = arg;
        else if (arg && typeof arg === 'object') { take(arg); take(arg.data); if (arg.a && typeof arg.a === 'object') take(arg.a); if (isFinite(arg.when)) when = +arg.when; }
        if (typeof name !== 'string' || !name) return false;
        var key = CUE_ALIAS[name.toLowerCase().replace(/[\s_-]/g, '')] || name;
        var fn = CUES[key];
        if (!fn || key.charAt(0) === '_') return false;
        fn(when != null ? when : ctx.currentTime + 0.005, data);
        return true;
      },
      cueNames: ['breathIn', 'breathOut', 'gasp', 'step', 'stepMasked', 'stepLoud', 'latch', 'latchStep', 'latchHit', 'down', 'bell', 'preBlind', 'blind', 'win',
                 'alert', 'alerted', 'alertOver', 'caught', 'takedown', 'takedownFail', 'calmOk', 'calmBad', 'calmDone', 'checkpoint', 'dash', 'escape', 'trapdoor',
                 'huntStep', 'huntSlip', 'bellyHush', 'bellyReady', 'trapdoorOpen', 'horseSignal', 'runStart', 'runStep', 'runStop', 'crouchOn', 'crouchOff',
                 'checkStart', 'checkArrive', 'checkOver', 'huntCall', 'searchStart', 'searchDone', 'huntHeard', 'pantStart', 'pantEnd', 'checkRetarget',
                 'gravel', 'companionGasp', 'whisperNow', 'growl', 'latchClick', 'companionKnock'],
      // 開場跟拍校準：calibClicks(n = 8, opts) → n 個拍點時間（ctx 時間）；opts {at, bpm, interval, countIn, rules, calib} 試驗場覆寫用
      calibClicks: function (n, o) { return calibClicks(n, o); },
      calibStop: function (soft) { calibStop(soft); },
      calibInfo: function () { return { pending: calibQ.length, last: calibLast, tempo: calibTempo({ T: RK() }) }; },
      setMaster: function (v) { if (winG) winG.gain.setTargetAtTime(clamp(+v || 0, 0, 1.5), ctx.currentTime, 0.03); master.gain.setTargetAtTime(clamp(+v || 0, 0, 1.5), ctx.currentTime, 0.03); },
      suspend: function () { return ctx.suspend ? ctx.suspend() : Promise.resolve(); },
      resume: function () { return (ctx.resume ? ctx.resume() : Promise.resolve()).then(function () { tick(); }); },
      // 離線渲染／測試用：一次排到 tEnd
      scheduleUntil: function (tEnd) { scheduleTo(tEnd, ctx.currentTime); },
      // 測試／除錯：重排統計、衛兵聲部
      _stats: stats,
      _hint: { out: hintOut, bus: hintBus, wind: windGain, murmur: murmurGain, route: route, free: function (t, d) { return hintFree(t, d); } },
      _voices: function () { return voices.map(function (v) { return { id: v.id, speed: +v.speed.toFixed(2) }; }); },
      // ---------- 音樂層：自備配樂（測試模式，設計文件 7.1）與模式切換 ----------
      // loadTrack 接受 ArrayBuffer（會被解碼、脫離）或已解碼的 AudioBuffer；回傳 Promise<AudioBuffer>。
      // 只換音檔，不改模式；模式由 setMusicMode 決定。
      // 第二個參數 { slot: 'urge' }＝載入緊張版（和平靜版同速度、同長度的另一版），衛兵越近越往緊張版淡過去；兩版會一起重新起播
      loadTrack: function (data, opt) {
        if (dead) return Promise.reject(new Error('audio disposed'));
        var urge = !!(opt && opt.slot === 'urge');
        var p = (data && typeof data.getChannelData === 'function') ? Promise.resolve(data) : decode(ctx, data);
        return p.then(function (buf) {
          if (dead) return buf;
          if (urge) {
            if (!urgeLevel) { urgeLevel = ctx.createGain(); urgeLevel.gain.value = 0; urgeLevel.connect(musicHP); }
            music.urgeBuf = buf; if (music.buf) startTracks();
          } else if (!music.urgeBuf) {
            stopTrack();
            var src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
            src.connect(trackLevel); src.start(ctx.currentTime + 0.02);
            music.buf = buf; music.src = src;
          } else { music.buf = buf; startTracks(); }
          applyMusicLevels();
          return buf;
        });
      },
      clearTrack: function () {
        rampTo(trackLevel.gain, 0, 0.05); if (urgeLevel) rampTo(urgeLevel.gain, 0, 0.05);
        var src = music.src, us = music.urgeSrc; music.src = null; music.buf = null; music.urgeSrc = null; music.urgeBuf = null;
        if (src) { try { src.stop(ctx.currentTime + 0.06); } catch (e) {} }
        if (us) { try { us.stop(ctx.currentTime + 0.06); } catch (e) {} }
        if (music.mode !== 'synth') music.mode = 'synth';
        applyMusicLevels();
      },
      hasTrack: function () { return !!music.buf; },
      setTrackVolume: function (v) { music.trackVol = clamp(+v || 0, 0, 1.5); applyMusicLevels(0.08); },
      setSynthVolume: function (v) { music.synthVol = clamp(+v || 0, 0, 1.5); applyMusicLevels(0.08); },
      // 'synth' 合成｜'track' 只播自備音檔｜'mix' 兩者都播。沒有音檔時只接受 'synth'，回傳是否成功
      setMusicMode: function (m) {
        if (m !== 'synth' && m !== 'track' && m !== 'mix') return false;
        if (m !== 'synth' && !music.buf) return false;
        music.mode = m; applyMusicLevels(); return true;
      },
      getMusic: function () { return { mode: music.mode, synthVol: music.synthVol, trackVol: music.trackVol, hasTrack: !!music.buf, hasUrge: !!music.urgeBuf,
                                       duration: music.buf ? music.buf.duration : 0 }; },
      // ---------- 原創音樂層：各元素開關、強制分區、主題 ----------
      THEME: THEME,
      // name: 'chant'|'chorus'|'shepard'|'theme'；實驗用，關掉的元素 ZONE_XFADE 秒內淡出
      setMusicLayer: function (name, on) {
        if (!(name in layerOn) || mute.music) return false;
        layerOn[name] = !!on; var z = mz.zone; mz.zone = -1; applyZone(z, 0.5); return true;
      },
      getMusicLayers: function () { return { chant: layerOn.chant, chorus: layerOn.chorus, shepard: layerOn.shepard, theme: layerOn.theme,
                                              zone: mz.zone, forcedZone: forcedZone }; },
      setMusicZone: function (z) { forcedZone = (z == null || !isFinite(z)) ? null : clamp(Math.round(+z), 0, 4); if (forcedZone != null) applyZone(forcedZone); },
      // 主題動機奏一次（其他章的閃回也可用）：voice 'lyre'｜'horn'，opt {notes, unit}；回傳結束時間
      playTheme: function (voice, when, opt) { return dead ? 0 : playTheme(voice || 'lyre', when != null ? when : ctx.currentTime + 0.02, opt); },
      // 測試用：音樂層節點（讀 gain.value 驗證壓低）
      _music: { gate: musicGate, duck: musicDuck, hp: musicHP, synth: synthLevel, track: trackLevel,
                chant: chantBus, chorus: chorusBus, shepard: shepBus, theme: themeBus },
      log: log,
      dispose: function () {
        dead = true; if (timer) clearInterval(timer); stopWorker(); stopTrack(); calibStop(); if (liveApi === api) liveApi = null;
        stopAlertedDrone(ctx.currentTime);
        sm.srcs.concat(winSrc || [], sf.map(function (v) { return v.src; })).forEach(function (n) { try { n.stop(); } catch (e) {} });
        persist.forEach(function (n) { try { n.stop(); } catch (e) {} });
        routeLive.forEach(function (n) { try { n.stop(); } catch (e) {} });
        // 終章的風聲直接接 comp（不經 master），人群聲、逃跑長音也要停；comp 斷開，下一局沿用同一個 actx 時不會殘留疊加
        var tn = ctx.currentTime;
        try { storyStop(story.wind, tn, 0.05); } catch (e) {} story.wind = null;
        try { storyStop(story.crowd, tn, 0.05); } catch (e) {} story.crowd = null;
        if (hm.glide) { try { hm.glide.o.stop(); } catch (e) {} hm.glide = null; }
        try { master.disconnect(); } catch (e) {}
        try { comp.disconnect(); } catch (e) {}
      }
    };
    liveApi = api;
    return api;
  }

  // 全域入口（畫面可直接 RissetAudio.calibClicks(8)）：交給最近建立、還沒 dispose 的聲音層；沒有就回 null
  function calibClicksLive(n, o) { return liveApi ? liveApi.calibClicks(n, o) : null; }

  // decodeAudioData：新版回傳 Promise，舊版（Safari）只有回呼，兩種都接
  function decode(ctx, ab) {
    return new Promise(function (res, rej) {
      if (!ab || typeof ab.byteLength !== 'number') { rej(new Error('不是音檔資料')); return; }
      var r = ctx.decodeAudioData(ab, res, function (e) { rej(e || new Error('無法解碼音檔')); });
      if (r && typeof r.then === 'function') r.then(res, rej);
    });
  }

  return { samples: SMP, createAudio: createAudio, outCurve: outCurve, calibClicks: calibClicksLive, calibPlan: calibPlan, calibTempo: calibTempo, phaseAt: phaseAt, beatTimes: beatTimes, decode: decode, CONST: C, THEME: THEME, midiHz: midiHz, horseBoomGain: horseBoomGain, newDrumGains: newDrumGains, driveDrumGains: driveDrumGains, radarUrge: radarUrge, radarDrive: radarDrive, STORY_CUES: STORY_CUES, STORY_CUE_ORDER: STORY_CUE_ORDER, zoneSound: zoneSound, ZONE_MIX_NAMES: ZONE_MIX_NAMES, bowTension: bowTension, bowPitch: bowPitch, knockReplyGain: knockReplyGain, latchHitSteps: latchHitSteps };
});
