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
各難度 SHALL 使用相同的選牌方式，只差記憶容量與思考時間：輕鬆 4 張、普通 6 張、完美不限（`src/utils/ai.ts:13-17`）。玩家在 AI 設定畫面選難度，預設普通（`src/components/Lobby.tsx:28`）；對局與戰績顯示「AI・難度名」（`src/screens/LocalMatch.tsx:14`）。

#### Scenario: 輕鬆只記得最近 4 張（AI-4）
- **WHEN** 輕鬆難度看過的配對已被擠出最近 4 張
- **THEN** AI 不會去翻那一對

#### Scenario: 配對成功移出記憶（AI-5）
- **WHEN** 一對牌配對成功
- **THEN** 那兩張不再留在 AI 記憶裡

#### Scenario: 難度有差（L4）
- **WHEN** 以正式規則與正式 AI 無頭自對打
- **THEN** 完美對輕鬆勝率 >70%、相鄰難度強者 >55%；同難度固定先手 2000 局先手勝率在 50±4%

### Requirement: 對局流程
HEAD 的正式建置 SHALL 可與 AI 玩到結算，並把戰績記為 AI 模式。

#### Scenario: 玩到結算（UI-3）
- **WHEN** 玩家與 AI 配完全部的牌
- **THEN** 顯示勝利或平手畫面，戰績新增一筆 `ai` 紀錄

## Evidence and limits

| 條件 | 測試 | 狀態 |
|---|---|---|
| AI-1～AI-5 | `tests/unit/ai.test.ts` | 通過 |
| L4 | `tests/unit/selfplay.test.ts` | 通過 |
| UI-3 | `tests/e2e/game.spec.ts` | 通過（HEAD 正式建置） |

- AI 回合忽略玩家點擊（`src/screens/LocalMatch.tsx:55`）；AI 思考途中回合結束或離開時，結果會被丟棄（`src/screens/LocalMatch.tsx:76-79`），未另寫測試。
