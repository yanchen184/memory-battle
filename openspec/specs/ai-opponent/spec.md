# ai-opponent

## Purpose

單人與 AI 對戰時，AI 如何選牌。翻牌規則見 local-match。本檔描述分支 `yanchen184/openspec-memory-battle-baseline` 修正後的行為。

## Requirements

### Requirement: 選牌
AI SHALL 只依看過的牌選牌。

#### Scenario: 已知一對（AI-1）
- **WHEN** AI 看過兩張相同且未配對的牌
- **THEN** AI 依序翻開那一對

#### Scenario: 沒有已知配對（AI-2）
- **WHEN** AI 沒有已知的配對
- **THEN** AI 翻一張沒看過的牌

#### Scenario: 不偷看（AI-3）
- **WHEN** 只改掉 AI 沒看過的牌面
- **THEN** AI 的選擇不變

### Requirement: 難度
各難度 SHALL 使用相同的選牌方式，只差思考時間；畫面固定使用 hard。

#### Scenario: easy 與 hard（AI-4）
- **WHEN** 以相同盤面與記憶比較 easy 與 hard
- **THEN** 兩者選同一張牌，只有思考時間不同

### Requirement: 對局流程
HEAD 的正式建置 SHALL 可與 AI 玩到結算，並把戰績記為 AI 模式。

#### Scenario: 玩到結算（UI-3）
- **WHEN** 玩家與 AI 配完全部的牌
- **THEN** 顯示勝利或平手畫面，戰績新增一筆 `ai` 紀錄

## Evidence and limits

| 條件 | 測試 | 狀態 |
|---|---|---|
| AI-1～AI-4 | `tests/unit/ai.test.ts` | 通過 |
| UI-3 | `tests/e2e/game.spec.ts` | 通過（HEAD 正式建置） |

- AI 回合忽略玩家點擊（`src/screens/LocalMatch.tsx:55`）；AI 思考途中回合結束或離開時，結果會被丟棄（`src/screens/LocalMatch.tsx:76-79`），未另寫測試。
