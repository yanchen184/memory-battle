## 1. 伺服器

- [x] 1.1 票證驗證與 JWKS 快取（`tests/unit/lobby-auth.test.ts` LOBBY-1～17）
- [x] 1.6 票證 `jti` 一次性消耗（LOBBY-18～21、SSO-19）
- [x] 1.2 `GET /api/lobby/me` 與 CORS 預檢（SSO-1～3）
- [x] 1.3 `JOIN_GAME` 帶票證入座、無效票證拒絕、訪客不變（SSO-4～6）
- [x] 1.4 一個帳號只坐一席，結束的房間可換新房（SSO-7～11）
- [x] 1.5 `RECONNECT` 帶票證找回座位、接手與 `SEAT_TAKEN_OVER`（SSO-12～18）

## 2. 前端

- [x] 2.1 帳號列：訪客、已驗證、錯誤，登入與登出
- [x] 2.2 已驗證時以帳號名稱建房／加入，座位顯示「✓ 大廳帳號」
- [x] 2.3 新連線自動以帳號回座；「在這裡繼續對局」接手；被接手的分頁不自動搶回

## 3. 驗證

- [x] 3.1 本機大廳 round-trip（`scripts/lobby-sso-roundtrip.mjs`，`docs/lobby-sso.md`）
- [x] 3.2 多分頁、關掉重開、完整一局、重用票證、登出後訪客 round-trip（23/23）
- [x] 3.3 登入返回網域方案與證據（`docs/lobby-domain.md`），`VITE_BASE` 與部署變數
- [ ] 3.4 依 `docs/lobby-domain.md` 設定 memory.yanchen.app、部署伺服器與前端後於正式站實測
