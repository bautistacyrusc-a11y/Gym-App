import { expect, test } from '@playwright/test'
import { done, finish, goTab, setField, signUp } from './helpers.ts'

test('sign up, choose a program, train, finish, reload and find the history', async ({ page }) => {
  await signUp(page)
  await page.getByRole('link', { name: /Full-body base/ }).click()
  await page.getByRole('button', { name: 'Use this program' }).click()
  const dialog = page.getByRole('dialog')
  // Train on every day, so the first session is today whatever the date is.
  for (const box of await dialog.getByRole('checkbox').all()) await box.check()
  await dialog.getByRole('button', { name: 'Start program' }).click()
  await expect(page.getByRole('heading', { name: 'Full body A' })).toBeVisible()
  await page.getByRole('button', { name: 'Start workout' }).click()
  await setField(page, 'Back squat', 3, 'kg').fill('80')
  await setField(page, 'Back squat', 3, 'reps').fill('5')
  await done(page, 'Back squat', 3).click()
  await expect(done(page, 'Back squat', 3)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('region', { name: 'Rest timer' })).toBeVisible()
  await goTab(page, 'Today')
  await expect(page.getByRole('link', { name: 'Resume workout' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start workout' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Resume workout' }).click()
  await finish(page)
  await page.reload()
  await goTab(page, 'Progress')
  await page.getByRole('link', { name: /Full body A/ }).click()
  await expect(page.getByText('80 kg × 5').first()).toBeVisible()
})
