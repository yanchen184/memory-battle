// 正式站雙視角驗收錄影：兩個帳號各自從大廳登入 → 進記憶翻牌線上對戰 → A 建房、B 以房號加入 → 打完一局到結算。
// 帳號名稱、email 與登入欄位在錄影時以模糊遮蓋；帳號檔只在執行時讀取，不寫入任何輸出。
// 用法：ACCOUNTS=<accounts.json> OUT=<輸出資料夾> node scripts/vdd/record-acceptance.mjs
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const LOBBY = 'https://game.yanchen.app';
const OUT = process.env.OUT;
const accounts = JSON.parse(readFileSync(process.env.ACCOUNTS, 'utf8'));
mkdirSync(OUT, { recursive: true });

const VIEWPORT = { width: 1280, height: 800 };
const events = [];
const t0 = Date.now();
const mark = (who, text) => {
  events.push({ t: (Date.now() - t0) / 1000, who, text });
  console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${who}: ${text}`);
};

// 在每個頁面注入：模糊登入欄位、大廳帳號區，以及任何含帳號名稱或 email 的文字節點所在元素。
function maskScript(secrets) {
  const css = `
    #form-login input[name=email], #form-login input[name=password],
    #account-name, #account-email, [data-testid=lobby-account-name] { filter: blur(7px) !important; }`;
  const apply = () => {
    if (!document.getElementById('vdd-mask-style') && document.head) {
      const s = document.createElement('style');
      s.id = 'vdd-mask-style';
      s.textContent = css;
      document.head.appendChild(s);
    }
    if (!document.body) return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const v = n.nodeValue || '';
      if (secrets.some((s) => v.includes(s)) && n.parentElement) n.parentElement.style.filter = 'blur(7px)';
    }
    document.querySelectorAll('input').forEach((el) => {
      if (secrets.some((s) => (el.value || '').includes(s))) el.style.filter = 'blur(7px)';
    });
  };
  new MutationObserver(apply).observe(document, { childList: true, subtree: true, characterData: true });
  setInterval(apply, 100);
  document.addEventListener('DOMContentLoaded', apply);
}

const secrets = [accounts.a.name, accounts.a.email, accounts.b.name, accounts.b.email].filter(Boolean);
const browser = await chromium.launch();

async function openPlayer(key) {
  const context = await browser.newContext({
    viewport: VIEWPORT, locale: 'zh-TW', deviceScaleFactor: 1,
    recordVideo: { dir: join(OUT, `raw-${key}`), size: VIEWPORT },
  });
  await context.addInitScript(maskScript, secrets);
  const page = await context.newPage();
  return { key, context, page, start: (Date.now() - t0) / 1000 };
}

async function loginAndEnter({ key, page }) {
  const who = key.toUpperCase();
  const acc = accounts[key];
  await page.goto(LOBBY);
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 15000 }).catch(() => {});
  mark(who, '開啟遊戲大廳 game.yanchen.app');
  await page.waitForTimeout(2500);
  await page.goto(`${LOBBY}/login.html`);
  await page.locator('#form-login').waitFor();
  mark(who, '大廳登入（帳號欄位已遮蓋）');
  await page.locator('#form-login input[name=email]').pressSequentially(acc.email, { delay: 15 });
  await page.locator('#form-login input[name=password]').pressSequentially(acc.password, { delay: 15 });
  await page.waitForTimeout(400);
  await page.locator('#form-login button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 20000 });
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 15000 }).catch(() => {});
  mark(who, '登入成功，回到大廳');
  await page.waitForTimeout(2000);
  const card = page.locator('#grid > *', { hasText: '記憶翻牌' }).first();
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await card.click();
  await page.locator('#detail-actions a[data-game=memory]').waitFor();
  mark(who, '在大廳選「記憶翻牌」');
  await page.waitForTimeout(2800);
  // 大廳的「開始遊戲」以新分頁開啟；錄影改在同一分頁開，才能連續錄到。
  await page.locator('#detail-actions a[data-game=memory]').evaluate((a) => a.removeAttribute('target'));
  await page.locator('#detail-actions a[data-game=memory]').click();
  await page.waitForURL((u) => u.hostname === 'memory.yanchen.app', { timeout: 20000 });
  await page.getByRole('button', { name: '線上對戰' }).waitFor();
  mark(who, '按「開始遊戲」進入記憶翻牌');
  await page.waitForTimeout(2200);
  await page.getByRole('button', { name: '線上對戰' }).click();
  await page.waitForSelector('[data-testid="lobby-account"][data-status="verified"]', { timeout: 20000 });
  mark(who, '線上對戰：大廳帳號已驗證');
  await page.waitForTimeout(2200);
}

const again = (p) => p.getByRole('button', { name: '再玩一次' });

// 記住翻開過的牌，輪到自己就翻牌，直到出現結算畫面（同 scripts/lobby-sso-roundtrip.mjs）。
async function playToEnd(players) {
  const seen = new Map();
  for (;;) {
    for (const { page: p } of players) {
      if (await again(p).isVisible()) return;
      if (!(await p.getByText('▶ 你的回合！').isVisible())) continue;
      const shown = (await p.locator('.card-front').allInnerTexts()).map((t) => t.trim());
      shown.forEach((t, i) => { if (t && t !== '...') seen.set(i, t); });
      const hidden = shown.flatMap((t, i) => (t ? [] : [i]));
      const single = shown.findIndex((t) => t && shown.filter((x) => x === t).length === 1);
      const mate = hidden.find((i) => i !== single && seen.get(i) === shown[single]);
      const known = hidden.find((i) => seen.has(i) && hidden.some((j) => j !== i && seen.get(j) === seen.get(i)));
      const unseen = hidden.find((i) => !seen.has(i));
      const pick = single >= 0 ? (mate ?? unseen) : (known ?? unseen);
      if (pick !== undefined) {
        await p.locator('[data-card-id]').nth(pick).click({ timeout: 3000 }).catch(async (error) => {
          if (!(await again(p).isVisible())) throw error;
        });
      }
      await p.waitForTimeout(900);
    }
  }
}

const A = await openPlayer('a');
const B = await openPlayer('b');
try {
  await Promise.all([loginAndEnter(A), loginAndEnter(B)]);

  await A.page.getByRole('button', { name: '創建房間' }).click();
  await A.page.getByTestId('join-with-account').waitFor();
  mark('A', 'A 建房：名稱自動帶入大廳帳號');
  await A.page.waitForTimeout(2500);
  await A.page.locator('form').getByRole('button', { name: '創建房間' }).click();
  const code = (await A.page.getByTestId('room-code').innerText()).trim();
  await A.page.getByTestId('seat-verified').waitFor();
  mark('A', `房間建立，房號 ${code}`);
  await A.page.waitForTimeout(2800);

  await B.page.getByRole('button', { name: '加入房間' }).click();
  await B.page.getByLabel('房間代碼').waitFor();
  await B.page.getByLabel('房間代碼').pressSequentially(code, { delay: 80 });
  mark('B', `B 輸入房號 ${code} 加入`);
  await B.page.waitForTimeout(800);
  await B.page.locator('form').getByRole('button', { name: '加入房間' }).click();
  await Promise.all([A, B].map(({ page }) => page.locator('[data-card-id]').first().waitFor({ timeout: 20000 })));
  mark('AB', '兩人入座，開局');
  await A.page.waitForTimeout(1500);

  mark('AB', '輪流翻牌：配對成功得分並繼續翻');
  await playToEnd([A, B]);
  mark('AB', '全部配完，進入結算');
  await A.page.waitForTimeout(1500);
  const headA = (await A.page.locator('h1, h2').allInnerTexts()).join(' | ');
  const headB = (await B.page.locator('h1, h2').allInnerTexts()).join(' | ');
  mark('AB', `結算：A 看到「${headA.match(/[^|]*(勝利|落敗|平手)[^|]*/)?.[0]?.trim() ?? headA}」，B 看到「${headB.match(/[^|]*(勝利|落敗|平手)[^|]*/)?.[0]?.trim() ?? headB}」`);
  await A.page.waitForTimeout(6000);
  writeFileSync(join(OUT, 'result.json'), JSON.stringify({ code, headA, headB }, null, 2));
} catch (error) {
  mark('ERR', String(error).slice(0, 300));
  await A.page.screenshot({ path: join(OUT, 'err-a.png') }).catch(() => {});
  await B.page.screenshot({ path: join(OUT, 'err-b.png') }).catch(() => {});
  process.exitCode = 1;
} finally {
  const videos = [];
  for (const p of [A, B]) {
    const v = p.page.video();
    await p.context.close();
    const src = await v.path();
    const dest = join(OUT, `${p.key}.webm`);
    renameSync(src, dest);
    videos.push({ key: p.key, file: dest, start: p.start });
  }
  writeFileSync(join(OUT, 'events.json'), JSON.stringify({ videos, events }, null, 2));
  await browser.close();
}
