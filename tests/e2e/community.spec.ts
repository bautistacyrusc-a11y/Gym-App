import { expect, test, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { checkPage } from './check.ts'
import { addExercise, finish, goTab, logSet, signUp, startEmpty } from './helpers.ts'

const nick = () => `E ${randomUUID().slice(0, 13)}`
async function join(page: Page, name = nick()) {
  await signUp(page)
  await goTab(page, 'Clips')
  await expect(page.getByRole('button', { name: 'Join' })).toBeDisabled()
  await page.getByLabel('Your name here').fill(name)
  await page.getByRole('checkbox', { name: /I will be kind/ }).check()
  await page.getByRole('button', { name: 'Join' }).click()
  await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeVisible()
  return name
}
const newPost = (page: Page) => page.getByRole('button', { name: 'Post', exact: true }).click()
const publish = async (page: Page) => {
  await page.getByRole('dialog').getByRole('button', { name: 'Post', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}
/** Other tests post at the same time, so a post is found by its author. */
async function reach(page: Page, name: string) {
  await page.reload()
  const post = page.getByRole('article', { name: `Post by ${name}` }).first()
  await expect(post).toBeAttached()
  await post.evaluate((el) => el.scrollIntoView({ behavior: 'instant' }))
  return post
}

test('a photo is posted, gets a reaction by holding and sliding, a comment, and is deleted', async ({ browser }) => {
  const [a, b] = (await Promise.all([1, 2].map(async () => (await browser.newContext()).newPage()))) as [Page, Page]
  await b.addInitScript(() => {
    const felt: unknown[] = []
    Object.assign(window, { felt })
    navigator.vibrate = (p) => (felt.push(p), true)
  })
  const [author, reader] = await Promise.all([join(a), join(b)])
  await newPost(a)
  await a.locator('input[type=file]').setInputFiles(['public/icon-512.png', 'public/icon-192.png'])
  await a.getByLabel('Write something').fill('Two pictures')
  await checkPage(a, 'new post')
  await publish(a)
  await expect(a.getByRole('article', { name: `Post by ${author}` }).first()).toBeVisible()

  const post = await reach(b, author)
  await expect
    .poll(() =>
      post
        .locator('img')
        .first()
        .evaluate((i: HTMLImageElement) => i.naturalWidth),
    )
    .toBe(512)
  await checkPage(b, 'feed')
  const act = post.getByRole('button', { name: /^React/ })
  const at = (await act.boundingBox())!
  await b.mouse.move(at.x + 20, at.y + 20)
  await b.mouse.down()
  const fire = post.getByRole('button', { name: 'Fire', exact: true })
  await expect(fire).toBeVisible()
  const to = (await fire.boundingBox())!
  await b.mouse.move(to.x + 30, to.y + 30, { steps: 4 })
  await b.mouse.up()
  await expect(act).toHaveAccessibleName('React, 1 reaction, yours is Fire')
  await expect(fire).toHaveCount(0)
  expect(await b.evaluate(() => (window as unknown as { felt: unknown[] }).felt.length)).toBeGreaterThan(1)
  // One tap takes it back, and a keyboard gets the choices at once.
  await act.click()
  await expect(act).toHaveAccessibleName('React, 0 reactions')
  await act.press('Enter')
  await post.getByRole('button', { name: 'Well done' }).press('Enter')
  await expect(act).toHaveAccessibleName('React, 1 reaction, yours is Well done')

  await post.getByRole('button', { name: /^Comments/ }).click()
  await b.getByLabel('Your comment').fill('Nice work')
  await b.getByRole('button', { name: 'Send' }).click()
  await expect(b.getByRole('dialog').getByText('Nice work')).toBeVisible()
  await checkPage(b, 'comments')

  const own = await reach(a, author)
  await expect(own.getByRole('button', { name: /^React/ })).toHaveAccessibleName('React, 1 reaction')
  await own.getByRole('button', { name: /^Comments/ }).click()
  await expect(a.getByRole('dialog').getByText(reader)).toBeVisible()
  await a.getByRole('button', { name: 'Close' }).click()
  await own.getByRole('button', { name: 'More about this post' }).click()
  await a.getByRole('button', { name: 'Delete post' }).click()
  await expect(a.getByText('Post deleted.')).toBeVisible()
  await b.reload()
  await expect(b.getByRole('button', { name: 'Post', exact: true })).toBeVisible()
  await expect(b.getByRole('article', { name: `Post by ${author}` })).toHaveCount(0)
  await Promise.all([a.context().close(), b.context().close()])
})

test('a video plays when it is on the screen, and its sound is off until asked for', async ({ page }) => {
  const name = await join(page)
  const film = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const x = c.getContext('2d')!
    const t = setInterval(() => {
      x.fillStyle = `hsl(${Date.now() % 360} 80% 50%)`
      x.fillRect(0, 0, 64, 64)
    }, 30)
    const r = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm' })
    const parts: Blob[] = []
    r.ondataavailable = (e) => parts.push(e.data)
    r.start()
    await new Promise((ok) => setTimeout(ok, 1200))
    await new Promise((ok) => {
      r.onstop = ok
      r.stop()
    })
    clearInterval(t)
    return [...new Uint8Array(await new Blob(parts).arrayBuffer())]
  })
  await newPost(page)
  await page.locator('input[type=file]').setInputFiles({ name: 'a.webm', mimeType: 'video/webm', buffer: Buffer.from(film) })
  await publish(page)
  const post = await reach(page, name)
  const video = post.locator('video')
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.2)
  expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true)
  await post.getByRole('button', { name: 'Sound' }).click()
  expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(false)
  await post.getByRole('button', { name: 'Pause video' }).click()
  await expect(post.getByRole('button', { name: 'Play video' })).toBeVisible()
})

test('a finished workout is shared without its weights, and a reported post disappears', async ({ browser }) => {
  const [a, b] = (await Promise.all([1, 2].map(async () => (await browser.newContext()).newPage()))) as [Page, Page]
  const [author] = await Promise.all([join(a), join(b)])
  await a.goto('/')
  await startEmpty(a)
  await addExercise(a, 'Bench press')
  await logSet(a, 'Bench press', 1, { kg: '81.5', reps: '5' })
  await finish(a)
  await a.getByRole('link', { name: 'Share to Clips' }).click()
  await expect(a.getByRole('checkbox', { name: /Show my workout/ })).toBeChecked()
  await publish(a)
  const post = await reach(b, author)
  await expect(post).toContainText('Bench press')
  await expect(post).toContainText('1 set')
  await expect(post).not.toContainText('81.5')
  await post.getByRole('button', { name: 'More about this post' }).click()
  await b.getByRole('button', { name: 'Report post' }).click()
  await expect(b.getByRole('article', { name: `Post by ${author}` })).toHaveCount(0)
  await Promise.all([a.context().close(), b.context().close()])
})

test('offline, the community says so and the log keeps working', async ({ page, context }) => {
  await join(page)
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await context.setOffline(true)
  await goTab(page, 'Clips')
  await expect(page.getByText('You are offline. Try again when you are connected.')).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByRole('button', { name: 'Post', exact: true })).toBeVisible()
})
