import { expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

export interface TestUser {
  email: string
}
/** A fresh account per test. The domain is reserved, so it never belongs to a real person. */
export const newUser = (): TestUser => ({ email: `e2e-${randomUUID()}@example.com` })

/** The local page that stands in for Google. */
export async function google(page: Page, user: TestUser) {
  await expect(page.getByRole('heading', { name: 'Local sign-in' })).toBeVisible()
  await page.getByLabel('Test email').fill(user.email)
  await page.getByRole('button', { name: 'Continue' }).click()
}
/** Through the plain sign-in page, as in the installed app. The website in front of it has its own tests. */
export async function enter(page: Page, user: TestUser) {
  await page.goto('/sign-in')
  await page.getByRole('link', { name: 'Continue with Google' }).click()
  await google(page, user)
}
/** For an account that has already answered or skipped the first questions. */
export async function signIn(page: Page, user: TestUser) {
  await enter(page, user)
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
}
export async function signUp(page: Page, user = newUser()): Promise<TestUser> {
  await enter(page, user)
  await page.getByRole('button', { name: 'Skip the questions' }).click()
  await expect(page.getByRole('heading', { name: 'Pick a plan' })).toBeVisible()
  return user
}

export async function addExercise(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add exercise' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('searchbox').fill(name)
  await dialog
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .first()
    .click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

export const setField = (page: Page, exercise: string, set: number, field: string) =>
  page.getByRole('textbox', { name: new RegExp(`^${exercise}, set ${set}, [a-z-]+, ${field}`) })
export const done = (page: Page, exercise: string, set: number) =>
  page.getByRole('button', { name: new RegExp(`^${exercise}, set ${set}, [a-z-]+, done$`) })

export async function logSet(page: Page, exercise: string, set: number, values: Record<string, string>) {
  for (const [field, value] of Object.entries(values)) await setField(page, exercise, set, field).fill(value)
  await done(page, exercise, set).click()
  await expect(done(page, exercise, set)).toHaveAttribute('aria-pressed', 'true')
}

export async function finish(page: Page) {
  await page.getByRole('button', { name: 'Finish' }).click()
  const remove = page.getByRole('button', { name: 'Remove them and finish' })
  await expect(remove.or(page.getByRole('button', { name: 'Repeat today' }))).toBeVisible()
  if (await remove.isVisible()) await remove.click()
  await expect(page.getByRole('button', { name: 'Repeat today' })).toBeVisible()
}

export async function goTab(page: Page, name: 'Today' | 'Train' | 'Clips' | 'Muscles' | 'Progress') {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click()
}
export async function synced(page: Page) {
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByText('Everything is synced.')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Back' }).click()
}
export const startEmpty = (page: Page) => page.getByRole('button', { name: 'Start empty workout' }).click()
/** Opens one of the folded parts of a page. */
export async function unfold(page: Page, name: string) {
  const summary = page.locator('summary', { hasText: name })
  if (!(await summary.evaluate((el) => (el.parentElement as HTMLDetailsElement).open))) await summary.click()
}
/** Opens one part of Settings from its menu. */
export async function openSetting(page: Page, name: string) {
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Settings' })
    .getByRole('link', { name: new RegExp(`^${name}`) })
    .click()
}
/** From one part of Settings back to where the person was. */
export async function leaveSettings(page: Page) {
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  await page.getByRole('button', { name: 'Back' }).click()
}
