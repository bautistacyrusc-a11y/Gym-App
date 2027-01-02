import { expect, test } from '@playwright/test'
import {
  addExercise,
  done,
  finish,
  goTab,
  google,
  logSet,
  newUser,
  openSetting,
  setField,
  signIn,
  signUp,
  startEmpty,
  synced,
} from './helpers.ts'

test('signing in: cancel, sign out, and come back to the same log', async ({ page, context }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Continue with Google' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('alert')).toHaveText('Sign-in was cancelled.')
  const user = await signUp(page)
  await openSetting(page, 'Profile and sign-in')
  await page.getByRole('textbox', { name: 'Name' }).fill('Test lifter')
  await page.getByRole('textbox', { name: 'Name' }).blur()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByText('Everything is synced.')).toBeVisible()
  await page.getByRole('link', { name: /^Profile and sign-in/ }).click()
  // Offline the sign-in cannot be ended, so the log stays instead of coming back by surprise.
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByText('Signing out needs a connection.')).toBeVisible()
  await context.setOffline(false)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('link', { name: 'Continue with Google' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('link', { name: 'Continue with Google' })).toBeVisible()
  await signIn(page, user)
  await openSetting(page, 'Profile and sign-in')
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Test lifter')
})

test('an ended sign-in keeps the log open, and only the same account can resume it', async ({ page, context }) => {
  const user = await signUp(page)
  await startEmpty(page)
  await context.clearCookies()
  await addExercise(page, 'Bench press')
  await logSet(page, 'Bench press', 1, { kg: '80', reps: '5' })
  await page.getByRole('link', { name: 'Sign in' }).click()
  await google(page, newUser())
  await expect(page.getByText('That was a different Google account.')).toBeVisible()
  await expect(done(page, 'Bench press', 1)).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('link', { name: 'Sign in' }).click()
  await google(page, user)
  await expect(done(page, 'Bench press', 1)).toHaveAttribute('aria-pressed', 'true')
  await synced(page)
})

test('build a program with a superset, and train it round by round', async ({ page }) => {
  await signUp(page)
  await page.goto('/train/programs')
  await page.getByRole('button', { name: 'New plan' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('My split')
  await page.getByLabel('Weekly split').selectOption('push_pull_legs')
  await page.getByRole('button', { name: 'Create plan' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'My split' })).toBeVisible()
  await page.getByRole('link', { name: 'Edit Push' }).click()
  for (const name of ['Bench press', 'Lateral raise']) {
    await page.getByRole('button', { name: 'Add exercise' }).click()
    await page.getByRole('dialog').getByRole('searchbox').fill(name)
    await page
      .getByRole('dialog')
      .getByRole('button', { name: new RegExp(`^${name}`) })
      .first()
      .click()
    await expect(page.getByRole('main').getByRole('button', { name: new RegExp(name) })).toBeVisible()
  }
  await page
    .getByRole('main')
    .getByRole('button', { name: /Bench press/ })
    .click()
  await page.getByLabel('Sets', { exact: true }).fill('2')
  await page.getByRole('button', { name: /^Superset with/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click()
  await page.getByRole('button', { name: 'Start workout' }).click()
  await logSet(page, 'Bench press', 1, { kg: '60', reps: '10' })
  // The partner comes next, without rest in between.
  await expect(page.getByRole('region', { name: 'Rest timer' })).toHaveCount(0)
  const raise = page.getByRole('button', { name: /^Lateral raise.*set 1, [a-z-]+, done$/ })
  await expect(page.locator('tr.now').getByRole('button', { name: /done$/ })).toHaveAccessibleName(/Lateral raise.*set 1/)
  await page.getByRole('textbox', { name: /^Lateral raise.*set 1.*kg/ }).fill('8')
  await page.getByRole('textbox', { name: /^Lateral raise.*set 1.*reps/ }).fill('12')
  await raise.click()
  await expect(page.getByRole('region', { name: 'Rest timer' })).toBeVisible()
  await expect(page.locator('tr.now').getByRole('button', { name: /done$/ })).toHaveAccessibleName(/Bench press.*set 2/)
})

test('previous values are offered next time, and a set can be reopened, substituted and removed with undo', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await logSet(page, 'Bench press', 1, { kg: '80', reps: '5' })
  await finish(page)
  await page.getByRole('button', { name: 'Repeat today' }).click()
  await expect(setField(page, 'Bench press', 1, 'kg')).toHaveValue('80')
  await expect(page.getByText('80 × 5').first()).toBeVisible()
  await done(page, 'Bench press', 1).click()
  await expect(done(page, 'Bench press', 1)).toHaveAttribute('aria-pressed', 'true')
  await page.waitForTimeout(700)
  await done(page, 'Bench press', 1).click()
  await expect(done(page, 'Bench press', 1)).toHaveAttribute('aria-pressed', 'false')
  await page.getByRole('button', { name: 'Options for Bench press' }).click()
  await page.getByRole('button', { name: 'Remove exercise' }).click()
  await expect(page.getByRole('heading', { name: 'Bench press' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('heading', { name: 'Bench press' })).toBeVisible()
  await page.getByRole('button', { name: 'Options for Bench press' }).click()
  await page.getByRole('button', { name: 'Substitute' }).click()
  await page.getByRole('dialog').getByRole('searchbox').fill('Dumbbell bench')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Dumbbell bench/ })
    .first()
    .click()
  await expect(page.getByRole('heading', { name: /^Dumbbell bench/ })).toBeVisible()
})

test('a custom exercise with its muscles, and a measurement on the chart', async ({ page }) => {
  await signUp(page)
  await page.goto('/train/library')
  await page.getByRole('button', { name: 'Create your own exercise' }).click()
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Bamboo bar press')
  const add = page.getByLabel('Add a muscle')
  await add.selectOption((await add.getByRole('option', { name: /^Chest \(/ }).getAttribute('value'))!)
  await page.getByRole('button', { name: 'Save exercise' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Bamboo bar press' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Chest' })).toBeVisible()
  await page.goto('/progress/measurements')
  for (const [value, date] of [
    ['82.4', '2026-05-01'],
    ['81.9', '2026-05-08'],
  ] as const) {
    await page.getByRole('button', { name: 'Add measurement' }).click()
    await page.getByLabel('Value, kg').fill(value)
    await page.getByLabel('Date').fill(date)
    await page.getByRole('button', { name: 'Save measurement' }).click()
    await expect(page.getByRole('button', { name: new RegExp(value) })).toBeVisible()
  }
  await page.getByRole('link', { name: 'Chart of Body weight' }).click()
  await expect(page.locator('.chart .dot')).toHaveCount(2)
  await page.locator('.chart a').first().focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog').getByLabel('Value, kg')).toHaveValue('82.4')
})

test('two devices edit the same measurement, and the person decides', async ({ page, browser }) => {
  const user = await signUp(page)
  await page.goto('/progress/measurements')
  await page.getByRole('button', { name: 'Add measurement' }).click()
  await page.getByLabel('Value, kg').fill('80')
  await page.getByRole('button', { name: 'Save measurement' }).click()
  await synced(page)
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const other = await context.newPage()
  await signIn(other, user)
  await goTab(other, 'Progress')
  const change = async (p: typeof page, value: string) => {
    await p.getByRole('navigation', { name: 'Progress sections' }).getByRole('link', { name: 'Body' }).click()
    await p.getByRole('button', { name: /80 kg/ }).click()
    await p.getByLabel('Value, kg').fill(value)
    await p.getByRole('button', { name: 'Save measurement' }).click()
    await expect(p.getByRole('button', { name: new RegExp(`${value} kg`) })).toBeVisible()
  }
  await other.getByRole('navigation', { name: 'Progress sections' }).getByRole('link', { name: 'Body' }).click()
  await expect(other.getByRole('button', { name: /80 kg/ })).toBeVisible()
  await context.setOffline(true)
  await change(other, '82')
  await change(page, '81')
  await synced(page)
  await context.setOffline(false)
  await other.getByRole('link', { name: 'Review' }).click()
  await expect(other.getByText('This was changed on two devices.')).toBeVisible()
  await other.getByRole('button', { name: 'Keep this device' }).click()
  await expect(other.getByText('Everything is synced.')).toBeVisible()
})

test('never claims to be synced while a new change is still on its way', async ({ page }) => {
  await signUp(page)
  await synced(page)
  let slow = 0
  await page.route('**/api/sync/push/measurements', async (r) => {
    slow++
    await new Promise((f) => setTimeout(f, 1500))
    await r.continue()
  })
  await goTab(page, 'Progress')
  await page.getByRole('navigation', { name: 'Progress sections' }).getByRole('link', { name: 'Body' }).click()
  await page.getByRole('button', { name: 'Add measurement' }).click()
  await page.getByLabel('Value, kg').fill('80')
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  await page.evaluate(() => {
    const seen: string[] = []
    Object.assign(window, { seen })
    const look = () => {
      const text = document.querySelector('a[href="/settings/sync"] .small')?.textContent
      if (text && text !== seen.at(-1)) seen.push(text)
      requestAnimationFrame(look)
    }
    look()
  })
  await page.getByRole('button', { name: 'Save measurement' }).click()
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByText('Everything is synced.')).toBeVisible({ timeout: 15_000 })
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen)
  expect(slow).toBe(1)
  expect(seen[0]).not.toContain('Everything is synced')
})
