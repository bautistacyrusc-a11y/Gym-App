import { expect, test } from '@playwright/test'
import { checkPage } from './check.ts'
import { google, newUser, signUp } from './helpers.ts'

test('a visitor tries the muscles, the log, the food and the plans, and signs in to the plan they chose', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pick a muscle. Learn the lift. Log the set.')
  const muscles = page.getByRole('list', { name: 'Muscles' })
  await muscles.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Lat pulldown' })).toBeVisible()
  await page.waitForFunction(() => window.__coach !== undefined, null, { timeout: 30_000 })
  await page.getByRole('button', { name: 'Pull-up' }).click()
  await expect(page.getByRole('heading', { name: 'Pull-up' })).toBeVisible()

  await page.getByRole('navigation', { name: 'Website' }).getByRole('link', { name: 'Workout log' }).click()
  await page.getByLabel('Set 1, kg').fill('')
  await page.getByRole('button', { name: 'Set 1 done' }).click()
  await expect(page.getByRole('alert')).toContainText('Type a weight')
  await page.getByLabel('Set 1, kg').fill('62,5')
  await page.getByRole('button', { name: 'Set 1 done' }).click()
  await expect(page.locator('.site-clock')).toHaveText(/1:(30|29)/)
  await page.getByRole('button', { name: 'Add 15 seconds' }).click()
  await expect(page.locator('.site-clock')).toHaveText(/1:4\d/)
  for (const n of [2, 3]) await page.getByRole('button', { name: `Set ${n} done` }).click()
  // 62.5 × 8 + 60 × 8 + 60 × 7
  await expect(page.getByText('You lifted 1,400 kg in total.')).toBeVisible()

  await page.route('https://open.spotify.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>player</title>' }))
  const link = page.getByLabel('Link to a playlist, album or song')
  await link.fill('https://example.com/song')
  await page.getByRole('button', { name: 'Show the player' }).click()
  await expect(page.getByRole('alert')).toContainText('That link has no player.')
  await link.fill('https://open.spotify.com/playlist/37i9dQZF1DX76Wlfdnj7AP')
  await page.getByRole('button', { name: 'Show the player' }).click()
  await expect(page.locator('iframe[title="Spotify player"]')).toHaveAttribute('src', /open\.spotify\.com\/embed\/playlist/)

  await page.getByLabel('Search foods').fill('kanin toyo')
  await page.getByRole('button', { name: /^Rice with soy sauce and oil/ }).click()
  const plate = page.getByRole('group', { name: 'Your plate' })
  await expect(plate.locator('dd').first()).not.toHaveText('0')
  await plate.getByRole('button', { name: 'Take off Rice with soy sauce and oil' }).click()
  await expect(plate.locator('dd').first()).toHaveText('0')

  await page.getByRole('button', { name: 'Get fitter' }).click()
  await page.getByRole('button', { name: 'No equipment' }).click()
  await expect(page.getByRole('heading', { name: 'Aerobic base' })).toBeVisible()
  await page.getByRole('link', { name: 'Use this plan' }).click()
  await google(page, newUser())
  await page.getByRole('button', { name: 'Skip the questions' }).click()
  await expect(page.getByRole('heading', { name: 'Aerobic base' })).toBeVisible()
})

test('the website stays open to someone who is signed in, and a failed 3D download keeps the pictures', async ({ page }) => {
  await signUp(page)
  await page.route('**/coach/*.glb', (r) => r.abort())
  await page.goto('/about')
  await expect(page.getByText('The steps still apply.')).toBeVisible()
  await expect(page.getByAltText('Back squat, still picture')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Continue with Google' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Open my log' }).first().click()
  await expect(page.getByRole('heading', { name: 'Pick a plan' })).toBeVisible()
})

for (const [width, height] of [
  [360, 740],
  [820, 1180],
  [1000, 800],
  [1440, 900],
] as const)
  test(`the website fits and is accessible at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Play' })).toBeVisible({ timeout: 30_000 })
    await checkPage(page, 'website')
    if (width < 1000) {
      const menu = page.getByRole('button', { name: 'Menu' })
      await menu.click()
      await checkPage(page, 'menu')
      await page.keyboard.press('Escape')
      await expect(menu).toHaveAttribute('aria-expanded', 'false')
      await menu.click()
      await page.getByRole('navigation', { name: 'Website' }).getByRole('link', { name: 'Plans' }).click()
      await expect(page.getByRole('heading', { name: 'Your week, planned' })).toBeInViewport()
    }
    for (const p of ['privacy', 'credits']) {
      await page.goto(`/${p}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForTimeout(300)
      await checkPage(page, p)
    }
  })
