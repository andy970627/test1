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
| `belly_ready` | `bellyReady` | 腹中刻痕亮滿（12/25：`BELLY_HAND_WAIT` 開著、玩家自己在暗門旁按鍵時帶 `hand: true`，門等下一次最響一擊才開） |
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
| `latch_hit` | `latchHit` | 城門三擊落閂（`GATE_MODE: 'hits'`）每一擊：木頭重擊＋主題一句（8 步照 3、3、2 分句，最後一擊收尾和弦疊在句首、和 `gate_open` 同一刻）。帶 `index`、`of`；擊數不是 3 時平均分。音量 `LATCH_HIT_GAIN`（12/08 待試聽） |
| `pant_start` | `pantStart` | 跑完開始喘 |
| `pant_end` | `pantEnd` | 喘完 |
| `pre_blind` | `preBlind` | 最響一擊之前的預告 |
| `run_start` | `runStart` | 開始跑 |
| `run_step` | `runStep` | 跑的一步 |
| `run_stop` | `runStop` | 停止跑 |
| `search_start` | `searchStart` | 追兵進影子開始搜 |
| `search_done` | `searchDone` | 搜完沒找到 |
| `step_masked` | `stepMasked` | 踩在鼓點上的一步（被蓋住） |
|（12/21）`step_masked`／`step_loud` 多帶 `foot`、`len` | 左右腳（`?ctl=feet`） | 這一步是哪隻腳（'L'／'R'）與步長公尺；只在 FEET_MODE 開時有 |
| `step_loud` | `stepLoud` | 離拍的一步（被聽到） |
| `takedown` | `takedown` | 暗殺成功 |
| `takedown_fail` | `takedownFail` | 暗殺失敗 |
| `trapdoor` | `trapdoor` | 暗門 |
| `trapdoor_open` | `trapdoorOpen` | 同伴拉開暗門木栓（12/20：Esc 略過改 Enter 直接開門時帶 `skip: true`） |
| `horse_return` | `trapdoor` | 12/20 教學 A：下馬後在木馬底下按 E 爬回腹中重走教學 |

## 刻意沒有聲音的事件（只給試驗場畫面用）

| 規則名稱 | 用在哪 | 為什麼沒有聲音 |
|---|---|---|
| `hop`、`run_tap`、`run_miss` | 節拍鍵試驗場 `?lab=beatkey` | 只給畫面計數與光環；聲音由腳步、跑步事件本身負責 |
| `manual_on`、`manual_off` | 走法試驗場 `?lab=walk&step=manual` | 只記進出圈次數 |
| `noise` | 弓弦引開 `?lab=check` | 弓弦聲由畫面直接叫 `audio.raw.bowPluck()`；衛兵反應另有 `check_start`／`check_retarget` |
| `zone_walk` | 12/15 地形甲（`TERRAIN_MODE: 'open'`）：走回已到過的區、或被追時跨進新區，只換區號。帶 `from`（存檔點那一區）、`zone` | 不是新進區，不響 `checkpoint` |
| `reflex_open`、`reflex_ok`、`reflex_miss` | 12/15 追殺脫身補救拍（`HUNT_MODE: 'mgs'`）：第一次被發現時開（帶 `at` 那一下低鼓、`win`、`id`、`x, z`）；踩準（帶 `err`）／沒踩準或沒按。沒踩準時接著照舊丟 `hunt` | **暫時**：等聲音串做「被發現瞬間的提示音」與「那一下低鼓特別清楚」（使用者要先試聽）；畫面先用 `feat-alertdir.js` 的收縮圈 |
| `hunt_search`、`hunt_resume` | 12/15 警報倒數：追兵跟丟、轉搜索（帶 `cycles`）；搜索中又被發現、倒數從頭（帶 `id, x, z`） | **暫時**：換層的聲音（搜索層）屬於「換層時機」，使用者要先試聽才做 |
| `dash_miss` | 正式關卡：最響一擊外點一下 Shift（衝刺沒成立）。帶 `x, z, hunt`。搭配動作版在放開 Shift 時才丟（按滿 `RUN_HOLD` 0.2 秒就算要跑、不丟）；報告版按下當下丟。不影響衛兵 | **暫時**：12/08 新增，等聲音串接一聲短悶腳步（比 `step_loud` 小、不驚動衛兵）、畫面串接上飾帶輕暗一下（不閃，每秒 3 次上限）。聲音接好後從測試的 `SILENT` 拿掉，搬到上面有聲音的表 |

### 城門 hits 模式的狀態（給畫面、聲音讀）

- `game.gate`：`{progress, need, pushing, open, hits, lastHitAt, mode: 'hits'}`。`progress`＝`hits`、`need`＝`GATE_HITS`，所以照舊用 `progress ÷ need` 畫進度的地方不必改。`pushing` 只在推成功那一幀是 `true`（hold 模式是按住時每幀 `true`）。
- `hintSignals(game).latch`：`{near, low, d, hits, need}`；hits 模式的 `low`＝現在在掩護窗裡而且沒被追（推得動、不會響）。
- hold 模式（預設）不變：沒有 `hits`、`mode` 欄位，`latch_step` 照舊。

### 試驗場資料（12/14 節拍試驗場、走法對照；給畫面讀，不是事件）

- `?lab=beat`：`game.beatInfo` 每幀更新：`cycle`（ `'fixed'`／`'dynamic'`）、`dist`（假衛兵距離，公尺）、`tier`／`why`（新節奏現在哪一階與原因）、`highZone`（DRIVE ≥ 0.7 或一圈 < 5 秒）、`T`／`targetT`（一圈實際／目標秒數）、`p`、`cover`（在掩護窗裡）、`hitIn`（下一次最響一擊幾秒後，掩護窗裡＝0）、`beatIn`／`beatPeriod`（下一個低鼓拍）、`driveV`（＝`game.drive`）、`taps`（最近 12 下：`{at, beatMs, beatOk, hitMs, cover}`，毫秒正＝早按）、`stats {n, ok, meanAbsMs}`。
  切換：`game.labBeat({cycle, dist, clearTaps})` 只給要改的欄位；段用 `labDriveSeg(n)`（和 `?lab=drive` 同一組函式）。空白鍵照常送 `beatTap`／`beatTapAt`。
- `?lab=illu`（12/28 無限錯覺試驗場）：`game.illuInfo` 每幀更新：`steady`（腳步只認穩鼓）、`push`（`'dist'`／`'stir'`）、`div`／`period`（穩鼓間隔）、`guard`、`stir`／`why`（動靜 0～1 與最近一次原因）、`T`、`drive`、`dist`、`n`／`ok`／`recent`（切組合後的踩準統計）。切換：`game.labIllu({steady, push, div, guard})`。拍點：`maskBeats(a, b, game)` 是現在踩得到的拍，`steadyBeats` 是穩鼓；聲音與畫面都從這裡拿。
- 小節制（1/1，`T.BAR_MODE`，規則預設關；試玩分支的整關與 `?lab=illu` 由頁面打開，`illu=6`｜`7`）：`game.barInfo` 是規則時間的現況；**畫面請用玩家聽到的時間自己問 `RissetRules.barInfo(host.heard().t, game)`**。欄位：`beat` 現在第幾拍（1 起算）、`len` 這一圈幾拍（16／8／4）、`hit` 最響一擊在第幾拍（固定 1）、`left` 再幾拍到下一次最響一擊、`frac` 這一拍走了多少（0～1）、`start`／`next` 這一圈與下一次最響一擊的音訊秒、`period` 一拍幾秒。沒開時是 `null`。一圈長度只在第 1 拍改變；下一圈幾拍的預估在 `game.illuInfo.nextLen`（到那一下之前都可能變）。切換：任何關卡用 `game.setRhythm({steady, push, bar, ret})`（不重來）；試驗場另有 `game.labIllu({bar, ret, hold, alert})`。`ret`＝`T.BAR_RETURN`，旁邊的鼓每圈開頭回到穩鼓速度。
- `?lab=walk`：`game.walkMode`（`'glide'`／`'hop'`／`'stride'`／`'manual'`）、`game.labWalkMode(m)` 切走法並從起點重來。
- 整關（12/14 新節奏，`PACE_MODE 'tier'`）：`game.pace = {tier: 'low'|'mid'|'high'|'top'|'hold', why, cycleGoal, drive, high}` 每幀更新，除錯文字可直接顯示。
