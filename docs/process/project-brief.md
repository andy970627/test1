# 木馬之夜：給背景代理的一頁簡介

最後更新：2026-12-07（進度分支 `claude/gracious-bardeen-vwo4rr` 926b147）。這份當背景代理的共用脈絡；細節以連結的文件為準。

## 是什麼
高中專題的網頁遊戲，取材《奧德賽》木馬屠城。玩家扮奧德修斯，從木馬腹中下來，**靠聽鼓聲節奏**穿過特洛伊城的街道，避開衛兵，最後推開城門門閂。核心是「節奏忽快忽慢（循環相位 p 從 0 漲到 1 再跳回）、在節奏的盲區（衛兵感知縮到 0 的瞬間）移動」。不用 Unity，純網頁（three.js＋Web Audio）。

## 時程
12/10、12/17 進度報告，12/24 發表（陌生觀眾試玩），1/8 上傳。

## 檔案地圖（只列背景代理會碰到的）
| 檔 | 內容 | 誰負責 |
|---|---|---|
| `prototypes/troy-prologue/risset.js` | 規則：純邏輯，數字進數字出，不碰 DOM／音訊。衛兵、盲區、出口、門閂、重來 | 規則角色 |
| `prototypes/troy-prologue/calibration.js` | 耳機延遲校準（純邏輯） | 規則角色 |
| `prototypes/troy-prologue/*.test.js` | Node 內建測試（`node:test`） | 同上 |
| `prototypes/troy-prologue/level-troy*.js` | 關卡資料（預設、demo、final 三張） | 改了＝改玩法，背景不碰 |
| `prototypes/troy-prologue/audio.js`、`index.html` | 聲音層、畫面層 | 聲音、畫面角色；背景不碰 |
| `tools/telemetry/troy-bots.js`、`final-map-sim.mjs` | 程式玩家與整關模擬（量通過率） | 量測角色 |

## 跑測試
`node --test prototypes/*/*.test.js prototypes/odyssey-series/*.test.js tools/telemetry/*.test.js`，12/07 共 458 項全過，約 55 秒。改規則後可加跑 `node tools/telemetry/final-map-sim.mjs --n 200` 看通過率有沒有變。

## 寫程式的慣例
- 註解、提交訊息、報告一律繁體中文；識別名稱保留英文。
- 規則檔要能一對一翻成 C#：不要用瀏覽器 API，常數集中在 `K`。
- 修 bug：先寫會失敗的測試，再修到全過；測試名稱寫清楚修的是什麼。
- 開關關著時行為要逐位元不變（很多功能靠 `K.*_MODE` 開關疊上去）。
- 內容限制：場景、道具、文字出自《奧德賽》，不放現代元素。

## 背景代理的界線
- 只在 `thread/burn-<事項>-<MMDD>` 分支改，不推 main、不推進度分支、不合併。
- 只改佇列項目列出的檔。玩法數值、關卡資料、聲音、畫面、設計取捨一律不動，遇到就停下寫進報告。
- 報告用繁體中文，寫：改了什麼、測試前後數字、沒把握的地方。

## 延伸閱讀
規則角色筆記 `docs/process/agent-notes/rules.md`；跨角色做法 `docs/process/shared-howto.md`；分工 `docs/process/ai-collaboration.md` 第 17 節。

## 已知陷阱
- **字體涵蓋測試**（`tools/telemetry/troy-offline.test.js`）會掃 `risset.js` 等檔的中文字，註解和錯誤訊息裡出現字體子集沒有的字就會紅。新寫中文盡量用常用字；真要用新字得重跑 make-fonts.py（畫面角色）。12/07 背景代理寫了「贏」字就紅過一次。
- `index.html` 11/28 起預設開 `HORSE_MODE`（約 3172 行），不能只看 `risset.js` 的 `K` 預設值判斷開關。
