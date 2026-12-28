import { expect, test, type Page } from '@playwright/test'
import { addExercise, goTab, logSet, signUp, startEmpty, unfold } from './helpers.ts'

const ready = (page: Page) => page.waitForFunction(() => window.__atlas !== undefined, null, { timeout: 45_000 })
const panel = (page: Page) => page.getByRole('region', { name: 'Selected muscle' })
/** Clicks the model itself, where the given structure is really visible. */
async function tap(page: Page, muscle: string, side: 'left' | 'right') {
  await page.locator('.view canvas').scrollIntoViewIfNeeded()
  await page.waitForTimeout(700)
  const at = await page.evaluate(([m, s]) => window.__atlas!.scene.locate(m!, s as 'left'), [muscle, side])
  expect(at, `${side} ${muscle} is visible`).not.toBeNull()
  await page.mouse.click(at!.x, at!.y)
}
const pick = async (page: Page, q: string, name: RegExp) => {
  await unfold(page, 'All muscles by name')
  await page.getByLabel('Search muscles').fill(q)
  await page.getByRole('region', { name: 'Muscle index' }).getByRole('button', { name }).first().click()
}

test('latissimus dorsi, pulldown, today, and back to the muscle', async ({ page }) => {
  await signUp(page)
  await goTab(page, 'Muscles')
  await ready(page)
  await pick(page, 'latissimus', /^Lats/)
  await expect(panel(page).getByRole('heading', { level: 2 })).toContainText(/latissimus|lats/i)
  const url = page.url()
  const more = panel(page).getByRole('button', { name: /Show all/ })
  if (await more.isVisible()) await more.click()
  await panel(page)
    .getByRole('link', { name: /^Lat pulldown/ })
    .first()
    .click()
  await page.getByRole('button', { name: /to today's session/ }).click()
  await expect(page.getByRole('link', { name: 'Open session' })).toBeVisible()
  await goTab(page, 'Muscles')
  await expect(page).toHaveURL(url)
  await expect(panel(page).getByRole('heading', { level: 2 })).toContainText(/latissimus|lats/i)

  await goTab(page, 'Today')
  await page.getByRole('link', { name: 'Resume workout' }).click()
  await logSet(page, 'Lat pulldown', 1, { kg: '50', reps: '10' })
  await page
    .getByRole('button', { name: /Lat pulldown/ })
    .filter({ hasNot: page.locator('input') })
    .first()
    .waitFor()
  await page.goto(url)
  await ready(page)
  // Sets count from finished sessions, so nothing has been added yet.
  await expect(panel(page).locator('.direct')).toHaveText('0')
})

test('both sides, a deep muscle, layers, isolate, hide and restore', async ({ page }) => {
  await signUp(page)
  await goTab(page, 'Muscles')
  await ready(page)
  await unfold(page, 'More ways to look')
  for (const side of ['left', 'right'] as const) {
    await page.getByRole('group', { name: 'Turn the body to' }).getByRole('button', { name: 'Front' }).click()
    const id = 'rectus-femoris'
    await tap(page, id, side)
    await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText(
      new RegExp(`^${side === 'left' ? 'Left' : 'Right'} front quad`, 'i'),
    )
  }
  // Seen from the front, the body's left is on the viewer's right.
  const x = await page.evaluate(() => (['left', 'right'] as const).map((s) => window.__atlas!.scene.locate('rectus-femoris', s)?.x ?? 0))
  expect(x[0]).toBeGreaterThan(x[1]!)
  await page.getByRole('group', { name: 'Turn the body to' }).getByRole('button', { name: 'Back' }).click()

  await pick(page, 'piriformis', /piriformis/i)
  await expect(panel(page)).toContainText('Deep layer')
  await page.getByLabel('Layers').selectOption('3')
  await page.getByRole('button', { name: 'Isolate' }).click()
  await tap(page, 'piriformis', 'right')
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText(/^Right piriformis/i)
  await page.getByRole('button', { name: 'Hide' }).click()
  await expect(page.getByRole('button', { name: 'Restore 1' })).toBeEnabled()
  await page.getByRole('button', { name: 'Restore 1' }).click()
  await expect(page.getByRole('button', { name: 'Restore', exact: true })).toBeDisabled()
})

test('from a logged exercise to its muscles, with named roles', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await logSet(page, 'Bench press', 1, { kg: '80', reps: '5' })
  await page.getByRole('button', { name: 'Finish' }).click()
  await page.getByRole('button', { name: 'Remove them and finish' }).click()
  await page.getByRole('link', { name: 'Show muscles of Bench press' }).click()
  await ready(page)
  await expect(page.locator('.legend')).toContainText('Works most')
  await expect(page.locator('.legend')).toContainText('Also helps')
  await expect(page.getByText('They do not say how strongly')).toBeVisible()
  await page.locator('.btn.quiet', { hasText: /^Chest$/ }).click()
  await expect(panel(page).locator('.direct')).toHaveText('1')
  await expect(panel(page).getByRole('link', { name: /Bench press.*80 × 5/ })).toBeVisible()
})

test('an exercise opens on the side its main muscles are on', async ({ page }) => {
  await signUp(page)
  for (const [name, side] of [
    ['Romanian deadlift', 'Back'],
    ['Bench press', 'Front'],
  ] as const) {
    await page.goto(`/train/library?q=${encodeURIComponent(name)}`)
    await page
      .getByRole('link', { name: new RegExp(`^${name}`) })
      .first()
      .click()
    await page.getByRole('link', { name: 'Show muscles' }).click()
    await ready(page)
    await unfold(page, 'More ways to look')
    const turn = page.getByRole('group', { name: 'Turn the body to' })
    await expect(turn.getByRole('button', { name: side, exact: true })).toHaveAttribute('aria-pressed', 'true')
  }
})

test('a failed model download leaves the index, the reference views and the log usable', async ({ page }) => {
  await signUp(page)
  await page.route('**/*.glb', (r) => r.abort())
  await goTab(page, 'Muscles')
  await expect(page.getByText('The model could not be downloaded.')).toBeVisible()
  await expect(page.getByAltText(/from the front/)).toBeVisible()
  await pick(page, 'soleus', /soleus/i)
  await expect(panel(page)).toBeVisible()
  await page.unroute('**/*.glb')
  await page.getByRole('button', { name: 'Try the 3D model again' }).click()
  await ready(page)
  await goTab(page, 'Today')
  await startEmpty(page)
  await addExercise(page, 'Bench press')
})

test('without WebGL the reference views take over', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith('webgl') ? null : (real as (...a: unknown[]) => unknown).call(this, type, ...rest)
    } as typeof real
  })
  await signUp(page)
  await goTab(page, 'Muscles')
  await expect(page.getByText('This browser cannot show 3D graphics.')).toBeVisible()
  await expect(page.getByAltText(/from the back/)).toBeVisible()
})

test('the model stays available offline after one visit and is not fetched before', async ({ page, context }) => {
  const fetched: string[] = []
  page.on('request', (r) => /\.glb|\/assets\/3d\/|\/coach\//.test(r.url()) && fetched.push(r.url()))
  await signUp(page)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.reload()
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  expect(fetched).toEqual([])
  await goTab(page, 'Muscles')
  await ready(page)
  await page.waitForTimeout(500)
  await context.setOffline(true)
  await page.reload()
  await ready(page)
})

test('scrolling beside and below the viewer moves the page, not the model', async ({ page }) => {
  await signUp(page)
  await goTab(page, 'Muscles')
  await ready(page)
  await page.mouse.move(195, 640)
  await page.mouse.wheel(0, 400)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200)
})

test('a part of the body lists its exercises here and in the library', async ({ page }) => {
  await signUp(page)
  await goTab(page, 'Muscles')
  await page.getByRole('button', { name: 'Back', exact: true }).last().click()
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('Lats')
  await panel(page)
    .getByRole('button', { name: /Show all/ })
    .click()
  await expect(panel(page).getByRole('link', { name: /^Lat pulldown/ })).toBeVisible()
  await page.goto('/train/library')
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('link', { name: /^Lat pulldown/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Bench press/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Chest', exact: true })).toBeVisible()
})
