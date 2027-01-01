import { expect, test } from '@playwright/test'
import { checkPage } from './check.ts'
import { addExercise, finish, goTab, logSet, signUp, startEmpty } from './helpers.ts'

test('the tools work out their answers and fit on a phone', async ({ page }) => {
  await signUp(page)
  await page.goto('/tools')
  await checkPage(page, 'tools')
  const links = await page
    .getByRole('main')
    .getByRole('link')
    .evaluateAll((l) => l.map((x) => x.getAttribute('href')!))
  expect(links).toHaveLength(12)
  for (const href of links) {
    await page.goto(href)
    await expect(page.locator('section.tool')).toBeVisible()
    await checkPage(page, href)
  }

  await page.goto('/tools/max')
  await page.getByLabel('Weight, kg').fill('80')
  await expect(page.getByText('About 93.3')).toBeVisible()
  await page.goto('/tools/points')
  await page.getByLabel('Male', { exact: true }).check()
  await page.getByLabel('Body weight, kg').fill('100')
  await page.getByLabel(/Squat \+ bench/).fill('700')
  await expect(page.getByRole('row', { name: /Wilks/ })).toContainText('426')
  await page.goto('/tools/units')
  await page.getByLabel('Pounds').fill('225')
  await expect(page.getByLabel('Kilograms')).toHaveValue('102.06')
  await page.goto('/tools/pace')
  await page.getByLabel('Time').fill('25:00')
  await expect(page.getByText('5:00 /km')).toBeVisible()
  await page.goto('/tools/nothing')
  await expect(page).toHaveURL(/\/tools$/)
})

test('the interval timer runs through its rounds and survives a reload', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-03-13T10:00:00Z') })
  await signUp(page)
  await page.goto('/tools/intervals')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByText('Get ready')).toBeVisible()
  await page.clock.runFor(12_000)
  await expect(page.getByText('Work', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Round 1 of 8')).toBeVisible()
  await page.clock.runFor(20_000)
  await expect(page.getByText('Rest', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Pause' }).click()
  const left = await page.getByRole('timer').textContent()
  await page.clock.runFor(30_000)
  await expect(page.getByRole('timer')).toHaveText(left!)
  await page.getByRole('button', { name: 'Go on' }).click()
  await page.clock.runFor(240_000)
  await expect(page.getByText('Done', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Back to the start' }).click()
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible()
})

test('a finished workout fills the calendar and the muscle map, and the rest timer goes both ways', async ({ page }) => {
  await signUp(page)
  await startEmpty(page)
  await addExercise(page, 'Bench press')
  await logSet(page, 'Bench press', 1, { kg: '80', reps: '5' })
  const timer = page.getByRole('region', { name: 'Rest timer' })
  const left = async () => {
    const [m, s] = (await timer.locator('output').textContent())!.split(':').map(Number)
    return m! * 60 + s!
  }
  const before = await left()
  await timer.getByRole('button', { name: 'Take off 15 seconds' }).click()
  await expect.poll(left).toBeLessThanOrEqual(before - 15)
  await timer.getByRole('button', { name: 'Add 15 seconds' }).click()
  await expect.poll(left).toBeGreaterThan(before - 15)
  await finish(page)
  await goTab(page, 'Progress')
  await page
    .getByRole('region', { name: /\d{4}$/ })
    .getByRole('link')
    .click()
  await expect(page).toHaveURL(/\/progress\/workout\//)
  await goTab(page, 'Muscles')
  await page.getByRole('button', { name: 'My week' }).click()
  await expect(page.getByRole('button', { name: /^Chest ?1 set$/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Calves ?0 sets$/ })).toBeVisible()
  await expect(page.getByText(/not how recovered you are/)).toBeVisible()
  await checkPage(page, 'my week')
})
