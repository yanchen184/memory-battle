# match-history

## Purpose

把對局結果存在瀏覽器 localStorage 供日後查看。程式基準為 `2451479`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 保存上限
系統 SHALL 只保留最近 50 場。

#### Scenario: 超過 50 場（HIS-1）
- **WHEN** 已有 50 場又存入一場
- **THEN** 只留下最近 50 場

### Requirement: 缺口：對局結束不存戰績
目前三種模式的結算資料缺少模式、棋盤與時間，系統 SHALL 不保存任何戰績。

#### Scenario: 結算後沒有紀錄（HIS-2、UI-2、UI-3、UI-4）
- **WHEN** 任一模式玩到結算
- **THEN** localStorage 沒有新增戰績

### Requirement: 缺口：玩家 2 獲勝時記錯人
目前補齊缺少的欄位後，系統 SHALL 仍把勝者記成玩家 1。

#### Scenario: 玩家 2 獲勝（HIS-3）
- **WHEN** 結算資料欄位齊全且玩家 2 獲勝
- **THEN** 戰績記成 player1 獲勝，分數也對錯人

## Evidence and limits

| 條件 | 測試 | 狀態 |
|---|---|---|
| HIS-1 | `tests/unit/history.test.tsx` | 通過 |
| HIS-2、HIS-3 | 同上 | 缺口已重現 |
| UI-2～UI-4 | `tests/e2e/game.spec.ts` | 缺口已重現（已部署版） |
