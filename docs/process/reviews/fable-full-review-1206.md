# Fable＋Opus 整份程式審查（2026-12-06，只審查）

批次：Fable `msgbatch_01NsQY6Gj6EjkJDBYynqppna`（13 請求，US$13.37）；Opus 補審 `msgbatch_015uLdbiKWxmE3p45FLSHJLW`（7 請求，US$2.33）。合計約 US$15.7。

**來源說明**：Fable 有 6 段完整；其餘 7 段（木馬之夜 3/4、4/4，雙盲洞穴 1/3、2/3，音樂花園 1/2，test1 四原型 1/2、2/2）原本空白或被截斷，已由 **claude-opus-5-5 補審**（段落標題標「Opus 補審」）。木馬之夜 4/4 與 test1 1/2 另保留 Fable 截斷前的內容，供對照。

| 作品 | 高 | 中 | 低 | 來源 |
|---|---|---|---|---|
| 木馬之夜 | 4 | 21 | 26 | 1段Fable、2段Fable、3段Opus、4段Opus |
| 雙盲洞穴 | 4 | 16 | 19 | 1段Opus、2段Opus、3段Fable |
| 及點及譯 | 2 | 7 | 7 | 1段Fable |
| 晚安小鎮 | 3 | 7 | 7 | 1段Fable |
| 音樂花園 | 5 | 13 | 15 | 1段Opus、2段Fable |
| test1 四原型 | 3 | 12 | 8 | 1段Opus、2段Opus |

## 木馬之夜

### 第 1/4 段（Fable）
## 問題清單（高→中→低）

- [嚴重度：高] 排程熱路徑在主執行緒做太多重複工 ｜ audio.js:2235-2247、1222-1245、1128-1134、2134-2152、2194-2227（自測數字在 236）｜ 催促 DRIVE 開著時，作者自己量到 audio.update 最差 11.6 毫秒，已吃掉大半個畫面幀；節奏判定的遊戲會因此掉幀、輸入時間抖動。｜ 三個根因疊在一起：
  - Worker 與主執行緒 setInterval 同時各 25 毫秒呼叫 `tick`（2242、2246），等於每秒約 80 次 `scheduleTo`。
  - 只有「真的排了」的拍才進 `evs`；低於門檻的拍（DRIVE 多疊的三條每秒上百拍）每次 tick 都重算 `tAt`、`dnGain`、`driveG`，而 `driveG` 每次還用字串相加組快取鍵（1129）。
  - 每次 tick 另外呼叫規則的 `beatsBetween` 找假驟降尾音（2138）、8 個 `Gate.plan` 各自 filter／map 出新陣列（2208-2213）。

  ｜ 建議方向：Worker 活著就停掉主執行緒計時器，並記下每條鼓「已掃到的相位」，只掃新增的那一小段。

- [嚴重度：中] DRIVE 開著時，圈末漸強落到「淡到零的那條」而不是原本最快那條 ｜ audio.js:1139-1146（對照 478-493、1226、1238）｜ 每圈最後約 0.1～0.2 秒，會以每秒約 200 拍排出一串鼓點（M=7、4 層、T≈6 秒時），聽起來是嗡聲而不是滾奏，而且正好在最響一擊之前造成節點暴增。｜ `dnGain` 用 `nS = gs.length` 找最快那條；DRIVE > 0 時 `gs` 從 nL+2 條變成 nL+5 條，`nS - 1` 變成比原設計快 8 倍的那條（k = nL+3，每圈 896 拍）。漸強把它從近零推到 `tgt`，超過 `DRIVE_MIN_GAIN` 就真的排出去。｜ 建議方向：漸強固定套在 j = nL+1，並用 `opts.log` 數一次圈末 k ≥ nL+2 的拍數確認。（這是我照程式推算的，沒有實跑。）

- [嚴重度：中] 重來／被抓後，追殺聲音狀態沒有跟著歸零（待跨段驗證）｜ audio.js:1983、2077-2100、2046-2047、2029-2045、1707-1713 ｜ 在「逃」的狀態被抓再按 R：新一局 `hunted` 變假，`huntUpdate` 會走「甩掉」那條分支。結果新局開頭 2 秒循環鼓從零淡入（`rissetFade`），舊的脈衝鼓同時淡出；`hm.pulse.lock` 還指著舊的累計相位。｜ `takeAnchor` 判定跳躍時只清 `evs`、`themePlan`、`chorusDone`、`fakeC`，不動 `hm`；`hm` 只靠每幀狀態差推進，分不出「甩掉」和「換了一局」。｜ 建議方向：偵測到跳躍或新的 state 物件時，直接把 `hm` 設回 none、`pulse` 與 `back` 設 null、呼叫 `glideOff` 和 `hideFilter(false)`；請確認 3219 行之後沒有已經做這件事。

- [嚴重度：中] 最響一擊的去重鍵會隨外推改變，可能排出兩記（需用 log 驗證）｜ audio.js:1636、1632-1647、1672-1684 ｜ 循環長度正在變、或警戒窗（時間釘在低音網格上）時，同一個窗在相鄰兩次 tick 算出的 `Math.round(Pof(t)*1000)` 可能不同，於是再排一記重合擊；舊的那一記又被 `replan` 照舊相位搬走。聽起來是兩記差幾毫秒的重擊，直接撞削峰。｜ 鍵用的是「這次外推下的相位」，但窗的身分其實是規則給的時間；兩者只在外推不變時一一對應。｜ 建議方向：鍵改用窗的身分（循環編號，或警戒窗的低音拍序號），不要用四捨五入的相位。

- [嚴重度：中] `guardVoiceAt` 找不到聲道時，每次事件新建一個 HRTF panner ｜ audio.js:2382-2387（呼叫端 2619-2671、2093；上限註解在 362）｜ 追殺、查看、搜索時事件密集，場上 HRTF panner 會超過 `MAX_GUARD_VOICES`，CPU 最吃緊的時候反而最多。另外沒有座標時直接回傳 `guardListen`：2093 行「被找到」那聲喊只帶 id，若該衛兵不在 6 個聲道內，就會沒有方向、沒有距離衰減地播出。｜ 臨時聲源沒有共用池；`isFinite(d && d.x)` 遇到 null 也會當成 0，聲音會跑到原點。｜ 建議方向：比照 `hintAt` 用 2～4 個輪用的 panner，沒座標時改查 `lastState.guards` 補位置。

- [嚴重度：中] 聲音層的生命週期有幾個常駐音源不在收尾清單（待跨段驗證）｜ audio.js:874、2053-2058、654-660、869-870、2924、566 ｜ 若畫面在重來或換關時重建 `createAudio` 而舊的沒收乾淨，會有兩組計時器同時排鼓，聽起來是鼓聲加倍。｜ `createAudio` 一建立就 `tick()` 加 `startTimer()`，並開了幾十條常駐振盪器；但「逃」的長音（沒排 stop）、序／終的 `storyLoop`、自備配樂的 `src` 都沒進 `persist`。dispose 在本段之外，我看不到。｜ 建議方向：確認 index.html 整場只建一次；dispose 要一併停 `hm.glide`、`story.crowd`、`story.wind`、`alertedDrone`、`stopTrack`、`calibStop`。

- [嚴重度：低] 殘響掩護版仍會吃掉和窗重疊的單發暗示聲 ｜ audio.js:1871-1876（對照 2199、2726、2745、1968）｜ `COVER_MODE` 下衛兵起疑低吼、碎石、同伴低語、遠方號角只要和掩護窗重疊就整個不發；低吼 0.8 秒對 5～6 秒一圈，約四分之一會無聲消失。｜ `scheduleTo` 已把靜音時段改成空的，但 `hintFree` 沒看 `coverMode()`，還在用真實窗擋。｜ 建議方向：`coverMode()` 為真時 `hintFree` 直接回 true，或改成延後到窗結束再發。

- [嚴重度：低] `bassPending` 每個低音拍都推一筆，本段沒看到清理（待跨段驗證）｜ audio.js:821-824 ｜ 每 2.4 秒留一個還連著 `bassBus` 的 GainNode 參考，長時間展示會慢慢累積。｜ 註解說只在「重新對齊」時取消，那段在 3219 行之後。｜ 建議方向：在 `scheduleLinear` 順手濾掉 `t < now − 2` 的項目。

- [嚴重度：低] 換關卡時聲源位置可能留在上一關（待跨段驗證）｜ audio.js:1596、1949-1958 ｜ 木馬 panner 只設一次（`horse.posSet`）；風、人群、號角的位置只在區號改變時更新。三個關卡檔若在同一個聲音層實例下切換、區號又相同，方向會是舊地圖的。｜ 用「設過了」和「區號沒變」當快取條件，沒把關卡物件算進去。｜ 建議方向：`s.level` 物件換了就把 `horse.posSet` 設回 false、`route.zone` 設回 −1。

- [嚴重度：低] 三條匯流排繞過 master 直接接輸出（待跨段驗證）｜ audio.js:618、677、3081-3084 ｜ 被抓的那一聲、終的風聲、序的四段聲音都直接接 `comp`。若選單的音量或靜音是調 master，這三種聲音不會跟著變。｜ 為了避開失敗退音和序的低通，各自另接了輸出。｜ 建議方向：在 `comp` 前加一個總音量節點，使用者音量只調它。

- [嚴重度：低] 建立當下、還沒收到任何遊戲狀態就先排 0.5 秒的聲音 ｜ audio.js:2924（對照 1094、1841、1063、2176-2190、2957）｜ 第一次 tick 時 `lastState` 是 null：鼓走舊鼓聲與舊路徑，低音在建立當下就排一拍；AudioContext 解鎖瞬間可能冒出一小段和遊戲狀態無關的聲音。｜ `dnOn`、`movesOn` 只看 `lastState.T`，`coverMode`、`horseOn` 卻會退回全域規則，兩組判斷基準不同。另外 `autoStart` 夾在閉包中間，後面才宣告的變數（如 `calibQ`）得靠個別防呆。｜ 建議方向：`autoStart` 移到 `return api` 之前，並在第一次 `update` 之前不排鼓與低音。

- [嚴重度：低] 試聽版分支和正式排程混在同一條熱路徑 ｜ audio.js:1082、1383-1387、1447-1449、2105-2125、1176-1185、1298-1309 ｜ `ill` 的十幾個旗標（S、U、V、G 各輪）散在 `scheduleBeats`、`windowsBetween`、`coverHit`、`beatGain` 裡；期末前改任何一邊都可能動到正式版。`vEv`、`fEv` 只增不減且每次線性掃。若正式版以 `opts.log` 建立，`log` 也會無限成長（573，待跨段驗證）。｜ 建議方向：期末版先不拆檔，但確認 index.html 不呼叫 `setIllusion`、不開 `log`，交件前別再碰這些分支。

## 本段期末前最該處理的 3 件事

1. 先降排程成本：Worker 正常時停掉主執行緒的重複計時器，並讓低於門檻的拍不要每次 tick 重算，把 audio.update 最差值壓到 2～3 毫秒以內。
2. 實測「追殺中被抓 → 按 R」和「換關卡」：確認新局開頭鼓聲沒有 2 秒淡入、沒有殘留長音，並對照 3219 行之後與 index.html 確認聲音層只建一次、dispose 收得乾淨。
3. 開 `opts.log` 錄一局有 DRIVE 與警戒的流程：數每圈末 k ≥ nL+2 的拍數與每個窗的 coverHit 筆數，確認沒有 200 拍／秒的嗡聲和重複的最響一擊。

### 第 2/4 段（Fable）
## 問題清單（高→中→低）

- [嚴重度：高] 校準把「穩定但很大的延遲」當離群值丟掉 ｜ calibration.js:34-36、59-70 ｜ 耳機殘餘延遲超過 200 毫秒時，每一下都被剔除，`ok=false`、`offsetMs=0`，校準等於沒做。延遲在 150–200 毫秒時只補到 150。判定窗只有 ±80 毫秒（檔頭第 4 行），這類玩家整局踩不準。 ｜ 離群判定是「離拍點的絕對差 > 200」，不是「離中位數多遠」，所以一致的大偏移和亂敲分不開。這正是檔頭第 3 行說要解決的藍牙情境。 ｜ 先取中位數，再以中位數為中心剔離群；超過上限時回傳「延遲過大」的狀態讓畫面提示，不要靜默回 0。

- [嚴重度：中] 牆與陰影的外觀靠名稱子字串決定，且忽略資料的 `h`、`low` ｜ index.html:1139-1159、1184-1198（`R()` 在 1037-1043 有帶出 `h`） ｜ 名字不含「水缸／貨堆／石墩」的矮掩體會畫成 4 公尺高牆，和規則的「蹲著才擋得住」對不上。名字含「界」的牆一律變 8 公尺城牆，陰影名字含「角／後／旁」就長出布篷。期末地圖與編輯器關卡的命名是否都對得上，待跨段驗證。 ｜ 畫面類型綁在顯示名稱上，改名就改外觀；`low` 只拿去畫地上的框（1148），牆高寫死 4／8／11。 ｜ 關卡資料加明確的 `kind` 欄位，牆高讀 `h`／`low`，名稱只當顯示用。

- [嚴重度：中] 路線暗示的貓頭鷹記號寫死預設地圖座標 ｜ index.html:1283-1289 ｜ `?map=final`、`?map=demo`、`?level=local` 時，六個白堊記號仍畫在預設地圖的座標上，可能浮在空中或嵌在牆裡，箭頭指錯方向。 ｜ 火盆已改成先讀關卡資料（1202-1204），記號沒跟著改，`buildRouteHints` 也沒檢查是哪張地圖。 ｜ 記號位置放進關卡資料；資料沒有時只在預設地圖畫。

- [嚴重度：中] 陶瓶畫（`?art=3`）代理光源：切換之後才出現的點光源沒被登記 ｜ index.html:2026-2031、1952、1945、2396 ｜ 新建的衛兵火把 `userData.a3vis` 是 undefined，`a3Proxy` 會跳過它，而它本身又是可見的真光源。結果是場上燈數改變，分階材質重編著色器而卡頓，這盞火把也不走抹平與代理。整關模式下 `inRegion` 幾乎恆真（1707-1708、2003），所以不會再有第二次切換來補登。衛兵何時建立，待跨段驗證。 ｜ `a3vis` 只在進出區那一次 `world.traverse` 設定；但 1945 以衛兵數變動當重掃條件，可見作者預期執行中會增減衛兵。 ｜ 在 `a3Lights` 重掃清單時，順手替新光源補 `a3vis` 並套用當下的 `proxyOn`。

- [嚴重度：中] 錄影存檔只有一次機會，失敗就整局遺失 ｜ index.html:2618-2634、2647 ｜ 關分頁或重新整理時，`pagehide` 才呼叫 `recStop`，而 `onstop` 是非同步的，頁面卸載中的自動下載多半不會完成。平常結束時若 `a.click()` 被瀏覽器擋下，片段已清空（2626），`REC.saved` 只留檔名。整局片段也全堆在記憶體（2619-2621）。 ｜ 存檔流程是「停止→非同步組檔→自動下載」，沒有保留 Blob，也沒有手動重下的入口。 ｜ 保留最近一局的 Blob 並在結束畫面放「下載錄影」按鈕；離開頁面用 `beforeunload` 提醒。

- [嚴重度：中] 輸入時間的延遲補償值會在一局中途改變（待跨段驗證） ｜ index.html:2479、2548-2549；calibration.js:3-9 ｜ 開局時 `outputLatency` 可能還是 0，程式退回 `baseLatency`，約兩秒後才變成真值（2548 註解自己承認）。若開場校準是在它還是 0 時量的，量到的偏差已含完整延遲，之後判定又多扣一次 `outputLatency`，會過度補償。校準敲擊用哪個時鐘在別段。 ｜ 每次按鍵即時讀 `outputLatency || baseLatency`，沒有在開局鎖定一個值。 ｜ 校準開始時鎖定本局的延遲值，校準與判定共用同一個數字。

- [嚴重度：中] 期末版是靠網址參數「組」出來的，沒有單一入口 ｜ index.html:5-6、609-610、933-971、1011-1016、1630-1631、2099、2563 ｜ `map／art／a3／a3z6／a3res／fx／story／intro／horse／moves／lab／step／clean／rec／fireDrive／ui` 等二十多個開關互相影響。不帶參數打開是舊地圖舊畫面，交件或展場少打一個參數就不是你要的版本。 ｜ 每個新功能都以「開關關著畫面不變」的方式疊進同一個 6000 行 IIFE，組合沒有被固定或測過。 ｜ 定一組「交件預設」寫成常數，或做一個只帶那組參數的入口頁，其餘開關只留給試驗場。

- [嚴重度：中] `disposeTree` 只認 `matCache`，其他共用快取每次都被 dispose 後再重用 ｜ index.html:1117-1129；快取在 1491、1514-1523、1660-1669、1671-1682、2132-2139、2154-2167 ｜ 換場景或移除衛兵時，`ART_MAT`、`A3.mats`、`A3.hullMats`、`discTexC`、`fanTexC`、`BS_GEO` 的材質、貼圖、幾何都被釋放。three.js 會默默重傳、重編，畫面沒壞，但那一幀會卡，軟體算圖的電腦最明顯。另外衛兵的 `ring`、`disc` 是直接掛在 `world`（2404、2407），移除衛兵時有沒有一起清，待跨段驗證。 ｜ 「共用、不釋放」的名單只有 `matCache` 一份，後來加的快取沒登記。 ｜ 共用資源統一打 `userData.shared` 標記，`disposeTree` 看標記跳過。

- [嚴重度：低] 每幀重畫與配置偏多 ｜ index.html:2051-2091、1948-1975；audio.js:3230、3247、3262、3323-3330、3344 ｜ 回紋節拍條每幀重畫兩條全寬 canvas，並每幀呼叫 `Rules.blindWindows`。`a3Proxy` 每幀新建 Map、Set 和陣列。`audio.update` 每幀做 `filter`、`windowsBetween`、`hintSignals`，還對 `bassGain` 排一次 `setTargetAtTime`。弱機上會增加 GC 與主執行緒負擔。 ｜ 內容其實每拍或每 0.5 秒才變，卻每幀重算。 ｜ 節拍條只在 `kb／rose／roseOn` 變動時重畫格子，其餘改成數值有變才排程。

- [嚴重度：低] `REC.taps` 只留最近 12 個接到喇叭的節點（待跨段驗證） ｜ index.html:2565-2578、2601 ｜ 若別段有短音效直接接 `destination`，12 個之後主輸出 `comp` 會被擠掉，下一局錄影沒有遊戲聲音。已 dispose 的舊 `comp` 也被這個陣列留住。 ｜ 用「最近 N 個」當篩選，沒有分辨節點是否還活著、是不是主輸出。 ｜ 只記每次 `createAudio` 的主輸出，`dispose` 時移除。

- [嚴重度：低] `?rec=1` 第一局可能整局退回只錄 3D 畫布（待跨段驗證） ｜ index.html:2586-2594、2611 ｜ 若 `recStart` 在分享對話框回來前就被呼叫，`REC.mode` 會被設成 `'canvas'`，整局影片沒有提示字與面板。這比 2558 註解說的「開頭一兩秒沒錄到」嚴重。 ｜ `recStart` 不等 `REC.asking` 完成。 ｜ `recStart` 先等 `REC.asking`，或分享成功後重啟錄影。

- [嚴重度：低] 階段名稱不一致：聲音層看 `'over'`，畫面層看 `'fail'` ｜ audio.js:3336；index.html:2656-2658 ｜ 若規則的失敗階段叫 `'fail'`，被抓時正在屏息的話，「屏息聽」的鼓聲壓低不會解除。規則實際用哪個名稱，待跨段驗證。 ｜ 階段字串散在三個檔案，沒有共用常數。 ｜ 階段名稱集中由規則匯出，兩邊都引用它。

- [嚴重度：低] 幾處每幀「累乘、累加、固定 1/60」依賴別處先重設 ｜ index.html:1605、2118-2119、2278 ｜ `artFrame` 的 `intensity *= k` 和 `fdFrame` 的 `scale *=` 要靠別段每幀先設回基準值，待跨段驗證。`rotation.z +=` 沒乘 `dt`，擺幅隨幀率變。節拍鍵的圈用固定 1/60 倒數，144Hz 螢幕上只剩不到一半時間。 ｜ 效果寫成對前一幀結果的增量，不是由基準值算出來。 ｜ 改成「基準值 × 當幀係數」，時間一律用 `dt`。

- [嚴重度：低] `dispose` 沒有明確收掉衛兵聲部與緊張版音軌（待跨段驗證） ｜ audio.js:3478-3490（對照 3361、3419、3431-3447） ｜ `voices`、`urgeLevel`、`music.urgeSrc` 沒出現在 `dispose` 裡。若 `stopTrack` 或別處沒處理，每開一局會留一批還在跑的節點，同一個 `actx` 越玩越重。 ｜ 收尾清單是手動列的，新增的聲源容易漏。 ｜ 所有長壽命聲源建立時登記到同一個清單，`dispose` 只跑那個清單。

- [嚴重度：低] 試玩數據在畫面層重算規則，N1 指標可能失真 ｜ index.html:2521-2533、2660-2663 ｜ `telActive` 用 `Rules.radiusAt` 自己算感知半徑，同檔別處（1993、2039）卻用規則 `hintSignals` 回報的 `r`，兩者不保證相同。暫停期間若音訊時鐘沒停，回來第一筆 `tick` 會把整段暫停算進去，待跨段驗證。 ｜ 同一條規則在畫面層有第二份實作。 ｜ 由規則提供「現在算不算主動」的查詢，暫停恢復時把 `tel.lastT` 清成 null。

- [嚴重度：低] 預設畫面的場景沒有合併，每個方塊各自一個幾何與 Mesh ｜ index.html:1034、1146、1166-1173、1226-1232（合併只在 1760-1794 的陶瓶畫路徑） ｜ 地磚、城垛、木馬木條、遠景屋子都是獨立繪製，估計數百次以上，整合顯示卡或軟體算圖會掉幀。 ｜ `box()` 每次 `new BoxGeometry`，`a3Merge` 沒有給預設與 `?art=2` 用。 ｜ 把 `a3Merge` 的「依材質合併靜態物件」抽成通用步驟，所有模式都跑。

## 本段期末前最該處理的 3 件事

1. 修 calibration.js 的離群判定（以中位數為中心、延遲過大要提示），並把校準與判定用的延遲值鎖成同一個。
2. 用 `?map=final` 實際走一遍，對照牆高、矮掩體、布篷與貓頭鷹記號，把「名稱子字串決定外觀」和寫死座標改成讀關卡資料。
3. 定下交件用的參數組合並做成預設入口，用那一組跑完整關（含重來），同時驗證陶瓶畫新衛兵的光源登記與錄影能否存下來。

### 第 3/4 段（Opus 補審）
## 問題清單（高→中→低）

- [嚴重度：高] 腹中第 1 步的計時器在暫停時照跑，會在暫停畫面底下開啟校準並恢復音訊時鐘 ｜ index.html:3133、3135-3140、3243-3244、5917-5924 ｜ 「聽。」那 4 秒內如果切分頁（3912 自動暫停）或從暫停選單按「重來這一區」，`INTRO.timer` 仍會到點執行 `introTap`。`introTap` 只檢查 `INTRO.step === 1`，所以 `calibShowBelly` 照樣跑。它開的校準面板疊在暫停畫面上，`calibBegin` 又呼叫 `actx.resume()`，把 `pause()` 刻意停住的音訊時鐘重新打開，規則時間就會往前跳。同時 3301 的 capture 監聽會接走 Esc，Esc 變成「跳過校準」，不再是「繼續遊戲」。｜ 根因：開場流程的 setTimeout 不受 `paused` 管轄；`pause()`、`retryZone()` 都沒有清掉或凍結 `INTRO.timer`，`introTap` 也不看 `paused`。｜ 建議：`pause()` 時清掉 `INTRO.timer`，`resume()` 時依剩餘時間重排；`introTap` 與 `calibBegin` 在 `paused` 時直接返回。

- [嚴重度：中] 跨局的提示狀態沒有重置，短展示換下一位觀眾時，新觀眾看不到第一次的引導 ｜ index.html:3436、3450-3453、3437、5944-5961、3014-3049 ｜ `TRIM.seen` 是全頁共用，`newGame`、`backToIntro` 都不清它。第二局起 `first` 一律為 false，所以 `follow` 第二則（例如 dash 的「最響一擊時點一下衝」）和 `HINT_MSG` 旁白都不會再出現。DEMO_ON 的設計是「下一位觀眾不必重新整理」，等於第二位以後的觀眾都拿到縮短版教學。`HS.hunted`、`KN`、`KT`、`BW` 也一樣跨局累積。｜ 根因：一局內的狀態和一頁內的狀態沒有分層，reset 函式只清畫面特效。｜ 建議：在 `newGame`（或至少 `backToIntro`）把 `TRIM.seen`、`HS`、試驗場計數一起歸零。

- [嚴重度：中] `STORY.cues` 只增不清，之後任何字卡按 Esc 都會叫 `storyCueStop` ｜ index.html:3091、3097、3345 ｜ 序播過一次後，`STORY.cues.length` 永遠大於 0。之後在「終」字卡或 demo 字卡按 Esc（Esc 會讓 `STORY.skipped = true`），都會呼叫 `audio.raw.storyCueStop(.3)`。outro 是在過關演出期間跳出的，可能誤收當下的聲音（具體收掉什麼待跨段驗證 audio.js）。｜ 根因：用「整頁累積過的 cue」判斷「這一次字卡有沒有放聲音」。｜ 建議：在 `storyShow` 開頭清空 `STORY.cues`，或改記本次字卡的 cue 數。

- [嚴重度：中] 暗區的環境光引用在換場景後可能指向舊場景；場景缺光源時每幀 traverse ｜ index.html:5171-5180 ｜ 快取只在 `RV.hemi.parent` 為空時重找。舊 world 被換掉時，舊燈的 parent（舊 world）仍不是 null，於是新場景的半球光、月光不會被調暗，暗區看起來和平常一樣，`rvBase` 也停在舊燈上。另一面，如果 world 裡沒有 HemisphereLight 或 DirectionalLight 其中之一，條件會一直成立，每幀都 `world.traverse` 整個場景。｜ 根因：用 parent 是否存在判斷引用是否有效，沒有和 `builtFor`／world 綁在一起。｜ 建議：快取時記下所屬 world，world 換了就重抓；找不到也記成「已搜過」。待跨段驗證：`build()` 與 `createLevel` 是否每局都產生新 level／world。

- [嚴重度：中] 校準、字卡、鏡頭動畫期間切分頁不會暫停，遊戲與音訊時鐘在背景照走 ｜ index.html:5912-5913、3817 ｜ `visibilitychange` 在 `lockBlocked()` 時直接 return。若在腹中校準時切走，同伴的拍子會在背景敲完，`calibFinish` 收到 0 下，回來直接顯示「沒跟上」；遊戲本身也持續 step。｜ 根因：「不鎖滑鼠」和「不能暫停」共用同一個判斷。｜ 建議：分頁隱藏時一律 suspend actx，回來再依當下畫面決定要不要顯示暫停。

- [嚴重度：中] 期末地圖衛兵 g6a 的巡邏路線穿過矮掩體「倒下的車」 ｜ level-troy-final.js:56、109 ｜ g6a 在 z=16 從 x69 走到 x76，而倒下的車佔 x74.5–76、z14–16.5，衛兵會穿車而過。這也讓「後街矮掩體擋視線」的設計在這段失真。｜ 根因：路線和掩體分開手調，沒有檢查兩者是否相交。｜ 建議：把路線改到 z≈17 或縮短到 x74；並在關卡編輯器加入「路線穿過 wall」的檢查。待跨段驗證：規則是否對衛兵做碰撞。

- [嚴重度：低] 視聽不協調期間，hud 每幀 `lag(setEdge)` 都排一個 setTimeout ｜ index.html:5488-5489、3393 ｜ p>0.8 時每秒約 60 個 150 ms 計時器加閉包，只是為了設一個 opacity。｜ 根因：把延遲顯示套在每幀的連續值上。｜ 建議：連續值改成存一個延遲佇列或時間戳，在幀內讀取；`lag` 只留給離散事件。

- [嚴重度：低] 開場預覽只認 demo 地圖，`?map=final`／`?level=local` 的開場背景是舊地圖，按開始後還要整個重建 ｜ index.html:5982-5983、3038 ｜ 開場看到的場景和實際遊玩的不同，而且多做一次 `build`。｜ 根因：預覽沒有沿用 newGame 的地圖選擇順序。｜ 建議：預覽改用與 3029-3031 相同的 `LEVEL_LOCAL || LEVEL_FINAL || LEVEL_DEMO` 選擇。

- [嚴重度：低] `sync` 在暫停時仍呼叫 `hintStaleFrame`，提示可能在暫停中被換掉；提示計時器也不因暫停而停 ｜ index.html:3794、3937、3480、3509 ｜ 回到遊戲時，暫停前那則提示可能已經沒了。｜ 根因：畫面同步和遊戲邏輯混在同一個 per-frame 函式裡。｜ 建議：`hintStaleFrame` 只在 playing 時呼叫，暫停時凍結 `hintTimer`。

- [嚴重度：低] 每幀的小配置 ｜ index.html:3821、3851、4830、4975、4477 ｜ `S.lastP = {…}`、`new Set()`、`fl` 閉包、`knockBeats` 的 slice+sort 每幀都在做，低階筆電上會增加 GC 抖動。｜ 根因：沒有重用暫存物件。｜ 建議：改成模組層級的重用 Set／物件，`clear()` 後重填。

- [嚴重度：低] 依衛兵 id 建的特效幾何體跨場景只重掛、不釋放 ｜ index.html:4779-4824、4962-4971 ｜ `HV.routes/ears/marks`、`WK.rings` 在換地圖後仍保留舊 id 的 Mesh 與 RingGeometry。｜ 根因：沒有對應 `disposeFxMeshes` 的清理。｜ 建議：在 build 新場景時一起 dispose 並清空這些 Map。待跨段驗證：`build()` 是否已處理。

- [嚴重度：低] 「恢復預設」不會清暗度存檔 ｜ index.html:3006-3011、5269 ｜ `troy-prologue.flashDark` 是另一把 key，恢復預設後暗區仍沿用上次調的暗度。｜ 根因：設定存檔分散在兩個 key。｜ 建議：把 flashDark 併進 PREFS，或在重置時一起 removeItem。

## 本段期末前最該處理的 3 件事
1. 讓 `INTRO.timer` 受暫停管轄（暫停時清掉，`introTap`／`calibBegin` 檢查 `paused`），避免校準在暫停畫面底下打開並恢復音訊時鐘。
2. `backToIntro`／`newGame` 重置 `TRIM.seen`、`HS` 等跨局狀態，確保短展示的每位新觀眾都拿到完整的第一次引導。
3. 在 `storyShow` 清空 `STORY.cues`，並修正 `revealLights` 的舊燈引用，避免結局誤收聲音、暗區在新場景失效。

### 第 4/4 段（Opus 補審）
## 問題清單（高→中→低）

- [嚴重度：高] 按住 E 推門閂時，相位可能一直用「按下那一刻」判，高頻推也不會出聲（待跨段驗證） ｜ prototypes/troy-prologue/risset.js:1620、1643、1941 ｜ 門閂是「按住」型動作，每幀都用 `pAt(actT)` 判斷安靜與否。如果畫面層在按住期間一直傳同一個 `actAt`（keydown 當下），`tt − t` 會越來越負，`pAt` 夾成 0，永遠判成 `≤ GATE_LOW_P`。結果是節奏最快時照推也安靜，城門區的核心挑戰失效。另外，按鍵若落在上一輪尾端、這一幀已跨過交接，外推相位也會被錯夾成 0。 ｜ `actAt` 的設計是給「單次按下」用的（衝刺、暗殺），卻被拿來判「持續按住」的狀態；`pAt` 只是線性外推加夾值，沒有處理跨循環。 ｜ 門閂改用本幀的 `p` 判（或只在 `actAt` 落在本幀 dt 內時才採用），並到 index.html 確認 `actAt` 在按住期間怎麼送。

- [嚴重度：中] 放倒所有追兵後仍卡在「追殺中」，出口鎖住 ｜ risset.js:1913-1921、2279-2285、2309 ｜ 暗殺挑對象時沒有排除 `state === 'hunted'` 的衛兵（hintSignals 的 killable 有排除，規則沒有）。在掩護窗裡從背後放倒最後一名追兵後，`g.hunted` 仍是 true。MOVES_MODE 下要等 `ESCAPE_STILL` 秒才會解除；舊版則要躲進影子站滿 6 秒。這段時間出口顯示「還在被追」，DRIVE 也維持最高。 ｜ `g.hunted` 是全域旗標，只靠 `endHunt` 清除，沒有和「還有沒有 active 的 hunted 衛兵」同步。 ｜ 每幀檢查：沒有任何 active 的 hunted 衛兵就直接 `endHunt()`（或暗殺時排除追兵，二選一，和 hintSignals 一致）。

- [嚴重度：中] 關卡驗證漏掉會讓遊戲當掉的欄位（編輯器存檔風險） ｜ risset.js:875-888、1129、1939、2312、944 ｜ `validateLevel` 沒檢查以下欄位：`zones[i].start`、`exit.to` 是否指向存在的區、rect 出口的 `rect`、城門區是否有 `level.gate.latch`、`horse`。編輯器存出缺這些欄位的資料時，會在 `makePlayer`、`level.zones[Z.exit.to].start`、`level.gate.latch.x` 拋出 undefined 錯誤，而且是走到出口、走到門閂旁才當，試玩中途才爆。 ｜ 註解說明「只檢查會直接當掉的欄位」，但實際只涵蓋了一部分。 ｜ 把 start、exit.to 範圍、rect 出口的 rect、gate 區要有 `level.gate.latch` 補進 `validateLevel`。

- [嚴重度：中] 音訊時間倒退時，循環時鐘凍結（待跨段驗證） ｜ risset.js:1540-1544、1590 ｜ `advanceClock` 遇到 `el <= 0` 直接 return，`clockT` 不會回退；`last` 雖然會更新，但時鐘不會。如果畫面層在重來或換場時重建 AudioContext（currentTime 歸 0）卻沿用同一個 game，時鐘和盲區會停住，直到新時間追上舊值為止。 ｜ 只處理了「大跳躍往前」（CLOCK_MAX_GAP），沒處理時間倒退。 ｜ `t < clockT` 時改走 `snapClock`（或丟出錯誤），並確認 index.html 是否會重建 AudioContext。

- [嚴重度：中] 舊版（MOVES_MODE 關）起疑中直接走出口，可以逃過安撫逾時 ｜ risset.js:1161、2306-2319 ｜ 出口只擋 `g.hunted`，沒擋 `g.panic.active`。`enterZone` 會呼叫 `clearPanic()`，前一區的 suspicious 衛兵則以 inactive 狀態永久留著。玩家只要起疑時衝過出口就沒事。 ｜ 出口鎖只考慮了追殺，沒考慮警戒。 ｜ 警戒中也套用 `lockedExit`，或明確定義換區時衛兵狀態要歸位。

- [嚴重度：低] 走路時每幀重算 `nextStepAt`，每幀配置陣列並排序 ｜ risset.js:1832、549、559、566 ｜ 走路期間每幀都呼叫 `beatsBetween`，追殺時是 5 層，每次都建新陣列再 sort；起步那一幀還會連算 `stepMasked` 和 `nearestMaskBeat`，同一窗口掃兩次。單人遊玩大致撐得住，但 `hintSignals`、聲音層也會再呼叫，低階筆電上會累積 GC 壓力。 ｜ 下一步的時間只在落步時才會變，卻每幀重算。 ｜ 落步時把 `nextStepAt` 的結果快取到 `lastStepT` 對應的變數，`stepMasked` 和 `nearestMaskBeat` 合併成一次查詢。

- [嚴重度：低] `blindWindows` 警戒分支的 `while(true)` 沒有上限 ｜ risset.js:431-440 ｜ `b` 是 Infinity，或 `bass.period` 是 0、負值時，會變成無限迴圈，整頁卡死。 ｜ 迴圈只靠 `from >= b` 結束，沒防呆。 ｜ 加上迭代次數上限，並檢查 `period > 0`。

- [嚴重度：低] `ZONE_NAMES` 永遠是預設關卡的區名 ｜ risset.js:843 ｜ 用 `createLevel({level})` 載入編輯器關卡時，匯出的 `ZONE_NAMES` 仍是 level-troy.js 的名字；畫面層若讀它，區名會和實際關卡對不上（待跨段驗證是否有人讀）。 ｜ 模組載入時就凍結了預設資料。 ｜ 畫面一律改讀 `g.level.zones[i].name`。

- [嚴重度：低] 試驗場寫死預設地圖的衛兵 id、區號與座標 ｜ risset.js:972、1191-1244 ｜ `LABS` 的區號、`'g2b'`、各種座標都綁死 level-troy.js。關卡資料一改（例如用編輯器改區數或改 id），`?lab=` 會靜默失效：衛兵全被設成 down，或起點落在牆裡。 ｜ 關卡已改成資料驅動，試驗場還沒跟上。 ｜ 找不到指定衛兵或區時明確丟錯，或把試驗場設定也寫進關卡資料。

- [嚴重度：低] 重來沒有清乾淨的狀態 ｜ risset.js:2348-2370 ｜ 以下狀態在重來時都沒有重設：`g.freeze`、`g.huntKnownAt`、`g.huntStartUntil`、`g.hop`、`g.runBind`（streak、maskedUntil）、`g.belly`（HORSE_MODE）、`fakeWatch`、`radiusOkT`。畫面若讀 `g.freeze` 或 runBind 的面板，重來後可能殘留上一局的定格或連擊數。 ｜ `retry` 是逐欄手動清，新欄位加進來時容易漏。 ｜ 把每一局要清的狀態集中成一個 `resetRunState()`，`retry` 和 `start` 共用。

- [嚴重度：低] 假驟降抽籤與巡邏停頓共用同一個 rng ｜ risset.js:1525、2186 ｜ 巡邏停頓的抽數次數會改變假驟降的序列（反之亦然），固定種子重現測試很脆弱：改一名衛兵的路線，假驟降出現的時機就跟著變。 ｜ 單一亂數源同時餵兩個互不相關的系統。 ｜ 分成兩個 `mulberry32` 種子。

## 本段期末前最該處理的 3 件事
1. 確認並修正門閂按住期間的相位判定（不要用 keydown 當下的 `actAt` 持續外推），否則城門區高頻推也不會被聽到。
2. 補齊 `validateLevel`（start、exit.to、rect、gate.latch），避免編輯器改過的關卡在試玩中途走到出口或門閂才當掉。
3. 讓 `g.hunted` 跟「是否還有 active 追兵」同步（或禁止暗殺追兵），並讓警戒中也鎖住出口，修掉卡關和逃過懲罰的兩個狀態漏洞。

#### 同段 Fable 截斷前內容（對照）
## 問題清單（高→中→低）

- [嚴重度：高] 被追時穿過出口缺口，甩掉追兵後再也不會進下一區 ｜ risset.js:2306-2320（2309）、1151；level-troy.js:36-37、53、65 ｜ 第 2 區被追時往東跑過缺口、躲進「巷口屋簷」（x 31～35），甩掉追兵後人已在出口矩形（x 30～31.5）東邊。此時 `g.zone` 仍是 2：窄巷衛兵全是不動、不能暗殺、不會察覺的假人，一路走到城門按 E 也沒反應，要自己走回缺口才會進區。 ｜ 出口只判「這一幀站在矩形裡」，追殺中只出 `lockedExit` 提示，不擋人也不補判；衛兵是否運作全靠 `q.zone === g.zone`，「區」和玩家實際位置脫鉤。 ｜ 追殺中把出口當牆擋住；或甩掉追兵時補判玩家是否已越過出口線。

- [嚴重度：高] 失敗畫面「只講一件事」會講錯原因、教錯做法 ｜ risset.js:2140-2142、2147-2150、1325；文字在 774、810、815 ｜ 兩個方向都錯：
  - 節奏快時站在衛兵視野裡被「看見」，會被記成 `breath`。失敗畫面說「沒有屏住呼吸」，第 2 次起還教「按住空白鍵屏息」；但 `seen` 不看屏息，照做還是被抓，而且提示越升越錯。
  - 躲在陰影裡、節奏慢時被「聽到呼吸」，`why` 是 null，退回 `seen`。畫面說「走進了衛兵的視線」「從陰影繞過去」

## 雙盲洞穴

### 第 1/3 段（Opus 補審）
## 問題清單（高→中→低）

- [嚴重度：高] 偷襲後立刻再打一下就能「正面出手」贖回眷顧 ｜ Assets/Odyssey/Echo/BlindGameLoop.Zeus.cs:149、Assets/Odyssey/Core/ZeusLaw.cs:27-28 ｜ 偷襲時程式用 `Stagger` 把巨人定住，等雷鳴過場播完。若巨人 3 秒內聽過玩家（例如當時在守石），玩家在過場中再補一箭，`Judge` 會因為 State 是 Stagger 而判 Fair。結果是立刻 `Favor.OnFair()` 拿回眷顧，又觸發一次 `Stagger`，雷罰形同無效。｜ 根因：「僵直」同時被拿來當「被正面擊中」和「雷鳴定身」兩種意思，ZeusLaw 卻無條件把 Stagger 判為 Fair。｜ 建議：雷鳴定身改用獨立狀態或旗標（例如 `ThunderFrozen`），ZeusLaw 遇到時判 Ambush 或忽略這次命中。

- [嚴重度：高] `ChargeAfterThunder` 協程不會隨換夜或重開取消 ｜ BlindGameLoop.Zeus.cs:150,166-171；BlindGameLoop.cs:348-364,407 ｜ 偷襲後若玩家在過場時間內死亡、重開或回主選單，又很快開始新的一夜，舊協程醒來時只檢查「Phase==Night 且 Active」，會讓新一夜的巨人以 1.3 倍速衝向上一夜的位置。｜ 根因：協程沒有保存 handle，ResetNight／ResetRun 也沒呼叫 StopCoroutine，檢查條件裡沒有夜次或世代編號。｜ 建議：保存 Coroutine handle 並在 ZeusNewNight 停掉，或比對夜次 token 再決定是否 Charge。

- [嚴重度：中] 雷鳴定身時長與過場長度可能對不上 ｜ BlindGameLoop.Zeus.cs:147-150、CyclopsBrain.cs:68,287-297 ｜ 註解說「過場播完之前巨人不動也聽不到」，但 Stagger 固定 2.5 秒。結束後巨人會自行 Investigate 玩家的位置並恢復聽覺。如果 `ZeusThunderScene.Duration` 大於 2.5 秒，過場還沒播完玩家就可能被抓，正是註解想避免的狀況。｜ 根因：兩個時間常數各自定義，沒有互相綁定。｜ 建議：用 Duration 參數化定身時間（待跨段驗證 Duration 的值）。

- [嚴重度：中] 巨人吃人的 index 依賴兩份清單順序一致 ｜ BlindCyclops.cs:149、BlindGameLoop.cs:188,682-688 ｜ Brain 回傳的 index 來自 `Crew.Positions` 的清單，Loop 卻拿它去取 `Crew.Members[index]`。兩者順序或內容一旦不同（例如只回傳非蹲下或跟隨者），就會吃錯人或越界被略過。｜ 根因：用 index 當跨元件的身分識別。｜ 建議：確認 Positions 與 Members 同序（待跨段驗證），或改成回傳 CrewMember 參照。

- [嚴重度：中] CSV 欄位的語意在失敗與逃出之間不一致 ｜ BlindGameLoop.cs:800、908、939 ｜ 失敗時 crew 記的是被吃之前的人數，lost 不含被抓時吃掉的那一名（NightLog 有算）。逃出時 crew 卻是扣掉岸邊損失之後的 `Roster.Remaining`。分析實測資料時兩種結局無法直接比較。｜ 根因：同一個 Log 被兩條路徑呼叫，傳入的時間點不同。｜ 建議：統一成「本夜開始人數／本夜總損失」，並與 NightLog 共用同一套計算。

- [嚴重度：中] 天亮前 30 秒每幀呼叫 StartSeabirds ｜ BlindGameLoop.Zeus.cs:116-120 ｜ 如果 SoundPlayer.StartSeabirds 內部沒有防重入，每幀都會重播或重設位置，聲音會卡頓（待跨段驗證）。另外這裡用 `DefaultNightSeconds` 而不是 DawnClock 實際的夜長，日後改夜長時兩者會不同步。｜ 根因：用輪詢取代一次性事件，並複製了常數。｜ 建議：加一個 `seabirdsStarted` 旗標，並由 DawnClock 提供剩餘秒數。

- [嚴重度：低] 每支箭都新建材質，從不釋放 ｜ Arrow.cs:90 ｜ 每次 `Shoot` 都會 `EchoMaterials.Create`。箭被 Destroy 時材質沒有一起清掉，長時間試玩會累積（是否有快取待跨段驗證）。BlindCaveBuilder.cs:51-56 把原本的材質全部替換，舊材質也一樣洩漏。｜ 根因：材質生命週期沒有人負責。｜ 建議：箭共用一個靜態材質，替換時 Destroy 舊材質。

- [嚴重度：低] 靜態委派與清單在場景重載後殘留 ｜ Arrow.cs:19-25、CaveBuilder.cs:14 ｜ `Arrow.InPen` 捕捉了舊的 BlindGameLoop，`all`／`IgnoreAlways` 是靜態的。OnDestroy 時沒有清空，重載場景前若有箭觸發就會存取已銷毀的物件。｜ 根因：用靜態狀態取代場景內的依賴注入。｜ 建議：在 BlindGameLoop.OnDestroy 清空 InPen、IgnoreAlways 並呼叫 ClearAll。

- [嚴重度：低] 亂數沒有固定種子，實測無法重現 ｜ BlindCyclops.cs:52、BlindGameLoop.cs:74,84 ｜ 巨人、巨石卡住、羊群都用 `new System.Random()`。試玩時抓到的 bug 無法照同一條路徑重跑。｜ 根因：只有洞穴佈局吃 seed。｜ 建議：全部由 `seed` 衍生，並寫進 CSV。

- [嚴重度：低] 「剛聽到」的 3 秒窗口定義了兩份 ｜ ChaseState.cs:11、ZeusLaw.cs:13 ｜ 只改其中一個時，追逐配樂與宙斯判定會不一致。｜ 建議：共用同一個常數。

## 本段期末前最該處理的 3 件事
1. 把雷鳴定身和「正面擊中僵直」分開，堵住偷襲後馬上補一下就能贖回眷顧的漏洞。
2. 讓 `ChargeAfterThunder` 在換夜、重開、回主選單時取消，避免新一夜的巨人莫名衝鋒。
3. 確認 `Crew.Positions` 與 `Crew.Members` 的順序一致，或改用參照傳遞，避免吃錯同伴。

### 第 2/3 段（Opus 補審）
## 問題清單（高→中→低）

- [嚴重度：高] 必要引導的詩句會無限重播（待跨段驗證） ｜ Assets/Odyssey/Echo/WorldPrompts.cs:48 ｜ 條件包含 `verse.Finished`。詩句一播完，下一幀就用同一組 keys 重建 `BardVerse`。只要玩家還停在同一步，詩句就反覆淡入；第 58–62 行的里拉琴會一直撥，第 64 行會持續壓低配樂。另外，第 129 行「播完後改顯示純按鍵行」的分支實際上幾乎進不去 ｜ 用「已完成」來判斷是否要重建，沒有分開記錄「這組 keys 是否已播過」 ｜ 改成只在 keys 改變時重建；播完後保留 finished 狀態，不再重建（需對照 BardVerse.Finished 的實際語意）。

- [嚴重度：中] 從主選單或結局頁進入紀事／實驗後，實測捷徑關閉選單會誤觸 Resume ｜ Assets/Odyssey/Echo/GameMenus.cs:71-74 ｜ `paused` 只看目前畫面是 Chronicle／Lab，沒有看是從哪個畫面進來的。如果 `chronicleReturn`／`labReturn` 是 Main 或 End，`Close()` 仍會呼叫 `loop.Resume()`，在夜晚尚未開始（或已結束）時恢復時間與輸入 ｜ 狀態判斷沒有追溯返回來源 ｜ 判斷時要考慮 `chronicleReturn`／`labReturn` 是否為 Pause／Confirm。

- [嚴重度：中] 巨石本體 localPosition 每幀累加（待跨段驗證） ｜ Assets/Odyssey/Echo/BoulderFeel.cs:96 ｜ 這裡用 `+=` 疊加上下震與後頓的位移。如果 `Boulder.SetOpening` 不是每幀都重設 `Body.localPosition`（例如開口沒變就提早 return），巨石會越推越往上漂、往 −Z 偏 ｜ 視覺偏移沒有建立在每幀重算的基準位置上，而是依賴另一個檔案的呼叫順序與行為 ｜ 自己保存基準位置並用 `=` 指定，或確認 SetOpening 每幀無條件重設。

- [嚴重度：中] 飛行中的岩石跨夜落地（待跨段驗證） ｜ Assets/Odyssey/Echo/ThrownRock.cs:33-43 ｜ 落地回呼只靠自己的計時。如果玩家在岩石飛行中死亡或重置夜晚，而重置流程沒有 Destroy 這顆岩石，`landed` 會在新的一夜觸發判定與聲音（可能砸死剛重生的玩家） ｜ 一次性物件的生命週期沒有綁在夜晚上 ｜ 重置夜晚時銷毀所有 ThrownRock，或在回呼裡比對夜晚編號。

- [嚴重度：中] 實測場景每次建置都整個覆寫 ｜ Assets/Odyssey/Editor/OdysseyPlaytestSceneBuilder.cs:53-56 ｜ `NewScene` 建立空場景後直接 `SaveScene` 到 `Assets/Scenes/BlindCave.unity`。手動在這個場景調的燈光或物件，會在下次選單建立或 CI 建置時無聲遺失 ｜ 用「產生」取代「保存」，沒有區分手動內容 ｜ 在檔名或註解標明此場景是生成物、勿手動編輯，或改存到另一個路徑。

- [嚴重度：中] 回聲著色器每個像素跑 16 次迴圈加值雜訊 ｜ Assets/Odyssey/Echo/Resources/Echo.shader:77-105 ｜ 全場幾乎所有物件都用這個材質，雙面繪製（Cull Off）。每片段最多 16 個脈衝、每脈衝多次 distance，再加上 8 次 Hash 的 ValueNoise。WebGL 或內顯試玩機在聲音多時容易掉幀 ｜ 所有表面共用最重的片段計算 ｜ 期末試玩前先在目標機器實測；必要時把 MaxPulses 降到 8，或只在 lit>0 時才算 grain。

- [嚴重度：低] SoundPlayer 沒有退訂巨人事件 ｜ Assets/Odyssey/Echo/SoundPlayer.cs:97,101 ｜ `OnDestroy` 只退訂 SoundBus，沒有退訂 `cyclops.Sounded`。如果 SoundPlayer 先被銷毀，巨人發聲時會存取已銷毀的 AudioSource ｜ 訂閱和退訂不對稱 ｜ 保存 cyclops 參考，在 OnDestroy 一起 `-= OnGiant`。

- [嚴重度：低] 耳鳴期間開暫停，主音量會卡在壓低的值 ｜ Assets/Odyssey/Echo/ScreenFeedback.cs:127-133 ｜ 耳鳴用 `Time.deltaTime` 倒數，timeScale=0 時停住，`AudioListener.volume` 會一直停在 0.4～1 之間，選單音效也跟著變小 ｜ 全域音量由遊戲時間驅動 ｜ 改用 unscaledDeltaTime，或在 Pause 時先還原音量。

- [嚴重度：低] 「找不到洞口」提示依賴首幀時間 ｜ Assets/Odyssey/Echo/SituationHints.cs:140-141 ｜ `reachedBoulder` 只在 `Dawn.Elapsed < 0.1` 時重置。網頁版低幀率或開夜時卡頓，第一幀就可能超過 0.1 秒，導致後續夜晚不再重置，提示永遠不會出現 ｜ 用時間窗判斷換夜，而不是用明確事件 ｜ 在換夜的重置流程裡直接清掉這個旗標。

- [嚴重度：低] 躲藏同伴與羊在非夜晚階段照樣發聲（待跨段驗證） ｜ Assets/Odyssey/Echo/CrewMember.cs:65-72、WanderingSheep.cs:76-82 ｜ 簡報卡或主選單期間（timeScale 若為 1），它們仍會 `SoundBus.Emit`，可能讓巨人在夜晚開始前就有目標、EchoField 先亮起 ｜ 發聲沒有受 LoopPhase 管控 ｜ 在 Emit 前檢查目前是否為夜晚。

- [嚴重度：低] ZeusThunderScene 被中途 Stop 時不會發出 Finished，手抖也不會歸零（待跨段驗證） ｜ Assets/Odyssey/Echo/ZeusThunderScene.cs:82-92,186 ｜ 如果遊戲迴圈靠 `Finished` 接木馬詩句或解除鎖定，死亡或重置打斷過場後會一直等不到。另外 `hands.Tremble` 只會被拉高 ｜ 過場只有正常播完一條出口 ｜ 確認重置流程會清掉 Tremble，並且不依賴 Finished 來解鎖。

- [嚴重度：低] CrewLine 換夜沒有清 pantTimers ｜ Assets/Odyssey/Echo/CrewLine.cs:53-63 ｜ `Spawn` 清了其他字典，唯獨漏掉 `pantTimers`，已銷毀的同伴鍵會一直留著 ｜ 重置清單不完整 ｜ Spawn 時一起 `pantTimers.Clear()`。

## 本段期末前最該處理的 3 件事
1. 修正 WorldPrompts:48 的重建條件，避免必要引導的詩句與琴聲在試玩時無限循環。
2. 修正 GameMenus.Close 的暫停判斷，避免實測捷徑在主選單或結局頁誤呼叫 Resume。
3. 跨段確認 BoulderFeel:96 的位移累加，以及 ThrownRock／ZeusThunderScene 在換夜時都會被清掉。

### 第 3/3 段（Fable）
## 問題清單（高→中→低）

- [嚴重度：高] 網頁版切回視窗時鼾聲與滴水同時疊播，耳機爆音 ｜ prototypes/blind-cave-web/index.html:197-198 ｜ 遊玩中視窗被切走或被觀眾視窗完全蓋住時，畫面更新停了但音訊時鐘照走。切回來的那一幀，迴圈會把落後的每一聲都排在同一個 `now` 播出（離開 40 秒約 10 聲同相位鼾聲加 20 聲滴水）。｜ 補排程時 `nextSnore += 間隔` 只前進一格，起播時間卻用 `Math.max(nextSnore, now)`，落後多久就疊幾聲。｜ 落後時先把 `nextSnore`／`nextDrip` 拉到 `now` 再排，一次最多排一聲；最好再加 `visibilitychange` 暫停。

- [嚴重度：中] 游標鎖定沒有單一負責者，Esc 防呆依賴腳本執行順序，驗證工具又把症狀蓋掉（待跨段驗證 GameMenus）｜ Assets/Odyssey/FirstPersonPlayer.cs:19-20, 60, 87-94, 99；Assets/Odyssey/Editor/OdysseyVerify.cs:182, 202, 237, 422-428 ｜ 遊玩中按 Esc 會解鎖游標但遊戲不暫停，之後滑鼠轉不動視角、WASD 仍會走，要再點一下才恢復。用 Esc 關暫停選單時，若 FirstPersonPlayer.Update 比選單先跑，`inputEnabledFrame` 還沒寫入，游標一樣被解鎖。全鍵盤開局（Enter、空白鍵）後也只有「點一下」這條路能重新鎖定。｜ 鎖定邏輯散在玩家腳本的 Start、Esc、點擊三處，靠「同一幀」猜選單狀態。驗證腳本每一步都 `LockCursorIfNeeded()` 補鎖，只記 note 不算失敗，所以測不出來。｜ 由選單或流程在開關時統一設定鎖定狀態，玩家腳本不再自己處理 Esc；驗證改成檢查「選單關閉後游標已鎖定」。

- [嚴重度：中] 程式合成音效沒有快取，呼叫一次就整段重算並新建 AudioClip（待跨段驗證 SoundPlayer、CaveAtmosphere、TerrorMusic 的呼叫時機）｜ Assets/Odyssey/ProceduralAudio.cs:535-540（Make）及全部公開方法；ProceduralAudio.Zeus.cs:130-138（只有 Lyre 有快取）；ProceduralAudio.Cave.cs:7（Drip 帶 seed）｜ 若呼叫端在播放當下才呼叫 `Clap()`、`Drip(seed)` 之類，每次都在主執行緒逐取樣算 Sin，並留下一個不會釋放的 AudioClip。即使只在開場各算一次，總量也很大（Prayer 8 秒、SeaWind 8 秒、BeeSwarm 12 層各 3 秒，五參數的 `AddThump` 還一路算到緩衝結尾），網頁版開場會凍結一段時間。｜ 只有 Lyre 有 `lyreCache`，其餘方法每次呼叫都重新產生，快取責任全丟給呼叫端。｜ 在 ProceduralAudio 內加一層以名稱為鍵的快取，並把產生時機集中到載入畫面。

- [嚴重度：中] FirstPersonPlayer 沒有「整夜重置」入口，Teleport 只歸零 pitch（待跨段驗證 BlindGameLoop、SheepRush、BoulderFeel、ZeusThunderScene 的重置）｜ Assets/Odyssey/FirstPersonPlayer.cs:63-64, 69-70, 72-76, 96, 125-138 ｜ 若玩家在羊肚下（`bodyActive=false`）、推石中或過場中死亡重來，Teleport 後 `controller.enabled` 仍照舊的 `bodyActive`，玩家可能在新的一夜不能動也不能轉頭。`FeelPitch`、`FeelOffset`、`ScenePitch`、`SceneShake` 若沒被原本的寫入者歸零，鏡頭會維持歪斜或偏移；`verticalVelocity` 也沒清。｜ 這些疊加量是公開的單一欄位，誰寫誰負責清；Teleport 不清，玩家本身也沒有 Reset。多個系統寫同一欄位時後寫的蓋掉先寫的。｜ 加一個 `ResetForNight()` 一次清掉上述狀態，由每夜重置流程呼叫。

- [嚴重度：中] LoopFailScreen 是 uGUI 畫布，其餘介面是 IMGUI，黑幕蓋不住也擋不了輸入（待跨段驗證：是否有呼叫端、黑場期間 HUD 與輸入是否另外關閉）｜ Assets/UI/LoopFail/Editor/LoopFailScreenBuilder.cs:47-49；Assets/UI/LoopFail/LoopFailScreen.cs:167；Assets/Odyssey/OdysseyFonts.cs:72-77 ｜ OnGUI 一定畫在 Screen Space Overlay 畫布之上，所以淡黑與「第 N 年」期間，IMGUI 的 HUD、提示、選單仍會浮在黑幕上。`blocksRaycasts=true` 只擋 uGUI 射線；本段看得到的 FirstPersonPlayer.cs:81-82 是直接讀 Keyboard/Mouse，擋不到，其他段若也這樣讀，黑場中仍能走動、出聲、開選單。｜ 兩套介面系統並存，轉場畫面沒有對外提供「現在全黑、請停輸入與 HUD」的狀態。｜ 讓 IMGUI 各畫面與輸入在 `LoopFailScreen.IsPlaying` 時不畫、不收，或把黑幕改用同一套 IMGUI。

- [嚴重度：中] 重跑選單會整個覆寫 LoopFailScreen.prefab，手動填的內容全失 ｜ Assets/UI/LoopFail/Editor/LoopFailScreenBuilder.cs:13-24, 77-79, 91；Assets/UI/LoopFail/LoopFailScreen.cs:56-57, 73-74 ｜ `Create()` 每次都呼叫 `BuildPrefab()` 而不是 `EnsurePrefab()`，直接覆寫同一路徑。三個文字都以空字串建立，所以手動填進預製物的標題與副標、字型、時間參數會被洗掉。之後 `Play()` 只會顯示「第 N 年」，標題空白，場景裡也多一個重複實例。｜ 預設文案存在預製物的文字元件裡（Awake 讀來當 `defaultTitle`），建置腳本卻不寫入也不保留。｜ `Create()` 改用 `EnsurePrefab()`，並把預設標題與副標改成 LoopFailScreen 的序列化字串欄位。

- [嚴重度：中] 網頁版試玩紀錄撐不過一場試玩，也無法比較 ｜ prototypes/blind-cave-web/index.html:88-90, 234-236, 259, 272, 364, 443 ｜ 紀錄只留最近 20 筆在 localStorage，沒有匯出，超過就靜默丟掉。每筆不含當時的參數（wake、stir、speed、frontBack、focusDb），但試驗場可即時調，調前調後的紀錄混在一起分不出來。按 R 放棄的局完全不記。自動化測試走 `__blindCave.step` 也會進 `finish()`，把真人紀錄擠掉。｜ 紀錄結構只為除錯面板顯示設計，不是為收資料設計。｜ 每筆加上參數快照與模式（含放棄），上限放寬並加一個下載 JSON／CSV 的按鈕；`manual` 模式不寫入。

- [嚴重度：中] OdysseyMaterials.Create 每次都新建材質，沒有快取也沒有釋放點（待跨段驗證 ThrownRock、Arrow、CaveBuilder、CrewMember 等呼叫端）｜ Assets/Odyssey/OdysseyMaterials.cs:13-30 ｜ 若每夜重建洞穴，或每丟一顆石頭、射一支箭都呼叫 `Create`，材質會一直累積。同色物件各有一份材質，也無法合批。｜ 只有「複製底材質」這個動作，沒有以顏色為鍵的共用，也沒有誰負責 Destroy。｜ 以（顏色，自發光）為鍵快取共用材質，只有需要逐物件改色的才另建並由擁有者銷毀。

- [嚴重度：低] 轉場請求合併時，後到的文字會視時機被吞掉 ｜ Assets/UI/LoopFail/LoopFailScreen.cs:78-89, 112-128 ｜ `QuickFade` 淡黑的 0.3 秒內若又來一個 `ShowMessage`（例如結局文字），只合併回呼，文字與停留整段不播。同一個請求若晚一點到（淡回階段）卻會完整重播。淡回中觸發的失敗，要等淡回加下一次淡黑後才執行重置，期間關卡仍在失敗狀態下繼續跑。｜ `Defer` 在 ToBlack 與 Black 階段只保留回呼，不保留「要不要顯示文字」。｜ ToBlack 階段收到帶文字的請求時，把本次升級成帶文字的流程。

- [嚴重度：低] 轉場中途停用或協程啟動失敗時，回呼被靜默丟掉 ｜ Assets/UI/LoopFail/LoopFailScreen.cs:148-160, 165-168 ｜ 淡黑途中物件被停用時，`onBlackout`（關卡重置）與 `onComplete`（多半用來恢復輸入）都不會呼叫，呼叫端可能永遠停在等待狀態。`Run` 先設 `IsPlaying=true` 才碰 `screenGroup`，若參考沒接上會丟例外，`IsPlaying` 永遠為 true，之後所有請求只會堆進 `pendingBlackout`。｜ 丟棄是刻意的設計，但沒有通知管道；`SetHidden` 有判空而 `Run` 沒有。｜ 提供 `onCancelled` 或讓呼叫端可查詢，並在 `Run` 開頭檢查參考。

- [嚴重度：低] 標題字型載入失敗時每次存取都重載並記警告 ｜ Assets/Odyssey/OdysseyFonts.cs:59, 62, 33-48（對照 18-20）｜ `??=` 在結果為 null 時不會記住「已試過」。IMGUI 每幀多次取 `Inscription`，等於每幀多次 `Resources.Load` 加 `LogWarning`，網頁版會明顯掉幀；`Cjk` 找不到字型時也一樣每次重試。｜ 只有 `Gui` 有 `s_GuiLoaded` 旗標，其餘三個沒有。｜ 比照 `Gui` 加「已載入」旗標。

- [嚴重度：低] 驗證工具的失敗可能被報成別的東西 ｜ Assets/Odyssey/Editor/OdysseyVerify.cs:25, 100-104, 123-132, 170-183, 252-262, 317, 338-339 ｜ 推石最壞約 183 秒加死亡卡 90 秒，再加其餘步驟，會超過 300 秒總逾時，結果是代碼 2「執行出錯」而不是「檢查失敗」。`EnsureNight` 按完空白鍵不確認是否真的進了夜晚，夜與夜之間多按的那一下還可能變成拍掌引來巨人。反射抓 `DeathScreen` 的私有欄位 `startedAt`，改名後只會靜默少截圖（待跨段驗證）。`Finish` 寫檔丟例外時 Tick 已取消訂閱，編輯器不會關，CI 會卡住。｜ 以真實時間加真實 AI 跑腳本，各層逾時沒有對齊。｜ 總逾時改成各旅程上限相加再留餘量；`EnsureNight` 結尾檢查 `InNight`；`Finish` 包 try/finally 確保 Exit。

- [嚴重度：低] 撞牆次數會少算，貼牆時沒有新的撞擊聲 ｜ prototypes/blind-cave-web/cave.js:87-95 ｜ 貼著一面牆滑行時 `s.blocked` 一直為 true，再撞上第二面牆或岩柱不會加次數，也不發聲。全黑畫面下玩家不知道自己卡在角落，「撞牆」這個指標也偏低。｜ 用單一布林值代表「正在被擋」，沒有分 x 軸與 y 軸。｜ 兩軸各自記錄上一幀是否被擋，任一軸新被擋就算一次。

- [嚴重度：低] SeaWind 標示可循環，但接縫沒處理 ｜ Assets/Odyssey/ProceduralAudio.cs:102-116 ｜ 低通噪音在第 8 秒的值與第 0 秒（從 0 起算）不連續，而此處起伏包絡是 0.55 不是 0，每 8 秒可能有一下輕微的喀聲。這條聲音正是指引出口的線索。｜ 同檔的 GiantBreath 靠包絡歸零、Seabirds 靠頭尾淡化，SeaWind 兩者都沒有。｜ 比照 Seabirds 做頭尾交叉淡化。

- [嚴重度：低] 網頁版文字樣式依賴外部 `../ui-tokens.css`，沒有後備值（待跨段驗證：該檔與 `../nav.js` 不在送審清單）｜ prototypes/blind-cave-web/index.html:7, 14, 64 ｜ 若交件時只打包 blind-cave-web 資料夾，`.say` 的顏色與字型變數失效，開場那句「戴上耳機，按空白鍵…」可能是黑底黑字。畫布顏色有 `tok()` 後備、nav 有判空，唯獨樣式表沒有。｜ 跨資料夾的相對路徑依賴。｜ 在 `.say` 與 `.end` 的 `var()` 加後備值，或打包時一併帶上。

- [嚴重度：低] 結算後 4 秒內重開，開場說明會提早消失 ｜ prototypes/blind-cave-web/index.html:220, 237, 247 ｜ `finish()` 另開的 4 秒 `setTimeout` 沒存進 `sayTimer`，`start()` 清不掉，新一局的操作說明不到 4 秒就淡掉。｜ 兩個計時器只有一個被追蹤。｜ 改用 `sayTimer` 存這個計時器。

- [嚴重度：低] 走路噪音用「每幀位移量」判斷 ｜ Assets/Odyssey/FirstPersonPlayer.cs:118-121 ｜ 門檻 1e-6 是每幀位移的平方。幀率極高或貼牆微滑時，會在有聲與無聲之間跳動；被外力推動也算出聲。｜ 門檻沒有除以 deltaTime。｜ 改用速度（位移除以 deltaTime）比門檻。

## 本段期末前最該處理的 3 件事

1. 修掉網頁版 `audioTick` 的補排程疊播（index.html:197-198），否則展場一切換視窗，戴耳機的玩家就被爆音轟到。
2. 用實機、不靠驗證工具補鎖，走一遍「全鍵盤開局 → 遊玩中按 Esc → Tab 暫停後 Esc 關閉 → 死亡重來」，確認游標鎖定與玩家狀態（`bodyActive`、鏡頭疊加量）都有回到正常，再把鎖定責任收攏到一處。
3. 跨段確認 ProceduralAudio 與 OdysseyMaterials 的呼叫端都只產生一次並有快取；若不是，就在這兩個類別內加快取，避免網頁版開場凍結與長時間試玩的記憶體累積。

## 及點及譯

### 第 1/1 段（Fable）
## 問題清單（高→中→低）

- [嚴重度：高] 還原剪貼簿是無條件的，會蓋掉使用者自己剛複製的內容 ｜ quick_translate/winapi.py:421-440、quick_translate/app.py:318-329 ｜ 使用者「選字後馬上自己按 Ctrl+C」時，貼上的會是舊內容，看起來像複製偶爾失靈。來源程式複製較慢，或工作還排在上一筆翻譯後面時，這個窗口會拉長到數秒。 ｜ 等待迴圈只看「序號有沒有變」，分不出是自己送的 Ctrl+C 還是使用者的；之後 `finally` 一律 `restore(saved)`，還原前沒有再比對序號。 ｜ 讀完文字時記下序號，還原前序號又變了就放棄還原。

- [嚴重度：高] 剪貼簿存不完整仍照送 Ctrl+C，大圖與特定格式會無聲消失 ｜ quick_translate/winapi.py:264、289-300、412-419；DESIGN.md:39、41 ｜ 剪貼簿裡放著大圖（例如 6000×4000 圖層約 96 MB）或只有中繼檔／GDI 格式時，一次選字翻譯後那份內容就沒了。若所有格式都被略過，`saved == []`，還原等於清空剪貼簿。 ｜ `grab_selected_text` 只擋 `saved is None`，「部分格式被略過」仍視為成功。32 MB 上限是累計值（`total + size`），與設計文件寫的「單一格式」不符。`_SKIP_FORMATS` 被略過時連記錄都沒有，超量的警告在非 debug 模式也看不到。 ｜ `save_clipboard` 回報是否完整，不完整就比照「存不到就不送 Ctrl+C」放棄這次。

- [嚴重度：中] 還原失敗完全無聲，使用者原內容直接遺失 ｜ quick_translate/winapi.py:270-275、314-325、328-331 ｜ 來源程式剛寫入剪貼簿時，剪貼簿歷程、遠端桌面、剪貼簿管理工具常會搶著開啟。`restore_clipboard` 重試 0.2 秒開不到就直接 return，剪貼簿留下被選取的文字，原內容沒了，連 log 都沒有。 ｜ 還原路徑沒有回傳值與重試策略；`_set_bytes` 失敗也只是靜默略過。 ｜ 還原要回報成敗，失敗時拉長重試，仍失敗就在浮窗提示。

- [嚴重度：中] 取字與翻譯共用同一條背景執行緒，Ctrl+C 可能延遲數秒才送出 ｜ quick_translate/app.py:318-329、335-356；quick_translate/translate.py:57-59、72 ｜ 網路慢時，第二次選字要等前一筆 HTTP 結束才開始取字。這時使用者可能已在同一視窗改了選取或正在打字，才被注入 Ctrl+C。在「無選取時 Ctrl+C 複製整行」的編輯器會翻出不相干的內容，浮窗還出現在舊位置。 ｜ `_process` 把取字（有時效）和翻譯（會阻塞）串在一起。「只做最新一筆」只在取出工作時判斷，進行中的翻譯無法取消。`still_ok` 只驗前景視窗與修飾鍵，不驗時效。逾時 6 秒是每次 socket 操作的上限，不是整筆請求的總時間。 ｜ 取字立刻做，翻譯丟到另一條執行緒；工作帶時間戳，太舊就不送 Ctrl+C。

- [嚴重度：中] `_pump`／`_tick` 一旦丟例外就永久停擺，連結束熱鍵都失效 ｜ quick_translate/app.py:239-254、263-264 ｜ `_handle_event` 或 `_handle_result` 任何一次例外（Tk 錯誤、winapi 呼叫失敗）都會跳過結尾的 `root.after`。之後浮窗不再出現；滑鼠攔截仍在跑，`events` 佇列無限長大；Ctrl+Alt+Shift+T 也走同一佇列，所以只能開工作管理員結束。用 pythonw 執行時 stderr 是 None，錯誤完全看不到。 ｜ 重新排程寫在函式尾端而非 `finally`；程式唯一的退出路徑又依賴這個輪詢。 ｜ 用 try/finally 保證重新排程，例外寫入 log 檔。

- [嚴重度：中] 低階滑鼠攔截在 Python 內處理每一次滑鼠移動，被系統移除也不會發現 ｜ quick_translate/winapi.py:480-489、493、507-509；quick_translate/app.py:259-262 ｜ 全系統每個滑鼠移動都要進 Python 回呼並搶 GIL，暫停中和全螢幕遊戲中也一樣。記憶體吃緊時（DESIGN.md:3 說常剩不到 1 GB）回呼逾時，Windows 會靜默卸除攔截，工具從此不再有反應，也沒有任何提示。這一點待實機驗證。 ｜ `hooked` 只反映安裝當下的結果；暫停只改 `enabled` 旗標，不卸除攔截；沒有存活檢查或重掛機制。 ｜ 暫停時真的卸除攔截，並定期檢查「多久沒收到事件」，必要時重掛並提示。

- [嚴重度：中] 翻譯來源只有一個非官方端點，沒有備援、快取或節流 ｜ quick_translate/translate.py:68-70、87-97、113-115；DESIGN.md:47-49 ｜ 試玩現場網路不穩或被限流（429）時，每次選字都只顯示「翻譯失敗」，整個作品等於無法展示。多人連續選字，每一次都直接打端點。 ｜ `PROVIDERS` 只登記 google-free，離線來源只留了介面；模組刻意不快取，也沒有退避。 ｜ 期末前至少加一個本機小字典或固定詞表來源，連線失敗時自動改用。

- [嚴重度：中] 按下滑鼠與暫停都不會讓進行中的工作失效 ｜ quick_translate/app.py:259-262、266-274、284、297-306；quick_translate/core.py:45 ｜ 有三種情況：
  - 三連擊選整段：第二下就觸發，取到的是單字還是整段要看時序。
  - 選字後點別處：浮窗被收起，但稍後「翻譯中…」仍會在舊位置跳出來。
  - 按 Ctrl+Alt+T 暫停：已排隊的工作仍會送出 Ctrl+C。
  
  根因是 `job_id` 只在 `_maybe_grab` 遞增；down 事件與暫停不遞增，背景執行緒也不看 `enabled`。 ｜ down 與暫停時遞增 `job_id`；雙擊後多等一個雙擊間隔再取字。

- [嚴重度：中] 預設的觸發條件在主要目標程式上未驗證（待實測） ｜ quick_translate/winapi.py:173-174；quick_translate/app.py:33；DESIGN.md:34 ｜ 預設 `strict_text_cursor=True` 只認系統標準 I 形游標。設計文件自己寫了 Word、Acrobat 可能用自訂游標且「尚未逐一實測」。若屬實，展示 PDF 或 Word 時完全不會跳翻譯，而且沒有任何回饋。 ｜ 以游標 handle 相等來判斷「是否在文字上」，結果取決於各程式的實作。 ｜ 交件前在展示會用到的程式逐一實測，必要時改成按程序設定寬鬆模式。

- [嚴重度：低] 結束或被終止時若正在取字，剪貼簿不會還原 ｜ quick_translate/app.py:205、361-363；quick_translate/winapi.py:419-440 ｜ 按結束熱鍵、或 e2e 的 `proc.terminate()`，剛好落在「已送 Ctrl+C、尚未還原」之間時，剪貼簿會留下被選取的文字。 ｜ 背景執行緒是 daemon，`quit()` 50 ms 後就銷毀視窗，不等進行中的工作。 ｜ 結束時設旗標，等背景執行緒把還原做完再關（加上限時間）。

- [嚴重度：低] 「翻譯中…」浮窗可能比翻譯逾時先消失，結果被無聲丟掉 ｜ quick_translate/app.py:133-136、306；quick_translate/translate.py:72 ｜ 載入浮窗固定 8 秒。連線加讀取各 6 秒、DNS 另計，總時間可能超過 8 秒。浮窗淡出後 `update_text` 因 `visible=False` 直接 return，使用者既看不到結果也看不到錯誤。 ｜ 顯示時間與網路逾時是兩個互不相干的常數。 ｜ 載入狀態不自動關閉，改由 done 或 error 結束它。

- [嚴重度：低] 點浮窗時 Tk 事件與攔截佇列的先後不固定，可能誤判成雙擊 ｜ quick_translate/app.py:100-101、170-173、268-273；quick_translate/core.py:40-46 ｜ Tk 的點擊若先處理，浮窗已收起，稍後佇列裡同一下 down 就不算「在浮窗內」，會被記成一次單擊。使用者緊接著在同位置再點一下，就湊成雙擊並送出 Ctrl+C，但底下的程式其實只收到單擊。 ｜ 同一個滑鼠事件走兩條非同步路徑，卻用當下的 `popup.visible` 判斷。 ｜ 收起浮窗時一併清掉 `gesture._last_click`，或短暫保留浮窗範圍供判斷。

- [嚴重度：低] DPI 縮放只在啟動時算一次 ｜ quick_translate/app.py:81-82；quick_translate/winapi.py:134 ｜ 程式宣告為逐螢幕 DPI 感知，但字級、折行寬度、邊距固定用啟動時那個螢幕的比例。筆電加外接螢幕且縮放不同時，浮窗在另一個螢幕會偏大或偏小。 ｜ `scale` 是建構時的常數，`show()` 沒有依游標所在螢幕重算。 ｜ `show()` 時依目標螢幕的 DPI 重設折行寬度與字級；或改成系統 DPI 感知，讓 Windows 代為縮放。

- [嚴重度：低] 閒置時仍每 15 ms 輪詢 ｜ quick_translate/app.py:223-224、250、254 ｜ 沒事件、暫停、浮窗隱藏時，每秒仍喚醒約 76 次，與「常駐要輕」的目標相違，筆電上會持續耗電。 ｜ 跨執行緒通知用固定間隔輪詢兩個佇列。 ｜ 浮窗隱藏時停掉 `_tick`，`_pump` 改成依活動程度調整間隔或事件驅動。

- [嚴重度：低] 設定檔容錯有漏洞 ｜ quick_translate/app.py:44-45、55-60、344 ｜ 用舊版 PowerShell 或某些編輯器存成帶 BOM 的 UTF-8 時，`json.load` 直接失敗，程式無法啟動。`max_chars` 設成 0 或負數時，所有選取都被靜默丟掉。打錯的鍵名不會提示。 ｜ 讀檔用 `utf-8` 而非 `utf-8-sig`；只驗型別，不驗範圍與未知鍵。 ｜ 改用 `utf-8-sig`，數值加範圍檢查，未知鍵也列入啟動提示。

- [嚴重度：低] e2e 工具的收尾可能弄丟開發者自己的剪貼簿 ｜ tools/e2e_check.py:90、94、130-138、145 ｜ 有四個問題：
  - `finally` 內 `root.destroy()` 或 `proc.wait(5)` 一丟例外，後面的還原剪貼簿、滑鼠歸位都不會執行。
  - `user_clip` 為 None（剪貼簿忙碌）時，還原什麼都不做，剪貼簿留下測試用的 sentinel 字串。
  - 日常那份程式若已在執行，新起的行程會因單一執行個體檢查立即退出，測試必然失敗。
  - 通過條件依賴真實網路。
  
  根因是收尾步驟串在同一個 `finally` 裡沒有各自保護，也沒有前置檢查。 ｜ 每個收尾步驟各自 try；開始前確認剪貼簿存檔成功、沒有既有執行個體。

## 本段期末前最該處理的 3 件事

1. 補齊剪貼簿保護：存檔不完整就不送 Ctrl+C，還原前比對序號，還原失敗要重試並提示。這是目前唯一會弄丟使用者資料的路徑。
2. 把取字和翻譯拆到不同執行緒，並讓按下滑鼠、暫停、逾時都能使舊工作失效，避免延遲數秒才送出的 Ctrl+C 和過期浮窗。
3. 顧好現場穩定性：`_pump`／`_tick` 用 try/finally 保護並寫 log，加上滑鼠攔截的存活檢查，準備一個離線翻譯備援，並在展示要用的程式（PDF、Word、瀏覽器）實測預設游標模式是否會觸發。

## 晚安小鎮

### 第 1/1 段（Fable）
## 問題清單（高→中→低）

- [嚴重度：高] 展示模式（房間版）手動沒寫信，早晨就卡死，到不了「兩個明天」 ｜ town/index.html:526（另見 394、511、785） ｜ 觀眾在「真的要睡了」直接關燈，或在信卡按「先不寫」，隔天開窗卡按完後畫面沒有卡片也沒有按鈕，最多卡 60 秒才閒置重來。按任何鍵都會把閒置歸零，卡更久。自動播放一定會寫信，所以不會遇到。 ｜ `showSync` 進比較卡的條件寫死 `S.letter && S.letter.opened`；房間版寫信是可選的，舊卡片版才有預設「早安。」。 ｜ 把條件改成「早晨卡已關」，或展示模式沒寫信時自動補一封預設信。

- [嚴重度：高] 工具列按鈕的滑鼠點擊沒有檢查「卡片開著」，會把流程卡片蓋掉或關掉 ｜ town/index.html:1300、1302（對照 1320、1303、426、1102） ｜ 實際會發生三件事：
  - 首次進入時在開場卡點「我的小鎮」再按「回小鎮」，`refresh` 因 `!S.setup` 直接 return，畫面沒有卡片也沒有按鈕，要重新整理或剛好去按快轉／展示才救得回來。
  - 開窗卡、同意記錄卡這類 `noEsc` 卡片可以被點掉：信沒開、`S.morning` 沒清、同意卡被跳過而預設繼續記錄。
  - 比較卡開著時點快轉或我的小鎮，`G.story` 沒清，之後 `canShow()` 永遠是 false，P 與展示按鈕失效到重新整理。
  ｜ 鍵盤路徑（1320）有 `!G.cardOpen`，click 路徑各寫各的、漏了。 ｜ 抽一個共用的 `canOpenTool()`，鍵盤與點擊都走它；`townCard` 在 `!S.setup` 時回到 `onboard1`。

- [嚴重度：高] 帳號模式存檔沒有本機備份，關燈那次存失敗就丟一整晚 ｜ town/index.html:165-177（另見 147-160） ｜ 會遺失的情況有三種：
  - 關燈寫入 `pending` 時網路不穩，重試排在 15／30／45 秒後，但玩家此時已蓋上電腦；隔天沒有 `pending`，這一晚消失。
  - 載入時帳號逾時會改用 localStorage，那份從用帳號起就沒更新過（可能是空的，會直接跳開場卡）；離線期間玩的內容，下次帳號讀成功時整份被蓋掉。
  - `ref.set` 是非同步，沒有 `pagehide` 補寫。
  ｜ 有 `ref` 時成功失敗都直接 return，不寫 localStorage；載入時也不比較兩邊哪份新。 ｜ 每次存檔先同步寫 localStorage 並帶時間戳，載入時取較新的一份；另外 151-152 行的 `claude.use()`、`user.id()` 沒有逾時保護，卡住時 `G.ready` 永遠不會成立（待實機驗證）。

- [嚴重度：中] 「我起床了」綁 Enter 且沒有確認，誤按後這一晚鎖死在最差結果 ｜ town/index.html:1109、373-376 ｜ 關燈 4 秒後主按鈕出現並綁 Enter，而 Enter 正是房間裡的互動鍵。多按一下就以睡 0 小時結算，霧直接到 1；回去重新關燈再睡，`dup` 分支只更新 `dup.h` 與 `kept`，`S.fog`、`S.growth` 不重算。 ｜ 防刷的「同一晚不重複變」把第一次結算當成定案，沒有區分誤觸。 ｜ 關燈後 30 分鐘內按起床先確認或視為取消關燈；`dup` 時用「當晚之前的霧」加上最大 `h` 重算。

- [嚴重度：中] 預演中寫信，時間照走，逾時會強制關卡，打到一半的信消失 ｜ town/index.html:701、784、835、859-866 ｜ 預演的書桌選單有「寫信給明天」，寫的是真的 `S.letter`。卡片開著時 `N.t` 繼續累加，到 150 秒（展示模式 75 秒）`endRehearsal` 直接 `closeCard()`，textarea 內容不存。 ｜ `nightTick` 只在走動時看 `G.cardOpen`，計時與事件不暫停。 ｜ 卡片開著時暫停預演計時，或逾時前先呼叫 `sealLetter()`。

- [嚴重度：中] 早晨流程沒走完，就沒有其他入口讀信 ｜ town/index.html:1339、394-400、784 ｜ 起床後關掉分頁、3 小時後才回來，或開窗卡被上面的工具列問題蓋掉，`S.morning` 被丟棄，`openLetter` 再也不會被呼叫。當晚信卡把舊信預填成草稿，封好就覆寫，那封信從沒以「昨晚的你寫來的信」出現過。 ｜ 讀信只掛在 `morningCard` 的 `next` 上。 ｜ 有未開的信而且今天已起床時，在 `refresh` 補一顆「窗邊有一封信」。

- [嚴重度：中] 模式狀態靠十多個獨立旗標拼出來，守門條件散落各處 ｜ town/index.html:1096-1099、1300-1303、1320、480 ｜ 上面的工具列問題是直接後果。其他看得到的症狀：
  - `endFeed` 後 900ms 內按 Z 進快轉，故事卡會在快轉中彈出，而且因 `G.demo` 不存檔（322、1320，卡片版才會遇到）。
  - `nightFinish` 的 4 秒 timer 不看當下模式就 `refresh(true)`（851）。
  - `showReset` 要手動歸零十幾個欄位（480），之後每加一個旗標就得記得補。
  ｜ `G.show`、`demo`、`night`、`room`、`story`、`feed`、`lampsLeft`、`pendingMorning`、`hush`、`cardOpen` 各自獨立；卡片版與房間版兩套流程，再乘上真實／快轉／展示三種世界。 ｜ 期末前至少集中成一個 `mode()` 函式，回傳目前唯一模式，所有入口都問它。

- [嚴重度：中] 深度模式下每幀整張 `drawTown` 都被牆面完全蓋掉 ｜ town/index.html:935-936、949-950 ｜ 房間預設開深度，牆、天花板、地板用不透明色鋪滿 0 到 h 全寬。935 行畫的整座小鎮（星星、房屋、漸層、濃霧時 7 道全螢幕漸層）一個像素都看不到，卻每幀都畫。掉到 30fps 以下還會觸發降級，關暖光、變平面。 ｜ 平面版需要背景小鎮，加深度版時沒有拿掉；窗內景另外在 966-977 自己畫。 ｜ `D` 為真時只取 `townNow()` 的數值，不呼叫 `drawTown`。

- [嚴重度：中] 比較卡與一般畫面每幀都強制重排、重算樣式 ｜ town/index.html:1288-1292、33、1083、1159、892-893、595 ｜ 比較卡期間每幀畫 3 次完整小鎮，加 2 次 `getBoundingClientRect`，上面還疊 `backdrop-filter: blur(8px)`。`drawTown` 與 `drawNight` 每幀呼叫 `getComputedStyle(document.body)`，同一幀又改寫 `#clock`、`#phase` 的文字，等於每幀強制同步重算樣式。作品最重要的那張卡，在投影機或舊筆電上最容易掉幀。 ｜ 字型字串沒有快取；比較圖其實接近靜態；時鐘文字沒有比對就重寫。 ｜ 字型字串啟動時取一次；時鐘文字有變才寫；比較圖降到每秒 10 次左右或畫一次就好。

- [嚴重度：中] 主迴圈沒有例外保護，丟一次錯整個作品就凍結 ｜ town/index.html:1261-1294 ｜ `requestAnimationFrame(frame)` 放在函式最後。`showTick`、`nightTick` 或任何繪圖丟例外（例如存檔裡的 `reason` 不在 `REASONS` 裡），畫面永遠停住；展示模式的「閒置 60 秒重來」也在同一個迴圈裡，會一起失效。目前沒看到必然會丟錯的路徑，這是無人看顧展覽的結構風險。 ｜ 更新、繪圖、排下一幀全在同一個沒有保護的函式裡。 ｜ 先排下一幀再做事，外層 try/catch；展示模式出錯時直接 `showStart(false)`。

- [嚴重度：低] 存檔寫入沒有排隊 ｜ town/index.html:162-166 ｜ 連續呼叫 `Store.save()` 會同時發出多個 `ref.set`，例如 273 行的同意卡與 383、399 行的起床到開信。網路慢時舊快照可能後到，蓋掉新的。 ｜ 每次都是整份覆寫，沒有序號也不等前一個完成。 ｜ 用一個進行中的 promise 串起來，只送最後一份。

- [嚴重度：低] 真實流程「選了一小步就長花」，不看有沒有睡夠 ｜ town/index.html:374、207（對照 455；規格 晚安小鎮-設計規格.md:186） ｜ `wakeUp` 把 `!!rec.step` 當成 `stepKept` 傳入，睡 0 小時也會多一朵花。一週快轉傳的是「有做而且睡滿 7 小時」。規格寫「寫信、選一小步只影響星星與燈塔」。 ｜ 同一個參數在兩個呼叫點語意不同。 ｜ 真實流程改傳和 `kept` 相同的條件（379 行已經算好）。

- [嚴重度：低] 載入存檔不驗證內容，`S.days` 只增不刪 ｜ town/index.html:147、157、338-340 ｜ 存檔是淺合併，沒有版本欄位。`setup.reason` 或 `stake` 壞掉時，`REASONS[key]` 是 undefined，配上主迴圈沒有保護就直接凍結。`days` 每天多一筆，`nights` 卻有 60 筆上限。 ｜ 沒有驗證與遷移這一步。 ｜ 載入時檢查幾個關鍵欄位，不合法就回預設值；`days` 只留 60 天。

- [嚴重度：低] 帳號資料讀完前就可能寫入 ｜ town/index.html:1104（在 1107 的 `G.ready` 檢查之前）、1335 ｜ 每秒的 `refresh` 與 `visibilitychange` 會用本機舊資料執行 `endNap()`、`noteNightOpen()` 並 `Store.save()`。這時 `ref` 還是 null，所以只寫到 localStorage，之後 `S` 又被帳號資料換掉；目前無害，但加了本機備份後會變成真的問題。 ｜ `G.ready` 的檢查位置太後面。 ｜ `refresh` 與 `noteNightOpen` 一開頭就檢查 `G.ready`。

- [嚴重度：低] 效能保護只降不升 ｜ town/index.html:1263 ｜ 連續 3 秒低於 30fps 就把 `G.depthPerf` 加一，累積兩次後整個工作階段都是平面房間；展覽機開一整天，偶發卡頓兩次就回不來。 ｜ 沒有恢復條件，也不隨 `showStart` 重置。 ｜ `showStart` 時歸零，或連續順暢一段時間後降回一級。

- [嚴重度：低] 快捷鍵用 `e.key` 判斷，中文輸入法開著時可能失效（待實機驗證） ｜ town/index.html:1310、828 ｜ 寫完信輸入法還在注音，字母鍵與數字鍵的 `e.key` 可能是 `Process`，A／D 走動、選單 1～9、Z／X／P／M 都沒反應；方向鍵應該不受影響。規格要求全程只用鍵盤能走完。 ｜ 只在 textarea 內處理了組字狀態。 ｜ 字母與數字改用 `e.code` 判斷，用發表那台電腦實測。

- [嚴重度：低] 規格的現況速查已過期，風險對策在程式裡沒有對應 ｜ 晚安小鎮-設計規格.md:360、301、5 ｜ 規格寫單檔 686 行、路徑 `routine-sim/town/`，實際是 1346 行、路徑 `town/`。規格說存檔「每週另外匯出一份」，但 index.html 沒有任何匯出或匯入入口。離線版要手動同步，那個檔不在送審範圍（待跨段驗證）。 ｜ 規格定稿後程式長了一倍，文件沒有跟著改。 ｜ 在「我的小鎮」加一顆匯出 JSON；更新速查，並寫明離線版的產生方式。

## 本段期末前最該處理的 3 件事

1. 修掉展示模式房間版「沒寫信就卡在早晨」（526 行的條件），否則 12/24 手動示範或觀眾操作很可能到不了比較卡。
2. 把「我的小鎮／一週快轉／展示」的進入條件收成一個函式，鍵盤與點擊共用，先堵住首次進入卡死與開窗卡、同意卡被蓋掉。
3. 存檔一律先同步寫 localStorage、載入取較新的一份，並替「我起床了」加誤觸保護，避免一個月的自用紀錄在關燈那一刻遺失或被誤按鎖死。

## 音樂花園

### 第 1/2 段（Opus 補審）
## 問題清單（高→中→低）

- [嚴重度：高] 主迴圈任何一個例外都會讓畫面永久停止 ｜ prototype/index.html:3197-3278 ｜ `frame()` 在最後一行（3278）才呼叫 `requestAnimationFrame(frame)`。中間依序跑了二十多個子系統：讀頻段、鏡頭、麥克風、織布、歌詞、HUD、`updateUI`、`mvcTick`、解碼模式 `DCFLAG.frame`。只要其中一個在某個狀態組合下拋錯，這一幀就不會排下一幀，畫面整個凍結，只能重開程式。 ｜ 為什麼：所有功能共用同一條 rAF 鏈，中間沒有任何錯誤隔離。`DCFLAG.frame` 和 `mvcTick` 在後段才定義，這一段看不到它們的穩定性（待跨段驗證）。 ｜ 建議方向：把 `requestAnimationFrame(frame)` 移到 `try/finally` 的 finally 裡，並在 catch 中記錄錯誤與當下狀態。

- [嚴重度：高] 手機多人的敲擊被當成本人敲擊，會把對拍校正永久寫偏 ｜ prototype/index.html:1454-1456、1637-1643、1189-1203、1183 ｜ `onPartyTap` 直接呼叫 `playTap(...)`，一路走到 `onPlayTap → noteTap / threadTap / CAL 自動校正 / saveCal`。手機的 HTTP 敲擊帶有幾十到上百毫秒的網路延遲，會持續把 `CAL[syncSrc()]` 往後拉，並存進 localStorage `mg-cal`。也可能讓 `UG.on` 切成「用我的節拍」，或混進穿線的八針。試玩時多人一開，之後每次開程式都不同步。 ｜ 為什麼：`playTap` 只有 `silent` 參數，沒有區分輸入來源，所有輸入都被視為本機、零延遲的敲擊。 ｜ 建議方向：讓 `playTap` 帶來源標記，遠端敲擊只做視覺效果，不進 `noteTap`、`threadTap`、CAL 校正和 `UG`。

- [嚴重度：高] 「清除全部」清不乾淨，清完馬上又被寫回 ｜ prototype/index.html:1577-1586、2055-2061、1923-1928、809-812 ｜ 具體會發生三件事：
  1. 清除後設定 `WV.song = undefined`，下一幀 `updateWeave → setupWeave` 第一行就呼叫 `saveCloth()`。此時 `WV.dirty` 可能仍是 true，目前這首的布被立刻寫回 `cloths`。
  2. 正在錄的歌聲 `TR.rec` 沒有停止，它的 `onstop` 之後仍會 `storePut('voice')`。
  3. localStorage 的手動段落 `mg-sec:*` 和校正 `mg-cal` 完全沒有刪。
  
  介面文案承諾的是「只存在這台電腦…可清除」，實際行為不符。 ｜ 為什麼：資料分散在 IndexedDB、localStorage 和記憶體中的 WV/TR 三處，各有各的寫入時機，沒有統一的清除流程。 ｜ 建議方向：清除前先 `stopVoiceRec()`、把 `WV.dirty` 設為 false，同時刪掉 `mg-sec:` 前綴的 localStorage 項目。

- [嚴重度：中] 桌面版一啟動就自動擷取系統聲音；測試模式預設開啟，放歌就自動開麥克風和鏡頭 ｜ desktop/main.js:176-178；prototype/index.html:1154、1111、2581-2589、3529 ｜ 每次頁面載入都會執行 `__mgDeskStart → startDesktop(false)`，此時還沒有歌，所以直接進入 `deskResume`，使用者沒有任何操作就開始聽系統聲音。`TM.on` 在桌面版預設為 true（只有 localStorage 是 `'0'` 才關閉），第一次播放時 `autoTest` 會自動開麥克風和鏡頭。試玩者不會預期鏡頭自己打開。 ｜ 為什麼：開發用的便利開關預設值直接帶進了交件版本。 ｜ 建議方向：交件版把測試模式改成預設關閉，系統聲音改由使用者按 K 才開始擷取。

- [嚴重度：中] 載入音檔和示範曲沒有序號保護，晚完成的解碼會蓋掉後選的歌 ｜ prototype/index.html:2984-3011、2805-2811、3679 ｜ `loadFile` 中 `await file.arrayBuffer()` 和 `decodeAudioData` 都很慢。這段期間如果按下一首、再選檔、`ended` 自動跳下一首，或按 D，先開始但後完成的那次 `loadSong` 會把 `song`、`audio.src` 改回舊的。結果是播放器、QUEUE.i、段落和織布 key 彼此對不上。 ｜ 為什麼：其他非同步流程已經有 `VIS.seq`、`WV.seq`、`TR.loaded` 這類序號，唯獨載入入口沒有。 ｜ 建議方向：比照 `WV.seq` 加載入序號，`await` 之後序號不符就直接放棄。

- [嚴重度：中] 多人連線連按會開出兩個 HTTP 伺服器，其中一個永遠不會關 ｜ desktop/main.js:39-61、62；prototype/index.html:1413-1423 ｜ `startParty` 在 `await srv.listen` 完成前，`party` 仍是 null。前端 `PLAY.party` 也要等 IPC 回來才設定。快速按兩次 N 或連點按鈕，會建立兩個 server，`party` 只記住後一個；`stopParty` 只關後一個，前一個一直監聽 0.0.0.0，直到程式結束。 ｜ 為什麼：用「結果物件是否存在」防重入，但結果是在非同步之後才寫入。 ｜ 建議方向：在 main 端先保存進行中的 Promise（同 `deskPend` 的做法），重複呼叫直接回傳它。

- [嚴重度：中] 「正在播放」的 PowerShell 程序死掉後不會重啟，歌名和進度永遠停在最後一筆 ｜ desktop/media-win.js:6-14；desktop/media-session.ps1:15 ｜ `$mgr = Wait-Op(...)` 位於 try 之外，而 `$ErrorActionPreference='Stop'`，取得失敗時腳本會直接結束。`media-win.js` 沒有監聽 `exit`，也沒有送 `onInfo(null)`。結果 `deskInfo` 停在舊值，`deskTime()` 持續外插，看起來還在播。 ｜ 為什麼：子程序的生命週期只處理了 `error`（spawn 失敗），沒有處理正常或異常退出。 ｜ 建議方向：監聽 `ps.on('exit')`，送出 null 並延遲重啟，次數設上限。

- [嚴重度：中] 單一實例鎖失敗後程式沒有停下，第二個實例可能仍建立視窗並占用備用埠（待執行驗證） ｜ desktop/main.js:11、185、155-158、180 ｜ `app.quit()` 之後沒有 return，`app.whenReady().then(create)` 照樣註冊。如果 ready 先觸發，第二個實例會發現 48765 已被占用，改用隨機埠，並跳出「連接埠被占用、看不到紀錄」的警告。 ｜ 為什麼：quit 是非同步的，後續初始化沒有放在 else 分支裡。 ｜ 建議方向：拿不到鎖時直接 `app.exit(0)`，或把 `whenReady` 移進取得鎖的分支。

- [嚴重度：中] 錄製中重新載入或關閉頁面，錄製檔會缺 JSON，main 端的串流一直開著 ｜ prototype/index.html:1588、2403-2415；desktop/main.js:86-92、188 ｜ `pagehide` 時呼叫非同步的 `finishCapture(true)`，頁面卸載後 `await R.done`、`api.close` 都不會完成。main 端 `captures` 中的 WriteStream 要等 `will-quit` 才會 `end`，而且不寫 meta。班展按鈕（3582）本身就是整頁導航，錄到一半切換就會中招。另外，chunk 寫入失敗被 `.catch(()=>{})` 吞掉，產生壞掉的 webm 也不會提示。 ｜ 為什麼：錄製的收尾依賴 renderer 存活，main 端沒有在 renderer 重載時自行收尾。 ｜ 建議方向：main 端監聽 `webContents` 的 `did-start-navigation` 或 `render-process-gone`，主動關閉未完成的 captures 並補寫 meta。

- [嚴重度：中] 三套各自的「切換來源時保存前一首歌與分析器」機制，以及分頁分享會在使用者同意前就關掉 YouTube ｜ prototype/index.html:889-924、963-1072、1114-1127 ｜ 目前有三組：`tabPrev`/`mainAnalyser`、`ytPrevSong`/`ytPrevAn`、`desk.prevSong`/`prevAn`。每組的 stop 都無條件把 `analyser` 和 `song` 還原成自己記住的值，正確性完全依賴每個入口先 stop 其他兩者的呼叫順序。此外，`startTab` 在 `getDisplayMedia` 之前就 `deskOff(); stopYt()`，使用者取消分享時，正在播的 YouTube 已經被摧毀了。 ｜ 為什麼：來源切換沒有單一的狀態機，各來源自己保存和還原全域變數。 ｜ 建議方向：把 start/stop 收斂到一個 `setSource(kind)`，並改成取得串流成功後才停掉舊來源。

- [嚴重度：低] 系統聲音串流從不釋放，斷線後也不會重建 ｜ prototype/index.html:1100-1127 ｜ `deskOff` 只把 `active` 設為 false，`desk.stream` 一直保留。如果 track 結束（例如裝置變更），`desk` 仍然存在，`startDesktop` 走 `deskResume`，接上已經失效的分析器，畫面變成無聲沒反應。 ｜ 為什麼：沒有監聽 track 的 `ended`，`desk` 也沒有失效狀態。 ｜ 建議方向：在 `ended` 時把 `desk` 設回 null，讓下次重新取得。

- [嚴重度：低] 長度未知的桌面歌曲共用占位長度，紀錄會互相混在一起 ｜ prototype/index.html:1135、2065、809-812、1513-1514 ｜ 未知長度時用 600 秒占位。織布 key 是 `標題|0`，但 `saveManual` 用 `song.duration`（600）寫入 `mg-sec`，`saveWord` 也用 600 當 key。同名不同版本會共用同一塊布；`loadManual` 只在 `known` 時讀取，存進去的手動段落不會被讀回，等於垃圾資料。 ｜ 為什麼：key 的組成規則在 LOG、WV、手動段落、單字本之間不一致。 ｜ 建議方向：統一用一個 `songId()` 函式產生 key，長度未知時不寫手動段落。

- [嚴重度：低] 高頻 UI 更新中有重複的版面計算與 DOM 重建 ｜ prototype/index.html:2731、2728、1778-1787、2347-2360、3535、3232 ｜ 具體包括：
  - `drawHud` 每秒約 15 次呼叫 `getComputedStyle`，並對三個 canvas 讀 `getBoundingClientRect`。
  - 學習和畫面面板開著時，每 0.25 秒清空並重建 DOM。
  - `updateUI` 每 0.25 秒組一個很大的 `window.__mg` 物件，裡面會再跑 `estimateKey` 和 `musicPos`。
  - 每幀用 `palVec` 重新解析 hex 色碼。
  
  低階筆電在 mini 或鏡頭模式下容易觸發自動降畫質。 ｜ 為什麼：測試觀察用的資料和面板更新都綁在渲染迴圈上。 ｜ 建議方向：快取 CSS 變數和 palVec 結果，`__mg` 只在測試模式時組裝。

- [嚴重度：低] 長歌拖曳或跳轉時 `simulateTo` 從 0 開始重算 ｜ prototype/index.html:2946-2951、3212-3213、820 ｜ 每 0.25 秒一步，每步跑 24 株植物。10 分鐘的歌在拖時間軸或切回分頁時，主執行緒會卡一下。`applySections` 每次也會觸發一次。 ｜ 為什麼：成長狀態沒有中間快照。 ｜ 建議方向：每 30 秒存一份植物狀態快照，從最近的快照開始推進。

- [嚴重度：低] 舊版班展流程仍接在事件上，與新的解碼模式並存（待跨段驗證） ｜ prototype/index.html:2453-2474、3582、3679、3685-3688、3210 ｜ 按鈕已改為導向 `?mode=exhibit`，但 `SHOW.on` 的分支仍散布在 keydown、ended、frame、draw 中。日後修改容易只改到一邊。 ｜ 為什麼：新舊流程沒有拆開或移除。 ｜ 建議方向：確認後段解碼模式完全取代後，移除 `startShow` 系列與相關分支。

- [嚴重度：低] 媒體控制每按一次就開一個新的 PowerShell ｜ desktop/main.js:135-141 ｜ 每次 spawn 都要冷啟動 WinRT，約一兩秒。連按「下一首」會疊出多個程序，切歌次數變得不可預期。 ｜ 為什麼：沒有節流，也沒有沿用常駐程序。 ｜ 建議方向：前一個控制程序還沒結束時，忽略新的請求。

- [嚴重度：低] 小窗或細條模式下重新載入頁面，視窗會卡在置頂小窗 ｜ desktop/main.js:117-134；prototype/index.html:2786-2787 ｜ main 端記著 `viewBounds` 和 alwaysOnTop，但 renderer 重載後 `VIEW.mode` 回到 `'full'`。`setView('full')` 因為 `VIEW.mode === m` 直接 return，Esc 也不會發 IPC，只能重開程式才能恢復。 ｜ 為什麼：顯示模式狀態存在兩端，沒有同步。 ｜ 建議方向：載入時主動呼叫一次 `mgDesktop.view('full')`，或讓 main 端在 `did-finish-load` 時重置。

## 本段期末前最該處理的 3 件事
1. 把 `frame()` 的下一幀排程放進 try/finally，避免任何一個子系統出錯就讓試玩現場畫面凍結。
2. 手機多人敲擊不要進入校正、自訂節拍和穿線，否則一開多人，之後每次開程式都不同步。
3. 補齊「清除全部」：清除前停止錄音和布的寫入，並刪掉 localStorage 中的段落與校正資料；同時把測試模式和開機自動聽系統聲音改成預設關閉。

### 第 2/2 段（Fable）
## 問題清單（高→中→低）

- [嚴重度：高] 沒有時間軸的歌播完後按「再聽一次」或拉回去播，END 畫面會無限閃爍 ｜ prototype/index.html:4898-4911、4881-4885 ｜ 問題：上傳一首查不到歌詞的歌（`DC.N` 為 null），第一次播完後 `DC.phase` 被設成 `'END'`（4910）。之後 `dcAgain` 或 4911 的「拉回去播」只清 `DC.ended`、`DC.run`。下一幀 `dvRun()` 建新 run，4910 因 `DC.phase === 'END'` 立刻再開 END；再下一幀 4911 又關掉。結果是全螢幕半透明遮罩約每兩幀開關一次，歌照播，`DC.playN` 一直加。這也違反作品自己訂的光影安全規則。 ｜ 為什麼：`DC.phase` 只在 `if (DC.N)` 區塊內重算（4899）。作者在換歌路徑已知道這點並補了 `DC.phase='IDLE'`（4895 註解），但 `dcAgain` 與 4911 兩條重開路徑漏了。 ｜ 建議方向：把重開場次收成單一函式並在裡面重設 `DC.phase`，或讓 `phaseAt` 不論有無 N 每幀都重算。

- [嚴重度：高] `dcShowEnd` 在 await 之後不重查狀態，且 END 畫面完全依賴儲存成功 ｜ prototype/index.html:4871-4880、4084-4093、4909-4911 ｜ 問題：(1) `await dcSettle()` 期間若換歌、4911 重開場次或發表模式跳章，回來仍無條件執行 `box.hidden = false`。此時 `DC.ended` 已是 false，4911 不會再收，END 遮罩就蓋在正在播的歌上。(2) `dcSettle` 內任一次 `DST.get/put` 被拒絕時，`dcShowEnd` 整個中斷：`DC.ended` 已是 true，但 END 畫面、「再聽一次」都不出現，歌播完畫面沒反應（`storeGet/storePut` 失敗時是否 reject，待跨段驗證）。(3) 靜音預覽時 END 用 `t`（vt）判斷，「是否拉回去播」卻用 `audio.currentTime`（4905）。vt 走到曲尾時 `pos` 仍是 0，會進入「開 END → 立刻關 → 再開」的循環，並重複累加 `sessions`（vt 到尾是否回捲，待跨段驗證）。 ｜ 為什麼：END 是「旗標加非同步副作用」，沒有世代檢查；判斷結束與判斷重播用了兩個不同時鐘。 ｜ 建議方向：先同步畫出 END 畫面，結算與存檔放背景並加 try/catch；await 後比對 `DC.sess`、`DC.loadKey` 是否仍是同一場；virtual 時 `pos` 改用 `t`。

- [嚴重度：中] 沒播到 END 就換歌或關頁，裂開詞的複習結果與痕跡會遺失 ｜ prototype/index.html:4063、4084-4093、4895、4923、4839-4845 ｜ 問題：裂開詞抓對後 `dcWordHit` 直接 return，等 END 的 `dcSettle` 一次結算。但換歌（4895）與 `pagehide`（4923）都不呼叫 `dcSettle`，單字本的 `box/due` 不更新，下次開場同一批詞又裂開，使用者的複習白做。另外 `pagehide` 時 `dcTraceFlush` 是「先 await 讀、再寫」，頁面卸載時多半寫不完；手機切 App 也不一定觸發 `pagehide`。 ｜ 為什麼：結算與存檔只綁在 END 這一個時機，離開路徑沒有對應的收尾。 ｜ 建議方向：換歌前、`visibilitychange → hidden` 時也做結算與 flush，痕跡改成互動當下增量寫入。

- [嚴重度：中] 逐詞標記草稿只有一個 localStorage 槽，換歌後按一下就靜默覆寫 ｜ prototype/index.html:5184、5201-5205、5259-5267、5268-5275、5293 ｜ 問題：A 歌標到一半，之後在載入 B 歌時開標記面板。草稿 key 不合所以不載入，但只要按一次空白鍵或在文字框打一個字，`tagSave()` 就把 A 的草稿整份蓋掉。「清掉草稿」也是一鍵無確認。另外文字框已有內容時換歌，`TAG.stamps` 不會清（5274 只在文字框空時重設），會存出「B 的 key 配 A 的詞與時間」的混合草稿。 ｜ 為什麼：草稿用固定 key `mg-s8a-draft`，不是以歌曲 key 分槽；開面板時沒處理「有別首歌草稿」的情況。 ｜ 建議方向：草稿 key 加上歌曲 key（如 `mg-s8a-draft:<songKey>`），換歌時重設 `TAG.stamps`，清除前加確認或先自動下載備份。

- [嚴重度：中] `DST.memOnly` 是即時算的，場次中切換「暫停紀錄」會讓兩層資料互相汙染 ｜ prototype/index.html:4018-4029、4045-4052、4061-4068 ｜ 問題：暫停期間抓對的詞，單字本只寫進記憶體，`DC.state` 卻照常變成 decoded。恢復紀錄後下一次 `dcSaveProgress` 把整份 `DC.state` 寫進 IndexedDB，於是 decode 說「已解開」但 words 沒有這個詞。這個詞之後不會裂開複習，也不再有機會補建（decoded 不進抓詞窗）。反過來，場次中途才暫停，`dcSettle` 從空的記憶體層讀不到詞，就直接跳過結算。（`LOG.off`、`SHOW.on` 是否能在執行中切換，待跨段驗證。） ｜ 為什麼：讀寫落點每次呼叫才決定，但 `DC.state` 與場次是跨切換存活的，沒有切換時的搬移或隔離。 ｜ 建議方向：在場次開始時鎖定落點，或切換時強制重載時間軸與進度。

- [嚴重度：中] 解碼畫布每幀有固定的高成本工作，形狀數量沒有上限 ｜ prototype/index.html:4736-4748、4728-4734、4680、4700、4767-4784、4891-4915、5341-5345 ｜ 問題：`dvLuma` 每幀把全螢幕畫布縮繪到 32×20 再 `getImageData`，還每幀 `hist.push([now,y])` 加 `reduce`。`dvEnv` 每幀對 `DV.parts` 做三次 `filter` 加一次 `slice`。`DV.shapes` 沒上限（`RUN_CAP` 只限制存檔陣列），每個形狀每幀組一條 `hsla()` 字串；長按時 `dvLinePts` 每幀重算整條折線。`dcFrame`、`exTick`、`licTick` 每幀還做六、七次 `querySelector` 與字串組裝。手機試玩或分享分頁長時間聆聽時，會掉幀並觸發畫質下降。 ｜ 為什麼：安全量測與粒子管理都寫成每幀全量重算，形狀閒置時只淡到 `fadeFloor`，從不移除。 ｜ 建議方向：亮度量測降到每秒 5～10 次，glint 數用計數器，`DV.shapes` 設上限（或把舊形狀烘到離屏畫布），DOM 參照在 `dcBuild` 時快取。

- [嚴重度：中] 「重設一場」的邏輯散在至少六處，各清不同子集 ｜ prototype/index.html:4895、4881-4885、4911、5066-5068、5084、5330-5333、4094-4097 ｜ 問題：換歌、再聽一次、拉回去播、發表快照、班展重設、清除資料各自手動清 `DC.run`、`DC.catcher`、`DC.ended`、`DC.phase`、`DV.*`、`DC.finale`、`DC.sess` 的一部分。第一條的閃爍就是漏清 `DC.phase` 造成的。`DC.finale` 在換歌與再聽一次時都不清，`DC.flushed` 有寫但本段沒看到任何讀取。期末前再加一條路徑很容易又漏。 ｜ 為什麼：`DC` 是動態加欄位的大物件（`loadGen`、`lrcMem`、`mini`、`catcher`、`finale`、`ended` 等），沒有單一的場次生命週期函式。 ｜ 建議方向：抽出 `dcResetRun({keepShapes, keepProgress})`，所有路徑都走它。

- [嚴重度：中] 儲存相關的呼叫都沒接錯誤，時間軸載入失敗後不會重試 ｜ prototype/index.html:4106-4132、4143、4559-4561、4873 ｜ 問題：`dcLoadTimeline` 先把 `DC.key = key`（4110）才去 await `storeGet`。只要其中一次拒絕，函式就中斷，之後每次都被 `if (key === DC.key) return` 擋掉，這首歌整場沒有字幕也沒有提示。`dcSaveProgress()`、`dcWordHit()`、`dcTraceFlush()` 都沒有 catch，寫入失敗時使用者不會知道進度沒存。（`storeGet/storePut` 的失敗行為，待跨段驗證。） ｜ 為什麼：用「key 已設定」當作「已載入」，沒有失敗狀態。 ｜ 建議方向：載入包 try/catch，失敗時把 `DC.key` 還原並在 `#dcEst` 或狀態列提示；存檔失敗至少提示一次。

- [嚴重度：低] 換到沒有時間軸的歌時，上一首的選項按鈕留在畫面上 ｜ prototype/index.html:4567-4580、4895 ｜ 問題：抓詞窗開著時換歌，`DC.catcher` 被設成 null，但 `dcCatchTick` 在 `!DC.N` 時直接 return，`#dcOpts` 不會被收掉，按了也沒反應。 ｜ 為什麼：收選項的那行（4579）排在 `if (!DC.N) return` 之後。 ｜ 建議方向：換歌重設時直接呼叫 `dcShowOpts(null)`。

- [嚴重度：低] 按住 J/F 時視窗失焦，按壓狀態會卡住 ｜ prototype/index.html:4622-4633、4605-4612、4601-4602 ｜ 問題：keyup 沒送達時 `DV.press` 一直存在，之後所有滑鼠或觸控敲擊都被 `if (DV.press) return` 吃掉，直到再按放一次鍵盤。班展模式下所有字母鍵共用 `src:'k'`，按住 A 再放開 B 也會提早結束 A 的長按。 ｜ 為什麼：按壓狀態只有一格，沒有 `blur`/`visibilitychange` 釋放，也不分鍵。 ｜ 建議方向：`blur` 時強制 `dvPress(false, DV.press.src)`，鍵盤來源記下 `ev.code`。

- [嚴重度：低] 換時間軸來源後，舊的解碼進度會被整筆覆寫掉 ｜ prototype/index.html:4044-4053、4033-4043、3871 ｜ 問題：`dcSaveProgress` 只寫「目前 N 裡的可抓詞」。同一首歌先用 LRCLIB 估計版玩過，再匯入逐詞時間軸；或同字出現第二種讀音，使 id 從 `lang|text` 變成 `lang|text|reading`。這兩種情況下，對不上的舊詞進度在下一次存檔就消失。 ｜ 為什麼：存檔是整筆覆寫，不與既有 `rec.tokens` 合併。 ｜ 建議方向：載入時保留原始 `rec.tokens`，存檔時把不在目前 N 的項目原樣帶回。

- [嚴重度：低] 換歌時補存的痕跡會帶到新歌的標題與長度 ｜ prototype/index.html:4839-4845、4895 ｜ 問題：`dcTraceFlush` 的 `key` 是舊歌的，但預設紀錄的 `title/duration` 在 await 之後才讀 `song`，這時已是新歌。舊歌第一次建立痕跡紀錄時，標題就是錯的。 ｜ 為什麼：非同步函式沒在 await 前把 `song` 的欄位先取下來。 ｜ 建議方向：函式開頭就先取 `title/duration`，或建立 run 時存進 run。

- [嚴重度：低] `dcStartJingle` 沒有重入保護，每次都重新合成並產生新的 Blob URL ｜ prototype/index.html:3929-3968、4269、5034-5038 ｜ 問題：連點「播放示範」，或發表模式開場連按兩次 →，會同時跑兩次離線合成、呼叫兩次 `loadSong`，第二次會把剛開始的播放重設。每次還會 `createObjectURL` 一份約 3MB 的 WAV，本段沒看到 revoke（`loadSong` 是否回收，待跨段驗證）。合成失敗路徑呼叫的 `dcStatus()` 本段找不到定義，待跨段驗證；若不存在，錯誤處理本身會丟 ReferenceError。 ｜ 為什麼：只有班展路徑有 `EX.starting` 旗標，其他入口沒有；合成結果沒快取。 ｜ 建議方向：把合成結果（buffer 與 URL）快取成模組級 Promise，所有入口共用。

- [嚴重度：低] 發表模式的鍵盤處理把所有按鍵都擋掉，包括 F11 與 F5 ｜ prototype/index.html:5164-5175 ｜ 問題：發表當天進入 `?mode=present` 後，無法用鍵盤切全螢幕或重新整理；出狀況時只能用滑鼠。班展模式有放行 F11（5370），發表模式沒有。 ｜ 為什麼：capture 階段對所有鍵 `preventDefault`，沒排除瀏覽器功能鍵與帶修飾鍵的組合。 ｜ 建議方向：放行 F5、F11、F12 與 Ctrl/Meta 組合鍵。

- [嚴重度：低] 光影安全的閃爍頻率上限沒有實作 ｜ prototype/index.html:3746、4588、4736-4748 ｜ 問題：`TUNE.flashMaxHz`、`luma.flashes`、`luma.flashCount` 在本段只有宣告，沒有任何寫入或判斷。實際只有「亮度變化大就調暗」這一條，而且只量畫布，不含字幕翻牌動畫與 END 遮罩這些 DOM 層。若 SPEC 1.8 要求頻率上限，目前沒有被強制。 ｜ 為什麼：量測與限制只做了一半。 ｜ 建議方向：實作計數並在超過時鎖定 `dim`，或從規格與參數中移除，避免交件時宣稱有而實際沒有。

- [嚴重度：低] `dcLiveFind` 沒有請求世代，連按會出現重複的候選清單 ｜ prototype/index.html:4315-4341 ｜ 問題：快速按兩次「查歌詞」或連按 Enter，兩個回應都會往 `#dcLiveList` 追加，清單重複；順序相反時還會顯示舊查詢的結果。 ｜ 為什麼：清單只在送出時清空，回應回來時沒比對是否仍是最新一次。 ｜ 建議方向：加遞增序號，回應時不符就丟棄。

## 本段期末前最該處理的 3 件事

1. 修掉沒有時間軸的歌「再聽一次／拉回去播」的 END 閃爍迴圈：`dcAgain` 與 4911 都要重設 `DC.phase`，最好順手把六處重設收成一個函式。
2. 讓 `dcShowEnd` 先同步顯示、await 後檢查是否仍是同一場、結算與存檔失敗不擋畫面；並在換歌與頁面隱藏時補做 `dcSettle` 與痕跡 flush。
3. 逐詞標記草稿改成依歌曲 key 分槽，換歌時清 `TAG.stamps`，避免錄音後標到一半的時間被一次按鍵蓋掉。

## test1 四原型

### 第 1/2 段（Opus 補審）
## 問題清單（高→中→低）

- [嚴重度：高] three.js 由外部 CDN 載入，離線時整個作品無法遊玩 ｜ prototypes/bow-risset/index.html:208、225 ｜ 試玩現場如果沒有網路或 cdnjs 被擋，畫面只會顯示「畫面無法載入。」，遊戲完全不能玩。字型也走 Google Fonts（:3），不過字型有備援字體，影響較小。｜ 根因：核心繪圖函式庫依賴外部網路，而且沒有本地備援。｜ 建議方向：把 three.min.js r128 放進 repo，用相對路徑載入；CDN 只留作備援或直接拿掉。

- [嚴重度：中] 上弦與拉弓期間，每一幀都重建弓的 TubeGeometry ｜ prototypes/bow-risset/index.html:544-550 ｜ 上弦 3.2 秒、拉弓 1 秒的過程中，tension 和 pull 每幀都在變，key 也就每幀不同。每幀都會 new 一個 48 段的 TubeGeometry 和 CatmullRomCurve3，再 dispose 掉舊的。這會讓 GPU 緩衝區反覆配置、GC 壓力升高，手機上容易掉幀，而這段剛好是需要穩定節奏判定的時候。｜ 根因：用「重建幾何」來做連續的形變。｜ 建議方向：建一次 BufferGeometry，之後每幀只改 position 陣列並設 needsUpdate；或把 key 量化成少數幾個級距。

- [嚴重度：中] 改實驗開關時重建斧頭，每把斧頭的材質沒有釋放 ｜ prototypes/bow-risset/index.html:378、400 ｜ 每次 buildAxes 只 dispose geometry，但每把斧頭都會 new 一個 rimMat（MeshStandardMaterial），舊的永遠不釋放。反覆切換開關會讓 GPU 程式與材質一直累積。｜ 根因：清理時沒有處理 material。｜ 建議方向：traverse 時一併 dispose material，或讓 12 把斧頭的 rimMat 只建一次、之後重用。

- [嚴重度：中] 暫停恢復時，若 resume() 一直沒有 resolve，就會卡在暫停狀態 ｜ prototypes/bow-risset/index.html:1012、1026 ｜ 只有在 `ac.resume().then(go, go)` 完成後，才會把 paused 設回 false。iOS 上 resume 可能一直 pending，此時暫停框已經被隱藏（:1009），但遊戲迴圈不再更新，畫面看起來像當機。｜ 根因：沒有逾時保護。bard-table:184 已經用 Promise.race 加了 250ms 逾時，這裡沒有比照。｜ 建議方向：同樣用 race 加逾時，逾時後放行，讓 nextClock 走備援時鐘。

- [嚴重度：中] 開始時連按可能觸發兩次 startRun ｜ prototypes/bard-table/index.html:180-188、258-259 ｜ begin() 會等 AC.resume，最多 250ms。這段期間 phase 仍是 'title'（結束畫面則仍是 'end' 且已過 900ms），所以第二下按鍵或點擊會再呼叫一次 begin()。結果是 createGame 兩次、clockBase 重設，第一局已排程的開場數拍會和新局重疊。｜ 根因：async 開局流程沒有「啟動中」的狀態鎖。｜ 建議方向：進入 begin 時先把 phase 設成 'starting'，act() 遇到這個狀態就忽略。

- [嚴重度：中] 重來時音訊排程沒有重置，舊局的拍子和新局疊在一起 ｜ prototypes/layer-ride/audio.js:308、318-323；prototypes/layer-ride/index.html:495-516 ｜ restartGame 會建立新的 game（t0 是新的、隨機偏移），但 audio 的 lastScheduledT 還停在舊局排到的 now+0.3。結果舊局已排好的約 0.3 秒鼓點照樣會響，新局最前面約 0.3 秒的拍子則不會被排進去（:318 直接 return）。換層試驗靠耳朵判斷，開頭這段錯拍會干擾受試者。｜ 根因：audio 沒有提供「換局」的介面，只靠 update(game) 換掉參照。｜ 建議方向：update 發現 game 物件變了，就把 lastScheduledT 設回 now，並取消或斷開舊局還沒響的節點（做法可參考 bow-risset 的 pending/disconnect）。

- [嚴重度：中] 重來時沒有清掉輸入狀態，殘留的換層會套用到新局 ｜ prototypes/layer-ride/index.html:495-516、409 ｜ switchTriggerTime 和 keysDown.walk 在 restartGame 時都沒有清除。例如結束畫面上先按 Q 再按 R，新局第一幀就會用舊的時間戳做一次換層判定。｜ 根因：重置只處理 game 和 UI，沒有處理輸入暫存。｜ 建議方向：在 restartGame 裡把 switchTriggerTime 設為 null，並呼叫 setWalk(false)。

- [嚴重度：中] 結算的「總耗時」被隨機相位偏移灌水 ｜ prototypes/layer-ride/index.html:596；prototypes/layer-ride/rules.js:305-310 ｜ createGame 有給 seed 時，會執行 t0 += rng()*CYCLE，但開局時間是另外存的 startTime。結算用 game.time - game.t0，所以顯示的耗時會多出 0～10 秒的隨機值，試玩數據因此失準。｜ 根因：t0 同時被當成「節奏相位原點」和「開局時間」兩種意思使用。｜ 建議方向：在 game 上另存 startTime，結算改用它。

- [嚴重度：中] MAX_DT 定義了但沒有用到，長幀時腳步會一次爆量 ｜ prototypes/layer-ride/rules.js:67、386、493-509 ｜ simDt 有算出來，但後面完全沒用。跟不上節奏的那段 while 迴圈會依照真實時間差一次補走很多步，每一步都加 SUSP_LOUD，可能在一幀內直接被抓。卡頓的機器或背景節流後回到前景時最容易碰到。suspend 本身能擋掉大部分情況，所以標中。被抓的判定在本段之後，待跨段驗證。｜ 根因：移動推進沒有套用上限。｜ 建議方向：腳步推進用 simDt 夾住；或超過上限時直接把 _lastStepT 對齊到 curT。

- [嚴重度：低] 切到背景就丟掉整局、回到標題 ｜ prototypes/bard-table/index.html:276 ｜ 試玩時被通知或切換 App 打斷，進度直接歸零。整首歌約 75 秒，影響有限。｜ 根因：用「回到標題」代替暫停。｜ 建議方向：至少在回到前景時提示原因；或改成暫停（凍結 clockBase）。

- [嚴重度：低] 「回到開場」宣稱成績歸零，但暗示階梯的失敗次數會保留 ｜ prototypes/bow-risset/index.html:602、1018-1024 ｜ newRound(true) 仍會沿用 round.hints，所以重新開場後，玩家第一次失敗就可能直接看到第 2、3 階的文字提示。｜ 根因：full 重置和 carry 的邏輯混在同一個運算式裡。｜ 建議方向：full 時傳入空的 hints；若想跨局保留，就修改註解說明。

- [嚴重度：低] 拉弓撐超過約 60 輪後，心跳會停在最高速、不再驟降 ｜ prototypes/bow-risset/rules.js:126、264、284 ｜ extendCycles 到 maxCycles 就停止擴充，heartAt 的 p 會被 clamp 在 1，之後沒有新的驟降，heartBeatsBetween 也不再產生拍點。玩家持續按住約 2.5 分鐘以上就會進入這個死狀態。｜ 根因：用固定上限保護陣列成長，但沒有處理到達上限後的行為。｜ 建議方向：到上限時改成丟棄最舊的循環；或到達後強制放手、判定失敗。

- [嚴重度：低] 共用檔案相依，待跨段驗證 ｜ prototypes/bard-table/bard.js:17；prototypes/bard-table/index.html:8、89-90；prototypes/bow-risset/index.html:207 ｜ 這些檔案依賴 ../troy-prologue/risset.js、../beatstrip.js、../ui-tokens.css、../nav.js，但都不在送審清單內。bard.js 在 Node 環境下 require 失敗會直接拋錯；瀏覽器端有 K 的預設值作備援。｜ 根因：跨資料夾共用，卻沒有一起送審或打包。｜ 建議方向：確認交件包裡有這些檔案；或在發布時把它們複製進各原型的資料夾。

## 本段期末前最該處理的 3 件事
1. 把 three.js 改成本地檔案載入，避免試玩現場沒有網路時比箭完全無法遊玩。
2. layer-ride 重來時重置音訊排程（lastScheduledT、舊的節點）和輸入暫存，確保每局開頭的鼓點乾淨、不會殘留換層。
3. 修掉 bow-risset 每幀重建弓幾何的問題，並補上暫停恢復的逾時保護，避免手機掉幀和卡在暫停。

#### 同段 Fable 截斷前內容（對照）
## 問題清單（高→中→低）

- [嚴重度：高] three.js 走 CDN，離線時比箭整個無法啟動 ｜ prototypes/bow-risset/index.html:208、225（字型 :3；bard-table/index.html:7）｜ 試玩現場沒網路或擋 CDN 時 `window.THREE` 不存在，225 行直接 return，畫面只剩「畫面無法載入。」；字型則退回系統字。｜ 執行期依賴外部網路。｜ 把 three.min.js 與字型放進專案，改用相對路徑。

- [嚴重度：中] 兩個 index.html 是片段格式，缺 doctype、charset，bow-risset 還缺 viewport ｜ bow-risset/index.html:1-4；layer-ride/index.html:1、239 ｜ 頁面會進 quirks mode，編碼靠瀏覽器猜，直接開檔時中文（含 rules.js 字串）可能亂碼。bow 在手機上用桌面寬度排版，:130 的窄螢幕規則失效、拉弓圓鈕變很小。｜ 檔案依賴外層包裝才完整（有沒有外殼待跨段驗證）。｜ 兩檔開頭補 `<!doctype html>`、`<meta charset="utf-8">`、viewport。

- [嚴重度：中] bard 的 begin() 可重入，連點會開兩局 ｜ bard-table/index.html:180-188、257-259 ｜ 等 `AC.resume()`（最多 250 ms）期間 phase 還是 title 或 end，再點一下就跑第二次 startRun。時鐘基準被重設，已排的預備拍嗶聲重複，開場數拍和畫面錯開。｜ async 啟動流程沒有「啟動中」狀態。｜ 進 begin 就先切到 starting 相位或加旗標擋住。

- [嚴重度：中] layer-ride 的換層輸入會被無聲丟掉 ｜ layer-ride/index.html:1025-1031；layer-ride/rules.js:384 ｜ 主迴圈先把 `switchTriggerTime` 清成 null 才呼叫 step，而 step 在 `dt <= 0` 時直接 return。音訊時鐘某幀沒前進時（context 還沒 running；音訊緩衝大的 Android 或藍牙裝置可能如此，未實測），那次 Q 就消失。玩家準時按了卻沒換層，接著踩 fast 被抓。｜ 輸入的消耗沒有和規則是否處理綁在一起。｜ step 真的處理後才清，或 dt<=0 時留到下一幀。

- [嚴重度：中] bow-risset 首局聲音層沒接上心跳 ｜ bow-risset/index.html:230-239、617、672；bow-risset/audio.js:236-254 ｜ 音訊在第一次按下才建立，但 `snd.follow(round.heart)` 只在 newRound、drawStart、cancel、fire、result 時呼叫。首局從建立到第一次拉弓（整段上弦）audio 內 `heart` 是 null，`scheduleTo` 直接 return：沒有平靜心跳，人聲音量停在 0。按 R 重來後才正常。｜ 延後建立的物件沒有補送當前狀態。｜ `audio()` 建立成功後立刻 `follow(round.heart, offset)`。

- [嚴重度：中] bow-risset 上弦與拉弓時每幀重建弓的幾何 ｜ bow-risset/index.html:544-550、536、575-582 ｜ 張力與拉力每幀都變，key 幾乎每幀不同，於是每幀新建 CatmullRomCurve3 和 TubeGeometry 再 dispose 舊的，另有多個 Vector3 clone。這正是最需要穩定幀率的兩個階段，低階筆電或手機容易掉幀。｜ 用重建幾何來表現形變。｜ 幾何建一次後改頂點或用縮放，暫存向量重用。

- [嚴重度：中] bard 每幀寫 DOM 並觸發重排 ｜ bard-table/index.html:423、426-441、215-220、334 ｜ updateDom 每幀 querySelectorAll、改 8 個 span 的 className、寫 combo／layer／prog（LAB 再寫 live），下一幀 `layout()` 又讀 clientWidth。無聲備援時 435 與 439 還會每幀交替寫兩次 innerHTML。節奏遊戲在手機上掉幀會直接影響判定手感。｜ 只有 setSay／setHint 有「值變了才寫」，其餘沒有。｜ 快取上次的值，只在格子或連擊變動時更新。

- [嚴重度：中] layer-ride 畫面與判定的時間基準不同 ｜ layer-ride/index.html:614、824-835、1023 ｜ 判定把按鍵時刻扣掉 `outputLatency`，聲部譜的「目前時間」線卻用沒扣的 currentTime。瀏覽器回報的延遲若超過 SWITCH_WIN（0.15 秒，藍牙耳機可能如此，未實測），照著譜按會被穩定判成偏早或離拍，「最近換層偏差」這個數據就不可信。｜ 兩條路徑各自取時間。｜ render 也改用 currentTime − outputLatency。

- [嚴重度：中] 多處依賴送審清單以外的檔案（待跨段驗證）｜ bard-table/bard.js:17；bard-table/index.html:8、89-90、99-100；bow-risset/index.html:207 ｜ bard 的畫布顏色全從 `../ui-tokens.css` 的 CSS 變數讀；交件包若沒帶它，COL 全是空字串，畫布顏色會失效。`../troy-prologue/risset.js`、`../beatstrip.js`、`../nav.js`、`../showcase.html` 同樣不在清單內。｜ 原型之間用相對路徑互相依賴。｜ 交件前用乾淨資料夾實際開一次，缺的檔一起帶上或給預設值。

- [嚴重度：低] layer-ride 重來時輸入暫存與聲音排程沒重置 ｜ layer-ride/index.html:409、495-516、644-646；layer-ride/audio.js:308、323 ｜ 用 Q 當「任何鍵」開始，或結束畫面按過 Q 再按 R，殘留的 `switchTriggerTime` 會在新局第一幀送進規則。多半只是 switch_none 的悶聲，但開局聲部 u≥1 時會真的換層。`lastScheduledT` 也不重置，新局前 0.3 秒聽到的是舊局相位的鼓。｜ restartGame 只重建 game。｜ restartGame 內清掉輸入暫存，並給 audio 一個 reset。

- [嚴重度：低] bow-risset「回到開場」沒清暗示階梯 ｜ bow-risset/index.html:602、1019-1024；bow-risset/rules.js:590-593 ｜ 完整重設時仍把 `round.hints` 帶進新局，下一位試玩者第一次失敗就看到第 2、3 階提示文字。｜ carry 在 full 時仍傳 hints。｜ full 重設時傳 `hints: null`。

- [嚴重度：低] bow-risset 結果面板可能還沒出現就被跳過 ｜ bow-risset/index.html:652、708、727 ｜ 結果出來 0.5 秒後點擊就開新一輪，但面板要 0.65 秒（成功時 1.2 秒）才顯示，成功那一箭的面板可能看不到。｜ 兩個計時各自設定。｜ 可點擊的時間改成晚於 resultShowAt。

- [嚴重度：低] bow-risset 鎖滑鼠的那一下同時算拉弓 ｜ bow-risset/index.html:732-733；bow-risset/rules.js:729-739、446 ｜ 暫停回來必須點畫面重新鎖定。瞄準階段這一下按超過 0.15 秒就射出一箭，否則跳「放得太早」。｜ 鎖定與 press 共用同一個 pointerdown。｜ 未鎖定時那一下只鎖定、不送 press。

- [嚴重度：低] bow-risset 焦點留在開關上時，空白鍵會重置整場 ｜ bow-risset/index.html:783、794 ｜ 勾完開關後按空白鍵想拉弓，實際是再切一次勾選框並觸發 `newRound(true)`，箭數與最好成績歸零。｜ 空白鍵只在焦點於 body 或 canvas 時才接管。｜ 開關 change 後 blur，或空白鍵一律 preventDefault 並 press。

- [嚴重度：低] bard 的輸入校正沒套到自動判漏拍 ｜ bard-table/index.html:246、443；bard-table/bard.js:94、111 ｜ 校正設正值時，`advanceTo(clock())` 會先把格子判成 miss，校正後仍在窗內的敲擊反而變「錯拍」，雙重扣分（只影響試驗場）。｜ 兩處時間一處扣校正、一處沒扣。｜ advance 也用同一個校正後時間。

- [嚴重度：低] bow-risset 聲音層有常駐浪費與首射卡頓 ｜ bow-risset/index.html:851-856；bow-risset/audio.js:160-184、188-205、214-226 ｜ `setShepard` 每幀都呼叫（非上弦階段也是），12 個振盪器常駐、每幀排約 20 筆自動化。第一次射箭當下同步生成十多個 2.2 秒的琴音緩衝，225 行的預熱寫在使用之後，等於沒預熱。｜ 狀態沒變也每幀下指令；預熱順序放錯。｜ 只在狀態變動時呼叫，琴音緩衝在上弦完成時預先生成。

- [嚴重度：低] 切走分頁的行為三個原型不一致，bard 會丟整局 ｜ bard-table/index.html:276；bow-risset/index.html:787-792；layer-ride/index.html:686-693 ｜ bard 一失焦就 `toTitle()`、`G = null`，約 70 秒的進度沒了。bow 是暫停，layer-ride 是停音訊時鐘後接著玩。｜ 各自處理、沒有共用的暫停概念。｜ bard 至少改成暫停並保留 G。

- [嚴重度：低] layer-ride 音訊被系統停掉時，遊戲凍結且沒有提示 ｜ layer-ride/index.html:490、634、1023 ｜ 遊戲時間完全等於 `audio.now()`，恢復邏輯只認 `'suspended'`。若音訊進到其他非 running 狀態（例如 iOS 來電時的 `'interrupted'`），畫面會停住，按 R 也救不回來。｜ 單一時鐘、沒有備援或提示（bard 兩者都有）。｜ 非 running 時顯示「點一下恢復聲音」並一律嘗試 resume。

- [嚴重度：低] 規則與聲音是跨資料夾複製的多份 ｜ bow-risset/rules.js:9-14；bow-risset/audio.js:19-21；layer-ride/rules.js:5-6 ｜ Risset 公式、打擊音色、彈道各有複本，檔頭自己寫「要改兩邊都要改」；期末前調判定或音色很容易只改到一份。｜ 用複製代替共用模組。｜ 期末前不必重構，但列一張「哪些常數有幾份」的對照表。

- [嚴重度：低] layer-ride/rules.js 有疑似未完成的邏輯（待跨段驗證）｜ layer-ride/rules.js:386、521 ｜ `simDt` 算了，但在 1–550 行內沒用到。521 行 `wasWalking ? prevT : prevT` 兩個分支相同，與註解「剛起步只踩之後的拍」不符。後 180 行我看不到，無法確認影響。｜ 可能是改到一半留下的。｜ 對照第 2 段確認 MAX_DT 與起步邏輯是否真的生效。

## 本段

### 第 2/2 段（Opus 補審）
## 問題清單（高→中→低）

- [嚴重度：高] 放箭命中判定用「這一幀時間」，不是「按鍵時間」 ｜ prototypes/vengeance/vengeance.js:515、520（呼叫端 651–652） ｜ 玩家在空檔尾端放箭時，`at` 經延遲校正後仍落在空檔內，所以會算成空檔射擊（扣箭、不給偏差、算 gapShots）。但 `traceShot` 和 `suitorPos` 都用幀時間 `t` 取位置。`t` 一旦跨出空檔，`a` 會從 1 掉到約 p²≈0，求婚者瞬間退回原位。結果是明明瞄準凍結中的近處目標卻判定落空，箭也彈到地上。玩家會覺得「在正確時機射了卻沒中」。 ｜ 「是否在空檔」用 `at` 判，「打到誰」卻用 `t` 判，兩邊時間基準不一致。 ｜ 命中與落點的位置計算統一改用 `at`（`traceShot(g, ay, ap, at)`、`suitorPos(g, s, at)`）。

- [嚴重度：高] 執行期依賴外部 CDN（three.js、Google Fonts） ｜ prototypes/vengeance/index.html:244、3、253–256 ｜ 試玩現場沒有網路或 CDN 被擋時，`window.THREE` 不存在，開始鍵會被停用並顯示「載入失敗」，整個原型無法遊玩。 ｜ 核心渲染函式庫沒有放在本地。 ｜ 把 three.min.js（r128）放進專案用相對路徑載入，字型保留系統字備援即可。

- [嚴重度：中] 每次重來都會洩漏 GPU 幾何與材質 ｜ prototypes/vengeance/index.html:282–284、364–373、654–656、809–810、826 ｜ `figure()` 每個部件都 new 一個 Geometry，箭、矛、地上箭的 ring 也各自 new Geometry 或 Material。`clearFigures`、`scene.remove` 只把物件從場景拿掉，沒有 `dispose()`。試玩會一直按 R 重來，WebGL 記憶體會持續累積，長時間展示可能掉幀甚至 context lost。 ｜ 移除時沒有釋放 three.js 資源，幾何也沒有共用。 ｜ 共用幾何快取（像 `matCache` 那樣），並在 `clearFigures` 和移除 transient 時呼叫 `geometry.dispose()`、`material.dispose()`。

- [嚴重度：中] 快問尚未填寫就按 R 重來，該局問卷會靜默消失 ｜ prototypes/vengeance/index.html:636、642、940、575 ｜ 勝負後問卷已經移進結果畫面，玩家只要在問卷以外按 R，`startGame` 就直接把問卷藏起來，這一局沒有任何 survey 紀錄（連 skipped 都沒有）。試玩數據會系統性缺問卷，而且偏向「愛重來」的玩家。 ｜ 重開流程沒有處理未完成的問卷狀態。 ｜ `startGame` 前若問卷還開著，就先呼叫 `telSurveyDone(true)` 記成略過（或在問卷顯示時暫時擋住 R）。

- [嚴重度：中] HUD 每幀重寫 DOM 和查詢節點 ｜ prototypes/vengeance/index.html:841–857、873–874、733–735、777–787 ｜ `$('warn').innerHTML = w` 每幀都重新解析（即使內容沒變），另外還有多次 `querySelectorAll`、名牌 `style.top` 的讀寫交錯（parseFloat 讀回再寫）。三個以上 HUD 每幀觸發 layout，低階筆電試玩時會掉幀。 ｜ 沒有做「值有變才寫」的快取，元素也沒有預先抓好。 ｜ 啟動時快取元素參考，只在數值或字串改變時才寫入 DOM。

- [嚴重度：中] 聲音層與規則層的 Risset／循環常數各寫一份 ｜ prototypes/vengeance/audio.js:44–46、225–227 vs prototypes/vengeance/vengeance.js:93–98、240–254 ｜ `LAYERS`、`M`、`BELL_SIGMA`、`MIN_GAIN` 兩邊各自寫死，`createAudio` 只接收 cycle、gap、bass。之後只要調了規則端，畫面判定、錄音分析（`beatsBetween`）和實際聽到的拍子就會悄悄錯開。 ｜ 兩個模組刻意解耦，但沒有單一來源。 ｜ 由 `startGame` 把 `game.T` 的這些值傳進 `createAudio` 和 `setClock`。

- [嚴重度：低] `telEnd('restart')` 讀到的是新局的 stats ｜ prototypes/vengeance/index.html:557–559 ｜ `game` 先被換成新局才呼叫 `telEnd`，記錄的 stats 會是全 0。目前流程中這行幾乎觸發不到（勝負時已經 end 過），但 debug 的 `start()` 或日後加入「中途重來」時，資料就會錯。 ｜ 結束舊局與建立新局的順序顛倒。 ｜ 把 `telEnd('restart')` 移到 `createGame` 之前。

- [嚴重度：低] `setClock` 每次重開都留下孤兒 dry／send 節點 ｜ prototypes/vengeance/audio.js:105–110 ｜ 只有 `rhythmOut` 被 disconnect，舊的 dry、send GainNode 仍然接在 gate／verb 上。每重來一局就多兩個節點，不會出聲，但會累積。 ｜ 只切斷了上游，沒有清掉整條子鏈。 ｜ 保存 dry、send 的參考，換新時一併 disconnect。

- [嚴重度：低] 每幀有多餘的配置 ｜ prototypes/vengeance/index.html:739、805、816、831 ｜ 每幀都 new 一個沒用到的 `P0`、每個飛行物每幀 new `Vector3(0,1,0)`、每幀 new 一個 Set，地上箭還用 `find` 做 O(n²) 查找，造成 GC 壓力。 ｜ 迴圈內臨時物件沒有重用。 ｜ 改用常數或暫存向量重用，並刪掉 `P0`。

- [嚴重度：低] layer-ride 程式玩家的換層窗狀態只用 ride id 當鍵 ｜ prototypes/layer-ride/rules.js:677–699 ｜ 同一條 ride 若會開第二次換層窗，`state['win_'+id].done` 已經是 true，bot 就不會再換。另外 noisy bot 的 `targetTime` 可能早於目前的 t，會回傳過去的 `switchAt`。這是否造成誤判要看 step 怎麼處理。待跨段驗證。 ｜ bot 狀態鍵的粒度不足。 ｜ 鍵改成包含 `window.from`／開窗時間，並將 `switchAt` 夾在不早於目前 t。

## 本段期末前最該處理的 3 件事
1. 修正 vengeance 放箭命中改用 `at` 判定位置，避免「空檔裡射了卻沒中」這種最傷手感的錯誤。
2. 把 three.js 改成本地載入，確保試玩現場離線也能開。
3. 處理重來流程：釋放 three.js 資源，並在按 R 時把未填的問卷記成略過，避免長時間展示掉幀和試玩數據流失。