# 素材審查頁（怎麼加新素材）

一頁看完截圖、影片、試聽音檔，每組標日期、狀態、相關決定與 PR，可以在對照音檔裡勾一版、寫備註，再按「複製審查意見」貼回聊天。

- 發布頁：https://claude.ai/artifact/CQ6vYcrRyrMCmF4cRPQgHm（claude-artifacts slug `5c4e4842-a13f-41b2-bd97-bd61384f2080`，只有擁有者看得到）
- 瀏覽工具（12/10）：狀態、類型、主題篩選；「只看比較圖」看 `"compare":true` 的組（新的對照組記得加這個欄位）；排序可選要處理的在前、最新、最舊、依主題；搜尋標題與說明。主題篩選與排序會記在瀏覽器。
- 主題篩選：頁面上方的下拉選單（例如只看「路線比較」），主題就是每組的 `topic` 欄位，新主題會自動出現。
- 正本（發布用）：專案共用資料夾 `/mnt/project-files/gallery/`：`index.html`、`manifest.json`、`media/`（預覽檔）、`tools/preview.sh`
- repo 這裡的 `tools/gallery/` 只放頁面、清單、腳本的備份，不放影音（太大）。

## 狀態四種

| status | 頁面顯示 | 意思 |
|---|---|---|
| `pick` | 待選 | 決定卡還沒答，或卡還沒發 |
| `recheck` | 待複確認 | 趕時間答的，要再確認一次（見 `docs/decisions/README.md`） |
| `done` | 已定 | 決定好、做完了 |
| `ref` | 參考 | 不用決定，留著方便找 |

頁面依這個順序排，同一狀態內照 `manifest.json` 的順序。

## 加一組新素材（約 5 分鐘）

1. 原檔照慣例放 `/mnt/project-files/<主題>-<日期>/`。
2. 做預覽檔（圖片→webp 寬 ≤1600；影片→960 寬 mp4＋封面；音檔→mp3 128k）：
   ```
   bash /mnt/project-files/gallery/tools/preview.sh <原檔> <英文短名>
   ```
   影片封面預設取第 3 秒，`POSTER_AT=30` 改時間；畫質 `CRF=28` 較清楚、檔較大。檔名只用英數和連字號。
3. 在 `manifest.json` 加一組（放在同狀態的適當位置，最急的放前面）：
   ```json
   {"id":"短英文","title":"一句話講這組是什麼","topic":"聲音|畫面|玩法|影片|報告|文件",
    "date":"2026-12-10","status":"pick","choose":true,
    "ask":"要使用者做什麼（待選、待複確認才寫）","desc":"怎麼看、看什麼",
    "pr":"PR 52（草稿）","decision":"決定卡狀態","src":"專案檔案裡的資料夾",
    "items":[{"type":"audio","src":"media/xxx.mp3","label":"A 小","note":"量到的數字","cur":true},
             {"type":"img","src":"media/yyy.webp","label":"左舊、右新"},
             {"type":"video","src":"media/zzz.mp4","poster":"media/zzz-poster.webp","label":"整關 2 分"},
             {"type":"doc","label":"文件名稱","path":"資料夾/檔名.md"}]}
   ```
   `choose:true` 讓音檔可以勾一版；成對比較（開／關）再加 `"chooseBy":"pair"`，每筆寫 `"pair":"A"`。`cur:true` 標「現行」。
4. 決定答完：把那組的 `status` 改成 `done` 或 `recheck`，`decision` 寫選了什麼。被新版取代的舊素材直接從清單拿掉（預覽檔可以留著）。
5. 發布（只傳有變的檔，其他檔會保留）：先 `get_artifact` 拿現行版本，再
   `publish_files`：slug 同上、`base_version`＝現行版本、files＝`manifest.json` 加新的 `media/*`。改了頁面本身才傳 `index.html`。
6. 同步備份：把 `manifest.json`（和改過的 `index.html`）複製到 repo `tools/gallery/`，推自己的分支。

## 容量與載入

- 一次發布上限 64 MiB、單檔 32 MiB；目前整頁約 41 MB。影片 960 寬約每分鐘 5～6 MB，所以 1080p 原檔不放，只放預覽。
- 影音都設 `preload="none"`，按播放才下載；圖片 `loading="lazy"`。同時只會播一個。
- 勾選和備註存在看的人自己的瀏覽器（localStorage），換裝置就沒有，所以要按「複製審查意見」貼回聊天才算數。

## 選版面的依據

照審片平台 Frame.io 的做法：每個素材標審查狀態（待審、已核准等），對照版本並排比；照設計系統文件站的做法：同一題的變體放在同一張卡裡、標出現行版。只放要看或要決定的素材，舊版（例如 12/07 720p 示範影片）和雜亂總覽圖不列。

## 設計系統頁（12/10）
- 頁面：https://claude.ai/artifact/5Rc4WCJERHbRtgk5qhHHm3（只有擁有者看得到），可在每個顏色、字型、元件上留言討論。
- 內容依 12/10 遊戲實際值：陶瓶畫配色、三種字型、回紋帶、火把三態、提示、旁白、暗處描邊。
- 原始檔備份在 `tools/design-system/project/`；改值時改這裡再用 publish_files（patch）上傳，`design-system.json` 最後送。
- 11/15 的介面規格與 `prototypes/ui-tokens.css`（夜藍＋青銅）已被取代，只剩試驗場面板和按鍵樣式沿用。

## 放大與並排（12/15）
- 使用者 12/15 要求：要放大看、要做決定的素材都收進這一頁，不要散在各資料夾。
- 點圖開大圖。按「1:1」（或直接點圖）看原尺寸，可以拖曳捲動；按「並排」時左邊固定目前這張，右邊用 ‹ › 換，放大時兩邊同步捲動。
- 要看細節的圖放原解析度（例如 1920 寬的對照截圖），不要再用 preview.sh 縮到 1600；正式影片放 1080p 原檔。
- 12/15 加入：深色介面六頁原型對照、大廳首尾版運鏡＋大廳預覽、開場六定格 1080p（版本 1797342023-b9d3，共 31 組）。
