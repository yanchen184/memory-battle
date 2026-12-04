# online-match

## Purpose

兩人透過 WebSocket 對戰的規則，對象是 repo 內的 `server/`。正式前端指向的 Game Hub 是另一套實作，差異見 `openspec/baseline-report.md`。程式基準為 `2451479`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 自動配對
伺服器 SHALL 把選擇相同棋盤的兩人配到同一房並開局。

#### Scenario: 兩人加入（SRV-1）
- **WHEN** 兩個連線以相同棋盤加入
- **THEN** 兩人在同一房，並收到開局訊息

### Requirement: 隱藏牌面
伺服器 SHALL 不在開局訊息送出未翻開的牌面。

#### Scenario: 開局訊息（SRV-2）
- **WHEN** 遊戲開始
- **THEN** 訊息不含未翻開牌的圖案

### Requirement: 操作檢查
伺服器 SHALL 拒絕不合法的翻牌。

#### Scenario: 不合法翻牌（SRV-3）
- **WHEN** 玩家在非自己回合翻牌、送出超界索引，或未入房就翻牌
- **THEN** 伺服器回錯誤，不翻牌

### Requirement: 回合與終局
伺服器 SHALL 讓配對成功者續翻、失敗者換人，並在配完後結束。

#### Scenario: 打完一局（SRV-4）
- **WHEN** 兩人輪流翻牌直到 8 對配完
- **THEN** 過程中成功續翻、失敗換人，最後收到終局訊息

#### Scenario: 逾時（SRV-5）
- **WHEN** 玩家 30 秒未翻牌
- **THEN** 換另一位玩家

### Requirement: 對手離線
伺服器 SHALL 通知留在房內的玩家。

#### Scenario: 一人斷線（SRV-6）
- **WHEN** 其中一人斷線
- **THEN** 另一人收到對手離線通知

### Requirement: 對局流程與再玩
已部署版 `ec62b21` 搭配 repo 內 server SHALL 可玩到結算；任一人按再玩就開新局，不需對手同意。

#### Scenario: 玩完並再玩（UI-4）
- **WHEN** 兩人玩到結算，其中一人按「再玩一次」
- **THEN** 兩人都進入新局

### Requirement: 缺口：無法用房號加入
目前前端把房號當棋盤大小送出，伺服器 SHALL 不回應。

#### Scenario: 輸入房號（SRV-7）
- **WHEN** 加入訊息的棋盤大小是房號
- **THEN** 沒有加入結果，也沒有錯誤訊息

### Requirement: 缺口：可與自己配對
目前同一連線重複加入時，伺服器 SHALL 把它當成兩位玩家。

#### Scenario: 重複加入（SRV-8）
- **WHEN** 同一連線送出兩次加入
- **THEN** 伺服器用同一連線開局

## Evidence and limits

| 條件 | 測試 | 狀態 |
|---|---|---|
| SRV-1～SRV-6 | `tests/unit/server.test.ts` | 通過 |
| SRV-7、SRV-8 | 同上 | 缺口已重現 |
| UI-4 | `tests/e2e/game.spec.ts` | 通過（已部署版） |

- 讀碼得出、未實測：判定前逾時或離線可能讓伺服器讀到不存在的牌；2 秒延遲開局沒有取消機制；前端在配對失敗 500ms 後蓋牌，可能蓋掉下一位剛翻的牌。
- 未測：Game Hub、正式環境、斷線重連。
