import { expect, test, type Page } from '@playwright/test'
import { checkPage } from './check.ts'
import { signUp, synced } from './helpers.ts'

/** A Saturday, so the week has days behind it and days to come. Monday is the 8th. */
const NOW = new Date('2027-03-13T10:00:00Z')
const dialog = (page: Page) => page.getByRole('dialog')

/** White rice by the gram, 1.3 calories each. */
async function rice(page: Page, date: string, grams: number) {
  await page.goto(`/food?d=${date}`)
  await page.getByRole('button', { name: 'Add to lunch' }).click()
  await dialog(page).getByLabel('Search foods').fill('white rice')
  await dialog(page)
    .getByRole('button', { name: /^White rice, cooked/ })
    .first()
    .click()
  await dialog(page).getByRole('button', { name: 'Grams' }).click()
  await dialog(page).getByRole('textbox', { name: 'Grams' }).fill(String(grams))
  await dialog(page).getByRole('button', { name: 'Add to lunch' }).click()
  await expect(dialog(page).getByRole('status')).toContainText('added')
}

test('a goal weight shows its weeks and calories, and a week evens out', async ({ page }) => {
  await page.clock.setFixedTime(NOW)
  await signUp(page)
  await page.goto('/food/goal')
  await page.getByRole('button', { name: 'Set my goal weight' }).click()
  const d = dialog(page)
  await d.getByRole('button', { name: 'Lose fat' }).click()
  await d.getByLabel('Male', { exact: true }).check()
  await d.getByLabel('Age').fill('30')
  await d.getByLabel('Weight, kg').fill('80')
  await d.getByLabel('Height, cm').fill('180')
  await d.getByLabel(/^Active/).check()
  const wish = d.getByLabel('I want to reach, kg')
  await wish.fill('85')
  await expect(d).toContainText('choose a goal below what you weigh now')
  await wish.fill('50')
  await expect(d).toContainText('is the lowest healthy weight')
  await wish.fill('75')
  await expect(d.getByRole('status')).toContainText(/16,100 a week.*about 13 weeks/)
  await d.getByRole('button', { name: /^Fast/ }).click()
  await expect(d.getByLabel('Calories')).toHaveValue('2050')
  await expect(d.getByRole('status')).toContainText(/about 8 weeks/)
  await d.getByRole('button', { name: /^Steady/ }).click()
  await checkPage(page, 'target with a goal weight')
  await d.getByRole('button', { name: 'Save my target' }).click()

  await expect(page.getByRole('heading', { name: 'Down to 75 kg' })).toBeVisible()
  await expect(page.locator('.verdict')).toContainText('About 13 weeks')
  await expect(page.locator('.ledger')).toContainText('You eat each day2,300')
  await expect(page.locator('.ledger')).toContainText('Less each week3,220')
  await expect(page.getByText(/is about 38,500 calories in all/)).toBeVisible()
  await checkPage(page, 'goal')
  // The same goal is under Progress.
  await page.goto('/progress/goals')
  await expect(page.getByRole('heading', { name: 'Weigh 75 kg' })).toBeVisible()

  // A target gives ideas for the meal. Other ideas are one tap away, and one can be eaten at once.
  await page.goto('/food?add=dinner')
  const ideas = dialog(page).locator('.tiles.foods').first().getByRole('button')
  await expect(dialog(page).getByText('You have 2,300 calories left. These fit.')).toBeVisible()
  await expect(ideas).toHaveCount(6)
  const first = await ideas.allTextContents()
  await dialog(page).getByRole('button', { name: 'Show other ideas' }).click()
  await expect.poll(() => ideas.allTextContents()).not.toEqual(first)
  await checkPage(page, 'ideas')
  await dialog(page).getByRole('button', { name: 'Gym meals' }).click()
  await dialog(page)
    .getByRole('button', { name: /^Chicken breast with rice \d/ })
    .click()
  await expect(dialog(page)).toContainText('52 g protein')
  await page.keyboard.press('Escape')

  // Two days over, two days under: 2,600, 2,600, 2,002 and 2,002 against 2,300.
  for (const [date, grams] of [
    ['2027-03-08', 2000],
    ['2027-03-09', 2000],
    ['2027-03-10', 1540],
    ['2027-03-11', 1540],
  ] as const)
    await rice(page, date, grams)
  await page.goto('/food/week')
  await expect(page.locator('.verdict')).toContainText('On target')
  await expect(page.locator('.sums')).toHaveText('Too much+600Too little−596Together+4')
  await expect(page.getByRole('link', { name: 'Monday 8 Mar, 2,600 calories, 300 over' })).toBeVisible()
  await expect(page.getByText('16,100')).toBeVisible()
  await checkPage(page, 'week')
  await page.getByRole('button', { name: 'Week before' }).click()
  await expect(page.getByRole('heading', { name: 'Last week' })).toBeVisible()
  await expect(page.getByText('No food was logged this week.')).toBeVisible()
  await page.getByRole('button', { name: 'Week after' }).click()

  // Today goes past the target: the ring is full and a second lap shows what is too much.
  await rice(page, '2027-03-13', 2200)
  await dialog(page).getByRole('button', { name: 'Done' }).click()
  await expect(page.locator('.ring')).toContainText('+560')
  await expect(page.locator('.ring')).toContainText('calories over')
  await expect(page.locator('.ring .lap')).toHaveCount(1)
  await expect(page.locator('.nutrient').filter({ hasText: 'Carbs' })).toContainText(/\+\d+ g/)
  await checkPage(page, 'a day over the target')
  await page.goto('/food/week')
  await expect(page.locator('.verdict')).toContainText('564 calories over')
  await expect(page.getByText(/Eat about 2,070 on the day that is left/)).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('link', { name: /^This week 564 over/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /^80 to 75 kg about 13 weeks/ })).toBeVisible()
  await checkPage(page, 'today with the week')

  // Opening and saving again changes nothing. Staying the same puts the goal away.
  await page.goto('/food/goal')
  await page.getByRole('button', { name: 'Change my goal' }).click()
  await expect(wish).toHaveValue('75')
  await expect(d.getByLabel('Calories')).toHaveValue('2300')
  await d.getByRole('button', { name: 'Stay the same' }).click()
  await expect(wish).toBeHidden()
  await d.getByRole('button', { name: 'Save my target' }).click()
  await expect(page.getByRole('heading', { name: 'Staying the same' })).toBeVisible()
  await synced(page)
})

test('five or six training days are one tap away', async ({ page }) => {
  await signUp(page)
  await page.goto('/train/programs')
  const days = page.getByRole('group', { name: 'How many days a week?' })
  await expect(days.getByRole('button', { name: '3' })).toHaveAttribute('aria-pressed', 'true')
  await days.getByRole('button', { name: '5' }).click()
  await expect(days.getByRole('button', { name: '5' })).toHaveAttribute('aria-pressed', 'true')
  await checkPage(page, 'plans for five days')
  await page.getByRole('link', { name: /^Five-day muscle builder/ }).click()
  await page.getByRole('button', { name: 'Use this plan' }).click()
  const training = dialog(page).getByRole('group', { name: 'Training days' })
  await expect(training.getByRole('checkbox', { checked: true })).toHaveCount(5)
  for (const box of await training.getByRole('checkbox').all()) await box.check()
  await dialog(page).getByRole('button', { name: 'Start plan' }).click()
  await expect(page.getByRole('heading', { name: 'Upper body' })).toBeVisible()
  await expect(page.getByText('Machine chest press').first()).toBeVisible()
  await page.getByRole('link', { name: 'Change how many days I train' }).click()
  await days.getByRole('button', { name: '6' }).click()
  await expect(page.getByText('Your plan now has 7 days a week.')).toBeVisible()
  await expect(page.getByRole('link', { name: /6 days a week/ }).first()).toBeVisible()
  await synced(page)
})
