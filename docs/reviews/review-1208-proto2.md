# 審查：api/proto-1208 追修（只讀，審查員）

範圍：dd31451（#23）、c0e7ef1（#17）、報告 5526329。worktree `~/Projects/api-wt/proto-1208`，未改檔、未 commit（修前測試與情境腳本都在 scratchpad 複本跑）。

## 測試
`node --test prototypes/*/*.test.js prototypes/odyssey-series/*.test.js tools/telemetry/*.test.js`（同 CI glob）：512 項，511 過、1 失敗＝`tools/telemetry/troy-offline.test.js` 字體涵蓋缺「詞」，已知原因（a4a8a66 不在本分支）。其他全過。

## #23（dd31451）— 通過，無資料遺失問題；2 項小取捨
修前失敗：把 telemetry.js 換回 dd31451~1、測試保留（複本），round2.test.js 24 項中 2 項失敗，都是斷言失敗不是載入錯誤：「寫失敗時不刪 live」、「只有 tick、沒有新事件時 save() 不寫」。對應兩個新測試，修前確實失敗。

我手寫情境腳本（假 storage，可限額）跑過的順序：
- 兩分頁：A 的 X 有 live、B 開局 Y（併進 X 的 live 並刪 live）、A 再有事件、A endRun X、B endRun Y → 存檔 X（4 事件，win）、Y 都在，live 清空，沒丟、沒重複。
- 分頁被關（X 有 live、整串只有開局版本）、另一頁開新局 Z 並結束：X 以 live 的進度（3 事件）收進整串，live 刪掉，不重複。
- endRun 時整串完全寫不進去：X 的 live 被放回（還在）；`loadRuns` 以 live 為準，讀到的是結束前最後一次定期存檔（沒有 result），但記憶體裡 lastRun 有結果；空間恢復後 `save()`（run 為 null 時走 `persist(lastRun)`）重寫成功，X 變 win、live 刪掉。可救回。
- 空間滿但丟最舊局可成功：先試整串（once）失敗 → 暫時移走 live → 丟最舊的重寫，成功後 live 已併進清單；丟局計數只在成功時才加。
- 全失敗時 live 放回：整串 STORE_KEY 沒被動過（setItem 丟例外時瀏覽器不改值），所以放回的空間必定還在，實務上不會再失敗。放回的 `setItem` 若真失敗被靜默吞掉（無警告），只剩記憶體裡的進度；機率極低，可接受，建議之後補一行 console.warn。嚴重度：風格。

「以 live 為準」會不會蓋掉整串裡較新的已結束版本：不會。同一個 runId 的整串版本要比 live 新，只有在「endRun/persist 成功寫入整串後 live 沒刪掉」才可能，而 persist 成功後一定 removeItem(LIVE_KEY)；唯一例外是 removeItem 自己丟例外（極罕見），此時 loadRuns 會讓舊 live 蓋掉已結束版本（有 result 變成沒 result）。同一局的 persist（r.runId === live.runId）也不合併 live，直接以記憶體版為準，不會倒退。嚴重度：小（只在 removeItem 失敗時）。可選強化：loadRuns 遇到整串版本已有 result 而 live 沒有時，不採用 live。

tick 不設 dirty：
- endRun 不看 dirty，無條件 `persist(run)`，時間統計（total/active/byState/dtHist）正常結束一定寫到。確認。
- 代價是分頁被關／當機時，最後一次有事件的存檔之後的時間、幀率統計會丟（情境腳本：只有 600 幀 tick 後讀回 time.total = 0，因為開局存檔時還沒累積）。這是作者寫明的取捨；整串路徑（start、survey、endRun）不受影響。嚴重度：小（試玩數據的「時長」在當機局偏短，分析時要知道）。建議在匯出或報告文件註明「沒正常結束的局，時長只到最後一個事件」。

## #17（c0e7ef1）— 通過，補充 2 點
- 重跑：`node prototypes/layer-ride/measure-limiter.mjs`（無頭 Chrome、`--mute-audio`、獨立臨時 profile，跑完 kill 並刪 profile，我確認沒有殘留程序）→ HeadlessChrome 158，振幅 0.01～0.5 全部 +2.718 dB，1.0 為 −1.692 dB（已壓縮）。與 audio.js 的 2.718 一致，可重現。
- 測試獨立性：新測試用寫死的 MEASURED_MAKEUP_DB=2.718，不再引用公式；另外斷言壓縮器五個參數等於寫死的 MEASURED_PARAMS，參數改了測試會逼人重量。這點做到位。注意它和實作都寫死同一個數字，所以「數字對不對」靠 measure-limiter.mjs 驗，不靠單元測試；報告已說明。
- 修前失敗：舊實作（3.42 dB）下 netDb ≈ −0.70，超出 0.1 容許，新測試會失敗；我沒另跑修前複本（audio.js 的 diff 很小，推算即可），標為「推算，非實跑」。
- 補充 1：量測只涵蓋振幅 ≤0.5 的正弦（峰值 ≤ −6 dBFS）。實際 master 0.85 加疊音，常態峰值可能落在膝部（−8～−4 dBFS），膝內補償不是常數；「平常音量不變」只對小訊號成立。屬已知範圍，非缺陷。
- 補充 2：2.718 dB 是 Chrome 的值；Safari／Firefox 的壓縮器實作不同，可能有出入。沒實聽的聲明作者已寫。
