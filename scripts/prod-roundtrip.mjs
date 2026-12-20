// 正式站 round-trip：從大廳卡片進入記憶翻牌（桌機 1440、手機 390）→ 對 AI 打完一局
// → 兩個既有大廳帳號登入、同房打完一局，斷言雙方依各自視角看到勝負。
// 用法：LIVE_ACCOUNTS_FILE=<帳號檔> SHOT_DIR=docs/screenshots/prod node scripts/prod-roundtrip.mjs
// BROWSER=firefox|webkit 換瀏覽器；SKIP_ONLINE=1 只跑大廳進入與 AI 局。
// 帳號檔格式：{ "a": { "email", "password" }, "b": { "email", "password" } }。不註冊新帳號。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, devices, firefox, webkit } from '@playwright/test';

const LOBBY = process.env.LOBBY ?? 'https://game.yanchen.app';
const GAME = process.env.GAME ?? 'https://memory.yanchen.app/';
const SHOT_DIR = process.env.SHOT_DIR ?? 'docs/screenshots/prod';
const ACCOUNTS_FILE = process.env.LIVE_ACCOUNTS_FILE;
mkdirSync(SHOT_DIR, { recursive: true });

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name} — ${detail}`);
};

const again = (p) => p.getByRole('button', { name: '再玩一次' });
const RESULT = /勝利！|平手！|落敗/;
const ACCOUNT_MASK = ['[data-testid="lobby-account"]', '.player-info', '[data-testid="join-with-account"]'];
const accountNames = [];
const BROWSER = process.env.BROWSER ?? 'chromium';
const engines = { chromium, firefox, webkit };
// 登入後首頁只遮名稱與頭像（頭像是名稱首字），保留帳號卡的驗證狀態。
const NAME_MASK = ['[data-testid="lobby-account-name"]', '[data-testid="lobby-account"] > span[aria-hidden]'];
const shot = (p, file, mask = null) => p.screenshot({
  path: join(SHOT_DIR, `${BROWSER}-${file}`),
  ...(mask ? { mask: [...mask.map((s) => p.locator(s)), ...accountNames.map((n) => p.getByText(n))], maskColor: '#444' } : {}),
});

// 收集 console 錯誤、失敗請求與 4xx/5xx 回應。
function watch(page) {
  const log = { consoleErrors: [], failedRequests: [], badResponses: [] };
  page.on('console', (m) => { if (m.type() === 'error') log.consoleErrors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => log.consoleErrors.push(`pageerror: ${e.message.slice(0, 200)}`));
  page.on('requestfailed', (r) => log.failedRequests.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) log.badResponses.push(`${r.status()} ${r.url()}`); });
  return log;
}

// 記住翻開過的牌，輪到自己就翻牌，直到出現結算畫面（同 tests/e2e/game.spec.ts）。
// forgetful 裡的頁面不記牌，只翻沒看過的牌，讓線上局分出勝負以驗證雙方視角。
async function playToEnd(pages, forgetful = []) {
  const seen = new Map();
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    for (const p of pages) {
      if (await again(p).isVisible()) return true;
      if (pages.length > 1 && !(await p.getByText('▶ 你的回合！').isVisible())) continue;
      const shown = (await p.locator('.card-front').allInnerTexts()).map((t) => t.trim());
      shown.forEach((t, i) => { if (t && t !== '...') seen.set(i, t); });
      const hidden = shown.flatMap((t, i) => (t ? [] : [i]));
      const single = shown.findIndex((t) => t && shown.filter((x) => x === t).length === 1);
      const mate = hidden.find((i) => i !== single && seen.get(i) === shown[single]);
      const known = hidden.find((i) => seen.has(i) && hidden.some((j) => j !== i && seen.get(j) === seen.get(i)));
      const unseen = hidden.find((i) => !seen.has(i));
      const smart = single >= 0 ? (mate ?? unseen) : (known ?? unseen);
      const pick = forgetful.includes(p) ? (unseen ?? hidden.find((i) => i !== single)) : smart;
      if (pick !== undefined) {
        await p.locator('[data-card-id]').nth(pick).click({ timeout: 3000 }).catch(() => {});
      }
      await p.waitForTimeout(450);
    }
  }
  return false;
}

// 從大廳首頁點記憶翻牌卡片進入遊戲；卡片可能開新分頁。
async function enterFromLobby(context, label) {
  const page = await context.newPage();
  const lobbyLog = watch(page);
  await page.goto(LOBBY, { waitUntil: 'networkidle' });
  const link = page.locator(`a[href^="${GAME}"], a[href^="${GAME.replace(/\/$/, '')}"]`).first();
  await link.scrollIntoViewIfNeeded();
  const popupPromise = context.waitForEvent('page', { timeout: 5000 }).catch(() => null);
  await link.click();
  const popup = await popupPromise;
  const game = popup ?? page;
  const log = popup ? watch(popup) : lobbyLog;
  await game.waitForLoadState('networkidle');
  await game.getByRole('button', { name: '挑戰 AI' }).waitFor({ timeout: 15000 });
  const metrics = await game.evaluate(() => ({
    url: location.href,
    rootChildren: document.getElementById('root')?.childElementCount ?? 0,
    overflowX: document.documentElement.scrollWidth > window.innerWidth,
    brokenImages: [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length,
  }));
  await shot(game, `${label}-01-entered-from-lobby.png`);
  check(`${label} 大廳卡片進入遊戲`, metrics.url.startsWith(GAME) && metrics.rootChildren > 0,
    `url=${metrics.url} root 子元素 ${metrics.rootChildren}（非白屏），${popup ? '新分頁' : '同分頁'}`);
  check(`${label} 首頁無水平捲動`, !metrics.overflowX, `scrollWidth>innerWidth=${metrics.overflowX}`);
  return { game, log, metrics };
}

async function playAi(game, label) {
  await game.getByRole('button', { name: '挑戰 AI' }).click();
  await game.locator('#player1').fill('甲');
  await game.getByRole('button', { name: '開始遊戲' }).click();
  await game.locator('[data-card-id]').first().waitFor({ timeout: 15000 });
  const cards = await game.locator('[data-card-id]').count();
  await game.waitForTimeout(1500);
  const overflowX = await game.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  await shot(game, `${label}-02-ai-board.png`);
  const done = await playToEnd([game]);
  const heading = done ? (await game.getByRole('heading', { name: RESULT }).innerText()).trim() : '(逾時)';
  await game.waitForTimeout(2000);
  await shot(game, `${label}-03-ai-result.png`);
  check(`${label} 對 AI 打完一局`, done && RESULT.test(heading), `${cards} 張牌，結算標題「${heading}」，對局頁水平捲動=${overflowX}`);
}

async function loginLobby(context, account) {
  const page = await context.newPage();
  await page.goto(LOBBY, { waitUntil: 'domcontentloaded' });
  const res = await page.evaluate(async ({ email, password }) => {
    const r = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
    const s = await (await fetch('/api/session', { credentials: 'include' })).json();
    return { status: r.status, signedIn: Boolean(s.user) };
  }, account);
  await page.close();
  return res;
}

async function playOnline(browser, accounts, viewports) {
  const contexts = await Promise.all(viewports.map((v) => browser.newContext({ ...v, locale: 'zh-TW' })));
  const logins = await Promise.all(contexts.map((c, i) => loginLobby(c, accounts[i])));
  check('兩個既有大廳帳號登入', logins.every((l) => l.status === 200 && l.signedIn), logins.map((l) => `${l.status}/${l.signedIn}`).join(', '));
  const [host, guest] = await Promise.all(contexts.map((c) => c.newPage()));
  const logs = [watch(host), watch(guest)];
  const verified = '[data-testid="lobby-account"][data-status="verified"]';
  for (const [p, file] of [[host, 'signed-in-01-desktop-home.png'], [guest, 'signed-in-02-mobile-home.png']]) {
    await p.goto(GAME);
    await p.waitForSelector(verified, { timeout: 20000 });
    await shot(p, file, NAME_MASK);
  }
  for (const p of [host, guest]) {
    await p.goto(`${GAME}#/online`);
    await p.waitForSelector(verified, { timeout: 20000 });
  }
  check('對戰伺服器驗證兩個帳號', true, '兩邊 LobbyAccountBar data-status=verified');
  await host.getByRole('button', { name: '創建房間' }).click();
  await host.locator('form').getByRole('button', { name: '創建房間' }).click();
  const code = (await host.getByTestId('room-code').innerText()).trim();
  await host.getByTestId('seat-verified').waitFor({ timeout: 15000 });
  await guest.getByRole('button', { name: '加入房間' }).click();
  await guest.getByLabel('房間代碼').fill(code);
  await guest.locator('form').getByRole('button', { name: '加入房間' }).click();
  await Promise.all([host, guest].map((p) => p.locator('[data-card-id]').first().waitFor({ timeout: 20000 })));
  await host.waitForTimeout(1500);
  await shot(host, 'online-01-host-board.png', ACCOUNT_MASK);
  await shot(guest, 'online-02-guest-board.png', ACCOUNT_MASK);
  const done = await playToEnd([host, guest], [guest]);
  const titles = done
    ? await Promise.all([host, guest].map(async (p) => (await p.getByRole('heading', { name: RESULT }).innerText()).trim()))
    : ['(逾時)', '(逾時)'];
  await host.waitForTimeout(2000);
  await shot(host, 'online-03-host-result.png', ACCOUNT_MASK);
  await shot(guest, 'online-04-guest-result.png', ACCOUNT_MASK);
  const perspectiveOk = titles.every((t) => /平手/.test(t)) || (titles.filter((t) => /勝利/.test(t)).length === 1 && titles.filter((t) => /落敗/.test(t)).length === 1);
  check('兩帳號線上同房打完一局', done, `房號 ${code}，結算標題 host「${titles[0]}」/ guest「${titles[1]}」`);
  check('結算依各自視角顯示勝負', done && perspectiveOk, titles.join(' / '));
  await Promise.all(contexts.map((c) => c.close()));
  return logs;
}

const browser = await engines[BROWSER].launch();
const evidence = { at: new Date().toISOString(), browser: BROWSER, lobby: LOBBY, game: GAME, entries: {} };
try {
  const desktopViewport = { viewport: { width: 1440, height: 900 } };
  const { defaultBrowserType, ...iphone } = devices['iPhone 13'];
  const mobileViewport = { ...iphone, ...(BROWSER === 'firefox' ? { isMobile: false } : {}), viewport: { width: 390, height: 844 } };
  for (const [label, opts] of [['desktop-1440', desktopViewport], ['mobile-390', mobileViewport]]) {
    const context = await browser.newContext({ ...opts, locale: 'zh-TW' });
    const { game, log, metrics } = await enterFromLobby(context, label);
    await playAi(game, label);
    evidence.entries[label] = { metrics, ...log };
    check(`${label} console 錯誤`, log.consoleErrors.length === 0, `${log.consoleErrors.length} 筆 ${log.consoleErrors.join(' | ')}`);
    check(`${label} 失敗請求`, log.failedRequests.length === 0 && log.badResponses.length === 0,
      `failed ${log.failedRequests.length}、4xx/5xx ${log.badResponses.length} ${[...log.failedRequests, ...log.badResponses].join(' | ')}`);
    await context.close();
  }

  if (process.env.SKIP_ONLINE) {
    console.log('略過線上局（SKIP_ONLINE）');
  } else if (!ACCOUNTS_FILE) {
    check('線上兩帳號對局', false, '未設定 LIVE_ACCOUNTS_FILE，略過');
  } else {
    const raw = JSON.parse(readFileSync(ACCOUNTS_FILE, 'utf8'));
    const accounts = [raw.a, raw.b];
    accountNames.push(...accounts.map((a) => a.name).filter(Boolean));
    const logs = await playOnline(browser, accounts, [desktopViewport, mobileViewport]);
    const errors = logs.flatMap((l) => l.consoleErrors);
    evidence.entries.online = { consoleErrors: errors.length, failed: logs.flatMap((l) => [...l.failedRequests, ...l.badResponses]) };
    check('線上對局 console 錯誤', errors.length === 0, `${errors.length} 筆 ${errors.join(' | ')}`);
  }
} catch (error) {
  check('腳本執行', false, error.message.split('\n')[0]);
} finally {
  evidence.results = results;
  writeFileSync(join(SHOT_DIR, `${BROWSER}-report.json`), JSON.stringify(evidence, null, 2));
  await browser.close();
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - failed}/${results.length} 通過`);
  process.exitCode = failed ? 1 : 0;
}
