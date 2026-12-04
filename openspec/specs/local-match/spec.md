# local-match

## Purpose

同一台裝置兩人輪流翻牌的規則與畫面流程，AI 對戰共用同一套規則。程式基準為 `2451479`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 棋盤與牌組
系統 SHALL 依棋盤大小產生成對的牌，每種圖案恰好兩張。

#### Scenario: 三種棋盤（LOC-1）
- **WHEN** 玩家以 4x4、4x6 或 6x6 開局
- **THEN** 牌組分別有 8、12、18 對，每種圖案兩張

### Requirement: 配對與換手
系統 SHALL 在翻開兩張牌後判定：相同得 1 分並續翻，不同則蓋回並換人。

#### Scenario: 配對成功（LOC-2）
- **WHEN** 玩家翻開兩張相同的牌
- **THEN** 該玩家得 1 分、繼續翻牌，倒數重設為 30 秒

#### Scenario: 配對失敗（LOC-3）
- **WHEN** 玩家翻開兩張不同的牌
- **THEN** 兩張牌蓋回，換另一位玩家

### Requirement: 回合時限
系統 SHALL 限制每回合 30 秒。

#### Scenario: 逾時（LOC-4）
- **WHEN** 玩家 30 秒內沒有翻完兩張牌
- **THEN** 已翻開的牌蓋回，換另一位玩家

### Requirement: 無效點擊
系統 SHALL 忽略重複點同一張牌，以及判定期間的點擊。

#### Scenario: 重複點擊與第三張牌（LOC-5）
- **WHEN** 玩家連點同一張牌，或在判定期間點第三張牌
- **THEN** 翻開的牌不變

### Requirement: 勝負
系統 SHALL 在全部配對完成後以分數決定勝負。

#### Scenario: 分數較高（LOC-6）
- **WHEN** 全部配完且分數不同
- **THEN** 分數較高者獲勝

#### Scenario: 同分（LOC-7）
- **WHEN** 全部配完且分數相同
- **THEN** 結果為平手

### Requirement: 對局流程
已部署版 `ec62b21` SHALL 可從大廳玩到結算，並再開一局。

#### Scenario: 玩完並再開一局（UI-2）
- **WHEN** 兩人玩完一局，按「再玩一次」後在大廳按「開始遊戲」
- **THEN** 出現 16 張全部蓋著的牌；先前輸入的玩家名稱已清空

### Requirement: 缺口：逾時與判定互相干擾
目前判定前逾時，系統 SHALL 先換人再判定，造成分數或回合錯誤。

#### Scenario: 分數算給下一位（LOC-8）
- **WHEN** 玩家翻開相同的兩張牌，判定前時間用完
- **THEN** 分數算給下一位玩家

#### Scenario: 換兩次人（LOC-9）
- **WHEN** 玩家翻開不同的兩張牌，判定前時間用完
- **THEN** 回合換了兩次，又回到原玩家

### Requirement: 缺口：判定狀態帶進新局
目前判定中離開再開局，系統 SHALL 忽略新局的第一次點擊。

#### Scenario: 第一次點牌無效（LOC-10）
- **WHEN** 玩家在判定中離開並開新局，然後點一張牌
- **THEN** 牌沒有翻開

### Requirement: 缺口：開發模式重複計分
目前在 React StrictMode 開發模式下，系統 SHALL 把一次配對計算兩次。

#### Scenario: 一次配對得 2 分（LOC-11）
- **WHEN** 開發模式下配對成功一次
- **THEN** 該玩家得 2 分，並收集 4 張牌

## Evidence and limits

| 條件 | 測試 | 狀態 |
|---|---|---|
| LOC-1～LOC-7 | `tests/unit/local-game.test.tsx` | 通過 |
| LOC-8～LOC-11 | 同上 | 缺口已重現 |
| UI-2 | `tests/e2e/game.spec.ts` | 通過（已部署版；第二局只驗到開局） |

- 讀碼得出、未實測：配對動畫取牌堆順序的最後兩張已配對牌，不一定是剛配對的那兩張；新局不重置動畫計數。
- 未測：手機版面、音效。
