# 門閂相位審查（A 級只讀，12/07）

## 結論
1. **子問題一「按住期間 actAt 一直是 keydown 當下、pAt 夾成 0」：不成立。** `index.html` 每幀 `readInput` 末尾 `pend = {}`（3903），第 2 幀起 `actAt` 是 `undefined`，規則走 `actT = t`（risset.js 1632），相位用本幀真值。
2. **子問題二「按鍵落在上一輪尾端、本幀已跨交接，pAt 被錯夾成 0」：部分成立。** 機制屬實（跨交接那一幀 p＝0），但只影響按下後的第一幀，下一幀就回到真相位，玩法影響可忽略。
3. FIX-REPORT-1206 第 4 項的結論（不成立）對子問題一正確；它沒提子問題二。

## 資料流（子問題一）
- 畫面層：keydown（`index.html` 6078–6079）只對 `KeyE/Q/Shift` 且 `!e.repeat && !was` 時寫 `pend.actAt = actx.currentTime − outputLatency`。按住 E 的自動重複被 6075 的 `e.repeat || was` 擋掉，不會再寫。
- `readInput`（3881–3904）：`actAt: pend.actAt`；`interact: k('KeyE')`（按住狀態，每幀都送）；結尾 `pend = {}`。所以 `actAt` 只在按下後的第 1 幀有值。
- 規則：`normInput` 1510 把非有限值轉 `null`。
  `actT = inp.actAt != null ? Math.min(inp.actAt − offS, t) : t`（1632）。`offS = inputOffsetSec(g)`（校準偏差，夾 ±150ms）；min 保證不晚於本幀。
  `pAt = tt => clamp01(p + (tt − t)/c.T)`（1655）；門閂判定 `pAt(actT) <= K.GATE_LOW_P`（1953），每幀跑，推進 `dt`（1956），否則每 `LATCH_NOISE_GAP` 響 `latch`（1960）。
- 程式玩家 `tools/telemetry/troy-bots.js` 155–157：只送 `interact: true`，完全不送 `actAt`／`moveAt`／`calmAt`，一律用幀時間，不受兩個問題影響。

## 驗證（/tmp/latchchk/v.js，未入 repo；城門區、T 固定 10 秒、衛兵全倒）
A2：p≈0.45 按下 E、按住 3 秒（跨進 p>0.5）。
| 送法 | 進度 | 門閂聲 |
|---|---|---|
| 只有第 1 幀有 actAt（現行 index.html） | 0.48 秒 | 5 次 |
| 不送 actAt（bot） | 0.48 秒 | 5 次 |
| 每幀都送同一個 actAt（審查假設的壞行為） | 3.00 秒 | **0 次** |

第三列證明：若畫面層真的每幀重送 keydown 時間，審查說的 bug 會發生；現行 index.html 沒有這個行為。
C2：按鍵在 p=0.995，延遲 0，下一幀 dt=0.1 跨交接，p=0.005：`pAt(actT)=0.005−0.01→0`，判安靜，`pushing=true`、進度 +0.1、**沒出聲**（按下當下其實在高頻尾端，應出聲）。同幀未跨交接的 p=0.9/0.97/0.99 都正確出聲。

## 子問題二：成立的部分與影響
- 原因：1655 的外推把本輪 `c.T` 套到上一輪（跨交接後 p 已歸零、`c.T` 可能也換了），負值被夾成 0。有 1632 的扣延遲（outputLatency＋校準，常見 50～250ms）會把窗口拉長。
- 範圍：只發生在「按下那一刻在上一輪最後約 (延遲＋幀長)/T、且本幀已跨交接」；約占城門區週期的 2～5%。
- 影響：只有第 1 幀被誤判，這幀多推 ≤ dt（≈0.017 秒，卡頓時最多 MAX_DT）並少響一次；第 2 幀起 actAt 為空，p 在新一輪開頭＝低頻，本來就安靜。玩家在新一輪低頻開始按住，聽感上正好該安靜。結論：理論不一致，實際無感，建議列為低優先。
- 若要修（給 B 級，涉及判定時間語意，需規則角色決定）：`pAt` 在 `tt < c.start`（本輪 p=0 時刻）時，改用上一輪的相位（`1 − (c.start − tt)/T_prev`，或回傳 1 之前的 p），不要夾 0；或門閂只在 `inp.actAt != null` 的那一幀才用 actT、其餘用 t（現行已等價）。重現：見 C2，`step` 的 `actAt` 設為 keyAt−0.1、跨交接一幀。

## 防回歸測試草稿（子問題一，貼給 B 級；未加進檔案）
```js
test('門閂：按住期間只有按下當幀有 actAt，第 2 幀起用幀相位；高頻持續按住照樣出聲', () => {
  const g = lvl({ startZone: 4 });
  for (const q of g.guards) { q.state = 'down'; q.active = false; }
  const L = g.level.gate.latch; g.player.x = L.x - 0.5; g.player.z = L.z;
  g.step(0, {});
  let t = 0; while (g.cycle.p < 0.45) { t += DT; g.step(t, {}); }
  g.drain();
  const keyAt = t; let noise = 0, first = true;
  for (let i = 0; i < 180; i++) {   // 跨進 p > 0.5
    t += DT;
    g.step(t, first ? { interact: true, actAt: keyAt } : { interact: true });
    first = false;
    noise += sfx(g).filter((x) => x === 'latch').length;
  }
  assert.ok(g.gate.progress < 1, `進度 ${g.gate.progress}：高頻不該一直推`);
  assert.ok(noise >= 3, `高頻要出聲，實際 ${noise} 次`);
});
```
（`sfx(g)` 是 risset.test.js 內既有的輔助函式，會 drain 事件；實測數值：進度 0.48、門閂聲 5 次。）

## 附註
行號以 12/07 工作樹為準：1632、1655、1953、1956、1960；審查寫的 1620/1643/1941 已漂移。未改任何程式檔、未 commit。
