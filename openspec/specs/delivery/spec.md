# delivery

## Purpose

前端與 repo 內 server 能否建置、啟動與部署。本檔描述分支 `yanchen184/openspec-memory-battle-baseline` 修正後的行為。

## Requirements

### Requirement: 前端部署條件
前端 SHALL 只在 push 到 master 或手動觸發 workflow 時部署到 GitHub Pages。

#### Scenario: 開 PR（設定檔檢查）
- **WHEN** 只開 PR、沒有合併
- **THEN** 不觸發部署

### Requirement: HEAD 可建置並打開
HEAD SHALL 通過型別檢查與正式建置，建置結果可直接開啟首頁。

#### Scenario: 正式建置（指令檢查）
- **WHEN** 執行 `npm run build`
- **THEN** 建置成功

#### Scenario: 開啟首頁（UI-1）
- **WHEN** 開啟 HEAD 正式建置的首頁
- **THEN** 顯示三個模式按鈕與戰績區，沒有頁面錯誤

### Requirement: server 依 PORT 啟動
server SHALL 以數值處理環境變數 PORT，WebSocket 與 HTTP `GET /health` 共用這一個 port。

#### Scenario: PORT 為 7080（SRV-9）
- **WHEN** 以環境變數 PORT=7080 啟動 server
- **THEN** `GET http://localhost:7080/health` 回 `status: ok`，其他路徑回 404，`ws://localhost:7080/<任意路徑>` 可連線並收到 `CONNECTED`

### Requirement: 線上模式使用 repo 內 server
線上模式 SHALL 以 repo 內 `server/` 為後端；前端連線位址由建置時的 `VITE_WS_URL` 決定。

#### Scenario: 測試連線（UI-4）
- **WHEN** 以 `VITE_WS_URL=ws://localhost:3102` 建置並連到本機 server
- **THEN** 線上對戰可玩到結算

#### Scenario: 正式建置未設 VITE_WS_URL（ONL-7、ONL-8）
- **WHEN** 正式建置時沒有設定 `VITE_WS_URL`
- **THEN** 前端不建立任何 WebSocket 連線，線上大廳顯示「線上模式尚未開放」且建立、加入房間按鈕停用；本地與 AI 模式不受影響

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| 正式建置 | `npm run build` | 通過 |
| UI-1、UI-4 | `tests/e2e/game.spec.ts` | 通過 |
| SRV-9 | `tests/unit/server.test.ts` | 通過 |
| ONL-6、ONL-7 | `tests/unit/online.test.ts` | 通過 |
| ONL-8 | `tests/unit/online-lobby.test.tsx` | 通過 |
| 部署條件 | `.github/workflows/deploy.yml` | 只讀設定，未觸發 |

- 選用 repo 內 server 的依據見 `openspec/baseline-report.md`。
- 未設 `VITE_WS_URL` 的正式建置不再連 Game Hub，改為停用線上模式（`src/utils/online.ts` 的 `resolveWsUrl`）。正式後端位址與部署待決。
