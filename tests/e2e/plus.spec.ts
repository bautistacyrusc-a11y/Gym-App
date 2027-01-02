import { expect, test } from '@playwright/test'
import { checkPage } from './check.ts'
import { signUp, startEmpty } from './helpers.ts'

test('Free has its limits, the trial opens everything, and its end keeps all workouts', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'plus', value: 'on', url: baseURL! }])
  await signUp(page)
  await page.goto('/settings/plus')
  await expect(page.locator('#plus')).toContainText('Vigro Free')

  // Three own workouts are free. The fourth leads to Plus.
  const make = async (name: string) => {
    await page.goto('/train/routines')
    await page.getByLabel('New workout').fill(name)
    await page.getByRole('button', { name: 'Create workout' }).click()
  }
  for (const n of ['One', 'Two', 'Three']) {
    await make(n)
    await expect(page).toHaveURL(/\/train\/routines\/.+/)
  }
  await make('Four')
  await expect(page).toHaveURL(/\/plus\/routines$/)

  await page.goto('/progress/trends')
  await page.getByRole('link', { name: /Muscle workload trends/ }).click()
  await expect(page.getByText('Sample, not your data')).toBeVisible()
  await checkPage(page, 'plus')
  await page.goto('/food')
  await page.getByRole('button', { name: 'How much should I eat?' }).click()
  await expect(page).toHaveURL(/\/plus\/nutrition$/)
  await page.goto('/anatomy')
  await page.getByText('More ways to look').click()
  await expect(page.getByLabel('Muscle layers')).toBeHidden()

  await page.goto('/plus')
  await checkPage(page, 'plus')
  await page.getByRole('link', { name: 'Compare plans' }).click()
  await expect(page.getByRole('row', { name: /Own workouts/ })).toContainText('Unlimited')
  await checkPage(page, 'plus')
  await page.getByRole('button', { name: 'Start 14-day free trial' }).click()
  await expect(page.getByText('Vigro Plus is on.')).toBeVisible()

  await make('Four')
  await expect(page).toHaveURL(/\/train\/routines\/.+/)
  await page.goto('/workload')
  await expect(page.getByRole('heading', { name: 'Muscle workload' })).toBeVisible()
  await checkPage(page, 'plus')

  // Fifteen days later.
  await page.clock.setSystemTime(Date.now() + 15 * 86_400_000)
  await page.goto('/plus')
  await expect(page.getByText(/Your free trial ended on/)).toBeVisible()
  await expect(page.getByRole('button', { name: /Start 14-day/ })).toHaveCount(0)
  await page.goto('/train/routines')
  for (const n of ['One', 'Two', 'Three', 'Four']) await expect(page.getByRole('link', { name: new RegExp(`^${n}`) })).toBeVisible()
})

test('while Plus is offered, music is a pasted link and Spotify cannot be connected', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'plus', value: 'on', url: baseURL! }])
  await signUp(page)
  const answer = page.waitForResponse('**/api/music')
  await startEmpty(page)
  expect(await (await answer).json()).toEqual({ clientId: '' })
  const music = page.getByRole('region', { name: 'Music' })
  await expect(music.getByRole('button', { name: 'Paste a Spotify link' })).toBeVisible()
  await expect(music.getByRole('button', { name: 'Connect Spotify' })).toHaveCount(0)
})

test('nothing is limited while Plus is not offered', async ({ page }) => {
  await signUp(page)
  await page.goto('/settings')
  await expect(page.getByRole('link', { name: /^App version/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Your plan/ })).toHaveCount(0)
  await page.goto('/plus')
  await expect(page).toHaveURL(/\/$/)
  await page.goto('/workload')
  await expect(page.getByRole('heading', { name: 'Muscle workload' })).toBeVisible()
})
