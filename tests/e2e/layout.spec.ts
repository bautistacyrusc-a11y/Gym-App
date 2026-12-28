import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { addExercise, done, finish, logSet, setField, signUp, startEmpty } from './helpers.ts'

const ROUTES = [
  '/',
  '/train/programs',
  '/train/library',
  '/train/routines',
  '/anatomy',
  '/progress/history',
  '/progress/records',
  '/progress/trends',
  '/progress/measurements',
  '/progress/goals',
  '/settings',
]

async function checkPage(page: Page, name: string) {
  // Otherwise a control that happens to be half under the fixed header counts as small.
  await page.evaluate(() => scrollTo(0, 0))
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect.soft(wide, `${name} does not scroll sideways`).toBeLessThanOrEqual(0)
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a[href], select, input, textarea, summary')].flatMap((el) => {
      // A checkbox is operated through its label. Points in a chart repeat the table below it.
      const box = (el.closest('label') ?? el).getBoundingClientRect()
      if (!box.width || el.closest('svg, p') || el.classList.contains('skip')) return []
      return box.width < 43.5 || box.height < 43.5
        ? [`${el.tagName} ${el.textContent || el.getAttribute('aria-label')} ${box.width}×${box.height}`]
        : []
    }),
  )
  expect.soft(small, `${name} has 44 px targets`).toEqual([])
  // Axe is typed against another release of the same page API.
  const axe = await new AxeBuilder({ page: page as never }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
  expect
    .soft(
      axe.violations.map(
        (v) =>
          `${v.id}: ${v.nodes
            .map((n) => n.target.join(' '))
            .slice(0, 3)
            .join(', ')}`,
      ),
      name,
    )
    .toEqual([])
}

for (const [label, width, height] of [
  ['small phone', 360, 740],
  ['phone', 390, 844],
  ['tablet', 820, 1180],
  ['desktop', 1440, 900],
] as const)
  for (const scheme of ['light', 'dark'] as const)
    test(`${label}, ${scheme}: every screen fits, with contrast and target sizes`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await signUp(page)
      // New accounts start dark. The device setting is followed once it is chosen.
      await page.getByRole('link', { name: 'Settings' }).click()
      await page.getByLabel('Theme').selectOption('system')
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme)
      await page.getByRole('button', { name: 'Back' }).click()
      await checkPage(page, 'new user')
      await startEmpty(page)
      await addExercise(page, "Farmer's walk")
      await addExercise(page, 'Clean and jerk')
      await addExercise(page, 'Bench press')
      await logSet(page, 'Bench press', 1, { kg: '102.5', reps: '5' })
      await checkPage(page, 'active session')
      await finish(page)
      await checkPage(page, 'summary')
      for (const r of ROUTES) {
        await page.goto(r)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        if (r === '/anatomy') await page.waitForFunction(() => window.__atlas !== undefined, null, { timeout: 45_000 })
        else await page.waitForTimeout(250)
        await checkPage(page, r)
      }
    })

test('the largest text size keeps logging usable on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await signUp(page)
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByLabel('Text size').selectOption('1.5')
  await page.getByRole('button', { name: 'Back' }).click()
  await startEmpty(page)
  await addExercise(page, "Farmer's walk")
  await checkPage(page, 'large text')
  await logSet(page, "Farmer's walk", 1, { 'kg per hand': '40', metres: '20', time: '18' })
  for (const f of ['kg per hand', 'metres', 'time'])
    expect(await setField(page, "Farmer's walk", 2, f).evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `${f} is not cut off`).toBe(
      true,
    )
})

test('an open keyboard covers neither the row being filled in nor its Done button', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  for (const e of ['Bench press', 'Back squat', 'Conventional deadlift']) await addExercise(page, e)
  await logSet(page, 'Bench press', 1, { kg: '80', reps: '5' })
  // A phone keyboard takes about 300 px, and Chrome on Android resizes the page for it.
  await setField(page, 'Conventional deadlift', 3, 'kg').click()
  await page.setViewportSize({ width: 390, height: 500 })
  await page.waitForTimeout(500)
  for (const el of [setField(page, 'Conventional deadlift', 3, 'kg'), done(page, 'Conventional deadlift', 3)])
    expect(
      await el.evaluate((n) => {
        const r = n.getBoundingClientRect()
        const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return at !== null && (n === at || n.contains(at))
      }),
    ).toBe(true)
})

test('a set can be logged with the keyboard alone', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await setField(page, 'Bench press', 1, 'kg').focus()
  await page.keyboard.type('80')
  await page.keyboard.press('Tab')
  await page.keyboard.type('5')
  await page.keyboard.press('Tab')
  await expect(done(page, 'Bench press', 1)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(done(page, 'Bench press', 1)).toHaveAttribute('aria-pressed', 'true')
})
