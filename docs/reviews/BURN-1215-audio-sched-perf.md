# BURN-1215 audio-sched-perf：聲音排程熱路徑（DRIVE 開著時 audio.update 最差值）量測

只讀＋量測，沒有改 `audio.js`。基底：`origin/api/troy-1208`（ea5fb1e）的 `prototypes/troy-prologue/audio.js`。

## 重現

```
node docs/reviews/BURN-1215-audio-sched-perf-measure.mjs --ticks 2 --dur 60            # 原版 audio.js，量時間
node docs/reviews/BURN-1215-audio-sched-perf-measure.mjs --ticks 2 --dur 60 --profile --slow 1.5   # 插樁副本，拆項（數字偏高，只看比例）
node docs/reviews/BURN-1215-audio-sched-perf-measure.mjs --ticks 0|1|2   # 0＝只有每幀 update；1＝再加主執行緒 25 毫秒計時器；2＝Worker＋主執行緒各一個（有 Worker 的瀏覽器實況）
```

腳本沿用 `audio-sched-check.mjs` 的假 AudioContext，真規則（`risset.js`）、有衛兵、第 2 區起一路往東走 60 秒，規則自己算的 DRIVE（平均 0.89，多半是 1.0）；每 1/60 秒一次 `audio.update`，每 25 毫秒補 `ticks` 次計時器 tick，用 `performance.now()` 計時。Node 沒有 `Worker`，所以「Worker＋主執行緒」是用同一個 tick 函式呼叫兩次來模擬。插樁副本寫在系統暫存區，repo 的 `audio.js` 沒動。

## 現況最差值（原版，ticks=2，60 秒）

安靜時段連跑 3 次（一幀預算 16.7 毫秒）：

| 項目 | 平均 | p99 | p99.9 | 最差 |
|---|---|---|---|---|
| audio.update | 0.15～0.20 | 1.3～1.9 | 2.9～4.2 | 3.2～5.8 毫秒 |
| tick（scheduleTo） | 0.01～0.02 | 0.11～0.17 | 0.22～0.44 | 0.8～2.4 毫秒 |
| 每幀合計（update＋該幀 tick） | 0.17～0.23 | 1.4～2.1 | 3.1～4.4 | 3.4～6.0 毫秒 |

- 主執行緒花在排程的總時間：約 10～14 毫秒／秒（update 約 9～12＋tick 約 1.2～1.8）。
- 同一台機器在別的代理同時跑時重量，最差值跳到 17～153 毫秒、p99.9 到 36 毫秒；p99 還在 4～5 毫秒。**最差值受機器負載影響很大，本報告以 p99、p99.9 為準**，最差只當參考。
- 結論：假 AudioContext 下，現況最差 3～6 毫秒，比 11/15 作者量到的 11.6 毫秒低；作者量的是 12 月前的 `audio.js`（DRIVE_MIN_GAIN 0.01→0.03 之後），而且慢的那幾次「集中在一圈長度正在變時的重排」，本情境 60 秒不一定走到。要注意：**假節點建立幾乎不花時間，真瀏覽器每排一拍要建振盪器／增益節點，實際會比這裡高**（`addEvent`、`scheduleLinear` 的真實成本被低估）。真瀏覽器的 11.4～19.4 毫秒最差值（audio.md 紀錄）這裡無法重現，本機沒有開頁量。

## 三個根因各佔多少

插樁（含巢狀的 inclusive 時間；scheduleTo 共 8402 次呼叫、流程約 336～398 毫秒）。三次安靜時段的比例相近：

| 審查說的根因 | 量到什麼 | 佔 scheduleTo |
|---|---|---|
| 1. Worker 與主執行緒計時器同時各 25 毫秒 tick，每秒約 80 次 scheduleTo | 確實每秒 80 次 tick＋60 次 update＝140 次 scheduleTo。但 tick 多半被去重表擋掉，單次平均 0.01～0.02 毫秒；ticks=1 時 tick 合計約 1.1～1.7 毫秒／秒、ticks=2 約 1.2～2.1，多出的部分在雜訊內。tick 最差 0.8～2.4 毫秒，不是尖峰來源 | tick 合計約 1.2～1.8 毫秒／秒，約整體排程時間的 **12～13%**（多出的那一半約 6%） |
| 2. 低於門檻的拍每次 tick 都重算 `tAt`、`dnGain`、`driveG`（字串鍵） | 一次 60 秒裡 `dnGain` 呼叫 243,988 次，**只有 763 次真的排出去（0.3%）**；被丟掉的 243,225 次裡 241,437 次來自 DRIVE 多疊的三條（j ≥ nL+2，門檻 `DRIVE_MIN_GAIN`）。`scheduleBeatsNew` 本身佔 54～60%，其中 dnGain 一項 33～39%；p99 慢幀裡 dnGain 佔 29～50%、`scheduleBeatsNew` 佔 80～86% | **約 33～39%**（丟掉的拍）；加上迴圈本身（鍵字串、`tAt`、`inWins`、`evs` 查表）共約 54～60% |
| 3a. 每次 tick 的 `beatsBetween` 找假驟降尾音 | `scheduleFakeTails` 呼叫 1,905 次、合計 0.1～2.4 毫秒；本情境規則幾乎不給尾音拍，查一次就回來 | **≤ 0.2%** |
| 3b. 8 個 `Gate.plan` 各自 filter／map | 67,216 次、5～6 毫秒（安靜）或 40～140 毫秒（機器忙時）；另外 `windowsBetween` 19,206 次、3～4 毫秒 | **1.5～4.9%**（Gate）＋ **0.9～4.5%**（windows） |

其他大項（審查沒列）：`addEvent` 3,831 次佔 **18～23%**（真正排出去的拍，假節點下很便宜，真瀏覽器會更貴）；`scheduleLinear`（失控層與低音）3,602 次佔 **14～20%**，但集中在「失控層」打開的段落，慢幀裡幾乎不出現（0～2%，另一次樣本 27%）。

**判讀**：本情境下最大的單一浪費是「根因 2」——DRIVE 疊的三條快層，每次 scheduleTo 都要走完它們的全部拍位、為每一拍算完音量才發現低於門檻；也就是審查建議「記下每條鼓已掃到的相位、只掃新增那一小段」對症。根因 1 的雙計時器只是多約 6% 的時間，單獨處理省不了尖峰；根因 3 在本情境佔比小（但本情境沒有假驟降尾音的窗，若關卡有大量尾音拍，3a 會大一些，這裡沒量）。

## 限制與沒做的事

- 沒有在真瀏覽器量（只有假 AudioContext）；真節點成本、真 Worker 排程、GC 都沒有。要真數字得開頁插樁，屬另一項（`audio-game-load.mjs` 在此 repo 不存在）。
- 本情境固定一條路徑（第 2 區起往東走）；「一圈長度正在變時的重排」尖峰沒有專門構造，所以抓不到 11.6 毫秒那一類的最差值。
- 插樁用 `performance.now()` 包函式，會讓數字偏高（每次呼叫約 50～100 奈秒）；`dnGain` 這類被呼叫 24 萬次的函式失真最大，**比例只能當趨勢**。
- 若要真的改（記相位、停掉重複計時器），都會動 `audio.js` 的排程，聽感要實聽，屬 C，需要作者決定。
