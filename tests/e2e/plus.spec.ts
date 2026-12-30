import { expect, test } from '@playwright/test'
import { checkPage } from './check.ts'
import { signUp, startEmpty } from './helpers.ts'

test('Free has its limits, the trial opens everything, and its end keeps all workouts', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'plus', value: 'on', url: baseURL! }])
  await signUp(page)
  await page.goto('/settings')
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
  await expect(page.locator('#app')).toBeVisible()
  await expect(page.locator('#plus')).toHaveCount(0)
  await page.goto('/plus')
  await expect(page).toHaveURL(/\/$/)
  await page.goto('/workload')
  await expect(page.getByRole('heading', { name: 'Muscle workload' })).toBeVisible()
})

test('local membership from consent through cancellation and expiry', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'plus', value: 'on', url: baseURL! }])
  await signUp(page)
  await page.goto('/plus')
  await page.getByRole('button', { name: /Start 14-day/ }).click()
  await expect(page.getByText('Vigro Plus is on.')).toBeVisible()
  await page.goto('/settings')
  await page.getByRole('link', { name: 'Manage membership' }).click()
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await tap('End test trial')
  await page.getByRole('link', { name: /Subscribe for/ }).click()
  const submit = page.getByRole('button', { name: 'Simulate subscription' })
  await expect(submit).toBeDisabled()
  await checkPage(page, 'checkout')
  await page.getByRole('checkbox').check()
  await submit.click()
  await expect(page.getByText(/Payment pending/)).toBeVisible()
  await page.reload()
  await tap('Simulate confirmation')
  await expect(page.getByText(/Next payment of/)).toBeVisible()
  await checkPage(page, 'membership')
  await tap('Simulate failed renewal')
  await tap('Simulate payment update')
  await page.getByRole('link', { name: 'Cancel renewal' }).click()
  await tap('Confirm cancellation')
  await expect(page.getByText(/No further payments/)).toBeVisible()
  await page.goto('/workload')
  await expect(page.getByRole('heading', { name: 'Muscle workload' })).toBeVisible()
  await page.goto('/plus/manage')
  await tap('Simulate period end')
  await expect(page.getByText(/Your membership ended/)).toBeVisible()
  await page.goto('/workload')
  await expect(page).toHaveURL(/plus\/workload$/)
})
