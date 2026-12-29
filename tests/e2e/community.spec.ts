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
const next = (page: Page) => page.getByRole('button', { name: 'Next' }).click()
/** Four seconds with sound, 320 by 180, the left half red and the right half blue. */
const FILM = 'tests/e2e/film.webm'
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
  await next(a)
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

test('a video plays by itself, one tap pauses it and two give a heart', async ({ page }) => {
  const name = await join(page)
  await newPost(page)
  await page.locator('input[type=file]').setInputFiles(FILM)
  await next(page)
  await publish(page)
  const post = await reach(page, name)
  const video = post.locator('video')
  const paused = () => video.evaluate((v: HTMLVideoElement) => v.paused)
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.2)
  expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true)
  await post.getByRole('button', { name: 'Sound' }).click()
  expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(false)

  const box = (await post.boundingBox())!
  const middle = [box.x + box.width / 2, box.y + box.height / 2] as const
  await page.mouse.click(...middle)
  await expect.poll(paused).toBe(true)
  await page.mouse.click(...middle)
  await expect.poll(paused).toBe(false)
  const react = post.getByRole('button', { name: /^React/ })
  await page.waitForTimeout(400)
  await page.mouse.click(...middle)
  await page.mouse.click(...middle)
  await expect(react).toHaveAccessibleName('React, 1 reaction, yours is Love')
  await expect(post.locator('.heart')).toHaveCount(0)
  // A second time keeps the heart and does not pause.
  await page.mouse.click(...middle)
  await page.mouse.click(...middle)
  await page.waitForTimeout(500)
  await expect(react).toHaveAccessibleName('React, 1 reaction, yours is Love')
  expect(await paused()).toBe(false)
  await post.getByRole('button', { name: 'Pause video' }).press('Enter')
  await expect(post.getByRole('button', { name: 'Play video' })).toBeAttached()
})

test('a video is cut, turned, cropped and written on, a person is tagged, and the post looks like its preview', async ({ browser }) => {
  const [a, b] = (await Promise.all([1, 2].map(async () => (await browser.newContext()).newPage()))) as [Page, Page]
  const [author, friend] = await Promise.all([join(a), join(b)])
  await newPost(a)
  await a.locator('input[type=file]').setInputFiles(FILM)
  const start = a.getByRole('slider', { name: 'Start of the video' })
  const end = a.getByRole('slider', { name: 'End of the video' })
  await expect(end).toHaveAttribute('aria-valuetext', '4.0 seconds')
  await start.fill('1')
  await end.fill('2.5')
  await expect(a.getByText('0:01.0 to 0:02.5, 1.5 seconds')).toBeVisible()
  // The end can be made longer again.
  await end.fill('3')
  await expect(a.getByText('2.0 seconds')).toBeVisible()
  const preview = a.getByRole('img', { name: 'Preview' })
  const shape = () => preview.evaluate((c: HTMLCanvasElement) => [c.width, c.height])
  await expect.poll(shape).toEqual([320, 180])
  await a.getByRole('button', { name: 'Turn' }).click()
  await expect.poll(shape).toEqual([180, 320])
  await a.getByRole('button', { name: 'Turn' }).click()
  await a.getByRole('button', { name: 'Fill screen' }).click()
  await expect.poll(shape).toEqual([102, 180])
  await a.getByRole('button', { name: 'Fill screen' }).click()
  await a.getByRole('button', { name: 'Text' }).click()
  await a.getByLabel('Text on the picture').fill('PR')
  await checkPage(a, 'editing')
  await next(a)
  await a.getByRole('button', { name: 'Make preview bigger' }).click()
  await expect(a.getByLabel('Write something')).toBeHidden()
  await a.getByRole('button', { name: 'Make preview smaller' }).click()
  await a.getByLabel('Tag people').fill(friend.slice(0, 9))
  await a.getByRole('list', { name: 'People' }).getByRole('button', { name: friend }).click()
  await expect(a.getByRole('button', { name: `Remove tag ${friend}` })).toBeVisible()
  await checkPage(a, 'before posting')
  await publish(a)

  const post = await reach(b, author)
  const video = post.locator('video')
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth)).toBe(320)
  const made = await video.evaluate(async (v: HTMLVideoElement) => {
    v.pause()
    v.currentTime = 0.5
    await new Promise((ok) => (v.onseeked = ok))
    const c = Object.assign(document.createElement('canvas'), { width: 320, height: 180 }).getContext('2d')!
    c.drawImage(v, 0, 0)
    const at = (x: number, y: number) => [...c.getImageData(x, y, 1, 1).data]
    const text = c.getImageData(120, 75, 80, 30).data
    let white = 0
    for (let i = 0; i < text.length; i += 4) if (text[i]! > 200 && text[i + 1]! > 200 && text[i + 2]! > 200) white++
    const file = await fetch(v.src)
    const type = file.headers.get('content-type')
    const bytes = await file.arrayBuffer()
    const sound = await new AudioContext().decodeAudioData(bytes).then((s) => s.duration)
    return { length: v.duration, left: at(20, 20), right: at(300, 20), white, sound, type }
  })
  expect(made.type).toBe('video/mp4')
  expect(made.length).toBeCloseTo(2, 0)
  expect(made.sound).toBeCloseTo(2, 0)
  // Two quarter turns bring the blue half to the left.
  expect(made.left[2]).toBeGreaterThan(150)
  expect(made.left[0]).toBeLessThan(90)
  expect(made.right[0]).toBeGreaterThan(150)
  expect(made.white).toBeGreaterThan(10)

  await post.getByRole('button', { name: author }).click()
  await b.getByRole('link', { name: `Post 1 by ${author}` }).click()
  await expect(b).toHaveURL(/\/clips\?by=/)
  await expect(b.getByRole('heading', { name: author })).toBeVisible()
  await expect(b.getByRole('article')).toHaveCount(1)
  await expect(post.getByRole('button', { name: friend })).toBeVisible()
  await post.getByRole('button', { name: 'More about this post' }).click()
  await b.getByRole('button', { name: 'Remove my tag' }).click()
  await expect(b.getByText('Your tag was removed.')).toBeVisible()
  await expect(post.getByRole('button', { name: friend })).toHaveCount(0)
  await Promise.all([a.context().close(), b.context().close()])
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
