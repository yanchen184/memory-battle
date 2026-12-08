# local-match

## Purpose

同一台裝置兩人輪流翻牌的規則與畫面流程，AI 對戰共用同一套規則。本檔描述分支 `yanchen184/openspec-memory-battle-baseline` 修正後的行為。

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

### Requirement: 判定前暫停計時
第二張牌翻開後，系統 SHALL 停止倒數，判定結果算給翻牌的玩家，且只換一次人。

#### Scenario: 配對成功時接近逾時（LOC-8）
- **WHEN** 玩家翻開相同的兩張牌時只剩不到 1 秒
- **THEN** 判定前不會逾時，分數算給翻牌者

#### Scenario: 配對失敗時接近逾時（LOC-9）
- **WHEN** 玩家翻開不同的兩張牌時只剩不到 1 秒
- **THEN** 回合只換一次

### Requirement: 新局不受舊判定影響
系統 SHALL 在開新局時取消上一局尚未完成的判定。

#### Scenario: 判定中離開再開局（LOC-10）
- **WHEN** 玩家在判定中離開並開新局，然後點一張牌
- **THEN** 牌翻開，舊判定不會改動新局

### Requirement: 開發模式計分一次
系統 SHALL 在 React StrictMode 下一次配對只計 1 分。

#### Scenario: StrictMode 配對（LOC-11）
- **WHEN** 開發模式下配對成功一次
- **THEN** 該玩家得 1 分，並收集 1 對

### Requirement: 對局流程
HEAD 的正式建置 SHALL 可從選單進入本地雙人、玩到結算，並以相同設定直接再開一局。

#### Scenario: 玩完並再開一局（UI-2）
- **WHEN** 兩人玩完一局，按「再玩一次」
- **THEN** 直接出現 16 張全部蓋著的牌

### Requirement: 手機版面
對局畫面 SHALL 在 390px 寬的手機上不橫向捲動，回合標籤不被玩家卡或房號列遮住。

#### Scenario: 手機對局（UI-5）
- **WHEN** 以 390×844 觸控裝置開啟首頁、本地對局、結算與線上對局
- **THEN** 頁面寬度不超過 390px；「▶ 你的回合」位於玩家卡陰影之外，房號列在它下方

### Requirement: 桌機一屏與點擊目標
寬度 ≥ 1025px 時，對局畫面 SHALL 以左右玩家面板夾中央棋盤排列，牌高依視窗高與列數計算（`src/index.css:284-287`），不捲動就看得到整個棋盤與雙方面板。按鈕、輸入框與牌 SHALL 至少 44×44px。

#### Scenario: 桌機與手機完整流程（UX）
- **WHEN** 以 1440×900 與 390×844 走首頁、選難度、對局、結算、再玩一次、回首頁，以及 6x6 棋盤
- **THEN** 每個畫面點擊目標都 ≥ 44px、不橫向捲動；桌機的棋盤與雙方面板都在視窗內

### Requirement: 減少動態
系統設定減少動態時，系統 SHALL 不做牌的飛入、面板脈動、計時器閃爍、標題光暈與勝利彩帶（`src/utils/motion.ts`）。

#### Scenario: 減少動態開局（UX-motion）
- **WHEN** 以 `prefers-reduced-motion: reduce` 開局
- **THEN** 所有牌一開始就完整顯示（opacity 1）

## Evidence and limits

| 條件 | 測試 | 狀態 |
|---|---|---|
| LOC-1～LOC-11 | `tests/unit/local-game.test.tsx` | 通過 |
| UI-2、UI-5 | `tests/e2e/game.spec.ts` | 通過（HEAD 正式建置） |
| UX、UX-motion | `tests/e2e/uiux.spec.ts` | 通過（HEAD 正式建置） |

- 未測：音效。
