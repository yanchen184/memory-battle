# delivery

## Purpose

前端與 repo 內 server 能否建置、啟動與部署。程式基準為 `2451479`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 前端部署條件
前端 SHALL 只在 push 到 master 或手動觸發 workflow 時部署到 GitHub Pages。

#### Scenario: 開 PR（設定檔檢查）
- **WHEN** 只開 PR、沒有合併
- **THEN** 不觸發部署

### Requirement: 缺口：目前的程式打不開
目前的 HEAD SHALL 建置失敗，開發模式也只有空白頁。

#### Scenario: 開啟首頁（UI-1）
- **WHEN** 以開發模式開啟 HEAD 的首頁
- **THEN** `useWebSocket.ts` 回 500，畫面空白

#### Scenario: 正式建置（指令檢查）
- **WHEN** 執行 `npm run build`
- **THEN** 出現 4 個 TypeScript 錯誤並失敗

### Requirement: 缺口：部分 port 無法啟動 server
目前健康檢查使用遊戲 port 加 1，且環境變數 PORT 是字串，server SHALL 以字串相接得到錯誤的 port。

#### Scenario: PORT 為 7080（SRV-9）
- **WHEN** 以環境變數 PORT=7080 啟動 server
- **THEN** 出現 `ERR_SOCKET_BAD_PORT` 並結束

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| UI-1 | `tests/e2e/game.spec.ts` | 缺口已重現 |
| 正式建置 | `npm run build` | 缺口已重現 |
| SRV-9 | `tests/unit/server.test.ts` | 缺口已重現 |
| 部署條件 | `.github/workflows/deploy.yml` | 只讀設定，未觸發 |
