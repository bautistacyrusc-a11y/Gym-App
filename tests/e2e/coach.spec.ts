import { expect, test, type Page } from '@playwright/test'
import { checkPage } from './check.ts'
import { addExercise, goTab, signUp, startEmpty, unfold } from './helpers.ts'

const moving = (page: Page) => page.waitForFunction(() => window.__coach !== undefined, null, { timeout: 45_000 })
const time = (page: Page) => page.evaluate(() => window.__coach!.time)
const open = async (page: Page, name: string) => {
  await page.goto(`/train/library?q=${encodeURIComponent(name)}`)
  await page
    .getByRole('link', { name: new RegExp(`^${name}`) })
    .first()
    .click()
}

test('an exercise shows a moving person, the steps and the muscles it works', async ({ page }) => {
  await signUp(page)
  await open(page, 'Back squat')
  await moving(page)
  const a = await time(page)
  await expect.poll(() => time(page)).not.toBe(a)
  await expect(page.locator('.cue')).not.toBeEmpty()
  await page.getByRole('button', { name: 'Pause' }).click()
  const b = await time(page)
  await page.waitForTimeout(400)
  expect(await time(page)).toBe(b)
  for (const v of ['Front', 'Side', 'Back']) {
    await page.locator('.demo').getByRole('button', { name: v, exact: true }).click()
    await expect(page.locator('.demo').getByRole('button', { name: v, exact: true })).toHaveAttribute('aria-pressed', 'true')
  }
  await expect(page.getByText('Works most')).toBeVisible()
  await expect(page.locator('.steps li')).toHaveCount(4)
  await expect(page.getByText('Heels lifting off the floor')).toBeVisible()
  await checkPage(page, 'exercise')
})

test('How to opens during a workout and closes back to the set', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await page.getByRole('button', { name: 'How to do Bench press' }).click()
  await moving(page)
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Step by step' })).toBeVisible()
  await checkPage(page, 'how to')
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await page.evaluate(() => window.__coach)).toBeUndefined()
})

test('reduced motion starts still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await signUp(page)
  await open(page, 'Conventional deadlift')
  await moving(page)
  const a = await time(page)
  await page.waitForTimeout(400)
  expect(await time(page)).toBe(a)
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(() => time(page)).not.toBe(a)
})

test('a failed download keeps the picture and the steps, and can be tried again', async ({ page }) => {
  await signUp(page)
  await page.route('**/*.glb', (r) => r.abort())
  await open(page, 'Lat pulldown')
  await expect(page.getByText('The demonstration could not be downloaded.')).toBeVisible()
  await expect(page.getByAltText('Lat pulldown, still picture')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Step by step' })).toBeVisible()
  await page.unroute('**/*.glb')
  await page.getByRole('button', { name: 'Try the demonstration again' }).click()
  await moving(page)
})

test('without WebGL the picture and the steps remain', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type.startsWith('webgl') ? null : (real as (...a: unknown[]) => unknown).call(this, type, ...rest)
    } as typeof real
  })
  await signUp(page)
  await open(page, 'Plank')
  await expect(page.getByText('This browser cannot show 3D graphics.')).toBeVisible()
  await expect(page.getByAltText('Plank, still picture')).toBeVisible()
  await expect(page.locator('.steps li').first()).toBeVisible()
})

test('a demonstration seen once plays offline, and others show their steps', async ({ page, context }) => {
  await signUp(page)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.reload()
  await open(page, 'Back squat')
  await moving(page)
  await page.waitForTimeout(500)
  await context.setOffline(true)
  await open(page, 'Front squat')
  await moving(page)
  await expect(page.locator('.steps li').first()).toBeVisible()
})

test('the body, the fat layer and the muscles, and a tap on the body', async ({ page }) => {
  await signUp(page)
  await goTab(page, 'Muscles')
  await page.waitForFunction(() => window.__atlas !== undefined, null, { timeout: 45_000 })
  await unfold(page, 'More ways to look')
  const show = page.getByRole('group', { name: 'Show', exact: true })
  await expect(show.getByRole('button', { name: 'Both' })).toHaveAttribute('aria-pressed', 'true')
  await checkPage(page, 'anatomy with both')
  // The left half is the person. The thigh on the viewer's right is the body's left.
  const canvas = page.locator('.view canvas')
  await canvas.scrollIntoViewIfNeeded()
  await page.waitForTimeout(600)
  const box = (await canvas.boundingBox())!
  await page.mouse.click(box.x + box.width * 0.25 + 17, box.y + box.height * 0.6)
  await expect(page.getByRole('region', { name: 'Selected muscle' }).getByRole('heading', { level: 2 })).toHaveText(
    /^Left .*(quad|thigh|sartorius)/i,
  )
  await show.getByRole('button', { name: 'Fat' }).click()
  await expect(page.getByText('An illustration.')).toBeVisible()
  await expect(page.getByLabel('Muscle layers')).toBeHidden()
  await checkPage(page, 'fat layer')
  await show.getByRole('button', { name: 'Muscles' }).click()
  await expect(page.getByLabel('Muscle layers')).toBeVisible()
})

test('a woman can show the exercises, and the choice is kept', async ({ page }) => {
  await signUp(page)
  await open(page, 'Cable crunch')
  await moving(page)
  const model = page.getByRole('group', { name: 'Model' })
  await expect(model.getByRole('button', { name: 'Man', exact: true })).toHaveAttribute('aria-pressed', 'true')
  const file = page.waitForResponse((r) => /woman\.\w+\.glb$/.test(r.url()), { timeout: 30_000 })
  await model.getByRole('button', { name: 'Woman' }).click()
  expect((await file).ok()).toBe(true)
  await moving(page)
  await checkPage(page, 'demonstration by a woman')
  await page.goto('/anatomy')
  await page.waitForFunction(() => window.__atlas !== undefined, null, { timeout: 45_000 })
  await expect(page.getByRole('group', { name: 'Model' }).getByRole('button', { name: 'Woman' })).toHaveAttribute('aria-pressed', 'true')
  await page.goto('/settings#display')
  await expect(page.getByLabel('Model in the demos')).toHaveValue('woman')
  await page.goto('/settings')
  await expect(page.getByText('Everything is synced.')).toBeVisible({ timeout: 20_000 })
})
