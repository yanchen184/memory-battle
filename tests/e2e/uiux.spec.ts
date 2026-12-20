/**
 * UIUX 巡檢：桌機 1440 與手機 390 各走完整 AI 對局，逐步截圖到 docs/screenshots/uiux/，
 * 並檢查可點元素 ≥ 44px、沒有橫向捲動。合格條件見 docs/acceptance.md §3。
 */
import { expect, test, type Page } from '@playwright/test'

const APP = 'http://localhost:5292/memory-battle/'
const SHOTS = 'docs/screenshots/uiux'
const MIN_TAP = 44

const VIEWPORTS = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, hasTouch: false, isMobile: false },
  { name: 'mobile', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
] as const

async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate((min) => {
    const nodes = document.querySelectorAll<HTMLElement>('button, a[href], input, select, [data-card-id]')
    return [...nodes].flatMap((el) => {
      const box = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden') return []
      if (box.width >= min && box.height >= min) return []
      const label = (el.getAttribute('aria-label') ?? el.textContent ?? el.tagName).trim().slice(0, 20)
      return [`${label} ${Math.round(box.width)}x${Math.round(box.height)}`]
    })
  }, MIN_TAP)
}

async function audit(page: Page, file: string): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width)
  expect(await smallTargets(page)).toEqual([])
  await page.screenshot({ path: `${SHOTS}/${file}.png` })
}

/** 不捲動就能同時看到整個棋盤、雙方玩家面板與離開鈕（桌機與手機）。 */
async function expectBoardAndSeatsInView(page: Page): Promise<void> {
  const height = page.viewportSize()!.height
  for (const selector of ['.game-board', '.game-header-opponent .player-info', '.game-footer-player .player-info', '.game-footer-player button']) {
    const box = (await page.locator(selector).boundingBox())!
    expect(box.y, selector).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height, selector).toBeLessThanOrEqual(height)
  }
}

/** 發牌飛入動畫結束：每張牌 opacity 1 且沒有縮放位移。 */
async function waitForDeal(page: Page): Promise<void> {
  await expect.poll(() => page.locator('.card-wrapper').evaluateAll((els) => els.every((el) => {
    const style = getComputedStyle(el)
    return style.opacity === '1' && (style.transform === 'none' || style.transform === 'matrix(1, 0, 0, 1, 0, 0)')
  }))).toBe(true)
}

async function playAiToEnd(page: Page): Promise<void> {
  const again = page.getByRole('button', { name: '再玩一次' })
  const seen = new Map<number, string>()
  while (!(await again.isVisible())) {
    const shown = (await page.locator('.card-front').allInnerTexts()).map((t) => t.trim())
    shown.forEach((t, i) => { if (t && t !== '...') seen.set(i, t) })
    const hidden = shown.flatMap((t, i) => (t ? [] : [i]))
    const single = shown.findIndex((t) => t && shown.filter((s) => s === t).length === 1)
    const mate = hidden.find((i) => seen.get(i) === shown[single])
    const pick = single >= 0 ? (mate ?? hidden.find((i) => !seen.has(i))) : hidden.find((i) => !seen.has(i)) ?? hidden[0]
    if (pick !== undefined) await page.locator('[data-card-id]').nth(pick).click({ timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(400)
  }
}

for (const { name, ...options } of VIEWPORTS) {
  test.describe(`UIUX ${name}`, () => {
    test.use(options)

    test(`UX-${name} 首頁 → 選難度 → 對局 → 結算 → 再玩 → 回首頁`, async ({ page }) => {
      await page.goto(APP)
      await audit(page, `${name}-01-home`)

      await page.getByRole('button', { name: '挑戰 AI' }).click()
      await page.getByRole('button', { name: /輕鬆/ }).click()
      await page.locator('#player1').fill('尊上')
      await expect.poll(() => page.locator('form').evaluate((el) => getComputedStyle(el).opacity)).toBe('1')
      await audit(page, `${name}-02-setup`)

      await page.getByRole('button', { name: '開始遊戲' }).click()
      await expect(page.locator('[data-card-id]')).toHaveCount(16)
      await waitForDeal(page)
      await expectBoardAndSeatsInView(page)
      await audit(page, `${name}-03-board`)

      await page.locator('[data-card-id]').first().click()
      await page.waitForTimeout(700)
      await page.screenshot({ path: `${SHOTS}/${name}-04-flipped.png` })

      await playAiToEnd(page)
      await page.waitForTimeout(2000)
      await audit(page, `${name}-05-result`)

      await page.getByRole('button', { name: '再玩一次' }).click()
      await expect(page.locator('[data-card-id]')).toHaveCount(16)
      await expect.poll(async () => (await page.locator('.card-front').allInnerTexts()).join('').trim()).toBe('')
      await page.screenshot({ path: `${SHOTS}/${name}-06-again.png` })

      await page.getByRole('button', { name: /返回選單/ }).click()
      await expect(page.getByTestId('history-row').first()).toContainText('AI')
      await audit(page, `${name}-07-home-history`)
    })

    test(`UX-${name}-6x6 最大棋盤的牌也 ≥ 44px 且不橫向捲動`, async ({ page }) => {
      await page.goto(APP)
      await page.getByRole('button', { name: '挑戰 AI' }).click()
      await page.getByRole('button', { name: /6x6|6×6/ }).click()
      await page.locator('#player1').fill('尊上')
      await page.getByRole('button', { name: '開始遊戲' }).click()
      await expect(page.locator('[data-card-id]')).toHaveCount(36)
      await waitForDeal(page)
      await expectBoardAndSeatsInView(page)
      await audit(page, `${name}-08-board-6x6`)
    })
  })
}

test.describe('UIUX reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('UX-motion 減少動態時牌不做飛入、開局即完整顯示', async ({ page }) => {
    await page.goto(APP)
    await page.getByRole('button', { name: '挑戰 AI' }).click()
    await page.locator('#player1').fill('尊上')
    await page.getByRole('button', { name: '開始遊戲' }).click()
    await expect(page.locator('[data-card-id]')).toHaveCount(16)
    const opacities = await page.locator('.card-wrapper').evaluateAll(
      (els) => els.map((el) => getComputedStyle(el).opacity))
    expect(new Set(opacities)).toEqual(new Set(['1']))
  })
})
