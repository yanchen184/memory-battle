# online-match

## Purpose

兩人透過 WebSocket 對戰的規則，對象是 repo 內的 `server/`。本檔描述分支 `yanchen184/openspec-memory-battle-baseline` 修正後的行為。

## Requirements

### Requirement: 自動配對
伺服器 SHALL 把選擇相同棋盤的兩人配到同一房並開局；同一連線不會與自己配對。

#### Scenario: 兩人加入（SRV-1）
- **WHEN** 兩個連線以相同棋盤加入
- **THEN** 兩人在同一房，並收到開局訊息

#### Scenario: 重複加入（SRV-8）
- **WHEN** 同一連線送出兩次加入
- **THEN** 不會開局

### Requirement: 房號加入
伺服器 SHALL 讓玩家以房號加入私人房，房號不存在或已滿時回錯誤。

#### Scenario: 以房號加入（SRV-7、UI-4）
- **WHEN** 第二位玩家輸入建房者的房號
- **THEN** 兩人進入同一局；房號錯誤或已滿時收到 ERROR

### Requirement: 隱藏牌面
伺服器 SHALL 不送出未翻開的牌面。

#### Scenario: 開局訊息（SRV-2）
- **WHEN** 遊戲開始
- **THEN** 訊息不含未翻開牌的圖案

#### Scenario: 牌 id 不洩漏配對（SRV-2b）
- **WHEN** 伺服器發牌
- **THEN** 牌 id 等於洗牌後的位置（`server/game-core.js:137`），不能從 id 推出哪兩張是一對

### Requirement: 操作檢查
伺服器 SHALL 拒絕不合法的翻牌。

#### Scenario: 不合法翻牌（SRV-3）
- **WHEN** 玩家在非自己回合翻牌、送出超界索引，或未入房就翻牌
- **THEN** 伺服器回錯誤，不翻牌

### Requirement: 回合與終局
伺服器 SHALL 讓配對成功者續翻、失敗者換人，並在配完後結束。

#### Scenario: 打完一局（SRV-4）
- **WHEN** 兩人輪流翻牌直到 8 對配完
- **THEN** 過程中成功續翻、失敗換人，最後收到終局訊息與結束時間

#### Scenario: 逾時（SRV-5）
- **WHEN** 玩家 30 秒未翻牌
- **THEN** 換另一位玩家

#### Scenario: 比對期間（SRV-12）
- **WHEN** 第二張牌翻開
- **THEN** 計時暫停，比對結束前不會逾時

### Requirement: 斷線與重連
伺服器 SHALL 在玩家斷線時保留座位一段寬限期（預設 30 秒），期間可用 reconnectToken 回到原座位。

#### Scenario: 一人斷線（SRV-6）
- **WHEN** 其中一人斷線
- **THEN** 另一人收到對手離線通知；寬限期過後才離房

#### Scenario: 重新連線（SRV-10、UI-4）
- **WHEN** 斷線玩家在寬限期內重新連線或重新整理頁面
- **THEN** 回到原座位，牌局與分數不變，對手的離線提示消失

#### Scenario: 無效 token（SRV-11）
- **WHEN** 以未知或已失效的 reconnectToken 重連
- **THEN** 收到 RECONNECT_FAILED

### Requirement: 對局流程與再玩
HEAD 正式建置搭配 repo 內 server SHALL 可玩到結算並存戰績；任一人按再玩就開新局，不需對手同意。

#### Scenario: 玩完並再玩（UI-4）
- **WHEN** 兩人玩到結算，其中一人按「再玩一次」
- **THEN** 兩邊各存一筆 `online` 戰績，並一起進入新局

## Evidence and limits

| 條件 | 測試 | 狀態 |
|---|---|---|
| SRV-1～SRV-12 | `tests/unit/server.test.ts` | 通過 |
| ONL-1～ONL-5 | `tests/unit/online.test.ts` | 通過 |
| UI-4、UI-5 | `tests/e2e/game.spec.ts` | 通過（HEAD 正式建置 + 本機 server） |

- 伺服器狀態只存在記憶體，重啟後房間與重連資格消失；沒有資料庫。
- 未測：Game Hub、正式環境。
