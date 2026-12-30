import { mkdir, readFile } from 'node:fs/promises'
import { chromium, expect } from '@playwright/test'

const browser = await chromium.launch({ executablePath: process.env.ENGLISH4U_CHROMIUM_PATH })
const output = 'test-results/mobile'
await mkdir(output, { recursive: true })
try {
  for (const width of [360, 390]) {
    const dark = width === 390
    const page = await browser.newPage({
      viewport: { width, height: 820 }, isMobile: true, hasTouch: true,
      colorScheme: dark ? 'dark' : 'light', reducedMotion: dark ? 'reduce' : 'no-preference',
    })
    async function shot(name) {
      await page.evaluate(() => document.fonts.ready)
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await page.screenshot({ path: `${output}/${width}-${name}.png`, animations: 'disabled' })
    }
    await expect.poll(async () => {
      try { return (await page.goto('http://127.0.0.1:4173/'))?.status() } catch { return 0 }
    }).toBe(200)
    await expect(page.getByText('Pruthvi141')).toBeVisible()
    if (!dark) await shot('splash')
    await page.getByRole('textbox', { name: 'Your name' }).fill('Learner')
    await page.getByRole('button', { name: 'Continue', exact: true }).click()
    await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening), Learner/ })).toBeVisible()
    const nav = page.getByRole('navigation', { name: 'Main navigation' })
    if (dark) {
      await nav.getByRole('button', { name: 'Settings', exact: true }).click()
      await page.getByLabel('Theme').selectOption('dark')
      await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
      await nav.getByRole('button', { name: 'Home', exact: true }).click()
    }
    await shot('home')
    await nav.getByRole('button', { name: 'Practice', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Practice', exact: true })).toBeVisible()
    await expect(nav.locator('.nav-thumb')).toHaveCount(1)
    await expect(nav.getByRole('button', { name: 'Practice', exact: true }).locator('.nav-thumb')).toBeVisible()
    await shot('practice')
    const journeyCard = page.locator('.practice-shadowing + .journey-promo')
    await expect(journeyCard).toBeVisible()
    if (dark) {
      // Seed accepted attempts in web Preferences without simulating a recogniser.
      await page.evaluate(() => {
        const profile = JSON.parse(localStorage.getItem('CapacitorStorage.profileId'))
        localStorage.setItem(`CapacitorStorage.journey:${profile}`, JSON.stringify({
          sentences: { 'journey-100': ['journey-100-01', 'journey-100-02'] },
          selectedChapter: 'everyday', lastLevel: 'journey-100', scroll: {},
        }))
      })
      await page.reload()
      await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Practice', exact: true }).click()
    }
    await journeyCard.click()
    await expect(page.getByRole('heading', { name: 'Fluency Journey', exact: true })).toBeVisible()
    await shot('journey')
    async function chapter(name) {
      await page.getByRole('button', { name: 'Chapters', exact: true }).click()
      await page.getByRole('dialog').getByRole('button', { name }).click()
    }
    async function openLevel(number, title) {
      await page.getByRole('button', { name: new RegExp(`^Level ${number},`) }).click()
      await expect(page.getByRole('dialog').getByRole('heading', { name: title, exact: true })).toBeVisible()
    }
    async function closeLevel() {
      await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click()
    }
    await openLevel(1, 'Daily routines and priorities')
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Start level' })).toBeEnabled()
    await closeLevel()
    await chapter(/Travel & Real-World Situations/)
    await openLevel(50, 'Managing unexpected changes')
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Start level' })).toBeEnabled()
    await closeLevel()
    await chapter(/Advanced Communication/)
    await openLevel(100, 'Speaking with clarity and confidence')
    if (dark) {
      await page.getByRole('dialog').getByRole('button', { name: 'Resume level' }).click()
      await expect(page.getByRole('heading', { name: 'My recommendation is to decide the date before anything else.' })).toBeVisible()
      await expect(page.getByText('Open the Android app to use narration and the microphone.')).toBeVisible()
      await page.getByRole('button', { name: 'Skip', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'The way I see it, there are two reasonable choices.' })).toBeVisible()
      await page.getByRole('button', { name: 'Leave practice' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Finish session' }).click()
      await expect(page.getByRole('heading', { name: 'Progress saved' })).toBeVisible()
      await expect(page.getByText('2 of 10 sentences practised in Speaking with clarity and confidence.')).toBeVisible()
      await page.getByRole('button', { name: 'Return to Journey', exact: true }).click()
      await openLevel(100, 'Speaking with clarity and confidence')
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Resume level' })).toBeEnabled()
    } else {
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Start level' })).toBeEnabled()
      await shot('journey-level')
    }
    await closeLevel()
    await page.getByRole('button', { name: 'Back to practice options' }).click()
    await nav.getByRole('button', { name: 'Progress', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Progress', exact: true })).toBeVisible()
    await shot('progress')
    await nav.getByRole('button', { name: 'Practice', exact: true }).click()
    const shadowing = page.locator('.practice-shadowing')
    await shadowing.focus()
    await shadowing.press('Enter')
    const picker = page.getByRole('dialog', { name: 'Choose your lesson' })
    await expect(picker).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(picker).toHaveCount(0)
    await expect(shadowing).toBeFocused()
    await shadowing.click()
    const difficulty = picker.getByRole('group', { name: 'Difficulty' })
    const previous = difficulty.locator('[aria-pressed="true"]')
    const original = await previous.count() ? await previous.innerText() : null
    const target = difficulty.getByRole('button', { name: /^Advanced/ })
    await target.focus()
    await target.press('Space')
    await expect(target).toHaveAttribute('aria-pressed', 'true')
    await expect(target.locator('.difficulty-thumb')).toBeVisible()
    if (original) await difficulty.getByRole('button', { name: original.replace(/\s+/g, ' ') }).tap()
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
    const subtitles = page.getByRole('switch', { name: 'Show shadowing subtitles' })
    const before = await subtitles.isChecked()
    await subtitles.focus()
    await subtitles.press('Space')
    expect(await subtitles.isChecked()).toBe(!before)
    await page.reload()
    await nav.getByRole('button', { name: 'Settings', exact: true }).click()
    expect(await subtitles.isChecked()).toBe(!before)
    await subtitles.tap()
    expect(await subtitles.isChecked()).toBe(before)
    await shot('settings')
    if (!dark) {
      const library = JSON.parse(await readFile(new URL('../src/data/daily.json', import.meta.url), 'utf8'))
      const links = JSON.parse(await readFile(new URL('../src/data/daily-journey.json', import.meta.url), 'utf8'))
      const base = await Promise.all(['sentences', 'conversation'].map(async name =>
        JSON.parse(await readFile(new URL(`../src/data/${name}.json`, import.meta.url), 'utf8'))))
      const existingFood = base.flat().filter(item => item.topic === 'food' && item.difficulty === 'intermediate').map(item => item.id)
      const freshFood = library.food.slice(0, 2)
      await page.evaluate(({ existingFood, journeyFood, count }) => {
        const profile = JSON.parse(localStorage.getItem('CapacitorStorage.profileId'))
        const ids = [...existingFood, ...Array.from({ length: count - 2 }, (_, i) => `daily-food-${i + 3}`)]
        localStorage.setItem(`CapacitorStorage.presented:${profile}`, JSON.stringify({ ids, generated: [] }))
        const sentences = Object.groupBy(journeyFood, id => id.slice(0, -3))
        localStorage.setItem(`CapacitorStorage.journey:${profile}`, JSON.stringify({ sentences, selectedChapter: 'everyday', lastLevel: '', scroll: {} }))
      }, { existingFood, journeyFood: links.food.sentences, count: library.food.length })
      await page.reload()
      await nav.getByRole('button', { name: 'Practice', exact: true }).click()
      await page.locator('.practice-shadowing').click()
      await page.getByRole('button', { name: 'Food', exact: true }).click()
      await page.getByRole('button', { name: 'Unlimited', exact: true }).click()
      await expect(page.getByText('2 new sentences available')).toBeVisible()
      await page.getByRole('button', { name: 'Start unlimited practice' }).click()
      const lesson = page.locator('.sentence-card h1')
      const first = await lesson.textContent()
      if (!freshFood.includes(first)) throw new Error(`Unexpected first sentence: ${first}`)
      await page.getByRole('button', { name: 'Skip', exact: true }).click()
      await expect(page.getByRole('heading', { name: freshFood.find(text => text !== first), exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Skip', exact: true }).click()
      await expect(page.getByText(/end of the fresh sentences/)).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Session ended' })).toBeVisible()
      await page.getByRole('button', { name: 'New lesson', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Start unlimited practice' })).toBeDisabled()
    }
    await page.close()
  }
} finally {
  await browser.close()
}
