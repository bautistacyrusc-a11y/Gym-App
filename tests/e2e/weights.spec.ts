import { expect, test } from '@playwright/test'
import { checkPage } from './check.ts'
import { done, finish, setField, signUp, synced } from './helpers.ts'

test('the six-day plan says how much weight to use, and the log takes over from there', async ({ page }) => {
  await signUp(page)
  await page.goto('/train/programs?discipline=powerlifting')
  await page.getByRole('link', { name: /^Power and muscle/ }).click()
  await page.getByRole('button', { name: 'Use this plan' }).click()
  const dialog = page.getByRole('dialog')
  for (const [lift, kg] of [
    ['Squat', '100'],
    ['Bench press', '80'],
    ['Deadlift', '120'],
  ] as const) {
    await dialog.getByRole('textbox', { name: `${lift}, kg` }).fill(kg)
    await dialog.getByRole('textbox', { name: `${lift}, reps` }).fill('5')
  }
  for (const box of await dialog.getByRole('group', { name: 'Training days' }).getByRole('checkbox').all()) await box.check()
  await checkPage(page, 'use a plan with weights')
  await dialog.getByRole('button', { name: 'Start plan' }).click()

  // Today: the first session with its weights and plates.
  const squat = page.getByRole('listitem').filter({ hasText: 'Back squat' }).first()
  await expect(squat).toContainText('95 kg')
  await expect(squat).toContainText('25 + 10 + 2.5 on each side')
  await checkPage(page, 'today with weights')
  await page.getByRole('button', { name: 'Start workout' }).click()

  // Warm-ups climb, then the heavy set, then lighter ones.
  for (const [set, kg] of ['37.5', '55', '75', '95', '85', '85', '85'].entries())
    await expect(setField(page, 'Back squat', set + 1, 'kg')).toHaveValue(kg)
  await expect(page.locator('.plates')).toContainText('5 + 2.5 + 1.25 on each side')
  await checkPage(page, 'workout with plates')
  for (let set = 1; set <= 7; set++) {
    if (set === 4) {
      await setField(page, 'Back squat', set, 'kg').fill('97.5')
      await setField(page, 'Back squat', set, 'reps').fill('5')
      await expect(page.locator('.plates')).toContainText('25 + 10 + 2.5 + 1.25 on each side')
    }
    await done(page, 'Back squat', set).click()
    await expect(done(page, 'Back squat', set)).toHaveAttribute('aria-pressed', 'true')
  }
  await finish(page)
  await synced(page)

  // What was lifted now counts, until new weights are worked out. The entered limit is still the higher one.
  await page.goto('/train/programs')
  await page
    .getByRole('link', { name: /^Power and muscle/ })
    .first()
    .click()
  await expect(squat).toContainText('97.5 kg')
  await page.getByRole('button', { name: 'My weights' }).click()
  await expect(dialog.getByRole('textbox', { name: 'Squat, kg' })).toHaveValue('116.7')
  await expect(dialog.getByRole('textbox', { name: 'Squat, reps' })).toHaveValue('1')
  await dialog.getByRole('textbox', { name: 'Squat, kg' }).fill('120')
  await dialog.getByRole('textbox', { name: 'Squat, reps' }).fill('5')
  await dialog.getByRole('button', { name: 'Work out my weights' }).click()
  await expect(squat).toContainText('115 kg')
})

test('someone who does not know their numbers gets light ones from their body weight', async ({ page }) => {
  await signUp(page)
  await page.goto('/train/programs?discipline=powerlifting')
  await page.getByRole('link', { name: /^Power and muscle/ }).click()
  await page.getByRole('button', { name: 'Use this plan' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'I do not know' }).click()
  await dialog.getByLabel('Your body weight, kg').fill('70')
  await checkPage(page, 'guess the weights')
  await dialog.getByRole('button', { name: 'Fill in light starting weights' }).click()
  await expect(dialog.getByRole('textbox', { name: 'Bench press, kg' })).toHaveValue('30')
  // Today is then the first training day, whatever day it is.
  for (const box of await dialog.getByRole('group', { name: 'Training days' }).getByRole('checkbox').all()) await box.check()
  await dialog.getByRole('button', { name: 'Start plan' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Back squat' }).first()).toContainText('on each side')
})
