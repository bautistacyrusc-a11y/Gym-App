import { expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

export interface TestUser {
  email: string
  password: string
}
/** A fresh account per test. The domain is reserved, so no mail can reach a real person. */
export const newUser = (): TestUser => ({ email: `e2e-${randomUUID()}@example.com`, password: `pw-${randomUUID()}` })

export async function signUp(page: Page, user = newUser()): Promise<TestUser> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill(user.password)
  await page.getByRole('button', { name: 'Create an account' }).click()
  await expect(page.getByRole('heading', { name: 'Pick a first program' })).toBeVisible()
  return user
}
export async function signIn(page: Page, user: TestUser) {
  await page.goto('/')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill(user.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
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

export async function goTab(page: Page, name: 'Today' | 'Train' | 'Anatomy' | 'Progress') {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click()
}
export async function synced(page: Page) {
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByText('Everything is synced.')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Back' }).click()
}
export const startEmpty = (page: Page) => page.getByRole('button', { name: 'Start empty session' }).click()
