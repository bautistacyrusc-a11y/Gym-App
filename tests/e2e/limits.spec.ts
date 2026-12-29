import { expect, test } from '@playwright/test'
import { checkPage } from './check.ts'
import { addExercise, done, finish, goTab, logSet, setField, signUp, startEmpty } from './helpers.ts'

test('typed limits get goals, a max test and a lifted goal', async ({ page }) => {
  await signUp(page)
  await page.goto('/limits')
  for (const [lift, kg] of [
    ['Squat', '100'],
    ['Bench press', '80'],
    ['Deadlift', '120'],
  ] as const) {
    await page.getByRole('textbox', { name: `${lift}, kg` }).fill(kg)
    await page.getByRole('textbox', { name: `${lift}, reps` }).fill('1')
  }
  await page.getByRole('button', { name: 'Save my numbers' }).click()
  await expect(page.locator('.total')).toContainText('300 kg')
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Goal for Bench press' }).click()
  await expect(dialog.getByLabel('I want to lift, kg')).toHaveValue('85')
  await dialog.getByLabel('I want to lift, kg').fill('82.5')
  await dialog.getByRole('button', { name: 'Save goal' }).click()
  const bench = page.locator('.limits > li').filter({ hasText: 'Bench press' })
  await expect(bench).toContainText('Goal 82.5 kg. You are at 97%.')
  await checkPage(page, 'limits with a goal')

  await page.getByRole('button', { name: 'Test my max' }).click()
  await dialog.getByLabel(/^Squat/).uncheck()
  await dialog.getByLabel(/^Deadlift/).uncheck()
  await expect(dialog.getByText('70 kg, 77.5 kg, 82.5 kg')).toBeVisible()
  await checkPage(page, 'before a max test')
  await dialog.getByRole('button', { name: 'Start the test' }).click()
  for (const [i, kg] of ['70', '77.5', '82.5'].entries()) await expect(setField(page, 'Bench press', i + 4, 'kg')).toHaveValue(kg)
  for (const [i, what] of ['warm-up', 'warm-up', 'warm-up', 'set 1', 'set 2', 'set 3'].entries()) {
    await page.getByRole('button', { name: `Made ${what}`, exact: true }).click()
    await expect(page.getByRole('button', { name: /^Bench press.*made$/, pressed: true })).toHaveCount(i + 1)
  }
  await finish(page)
  await page.goto('/limits')
  await expect(bench).toContainText('You lifted your goal of 82.5 kg.')
  await goTab(page, 'Progress')
  await page.getByRole('navigation', { name: 'Progress sections' }).getByRole('link', { name: 'Goals' }).click()
  await expect(page.getByText('Bench press 82.5 kg')).toBeVisible()
})

test('the last set is all out, stops short under a barbell, and can be turned off', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Lateral raise')
  const cue = page.locator('.allout')
  for (let set = 1; set < 3; set++) await logSet(page, 'Lateral raise', set, { kg: '8', reps: '12' })
  await expect(cue).toContainText('Keep going until you cannot do another good rep.')
  await checkPage(page, 'an all-out set')
  await logSet(page, 'Lateral raise', 3, { kg: '8', reps: '15' })
  await addExercise(page, 'Bench press')
  for (let set = 1; set < 3; set++) await logSet(page, 'Bench press', set, { kg: '60', reps: '8' })
  await expect(cue).toContainText('Stop when only one good rep is left.')
  await finish(page)

  await page.getByRole('link', { name: 'Settings' }).click()
  const push = page.getByLabel('Take the last set all out')
  await push.click()
  await expect(push).not.toBeChecked()
  await page.goto('/')
  await startEmpty(page)
  await addExercise(page, 'Lateral raise')
  await expect(setField(page, 'Lateral raise', 1, 'kg')).toBeVisible()
  await expect(cue).toHaveCount(0)
})

test('a run offers a little further or a little faster, and shows up under endurance', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Run')
  await logSet(page, 'Run', 1, { km: '5', time: '30:00' })
  await finish(page)
  await page.goto('/')
  await page
    .getByRole('button', { name: /Empty workout|Start empty workout/ })
    .first()
    .click()
  await addExercise(page, 'Run')
  const steps = page.getByRole('group', { name: 'A little more than last time' })
  await expect(steps).toContainText('5.5 km in 33:00')
  await checkPage(page, 'steps for a run')
  await steps.getByRole('button', { name: /Go further/ }).click()
  await expect(setField(page, 'Run', 1, 'km')).toHaveValue('5.5')
  await expect(steps).toHaveCount(0)
  await done(page, 'Run', 1).click()
  await finish(page)
  await page.goto('/limits')
  const run = page.locator('.limits > li').filter({ hasText: 'Run' })
  await expect(run).toContainText('5.5 km')
  await expect(run).toContainText('This week 10.5 km')
})
