import { expect, test } from '@playwright/test'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import pkg from '../../package.json' with { type: 'json' }
import { signUp, synced, openSetting } from './helpers.ts'

test('a new version loads by itself on opening and on return, asks first in use, and can be fetched in Settings', async ({ page }) => {
  await signUp(page)
  await synced(page)
  // The same site at a second address, where the test decides when a new version is out.
  let release = 0
  let down = false
  const site = createServer((request, response) => {
    if (down) return void request.destroy()
    const chunks: Buffer[] = []
    request.on('data', (c: Buffer) => chunks.push(c))
    request.on('end', () => void forward(Buffer.concat(chunks)))
    const forward = async (sent: Buffer) => {
      const headers = {
        origin: 'http://localhost:4173',
        cookie: request.headers.cookie ?? '',
        'x-account': String(request.headers['x-account'] ?? ''),
        'content-type': request.headers['content-type'] ?? '',
      }
      const r = await fetch(`http://localhost:4173${request.url}`, {
        method: request.method,
        headers,
        body: sent.length ? new Uint8Array(sent) : undefined,
      })
      const body = Buffer.from(await r.arrayBuffer())
      response.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? '' })
      response.end(request.url === '/sw.js' ? `${body.toString()}\n// release ${release}` : body)
    }
  })
  await new Promise<void>((ready) => site.listen(0, ready))
  const url = `http://localhost:${(site.address() as AddressInfo).port}/`
  const program = page.getByRole('heading', { name: 'Pick a plan' })
  const news = page.getByText('A new version is ready.')
  try {
    await page.goto(url)
    await expect(program).toBeVisible()
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 15_000 }).toBe(true)
    let loads = 0
    page.on('load', () => loads++)

    // Opened and not touched yet: the page is replaced without a question.
    release = 1
    await page.goto(url)
    await expect.poll(() => loads, { timeout: 15_000 }).toBe(2)
    await expect(program).toBeVisible()

    // In use: the person chooses the moment.
    await page.keyboard.press('Shift')
    release = 2
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(news).toBeVisible({ timeout: 15_000 })
    expect(loads).toBe(2)
    await page.getByRole('button', { name: 'Update', exact: true }).click()
    await expect.poll(() => loads).toBe(3)
    await expect(program).toBeVisible()
    await expect(news).toHaveCount(0)

    // Back from another app, before touching anything.
    await page.keyboard.press('Shift')
    release = 3
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect.poll(() => loads, { timeout: 15_000 }).toBe(4)

    // The button in Settings.
    await openSetting(page, 'App version')
    const app = page.locator('#app')
    await expect(app.getByText(`Vigro ${pkg.version}`)).toBeVisible()
    const button = app.getByRole('button', { name: 'Update app' })
    await button.click()
    await expect(app.getByRole('status')).toHaveText('You have the newest version.')
    expect(loads).toBe(4)
    release = 4
    await button.click()
    await expect.poll(() => loads, { timeout: 15_000 }).toBe(5)
    await expect(app.getByRole('status')).toHaveText('Updated. You have the newest version.')

    // The address for a copy that is too old to update itself.
    release = 5
    await page.goto(`${url}api/update`)
    await expect(page).toHaveURL(url, { timeout: 15_000 })
    await expect(program).toBeVisible()
    const saved = () => page.evaluate(async () => (await (await fetch('/sw.js')).text()).split('release ')[1])
    expect(await saved()).toBe('5')
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state)).toBe('activated')

    await openSetting(page, 'App version')
    down = true
    await button.click()
    await expect(app.getByRole('status')).toContainText('The check did not work.')
  } finally {
    site.close()
    site.closeAllConnections()
  }
})
