# 規則事件約定（規則 → 畫面 → 聲音）

規則 `prototypes/troy-prologue/risset.js` 每幀把「發生了什麼」寫進 `game.out`；畫面 `index.html` 的 `drain()` 收下，
`sfx` 種類一律原樣交給聲音 `audio.cue(名稱, 事件)`，另外挑幾種加畫面效果。聲音把名稱去掉底線、轉小寫後查 `CUE_ALIAS`，再找 `CUES` 裡的同名聲音。

這份清單由自動測試 `prototypes/troy-prologue/events.test.js` 把關（2026-12-08 起）：

1. 規則丟的每個 `sfx` 名稱，聲音都要接得到（`CUE_ALIAS` → `CUES`），不然就要列在下面「刻意沒有聲音」並寫理由。
2. 規則丟的每個名稱都要出現在本檔的表裡。
3. 畫面 `index.html` 裡寫 `e.a === '名稱'` 比對的名稱，規則都要真的會丟（防打錯字）；已知的舊名稱列在測試的 `STALE_IN_PAGE`。

新增或改名事件時：規則改 `emit`，聲音補 `CUES`／`CUE_ALIAS`，再更新本表；測試紅了會說缺哪一個。

## 有聲音的事件

| 規則名稱 | 聲音 | 什麼時候 |
|---|---|---|
| `alert` | `alert` | 衛兵起疑 |
| `alerted` | `alerted` | 進高度警覺 |
| `alert_over` | `alertOver` | 警覺解除 |
| `belly_hush` | `bellyHush` | 腹中起步踩歪，同伴按住你 |
| `belly_ready` | `bellyReady` | 腹中刻痕亮滿 |
| `breath_in` | `breathIn` | 開始屏息 |
| `breath_out` | `breathOut` | 屏息結束 |
| `calm_ok` | `calmOk` | 安撫踩準 |
| `calm_bad` | `calmBad` | 安撫踩歪 |
| `calm_done` | `calmDone` | 安撫成功 |
| `caught` | `caught` | 被抓 |
| `check_start` | `checkStart` | 衛兵過來查看 |
| `check_arrive` | `checkArrive` | 查看的衛兵走到了 |
| `check_retarget` | `checkRetarget` | 查看中改朝新的位置 |
| `check_over` | `checkOver` | 查看結束 |
| `checkpoint` | `checkpoint` | 進新的一段 |
| `crouch_on` | `crouchOn` | 蹲下 |
| `crouch_off` | `crouchOff` | 站起 |
| `dash` | `dash` | 衝刺 |
| `escape` | `escape` | 甩掉追兵 |
| `gasp` | `gasp` | 屏息到上限，大口喘 |
| `gate_open` | `win` | 城門打開 |
| `horse_signal` | `horseSignal` | 終章：同伴從木馬落地 |
| `hunt` | `bell` | 開始被追殺 |
| `hunt_call` | `huntCall` | 發現你的衛兵喊一聲 |
| `hunt_heard` | `huntHeard` | 追兵聽到你 |
| `hunt_step` | `huntStep` | 合拍甩追兵的一步 |
| `hunt_slip` | `huntSlip` | 合拍甩掉追兵 |
| `latch` | `latch` | 推門閂 |
| `latch_step` | `latchStep` | 門閂推進一格 |
| `pant_start` | `pantStart` | 跑完開始喘 |
| `pant_end` | `pantEnd` | 喘完 |
| `pre_blind` | `preBlind` | 最響一擊之前的預告 |
| `run_start` | `runStart` | 開始跑 |
| `run_step` | `runStep` | 跑的一步 |
| `run_stop` | `runStop` | 停止跑 |
| `search_start` | `searchStart` | 追兵進影子開始搜 |
| `search_done` | `searchDone` | 搜完沒找到 |
| `step_masked` | `stepMasked` | 踩在鼓點上的一步（被蓋住） |
| `step_loud` | `stepLoud` | 離拍的一步（被聽到） |
| `takedown` | `takedown` | 暗殺成功 |
| `takedown_fail` | `takedownFail` | 暗殺失敗 |
| `trapdoor` | `trapdoor` | 暗門 |
| `trapdoor_open` | `trapdoorOpen` | 同伴拉開暗門木栓 |

## 刻意沒有聲音的事件（只給試驗場畫面用）

| 規則名稱 | 用在哪 | 為什麼沒有聲音 |
|---|---|---|
| `hop`、`run_tap`、`run_miss` | 節拍鍵試驗場 `?lab=beatkey` | 只給畫面計數與光環；聲音由腳步、跑步事件本身負責 |
| `manual_on`、`manual_off` | 走法試驗場 `?lab=walk&step=manual` | 只記進出圈次數 |
| `noise` | 弓弦引開 `?lab=check` | 弓弦聲由畫面直接叫 `audio.raw.bowPluck()`；衛兵反應另有 `check_start`／`check_retarget` |
| `dash_miss` | 正式關卡：最響一擊外點一下 Shift（衝刺沒成立）。帶 `x, z, hunt`。搭配動作版在放開 Shift 時才丟（按滿 `RUN_HOLD` 0.2 秒就算要跑、不丟）；報告版按下當下丟。不影響衛兵 | **暫時**：12/08 新增，等聲音串接一聲短悶腳步（比 `step_loud` 小、不驚動衛兵）、畫面串接上飾帶輕暗一下（不閃，每秒 3 次上限）。聲音接好後從測試的 `SILENT` 拿掉，搬到上面有聲音的表 |
| `latch_hit` | 城門三擊落閂（`GATE_MODE: 'hits'`，預設關）：最響一擊的掩護窗裡按一下 E、門閂滑開一段。帶 `index`（0 起，第幾次）、`of`（共幾次，`GATE_HITS`＝3）、`x, z`（門閂位置）。最後一次的同一幀接著丟 `gate_open`。窗外按照舊丟 `latch`（大聲，衛兵聽得到）；被追殺時按只丟 `msg`「還在被追，推不動門閂。先甩掉追兵。」，不出聲 | **暫時**：12/08 新增，等聲音串把 8 個主題音分 3 句（建議 index 0＝第 1～3 音、1＝第 4～6 音、2＝第 7～8 音，再接城門打開），畫面串接門閂三段位置。聲音接好後從測試的 `SILENT` 拿掉，搬到上面有聲音的表 |

### 城門 hits 模式的狀態（給畫面、聲音讀）

- `game.gate`：`{progress, need, pushing, open, hits, lastHitAt, mode: 'hits'}`。`progress`＝`hits`、`need`＝`GATE_HITS`，所以照舊用 `progress ÷ need` 畫進度的地方不必改。`pushing` 只在推成功那一幀是 `true`（hold 模式是按住時每幀 `true`）。
- `hintSignals(game).latch`：`{near, low, d, hits, need}`；hits 模式的 `low`＝現在在掩護窗裡而且沒被追（推得動、不會響）。
- hold 模式（預設）不變：沒有 `hits`、`mode` 欄位，`latch_step` 照舊。
