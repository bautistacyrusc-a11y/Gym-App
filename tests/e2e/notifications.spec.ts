import { expect, test } from '@playwright/test'
import { checkPage } from './check.ts'
import { openSetting, signUp } from './helpers.ts'

test('the bell counts what is new, and the page clears it', async ({ page }) => {
  // The same news every time. A new time would make it new again.
  const [before, at] = [3_600_000, 0].map((ago) => new Date(Date.now() - ago).toISOString())
  await page.route('**/api/community/news', (r) =>
    r.fulfill({
      json: {
        news: [
          { type: 'react', post: 'a', name: 'Ana', text: '', at: before },
          { type: 'comment', post: 'a', name: 'Ben', text: 'Strong!', at },
        ],
      },
    }),
  )
  await signUp(page)
  await page.goto('/train/programs')
  await page
    .getByRole('link', { name: /Full-body base/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'Use this plan' }).click()
  const dialog = page.getByRole('dialog')
  for (const box of await dialog.getByRole('checkbox').all()) await box.check()
  await dialog.getByRole('button', { name: 'Start plan' }).click()
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible()
  await page.getByRole('link', { name: 'Notifications, 3 new' }).click()
  await expect(page.getByText('Full body A is planned today')).toBeVisible()
  await expect(page.getByText('Ben commented')).toBeVisible()
  await expect(page.getByText('New', { exact: true })).toHaveCount(3)
  await checkPage(page, 'notifications')
  await page.getByRole('link', { name: /is planned today/ }).click()
  await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible()
  const answer = page.waitForResponse('**/api/community/news')
  await page.reload()
  await answer
  await page.waitForTimeout(500)
  await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible()
})

test('messages stay off without permission, and a test reaches the phone', async ({ page }) => {
  await signUp(page)
  await openSetting(page, 'Notifications')
  // The browser used for tests refuses every notification.
  await page.getByRole('checkbox', { name: 'I have a workout today' }).click()
  await expect(page.getByText('Notifications are blocked for this site.')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'I have a workout today' })).not.toBeChecked()
  await expect(page.getByRole('button', { name: 'Send me a test' })).toHaveCount(0)

  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' })
    PushManager.prototype.getSubscription = () => Promise.resolve(null)
    PushManager.prototype.subscribe = () => Promise.resolve({ options: {}, toJSON: () => ({}) } as unknown as PushSubscription)
  })
  await page.route('**/api/push/device', (r) => r.fulfill({ json: {} }))
  let asked = 0
  await page.route('**/api/push/test', (r) =>
    r.fulfill(++asked === 1 ? { json: { sent: 1 } } : { status: 429, json: { error: 'slow-down' } }),
  )
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  const send = page.getByRole('button', { name: 'Send me a test' })
  await send.click()
  await expect(page.getByText('Sent. It should appear in a moment.')).toBeVisible()
  await send.click()
  await expect(page.getByText('A test was just sent.')).toBeVisible()
  const box = page.getByRole('checkbox', { name: 'News from Clips' })
  const before = await box.isChecked()
  await box.click()
  await expect(box).toBeChecked({ checked: !before })
})

test('older links into Settings still work, and a visitor can read the privacy policy and the terms', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'terms', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Terms of use' })).toBeVisible()
  await checkPage(page, 'terms')
  await page.getByRole('main').getByRole('link', { name: 'privacy policy' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeVisible()
  await expect(page.getByRole('main').getByRole('link', { name: /@/ })).toHaveAttribute('href', /^mailto:/)
  await checkPage(page, 'privacy')
  await signUp(page)
  await page.goto('/settings#sync')
  await expect(page).toHaveURL(/\/settings\/sync$/)
  await page.goto('/settings/nothing')
  await expect(page).toHaveURL(/\/settings$/)
  await expect(page.getByRole('link', { name: /^Contact us/ })).toHaveAttribute('href', /^mailto:.+@/)
  await page.getByRole('link', { name: 'Privacy policy' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
})
