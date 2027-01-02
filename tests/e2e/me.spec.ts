import { expect, test, type Page } from '@playwright/test'
import { checkPage } from './check.ts'
import { goTab, openSetting, signUp } from './helpers.ts'

/** Rendered pictures of a made-up person. No real face is used. */
const face = (name: string) => `tests/e2e/faces/${name}.jpg`

const standing = (page: Page) => page.waitForFunction(() => window.__coach !== undefined, null, { timeout: 45_000 })
async function makeBody(page: Page) {
  await signUp(page)
  await openSetting(page, 'My 3D body')
  await page.getByRole('button', { name: 'Make my body' }).click()
  await expect(page.getByRole('alert')).toHaveText('Fill in your height and weight.')
  await page.getByLabel(/^Height/).fill('175')
  await page.getByLabel(/^Weight/).fill('92')
  await page.getByRole('button', { name: 'Make my body' }).click()
  await standing(page)
}

test('height and weight make a body that is shown in the app', async ({ page }) => {
  await makeBody(page)
  await expect(page.locator('.bodykg')).toHaveText('92 kg')
  await page.getByLabel('Try another weight').fill('70')
  await expect(page.locator('.bodykg')).toHaveText('70 kg')
  await page.getByRole('button', { name: 'Now', exact: true }).click()
  await expect(page.locator('.bodykg')).toHaveText('92 kg')
  for (const name of ['Side', 'Flex', 'Muscular', 'Woman', 'Curly', 'Black', 'Man', 'Auto']) {
    await page.getByRole('button', { name, exact: true }).click()
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true')
  }
  await expect(page.getByRole('alert')).toHaveCount(0)
  await checkPage(page, 'my body')

  await page.goto('/train/library?q=Back+squat')
  await page
    .getByRole('link', { name: /^Back squat/ })
    .first()
    .click()
  await standing(page)
  await expect(page.getByRole('button', { name: 'Me', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await goTab(page, 'Muscles')
  await expect(page.getByRole('link', { name: 'Change my 3D body' })).toBeVisible()
  await page.waitForFunction(() => window.__atlas !== undefined, null, { timeout: 45_000 })

  await page.goto('/me')
  await page.getByLabel('Show me in the app').click()
  await expect(page.getByLabel('Show me in the app')).not.toBeChecked()
  await page.goto('/train/library?q=Back+squat')
  await page
    .getByRole('link', { name: /^Back squat/ })
    .first()
    .click()
  await expect(page.getByRole('button', { name: 'Me', exact: true })).toHaveAttribute('aria-pressed', 'false')
})

test('a photo becomes a 3D face that never leaves the device', async ({ page, baseURL }) => {
  await makeBody(page)
  const out: string[] = []
  page.on('request', (r) => {
    const url = r.url()
    if (/^(blob|data):/.test(url)) return
    if (!url.startsWith(baseURL!) || r.method() !== 'GET') out.push(`${r.method()} ${url} ${r.postData() ?? ''}`)
  })
  await page.getByRole('button', { name: 'Scan my face' }).click()
  await checkPage(page, 'face scan')
  const input = page.getByLabel('Choose a photo')
  await input.setInputFiles('public/icon-192.png')
  await expect(page.getByRole('alert')).toHaveText('No face was found. Use a clear picture from the front.', { timeout: 45_000 })
  await input.setInputFiles(face('left'))
  await expect(page.getByRole('alert')).toHaveText('Look straight ahead', { timeout: 45_000 })
  await input.setInputFiles(face('front'))
  await expect(page.getByText('Your face is on your 3D body')).toBeVisible({ timeout: 45_000 })
  await page.waitForTimeout(1500)
  expect(out.filter((x) => !x.includes('/api/sync'))).toEqual([])
  expect(out.join()).not.toMatch(/mine|face/)

  await page.reload()
  await standing(page)
  await page.getByRole('button', { name: 'Delete my face' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Scan my face' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Scan my face' })).toBeVisible()
})

test('without a camera a photo is still possible', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'))
  })
  await makeBody(page)
  await page.getByRole('button', { name: 'Scan my face' }).click()
  await page.getByRole('button', { name: 'Use the camera' }).click()
  await expect(page.getByRole('alert')).toContainText('The camera is not allowed')
  await expect(page.getByLabel('Choose a photo')).toBeAttached()
})

test('the camera guides through three sides', async ({ page }) => {
  // A canvas stands in for the camera and shows the three pictures in turn.
  const { readFileSync } = await import('node:fs')
  const pictures = ['front', 'left', 'right'].map((n) => `data:image/jpeg;base64,${readFileSync(face(n)).toString('base64')}`)
  await page.addInitScript((list) => {
    navigator.mediaDevices.getUserMedia = async () => {
      const images = await Promise.all(
        list.map(async (src) => {
          const i = new Image()
          i.src = src
          await i.decode()
          return i
        }),
      )
      const c = document.createElement('canvas')
      c.width = 720
      c.height = 960
      const x = c.getContext('2d')!
      setInterval(() => {
        const step = document.querySelectorAll('.scan-steps [data-done]').length
        x.drawImage(images[Math.min(step, 2)]!, 0, 0)
      }, 40)
      const s = c.captureStream(25)
      Object.assign(window, { __camera: s })
      return s
    }
  }, pictures)
  await makeBody(page)
  await page.getByRole('button', { name: 'Scan my face' }).click()
  await page.getByRole('button', { name: 'Use the camera' }).click()
  await expect(page.getByText('Your face is on your 3D body')).toBeVisible({ timeout: 60_000 })
  // The camera is off again.
  const on = () => (window as unknown as { __camera: MediaStream }).__camera.getTracks().some((t) => t.readyState === 'live')
  expect(await page.evaluate(on)).toBe(false)
})
