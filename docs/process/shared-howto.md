# 跨角色共用做法（木馬之夜）

開工作串時一律附上這份。這裡只放「每個角色都會用到」的做法；角色專屬的細節仍在 `agent-notes/<角色>.md`。
最後查證：2026-12-07，進度分支 `claude/gracious-bardeen-vwo4rr` 的 14b6ef0（PR #11 合併後）。查不到的標「待確認」。

起因：12/07 錄示範影片錄了三次才對，因為「陶瓶畫美術版要在網址加 `art=3`」只寫在畫面角色筆記，別的角色沒讀到。

---

## 1. 先記住這三件事

1. **正式畫面＝`?map=final&art=3`**。12/22 起整關沒帶參數也直接是正式畫面（`index.html` 開頭的 `TROY_Q`），因為網址參數常被別的頁弄丟；試驗場（`lab=`）仍要自己帶。要看舊版對照：`?map=old`（舊地圖）、`?map=final&art=0`（舊美術）。
2. **自動開頁一律加 `mute=1&nolock=1`**（不出聲、不鎖滑鼠），無頭 Chromium 另加 `--mute-audio`。
3. **改了遊戲裡任何文字（含註解）就重跑字體**：`python -I prototypes/troy-prologue/vendor/make-fonts.py`，不然「字體涵蓋」測試會紅。

---

## 2. 怎麼開正式畫面版本（網址參數）

入口：`prototypes/troy-prologue/index.html`。參數全部由這個檔讀（`URLQ`，約 610 行起），以下逐項對過程式。

### 2.1 常用組合

| 用途 | 網址參數 |
|---|---|
| 正式畫面（給人看、截圖、錄影） | `?map=final&art=3` |
| 同上，給自動測試開 | `?map=final&art=3&mute=1&nolock=1` |
| 報告錄影（不帶本機存檔與除錯面板） | `?map=final&art=3&clean=1` |
| **12/24 發表入口**（使用者 12/08 選：視覺輔助全開） | `?map=final&art=3&clean=1&aid=on` |
| 直接從某一段開始 | 加 `&startZone=5`（1 到「段數減 1」） |
| 開場鏡頭動畫 | 加 `&intro=cam` |

示範影片要有聲，正式用的一律高畫質、固定時間步（見第 5 節開頭）：**錄影時網址不帶 `mute=1`**，改靠錄影工具給 Chromium 的 `--mute-audio` 靜音（CLAUDE.md「錄聲音」）。

### 2.2 畫面與美術

| 參數 | 作用 | 預設 |
|---|---|---|
| `map=final` | 期末七段版地圖（載 `level-troy-final.js`）；也會預設開序與終的字卡 | 12/22 起整關不帶＝`final`；`map=old`＝舊的短地圖 |
| `map=demo` | 12/24 短展示關卡（載 `level-troy-demo.js`）；自動等同 `clean=1`，不走腹中 | — |
| `art=3` | 陶瓶畫美術（A3）。**要搭配 `map=final`**，別的地圖會跳一行訊息、不套用 | 12/22 起 `map=final` 不帶＝`3`；`art=0`＝舊美術 |
| `art=2` | 舊的「美術效果」組合；`fx=mat,fire,fog,shadow,key` 點名要開哪幾項 | — |
| `look=old` | 牆和地退回原本的小磚縫和黑方格（1/2）。不帶＝「素面加紋帶」：牆腳深色帶、頭頂回紋帶、大石板（使用者選甲，`feat-look.js`，試玩分支） | 新版 |
| `a3=…` | 陶瓶畫細項，逗號分隔：`nostone` 關牆面石縫、`nohull`／`noedge` 量效能時拿掉外殼／稜線、`nl<數字>` 燈數 | 全開 |
| `a3z6=a` | 第 6 段看甲版光帶（使用者 12/3 定預設乙） | 乙 |
| `a3res=…` | 陶瓶畫算圖解析度實驗值（細節待確認，見 index.html 約 1951 行） | — |
| `sig=old` | 回舊燈號（燈號重做 SIG：火把三態、披風掀角、上下飾帶） | `art=3` 時自動開新燈號 |
| `sig=new` | 在非陶瓶畫美術也開新燈號 | — |
| `chasefov=88` | 被追時視野從 72 度平滑拉寬到這個數字（約 0.7 秒），甩掉後約 1.4 秒收回（使用者 12/22 選鏡頭 A1，試玩用；可試 85～90，上限 100）。減少動態開著不拉寬 | 關（`0` 或不帶） |
| `contact=off` | 關掉貼身例外，回到衛兵可以穿過去的舊版。整關預設是 `mix`（使用者 12/22 選丙）：碰到衛兵 0.75 公尺內正面被抓、背後被追，走到他正面 2 公尺內直接被追，大衝撞到人就停。`fail` 一律被抓、`hunt` 一律被追；`contactr=`、`facer=` 調兩個圈的公尺數。 | 開（`mix`） |
| `sync=old`／`sync=show` | 節奏對準（1/1）。預設：畫面上的拍點提示（圈、回紋帶、火把、推門字）照「玩家聽到的時間」走。`old` 退回照排定時間走（圈會比聽到的鼓早一段輸出延遲）；`show` 在右下角寫聲音延遲、校準值、上次踩歪早或晚幾毫秒，試玩用 |
| `tips=all` | 叫回各遊戲共通操作的提示（滑鼠轉頭、往左右移動）。預設不主動提示（使用者 1/1），暫停頁與大廳的按鍵表照列；鍵盤版左下角留一行「A S 側移」（不是常見的 A、D，使用者 1/1 選） |
| `callag=250` | 校準時假裝聲音晚 250 毫秒（只影響校準的敲擊），看延遲太大的提醒 |
| `moon=1` | 叫回天空的月亮（預設不顯示，使用者 1/1：風格和整體差太多） |
| `alertdir=arc` | 方向提示用舊的方向弧（12/22 起預設是畫面兩側紅色漸層）；`alertdir=0` 整個關掉 | 不帶＝兩側漸層 |
| `etip=old` | 互動提示切回舊的固定位置。12/23 起預設是 E 鍵貼在物件旁、句子只在底部（`feat-etip.js`）。背後放倒的鍵平常半透明、最響一擊時變亮（使用者 12/23 選）；`etipkill=on` 一直亮著、`etipkill=beat` 只在最響一擊時出現 | 新版 |
| `nav=patrol` | 衛兵繞路退回 12/24 報告定版：巡邏、查看、走回會繞，追殺和搜索走直線（會頂牆）。不帶＝追殺和搜索也會繞、繞路時慢四分之一；`hunt` 追殺繞路也全速；`old` 全部不繞 | 追殺也會繞 |
| `sv=0` | 關掉格子傳聲（聲音沿地面格線傳出去）。`sv=` 加字母任選：a 聲線、b 格子傳聲、c 格線往衛兵靠、d 疑心圈、e 最後聲音記號，例 `sv=bde` | 只開 b |
| `motion=reduce` | 減少動態：邊緣不跟拍、紅暈不呼吸、火光不抖、刀刃不閃 | 跟系統設定 |
| `motion=full` | 強制完整動態（網址優先於設定頁） | — |
| `ui=0` | 關新介面（不載 `fonts-ui2.css`、不加 ui2／palA 樣式） | 新介面開 |
| `reveal=1` | 光圈掃描顯示衛兵輪廓（實驗） | 關 |
| `dark=0.8` | 直接指定暗區暗度 | 存檔或預設 |
| `fireDrive=1` | 火光跟著 DRIVE 層跳動（實驗） | 關 |

### 2.3 開場、腹中與校準

| 參數 | 作用 | 預設 |
|---|---|---|
| `story=1`／`story=0` | 開／關序與終的翻頁字卡 | `map=final` 時開 |
| `intro=old` | 回 11/28 之前的舊開場（三張字卡、不校準、腹中練習要 `horse=1`） | 新開場 |
| `intro=cam` | 序之後播鏡頭動畫（`game.story === 'cam'`） | 不播 |
| `stills=1` | 配 `intro=cam`：鏡頭動畫改成開場六定格（約 20 秒，`feat-stills.js`，12/10） | 沿街飛 |
| `scroll=old`／`1` | 上下回紋帶一格一拍（1/1）：每一拍走一格，花走進正中央的框＝最響一擊，花隔幾格＝這一圈幾拍。`old` 從原本的樣子開始；遊戲中按 T 互換。減少動態開著、或按 1 切舊節奏時是原本的樣子（`feat-scroll.js`，試玩用） | 新節奏開著時開 |
| `frieze=1` | 介面字收進上下回紋帶（設計方案甲，`feat-frieze.js`，12/10） | 現行介面 |
| `horse=0` | 只關腹中練習（HORSE_MODE） | 開（11/28 起） |
| `horse=1` | 舊開場時開腹中練習 | — |
| `calib=0` | 跳過腹中「跟著他敲」校準 | 校準開 |
| `hints=full` | 提示照舊長句（對照用） | 短句 |
| `aid=on`／`off`／`auto` | 視覺輔助全開／全關／自動；只管這次，不寫進存檔 | 存檔或自動（第 2 段減半、之後關） |

注意：**`mute=1` 也會跳過校準**（`CAL_OFF || MUTE`），所以自動測試看不到校準面板；要測校準就不能帶 `mute=1`。

### 2.4 測試與除錯

| 參數 | 作用 |
|---|---|
| `mute=1` | 所有接到喇叭的聲音接到音量 0 的總閘；音訊時鐘照跑（規則靠它推進） |
| `nolock=1` | 不呼叫 `requestPointerLock`，不鎖滑鼠 |
| `report=1` | 試玩紀錄：按 B 標問題、自動數值與錄影、一鍵匯出（`feat-report.js`）。暫停畫面另有「試看試聽素材」（`feat-review.js`，12/22）：播宣傳片、新舊聲音對照，寫的回饋進同一份紀錄。**加素材**：檔案放 `troy-prologue/media/review/`（影片壓成 720p、faststart，單檔 8 MB 內），在 `feat-review.js` 的 `ITEMS` 加一筆；`review=0` 只關這顆 |
| `clean=1` | 不讀也不寫首頁存檔、相位條與數據摘要關、不掛說明欄 |
| `lab=…` | 試驗場：`belly`（腹中）、`horse`、`run`、`crouch`、`listen`、`hunt`、`check`、`walk`（配 `step=glide｜stride｜manual`）、`drive`、`flash`、`backstab`、`beatkey`、`gate`（12/08 城門三擊落閂，配 `map=final&art=3`）、`illu`（12/28 無限錯覺，配 `illu=1～4`，1/1 加 `illu=6` 小節制、`illu=7` 回到你的速度；整關也吃 `illu=`，不寫＝7）。12/14 起全部試驗場都配 `map=final&art=3`：`hunt`、`check`、`walk`、`backstab`、`beatkey` 在正式地圖搬到第 3 區神殿廣場（主角衛兵 g3b），舊地圖照舊 |
| `gate=hits`／`gate=hold` | 城門玩法：`hits` 三擊落閂（整關都換）；`?lab=gate` 預設 hits，加 `gate=hold` 對照現行按住推（12/08） |
| `hear=1～3` | 衛兵腳步聲加亮加大（1 小、2 中、3 大），遊戲中按 0～3 換檔；0 是 12/22 以前的聲音；沒帶＝中（使用者 12/23 選定，`feat-hear.js`） |
| `snd=old` | 1/2 新聲音（真樂器、擬音、三種狀態的音樂）預設開；`snd=old` 全部照舊，遊戲中按 G 整包換新舊；`snd=drum,lyre` 只開列出來的。單項關：`lead=0` 鋪陳三下、`streak=0` 連續踩準獎勵、`music=0` 音樂、`foley=0` 腳步和衛兵、`gong=0` 餘韻、`storysnd=0` 劇情字卡；`perc=1` 音樂加小打擊。`pack=expo｜final｜safe｜low｜all` 預設不開（`feat-snd.js`） |
| `shortdrum=1` | 鼓聲改成先錄短音再播（修玩約一分鐘後的畫面停頓），遊戲中按 G 切換新舊；沒帶＝舊做法，等使用者聽過再決定（12/23，`feat-shortdrum.js`） |
| `read=1` | 提示字放大＋停久一點＋「正面容易被發現」小圖；單項用 `bigtext`、`hold`、`front`＝0 或 1 蓋過（例 `read=1&front=0`）。沒帶＝照舊（12/24，`feat-read.js`、`feat-front.js`） |
| `startfar=1` | 第 2、6 區起點旁的衛兵提早折返，站著看字不會被抓；沒帶＝照舊，等使用者試過再決定（12/25，`feat-startfar.js`） |
| `pack=expo` | 班展版（12月27～29日，固定連結 `expo.html`）：全部融合＋`read=1`、`newbie=1`、`startfar=1`、`pad=1`、`booth=1`。內容寫在 `feat-pack.js` 的 `EXPO`；檢查用 `tools/expo-check.mjs`，整關檢查加 `--query idle=0` |
| `pad=1` | 手把；提示照最後用的裝置換鍵名，`prompt=pad`／`prompt=kbd` 直接指定；`padbeat=1` 最響一擊時震動（12/25，預設關） |
| `keycap=1` | 按鍵提示統一成鍵帽、「跟著他敲」收 D F（12/26，班展版內開） |
| `booth=1` | 展場模式：`idle=秒數` 沒人動多久後倒數 10 秒回大廳（預設 60，0＝不回去） |
| `startZone=N` | 從第 N 段開始 |
| `level=local` | 玩關卡編輯器存在本機的關卡 |
| `moves=0` | 退回報告版（關搭配動作）；`drums=old` 用舊鼓聲；`drive=0` 關越來越急的層 |
| `musicZone=0..4`／`musicOff=chant,chorus,shepard,theme` | 強制音樂分區／關掉音樂元素 |
| `telemetry` | 開試玩數據記錄（網址優先於設定頁） |
| `debug=1` | 聲音或規則缺了頁面會叫的選用函式（名字打錯、改名）時，console 印一行「[選用介面]」警告；無頭瀏覽器（`navigator.webdriver`）自動開（12/08） |
| `rec=1` | 頁內錄影（瀏覽器 MediaRecorder，存 webm）；雲端錄影改用第 5 節的 record.mjs |

除錯物件：`window.TroyDebug`（`game`、`audio`、`calib`、`intro`、`story` 等），開局按鈕是 `#btnStart`。

---

## 3. 怎麼跑全部測試

在 repo 根目錄（和 CI 同一行，`.github/workflows/ci.yml` 的 web-tests）：

```
node --test prototypes/*/*.test.js prototypes/odyssey-series/*.test.js tools/telemetry/*.test.js
```

- 12/07 雲端實跑：458 項全過，約 68 秒（Node 22）。
- 只跑一支：`node --test prototypes/troy-prologue/risset.test.js`。失敗時先只重跑失敗的那支。
- 「字體涵蓋」在 `tools/telemetry/troy-offline.test.js`，檔案清單直接讀 `make-fonts.py` 的 `SRC`。
- CI 另外兩步，本地也能跑：
  - 打包檢查：`bash tools/build-itch.sh | tail -5`（輸出 `dist/odyssey-series`）。
  - 整關冒煙（每頁開 3 秒，有主控台錯誤、例外、404 就失敗）：`node tools/smoke-full.mjs --root dist/odyssey-series --md smoke.md`。雲端容器已裝 Playwright，CI 是自己安裝 1.49.1。
- 推上 GitHub 後看 CI 的「網頁原型測試（Node）」；Unity 相關的工作和木馬之夜無關，沒設授權時會自動略過。

---

## 4. 雲端無頭瀏覽器開頁

雲端容器有 Node 22、Chromium、Playwright、ffmpeg。**不要再執行 `playwright install`**，直接 `require('playwright')`。

最簡單的做法是直接開 `file://`（12/07 實測可以載到 three.js 與 `level-troy-final.js`，沒有錯誤）：

```js
const { chromium } = require('playwright');
const b = await chromium.launch({ args: ['--mute-audio'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', e => console.log('頁面錯誤', String(e)));
await p.goto('file:///<repo>/prototypes/troy-prologue/index.html?map=final&art=3&mute=1&nolock=1');
await p.waitForFunction(() => window.TroyDebug, null, { timeout: 30000 });
await p.click('#btnStart');            // 開局
await p.screenshot({ path: 'shot.png' });
await b.close();
```

- 自己起本機 http 伺服器的做法曾被自動權限擋過（12/07 畫面角色），先用 `file://`。
- `index.html` 是 HTML 片段（沒有 doctype），**不要自己加**；打包工具和 record.mjs 會自動包外殼。
- 測完關瀏覽器；截圖與影片放 `/mnt/project-files/<事項>-<日期>/`，**不進 repo**。
- 背景分頁的 requestAnimationFrame 會停，等時間的檢查要嘛用 Node 直接跑規則逐幀模擬，要嘛換掉 rAF（做法見 `agent-notes/view.md` 陷阱 11/11 段）。

---

## 5. 錄影工具 record.mjs

> **正式錄影與定格一律高畫質、固定時間步**（使用者 12/15）：之後正式要用的錄影和定格（示範影片、大廳背景、簡報素材、給使用者確認的成品）一律錄高畫質（1080p 起）、用固定時間步錄，不可以卡頓或有重複格。只有很快就丟掉的草稿測試才可以用低畫質、即時錄。
> - 影片：用 `record.mjs` 的固定時間步模式（分支 `thread/smooth-record-1213` 的 lockstep，預設開；合進進度分支前要從那條分支拿）。
> - 定格：把遊戲時鐘凍在指定時刻再算圖截圖，做法見 `tools/stills-shots/shoot.cjs`（12/15 開場六定格）。
> - 交付前抽幾格看有沒有重複格、頓格；寫明解析度、錄法和提交編號。


`tools/playtest-recorder/record.mjs`：起小伺服器（自動包外殼）、Playwright 錄畫面、AudioWorklet 錄遊戲聲音，ffmpeg 合成有聲 mp4。`--help` 會印出全部選項。

### 5.1 錄整關示範影片（12/07 量測角色用的指令）

```
node tools/playtest-recorder/record.mjs --profile troy-prologue \
  --dir <匯出>/prototypes/troy-prologue --page "index.html?map=final&art=3" \
  --play-through --sigma 0.12 --seed 3 --human-cam --aid on --no-phase-bar \
  --width 1280 --height 720 --duration 170 --no-analyze
```

- **沒帶 `--play-through`，程式玩家完全不動**（它才會把整夜驗證的踩拍玩家送進頁面）。
- `--page` 要帶 `art=3` 才是陶瓶畫；不要帶 `mute=1`（影片要有聲）。
- 設定檔預設 960×540，美術片要加 `--width 1280 --height 720`（CLAUDE.md：美術要看細節的至少寬 1280、每段至少 15 秒）。
- `--sigma`／`--seed` 讓程式玩家像真人一樣有起步誤差；`--duration` 是牆上時間秒數。
- 量測角色當時先用 `git archive` 匯出 `prototypes` 到暫存資料夾再錄（確保錄的是某個提交的版本）。
- 其他常用選項：`--no-audio`（無聲）、`--shots <秒>`（定時截圖，預設 10）、`--render-scale`、`--scenario <劇本.json>`、`--cycle <秒>`。
- 成品放 `/mnt/project-files/`，壓小用 ffmpeg；影片不進 repo。

### 5.2 注意：程式玩家的兩個修正還沒合進進度分支

12/07 量測角色修了兩件事（腹中練習代打、`BREATH_MIN_HOLD` 在頁面裡找不到而讓程式玩家停住），在分支 `claude/project-thread-mrzafk`（PR #19，未合併）。**在進度分支上直接用 `--play-through` 錄整關，程式玩家可能停在腹中暗門或第一次放開屏息時**。PR #19 合併前要錄整關，先合併該分支或從它出發。細節見該分支的 `agent-notes/tools.md`「12/07 雲端錄整關」段。

另一個陷阱：設定檔用 `makeBot.toString()` 把程式玩家送進頁面，**函式外的常數在頁面裡看不到**；改 `tools/telemetry/troy-bots.js` 時要記得。

---

## 6. 字體：改字就重跑 make-fonts.py

木馬之夜用本機字體子集（`prototypes/troy-prologue/vendor/fonts/`），只含頁面實際用到的字。

```
python -I prototypes/troy-prologue/vendor/make-fonts.py
```

- 在 repo 根目錄跑。掃描 `SRC` 清單（index.html、risset.js、audio.js、calibration.js、三個關卡檔、nav.js、beatstrip.js、telemetry.js、ui-tokens.css）裡所有 ≥ U+00A0 的字加 ASCII，向 Google Fonts 要子集，重寫全部 woff2 和 `fonts.css`、`fonts-ui2.css`。
- 需要網路；雲端容器連得到 Google Fonts。12/07 跑一次約切出 1432 字、28 個 woff2、約 2.2 MB。
- **時機**：上面任何一個檔新增了字（遊戲文字、提示、註解都算）。跑完把 `vendor/fonts/` 的變更一起提交。
- 沒跑的症狀：`troy-offline.test.js` 的「字體涵蓋」失敗，列出缺的字。

---

## 7. 分支命名與合併節奏

照 CLAUDE.md「分工」與 `ai-collaboration.md` 第 17 節（12/07 定稿）。

| 項目 | 做法 |
|---|---|
| 進度分支 | `claude/gracious-bardeen-vwo4rr`（不是 main） |
| 工作串自己的分支 | `thread/<事項>-<日期>`，例如 `thread/shared-howto-1207`；從進度分支最新版開 |
| 推送到自己的分支 | 隨時推送保存，**不必問、不必回報** |
| 合進進度分支 | **一天集中一次**，由協調者統一回報；不要每做完一件就開 PR 合併 |
| 可自動合併（低風險） | 同時符合：檢查全綠、沒有衝突、只合進度分支、只改文件／簡報／測試，或少量不改玩法數值的程式 |
| 一定先問使用者 | 改玩法數值、聲音大小、畫面閃爍、刪檔、碰 main |
| 合進 main | 只由使用者按 |

- 混合制：串標了角色就先讀 `agent-notes/<角色>.md`、只改該角色負責的檔；同角色同時只開一條串。跨角色的事實寫專案記憶，**跨角色的做法寫這份**。
- 推送被拒（遠端有你沒有的提交）時，先 `git fetch origin <分支> && git merge --no-edit FETCH_HEAD` 再推，不要強推。
- 提交訊息、文件、註解用繁體中文；程式識別名稱保留英文。

---

## 8. 其他各角色都會踩到的

- 內容限制：奧德賽題材的場景、道具、音效、文字不放現代或真實世界元素。
- 提示文字一律來自規則事件或常數（`e.a`、`R.TEXT`），畫面不寫死數字。
- 畫布的 `fillStyle` 不認 `var(--x)`，一律寫色碼。
- 用指令碼改 `index.html` 時注意換行：工作區曾是 CRLF，跨行錨點要先正規化。
- 閃爍安全：畫面明暗每秒不超過 3 次（燈號 `DWELL` 0.34 秒就是為了這個）；改閃爍屬「先問使用者」。
- 決定紀錄：你的串發的大決定卡（方向、架構、玩法數值、音量、閃爍、刪檔、工作方式）答完，順手在 `docs/decisions/` 照 `_template.md` 補一頁，並在 `README.md` 總表加一行；使用者趕時間快速答的標「待複確認」。查「當時為什麼這樣選、怎麼改回」也先看這裡。
- **美術與前端先做原型頁**（使用者 12/15，所有專案通用）：介面、版面、配色、美術細節先在獨立的原型頁做（可以是 artifact 或單獨 HTML，不受遊戲程式結構限制，專心版面與細節）→ 截圖檢查，並和其他已定的頁面並排比對、統一風格 → 使用者定案後才照原型改遊戲程式 → 改完附「原型／改前／改後」並排截圖，確認跟原型一致。原型對不上的地方要在回報裡寫出來，不要默默改成別的樣子。
- **先查現成工具再做**（使用者 12/22 選 A，所有製作通用）：要新做一個不是遊戲本身的東西（頁面、表、工具、流程），或遊戲裡要新增一種通用功能（面板、編輯器、時間軸）時，開工的第一則回報寫三行：這是哪一類；現成的有哪些（依序看已在用的、已連上帳號的、使用者 Mac 上已裝的、知名免費工具）；結論是用現成的、現成的加一點膠水程式，還是自己做並附一句理由。對照表在 `docs/process/existing-tools-first.md` 第二段，表裡沒有就花 5 分鐘查並補進表。發表前 7 天不換工具；會多外部依賴的照舊先開決定卡；選的工具要能匯出成通用格式。修錯、調數字、補測試不用。
- **畫面方案比較要有切換按鈕**（使用者 12/22，所有專案通用）：畫面類的方案比較（視角、配色、版面、特效強弱）做成一頁，用切換按鈕在同一個畫面換方案，含「現況」；預設顯示推薦方案，並在按鈕上標出推薦。不要只給文字說明和零散截圖。使用者說某題直接在遊戲裡試就好時，可以不做。
- **風格對齊三件事**（使用者 12/24 選全套，所有畫面、聲音、文字的新做與改動）：
  - 開工先讀 `docs/design/style-bible.md`（風格正本），提案或原型第一段寫三行對齊聲明：對齊哪幾個標準件；哪裡故意不一樣、為什麼；正本沒寫到、自己假設的是什麼。寫不出來就還不能開工。
  - 驗收一定並排：新東西和正本的標準件放進同一張圖或同一個試聽頁，附在回報裡；並排的對象是遊戲實機畫面或定案音檔，不是別的原型頁。聲音要真人聽過才能變預設。
  - 被指出不搭：除了修，照正本第 6 節回寫（加一條錯的例子、寫漏在哪一步、能自動查的加進 `docs/process/2026-12-24-風格檢查規格.md`）。
  - 修錯、調數字、補測試不用寫對齊聲明。

## 9. 待確認

- `a3res` 參數的確切用途（程式有讀，沒找到說明）。
- `smoke-full.mjs` 在雲端容器直接用內建 Playwright 跑是否需要 `NODE_PATH`（本份沒有實跑）。
- 這份要不要加進 CLAUDE.md 或 `agent-notes/README.md` 的連結：那幾個檔另一條串正在改，這次沒動，交協調者決定。

## 10. 更新這份

新增或改了跨角色的做法（新網址參數成了預設、錄影指令變了、分支規則改了），就更新對應段落並改「最後查證」的日期與提交。只跟一個角色有關的寫回該角色筆記。
