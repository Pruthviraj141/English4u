import { mkdir } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'

const browser = await chromium.launch()
const output = 'test-results/mobile'
await mkdir(output, { recursive: true })
try {
  for (const width of [360, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: 820 }, isMobile: true, hasTouch: true,
      colorScheme: width === 390 ? 'dark' : 'light', reducedMotion: 'reduce',
    })
    async function shot(name) {
      await page.evaluate(() => document.fonts.ready)
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await page.screenshot({ path: `${output}/${width}-${name}.png`, animations: 'disabled' })
    }
    await expect.poll(async () => {
      try { return (await page.goto('http://127.0.0.1:4173/'))?.status() } catch { return 0 }
    }).toBe(200)
    await page.getByRole('textbox', { name: 'Your name' }).fill('Learner')
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening), Learner/ })).toBeVisible()
    await shot('home')
    const nav = page.getByRole('navigation', { name: 'Main navigation' })
    await nav.getByRole('button', { name: 'Practice', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Practice', exact: true })).toBeVisible()
    await shot('practice')
    await page.locator('.practice-shadowing').click()
    await page.getByRole('button', { name: 'Start shadowing' }).click()
    await expect(page.getByText('Open the Android app to use narration and the microphone.')).toBeVisible()
    await shot('active-shadowing')
    await page.getByRole('button', { name: 'Leave practice' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Finish session' }).click()
    await expect(page.getByRole('heading', { name: 'Session ended' })).toBeVisible()
    await shot('session-report')
    await page.getByRole('button', { name: 'Done', exact: true }).click()
    await nav.getByRole('button', { name: 'Settings', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
    await shot('settings')
    await page.close()
  }
} finally {
  await browser.close()
}
