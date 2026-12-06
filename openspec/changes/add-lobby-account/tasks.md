## 1. 伺服器

- [x] 1.1 票證驗證與 JWKS 快取（`tests/unit/lobby-auth.test.ts` LOBBY-1～17）
- [x] 1.2 `GET /api/lobby/me` 與 CORS 預檢（SSO-1～3）
- [x] 1.3 `JOIN_GAME` 帶票證入座、無效票證拒絕、訪客不變（SSO-4～6）

## 2. 前端

- [x] 2.1 帳號列：訪客、已驗證、錯誤，登入與登出
- [x] 2.2 已驗證時以帳號名稱建房／加入，座位顯示「✓ 大廳帳號」

## 3. 驗證

- [x] 3.1 本機大廳 round-trip（`scripts/lobby-sso-roundtrip.mjs`，`docs/lobby-sso.md`）
- [ ] 3.2 部署 Railway 伺服器與前端後於正式站實測
