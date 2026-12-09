# match-history

## Purpose

把對局結果存在瀏覽器 localStorage 供日後查看。本檔描述分支 `yanchen184/openspec-memory-battle-baseline` 修正後的行為。

## Requirements

### Requirement: 保存上限
系統 SHALL 只保留最近 50 場。

#### Scenario: 超過 50 場（HIS-1）
- **WHEN** 已有 50 場又存入一場
- **THEN** 只留下最近 50 場

### Requirement: 結算時存一筆戰績
三種模式玩到結算時，系統 SHALL 存一筆含模式、棋盤、雙方分數、開始與結束時間的戰績；同一局只存一次。

#### Scenario: 結算後存檔（HIS-2、UI-2、UI-3、UI-4）
- **WHEN** 本地、AI 或線上模式玩到結算
- **THEN** localStorage 新增一筆對應模式的戰績；線上對局兩邊各存一筆

#### Scenario: 重複渲染（HIS-4）
- **WHEN** 結算畫面重新掛載或在 StrictMode 下渲染兩次
- **THEN** 仍只有一筆

### Requirement: 勝負依座位記錄
系統 SHALL 依座位記錄分數與勝者。

#### Scenario: 玩家 2 獲勝（HIS-3）
- **WHEN** 玩家 2 分數較高
- **THEN** 戰績記成 player2 勝，分數依座位，時長由開始與結束時間算出

#### Scenario: 平手（HIS-5）
- **WHEN** 雙方同分
- **THEN** 戰績記成 draw

#### Scenario: 線上座位（ONL-4、ONL-5）
- **WHEN** 線上對局結束
- **THEN** 以本機玩家的座位判斷勝負；未結束或缺時間時不產生戰績

### Requirement: 結算標題依看畫面的人
線上對戰與 AI 對戰的結算畫面 SHALL 依本機玩家的勝負顯示標題（`src/utils/victory.ts`、`src/components/VictoryScreen.tsx`）；同機雙人沒有單一觀看者，維持中性標題。

#### Scenario: 本機玩家輸了（HIS-8、UI-4）
- **WHEN** 線上或 AI 對戰結束且本機玩家分數較低
- **THEN** 標題為「😢 落敗」，不放煙火與勝利音效；勝者區仍顯示對手名字

#### Scenario: 本機玩家贏了（HIS-8）
- **WHEN** 線上或 AI 對戰結束且本機玩家分數較高
- **THEN** 標題為「🎉 勝利！」

#### Scenario: 同機雙人（HIS-9）
- **WHEN** 本地雙人對局結束且有人勝出
- **THEN** 標題為「🎉 勝利！」並顯示勝者名字

### Requirement: 選單顯示戰績
選單 SHALL 顯示最近 3 場與總勝敗統計，沒有戰績時顯示空狀態（`src/components/HistoryPanel.tsx`）。每列為「模式＋格數｜比分｜結果」。

#### Scenario: 有戰績（HIS-6、UI-2）
- **WHEN** 已有戰績時回到選單
- **THEN** 戰績區列出對局、模式與勝者；本地雙人的結果寫「勝者名 勝」

#### Scenario: AI 與線上以本機玩家看勝負（HIS-10）
- **WHEN** 已有超過 3 場戰績，其中有 AI 與線上對局
- **THEN** 只列最近 3 場；AI 與線上的結果以 1 號座位看寫「勝」「敗」「平」

#### Scenario: 沒有戰績（HIS-7、UI-1）
- **WHEN** 第一次開啟
- **THEN** 顯示「還沒有戰績」

## Evidence and limits

| 條件 | 測試 | 狀態 |
|---|---|---|
| HIS-1～HIS-10 | `tests/unit/history.test.tsx` | 通過 |
| ONL-4、ONL-5 | `tests/unit/online.test.ts` | 通過 |
| UI-1～UI-4 | `tests/e2e/game.spec.ts` | 通過（HEAD 正式建置） |

- 戰績只存在該瀏覽器的 localStorage，沒有資料庫，也不跨裝置同步。
