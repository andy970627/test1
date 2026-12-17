# 教學設計系統分析（2026-10-19，第十八輪回饋）

目的：把「必要引導、暫停提示、沉浸式場景教學」放在一般做法裡比較，挑出適合《聲音就是光》的做法。

## 1. 常見教學方式

| 方式 | 代表作 | 怎麼教 | 優點 | 缺點 | 適合本作的地方 |
|---|---|---|---|---|---|
| 場景教學（安全 → 危險） | 超級瑪利歐 1-1、3D World 的「起承轉合」；Portal 測試室 | 先在不會死的地方讓玩家碰到機制，下一段才有代價，最後再變化 | 不打斷、玩家覺得是自己發現的 | 要靠關卡設計，第一次失敗不一定看得出原因 | 開場羊群進洞那段可以當「安全區」：巨人還沒醒時第一次製造聲音 |
| 只用畫面與聲音、不用字 | Inside、Limbo；Perception（盲人用手杖回聲看路，太常敲會引來怪物） | 機制本身就是畫面回饋 | 最沉浸 | 抽象的規則（巨人聽得到多遠）很難只靠畫面懂 | 本作的回聲與聽覺淡邊已經是這一型；Perception 與本作核心最像 |
| 世界內介面（diegetic） | Dead Space（血量在背上、選單是全息投影） | 資訊長在角色或物件上 | 不破壞沉浸 | 同時太多資訊會變成負擔 | 推巨石進度、箭數可以長在巨石與箭袋上（第 26 節已暫緩） |
| 情境提示 | 多數 3A 動作遊戲、本作 `SituationHints` | 事情發生時跳一行字 | 便宜、準確 | 玩家專心逃命時會漏看 | 已有，規則：只描述不教做法 |
| 暫停提示 | 很多動作遊戲第一次遇到新機制時凍結畫面，按對的鍵才繼續 | 時間停住、只留一個指示 | 一定看得到、不會因此死 | 打斷節奏；一多就變成「教學關」 | 只用在「不會就永遠過不了」的步驟，而且整場一次 |
| 失敗後才提示 | The Last of Us 系列、魂系的死亡畫面 | 卡住或死了才給線索 | 不干擾會玩的人 | 新手要先死一次 | 死亡卡片第二行可以補一句跟死因相關的描述 |
| 角色的聲音提示 | Hellblade 的「聲音」、本作可用奧德修斯內心或同伴耳語 | 由故事角色說出來 | 沉浸又有資訊 | 要配音或字幕 | 同伴低聲說「巨人在石頭那邊」之類，符合說書人風格 |

## 2. 共通原則（各來源一致的部分）

1. **一次只教一件事**，練過再教下一件（漸進揭露）。本作「必要引導鏈」已照這個做。
2. **先讓玩家做，再告訴他名字**：互動比文字有效，長篇文字幾乎沒人讀。
3. **安全的第一次**：第一次接觸機制的地方不要有代價（瑪利歐的「不會死的翻板」）。
4. **教學要能被測量**：記錄玩家卡在哪裡、死在哪裡，再改教學（Valve 每週實測；本作的 CSV 就是這個用途）。
5. **世界內介面別一次塞太多**：Dead Space 同時三四項資訊已經有玩家抱怨。

## 3. 對照本作的實測紀錄（`blind_cave_v4_playtest.csv`，2026-10-14～18，47 局）

| 觀察 | 數字 | 推論 |
|---|---|---|
| 沒有一局逃出 | 0／47 | 必要的最後兩步（塞楔子、鑽出去）可能沒被注意到，或巨人一直守著 |
| 巨石推到全開 1.44 m 仍死 | 2 局（`144`，Bumped） | 推開了卻沒鑽出去：「E 鑽出去」需要更強的提示 → 適合暫停提示 |
| 熟悉難度第三夜撐到天亮、巨石只動 4 cm | 1 局 | 巨人一直守在巨石前：熟悉難度聽覺 ×0.6，箭的引誘半徑只剩 6 m，很難把他引開 |
| 第二夜以後很多局 10 秒內被摸到 | 約 15 局 | 開局位置離巨人太近，或上一夜結束時巨人位置沒重置好（待查） |

## 4. 建議

- **暫停提示只給兩步**：第一次「製造聲音」與巨石全開後的「E 鑽出去」。其他維持現在的物體提示，避免變成教學關。
- **熟悉難度不要降低引誘聲**：難度只降低巨人聽到玩家的距離，箭、石子、羊叫維持原本距離；守石時間在熟悉難度縮短。
- **箭要更有用**：讓箭射中洞裡的物件（乳酪架、奶桶、羊群）產生更大的聲音，巨人去那裡摸更久。
- **常駐的隊伍狀態**：「F 隊伍蹲下」改成畫面角落的常駐一行，不再掛在身後的同伴身上。
- **看得見的手**：巨人摸索時雙手帶炭火暖光與地上的影子（搬 `3a7f887`），讓玩家看得到 2 m 的摸索範圍。

## 來源

- [Text-Based Game Tutorials Don't Work（GDevelop）](https://gdevelop.io/blog/improve-game-tutorials)
- [Designing Effective Game Tutorials and Onboarding（Wayline）](https://www.wayline.io/blog/designing-effective-game-tutorials-and-onboarding)
- [The Secret to Mario Level Design（Game Developer）](https://www.gamedeveloper.com/design/the-secret-to-i-mario-i-level-design)
- [Nintendo's level design secrets in four steps（MCV/UK）](https://www.mcvuk.com/development/video-nintendos-level-design-secrets-in-four-steps)
- [Valve's "Secret Weapon"（Game Maker's Toolkit）](https://gmtk.substack.com/p/valves-secret-weapon)
- [Thinking With Portals: Making A Test Chamber（Game Informer）](https://gameinformer.com/b/features/archive/2010/03/17/thinking-with-portals-making-a-test-chamber)
- [Dead Space 2 – Diegetic Interface Design（HUDs and GUIs）](https://www.hudsandguis.com/2012/08/22/dead-space-2-diegetic-interface-design)
- [The Diegetic Dilemma（indieklem）](https://indieklem.substack.com/p/19-the-diegetic-dilemma-benefits)
- [How to immerse your players through effective UI and game design（Unity）](https://unity.com/blog/games/how-to-immerse-your-players-through-effective-ui-and-game-design)
- Perception（The Deep End Games，2017）、Inside、Hellblade：依遊戲本身的公開玩法描述，未另找文章。
