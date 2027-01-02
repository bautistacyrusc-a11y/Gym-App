import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, randomUUID, verify } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { APP, newUser, own, push, send, type Row, type User } from './setup.ts'

const ask = (u: User, path: string, body: object = {}) => send(u, 'POST', `/community/${path}`, body)
const name = () => `T ${randomUUID().slice(0, 12)}`
const join = (u: User, n = name()) => ask(u, 'join', { name: n, agreed: true })
type Post = Row & {
  id: string
  author: string
  name: string
  reactions: Row
  mine: string | null
  comments: number
  media: { id: string }[]
  tags: { id: string; name: string }[]
}
const feed = async (u: User) => (await ask(u, 'feed')).body as unknown as { me: Row | null; posts: Post[]; more: boolean }
const find = async (u: User, id: string) => (await feed(u)).posts.find((p) => p.id === id)
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const upload = async (u: User, bytes: Uint8Array) => {
  const r = await u.fetcher('/api/community/media', {
    method: 'POST',
    headers: { 'x-account': u.id },
    body: bytes as Uint8Array<ArrayBuffer>,
  })
  return { status: r.status, body: (await r.json()) as { id: string; error?: string } }
}
const write = async (u: User, body: object = {}) => {
  const id = randomUUID()
  const r = await ask(u, 'post', { id, caption: 'Hello', ...body })
  expect(r.status, JSON.stringify(r.body)).toBe(200)
  return id
}
const box = (kind: string, ...inside: Buffer[]) => {
  const body = Buffer.concat(inside)
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length + 8)
  head.write(kind, 4, 'latin1')
  return Buffer.concat([head, body])
}
const film = Buffer.concat([
  box('ftyp', Buffer.from('isom0000')),
  box('moov', box('udta', box('\u00a9xyz', Buffer.from('+52.5200+013.4050/')))),
  box('mdat', Buffer.alloc(4000, 7)),
])

let a: User
let b: User
beforeAll(async () => {
  ;[a, b] = await Promise.all([newUser(), newUser()])
  await Promise.all([join(a), join(b)])
})

describe('community', () => {
  it('needs a name and agreement, and never shows an account', async () => {
    const c = await newUser()
    expect(await feed(c)).toEqual({ me: null, posts: [], more: false })
    expect((await ask(c, 'post', { id: randomUUID(), caption: 'x' })).status).toBe(403)
    expect((await ask(c, 'join', { name: name(), agreed: false })).status).toBe(400)
    expect((await ask(c, 'join', { name: '<b>', agreed: true })).status).toBe(400)
    const taken = (await feed(a)).me!.name as string
    expect((await join(c, taken.toUpperCase())).body.error).toBe('taken')
    const id = await write(a)
    const text = JSON.stringify(await feed(b))
    expect(text).toContain(id)
    expect(text).not.toContain(a.id)
    expect(text).not.toContain(a.email)
  })

  it('keeps one reaction per person and counts it', async () => {
    const id = await write(a)
    await ask(b, 'react', { id, kind: 'fire' })
    await ask(b, 'react', { id, kind: 'clap' })
    expect(await find(b, id)).toMatchObject({ mine: 'clap', reactions: { clap: 1 } })
    expect((await find(a, id))!.mine).toBeNull()
    expect((await ask(b, 'react', { id, kind: 'nonsense' })).status).toBe(400)
    await ask(b, 'react', { id, kind: null })
    expect((await find(b, id))!.reactions).toEqual({})
  })

  it('lists what others did with one’s own posts, and nothing from someone blocked', async () => {
    const [u, c] = await Promise.all([newUser(), newUser()])
    expect((await ask(u, 'news')).body).toEqual({ news: [] })
    await Promise.all([join(u), join(c)])
    const id = await write(u)
    await ask(u, 'comment', { id, text: 'My own' })
    await ask(c, 'react', { id, kind: 'fire' })
    await ask(c, 'comment', { id, text: 'Nice lift' })
    const me = (await feed(u)).me!.id as string
    const tagged = await write(c, { tags: [me] })
    const list = async (x: User) => (await ask(x, 'news')).body.news as Row[]
    const news = await list(u)
    expect(news.map((n) => [n.type, n.post, n.text])).toEqual(
      expect.arrayContaining([
        ['react', id, ''],
        ['comment', id, 'Nice lift'],
        ['tag', tagged, ''],
      ]),
    )
    expect(news).toHaveLength(3)
    expect(JSON.stringify(news)).not.toContain(c.email)
    expect(await list(b)).not.toEqual(expect.arrayContaining([expect.objectContaining({ post: id })]))
    await ask(u, 'block', { id: (await find(u, tagged))!.author })
    expect(await list(u)).toEqual([])
  })

  it('lets only the author delete a post or a comment', async () => {
    const id = await write(a)
    await ask(a, 'comment', { id, text: 'Mine' })
    const [c] = (await ask(b, 'comments', { id })).body.comments as Row[]
    await ask(b, 'delete', { id: c!.id })
    await ask(b, 'delete', { id })
    expect((await find(b, id))!.comments).toBe(1)
    await ask(a, 'delete', { id })
    expect(await find(b, id)).toBeUndefined()
    expect((await ask(b, 'comments', { id })).status).toBe(404)
  })

  it('stores the same post once and never takes another person’s file', async () => {
    const file = (await upload(a, png)).body.id
    expect((await ask(b, 'post', { id: randomUUID(), caption: '', media: [file] })).status).toBe(400)
    expect((await b.fetcher(`/api/media/${file}`)).status).toBe(404)
    const id = await write(a, { media: [file] })
    expect((await ask(a, 'post', { id, caption: 'Hello', media: [file] })).status).toBe(200)
    expect((await feed(a)).posts.filter((p) => p.id === id)).toHaveLength(1)
    // Someone else cannot overwrite it with the same id either.
    expect((await ask(b, 'post', { id, caption: 'Taken over' })).status).not.toBe(200)
    expect((await find(a, id))!.name).toBe((await feed(a)).me!.name)
  })

  it('serves files to members only, in pieces, and removes them with the post', async () => {
    const up = await upload(a, film)
    expect(up.status).toBe(200)
    const url = `/api/media/${up.body.id}`
    const id = await write(a, { media: [up.body.id] })
    const all = Buffer.from(await (await b.fetcher(url)).arrayBuffer())
    expect(all.length).toBe(film.length)
    expect(all.includes('+52.5200')).toBe(false)
    const part = await b.fetcher(url, { headers: { range: 'bytes=10-19' } })
    expect([part.status, part.headers.get('content-range'), (await part.arrayBuffer()).byteLength]).toEqual([
      206,
      `bytes 10-19/${film.length}`,
      10,
    ])
    expect((await b.fetcher(url, { headers: { range: 'bytes=0-1' } })).headers.get('content-type')).toBe('video/mp4')
    expect((await b.fetcher(url, { headers: { range: `bytes=${film.length}-` } })).status).toBe(416)
    expect((await fetch(APP + url)).status).toBe(401)
    const outsider = await newUser()
    expect((await outsider.fetcher(url)).status).toBe(403)
    await ask(a, 'delete', { id })
    expect((await a.fetcher(url)).status).toBe(404)
  })

  it('tags people who are found by name, and lets them take the tag away', async () => {
    const c = await newUser()
    const called = `Zed ${randomUUID().slice(0, 8)}`
    await join(c, called)
    const people = async (u: User, q: string) => (await ask(u, 'people', { q })).body.people as { id: string; name: string }[]
    const [found] = await people(a, called.slice(4).toUpperCase())
    expect(found).toEqual({ id: (await feed(c)).me!.id, name: called })
    expect(await people(c, called)).toEqual([])
    expect(await people(a, '%')).toEqual([])
    const me = (await feed(a)).me!.id as string
    const id = await write(a, { tags: [found!.id, me, randomUUID()] })
    expect((await find(b, id))!.tags).toEqual([found])
    // Only the person who is tagged can remove it.
    await ask(b, 'untag', { id })
    expect((await find(b, id))!.tags).toHaveLength(1)
    await ask(c, 'untag', { id })
    expect((await find(b, id))!.tags).toEqual([])
    await ask(c, 'block', { id: me })
    expect(await people(a, called)).toEqual([])
    expect((await find(b, await write(a, { tags: [found!.id] })))!.tags).toEqual([])
    expect((await ask(a, 'post', { id: randomUUID(), caption: 'x', tags: 'all' })).status).toBe(400)
  })

  it('shows the posts of one person', async () => {
    const id = await write(a)
    await write(b)
    const by = (await feed(a)).me!.id
    const posts = (await ask(b, 'feed', { by })).body.posts as Post[]
    expect(posts.map((p) => p.id)).toContain(id)
    expect(new Set(posts.map((p) => p.author))).toEqual(new Set([by]))
  })

  it('refuses files that are not pictures or videos', async () => {
    expect((await upload(a, Buffer.from('<svg onload="alert(1)"></svg>'))).status).toBe(415)
    expect((await upload(a, Buffer.from('<!doctype html><script>1</script>'))).status).toBe(415)
  })

  it('hides reported posts, and blocked people from each other', async () => {
    const id = await write(a)
    const others = await Promise.all([newUser(), newUser(), newUser()])
    await Promise.all(others.map((u) => join(u)))
    await ask(others[0]!, 'report', { id })
    await ask(others[0]!, 'report', { id })
    expect(await find(others[0]!, id)).toBeUndefined()
    expect(await find(b, id)).toBeDefined()
    await ask(others[1]!, 'report', { id })
    await ask(others[2]!, 'report', { id })
    expect(await find(b, id)).toBeUndefined()
    // Reporting one's own post does nothing.
    const mine = await write(a)
    await ask(a, 'report', { id: mine })
    expect(await find(a, mine)).toBeDefined()
    await ask(others[0]!, 'block', { id: (await feed(a)).me!.id })
    expect(await find(others[0]!, mine)).toBeUndefined()
    expect((await ask(others[0]!, 'comment', { id: mine, text: 'hi' })).status).toBe(404)
    const theirs = await write(others[0]!)
    expect(await find(a, theirs)).toBeUndefined()
    await ask(others[0]!, 'unblock')
    expect(await find(others[0]!, mine)).toBeDefined()
  })

  it('shares only the chosen parts of a workout', async () => {
    const id = await write(a, { workout: { name: 'Legs', minutes: 50, sets: 12, exercises: ['Back squat'], weight: 999, notes: 'secret' } })
    expect((await find(b, id))!.workout).toEqual({ name: 'Legs', minutes: 50, sets: 12, exercises: ['Back squat'] })
  })

  it('deletes posts and files with the account', async () => {
    const c = await newUser()
    await join(c)
    const file = (await upload(c, png)).body.id
    const id = await write(c, { media: [file] })
    expect((await send(c, 'DELETE', '/account')).status).toBe(200)
    expect(await find(b, id)).toBeUndefined()
    expect((await b.fetcher(`/api/media/${file}`)).status).toBe(404)
  })
})

/** Stands in for the message service of a phone, and opens messages the way a phone does. */
describe('messages while the app is closed', () => {
  let service: Server
  const got: { path: string; auth: string; body: Buffer; at: number }[] = []
  const gone = new Set<string>()
  beforeAll(async () => {
    service = createServer((req, res) => {
      const parts: Buffer[] = []
      req.on('data', (d: Buffer) => parts.push(d))
      req.on('end', () => {
        got.push({ path: req.url!, auth: req.headers.authorization ?? '', body: Buffer.concat(parts), at: Date.now() })
        res.statusCode = gone.has(req.url!) ? 410 : 201
        res.end()
      })
    })
    await new Promise<void>((ok) => service.listen(4175, '127.0.0.1', ok))
  })
  afterAll(() => new Promise((ok) => service.close(ok)))

  const device = () => {
    const key = createECDH('prime256v1')
    key.generateKeys()
    const auth = randomBytes(16)
    const path = `/${randomUUID()}`
    const open = (body: Buffer) => {
      const [salt, theirs, sealed] = [body.subarray(0, 16), body.subarray(21, 86), body.subarray(86)]
      const hkdf = (s: Buffer, k: Buffer, info: Buffer | string, n: number) => Buffer.from(hkdfSync('sha256', k, s, info, n))
      const secret = hkdf(auth, key.computeSecret(theirs), Buffer.concat([Buffer.from('WebPush: info\0'), key.getPublicKey(), theirs]), 32)
      const cipher = createDecipheriv(
        'aes-128-gcm',
        hkdf(salt, secret, 'Content-Encoding: aes128gcm\0', 16),
        hkdf(salt, secret, 'Content-Encoding: nonce\0', 12),
      )
      cipher.setAuthTag(sealed.subarray(-16))
      const text = Buffer.concat([cipher.update(sealed.subarray(0, -16)), cipher.final()])
      expect(text.at(-1)).toBe(2)
      return JSON.parse(text.subarray(0, -1).toString()) as Row
    }
    return {
      path,
      open,
      sub: { endpoint: `http://127.0.0.1:4175${path}`, keys: { p256dh: key.getPublicKey('base64url'), auth: auth.toString('base64url') } },
    }
  }
  const wait = async (path: string, n = 1) => {
    for (let i = 0; i < 100; i++) {
      const hits = got.filter((g) => g.path === path)
      if (hits.length >= n) return hits[n - 1]!
      await new Promise((ok) => setTimeout(ok, 100))
    }
    throw new Error('No message arrived')
  }

  it('sends the end of a rest on time, signed and readable only by the device', async () => {
    const u = await newUser()
    const d = device()
    expect((await send(u, 'POST', '/push/device', d.sub)).status).toBe(200)
    const at = Date.now() + 1500
    expect((await send(u, 'POST', '/push/rest', { at, url: '/workout/abc-1' })).status).toBe(200)
    const m = await wait(d.path)
    expect(m.at - at).toBeGreaterThan(-600)
    expect(m.at - at).toBeLessThan(2500)
    expect(d.open(m.body)).toMatchObject({ title: 'Rest is over', url: '/workout/abc-1', tag: 'gymlog-timer' })
    expect(m.body.includes('Rest')).toBe(false)
    const [, token, k] = /^vapid t=(.+), k=(.+)$/.exec(m.auth)!
    const r = await u.fetcher('/api/push/key', { headers: { 'x-account': u.id } })
    expect(((await r.json()) as Row).key).toBe(k)
    const raw = Buffer.from(k!, 'base64url')
    const publicKey = createPublicKey({
      format: 'jwk',
      key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') },
    })
    const [h, c, s] = token!.split('.') as [string, string, string]
    expect(verify('sha256', Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'))).toBe(
      true,
    )
    expect(JSON.parse(Buffer.from(c, 'base64url').toString())).toMatchObject({ aud: 'http://127.0.0.1:4175' })
  })

  it('sends a test message to one’s own devices, and not over and over', async () => {
    const u = await newUser()
    expect((await send(u, 'POST', '/push/test')).body).toEqual({ sent: 0 })
    const v = await newUser()
    const d = device()
    await send(v, 'POST', '/push/device', d.sub)
    expect((await send(v, 'POST', '/push/test')).body).toEqual({ sent: 1 })
    expect(d.open((await wait(d.path)).body)).toMatchObject({ title: 'It works', url: '/notifications' })
    expect((await send(v, 'POST', '/push/test')).status).toBe(429)
  })

  it('stays quiet when the app is opened again before the rest is over', async () => {
    const u = await newUser()
    const d = device()
    await send(u, 'POST', '/push/device', d.sub)
    await send(u, 'POST', '/push/rest', { at: Date.now() + 1500, url: '/workout/abc-1' })
    await send(u, 'POST', '/push/rest', { at: null })
    await new Promise((ok) => setTimeout(ok, 2500))
    expect(got.some((g) => g.path === d.path)).toBe(false)
  })

  it('tells about a reaction once, not about one’s own, and only when wanted', async () => {
    const u = await newUser()
    await join(u)
    const d = device()
    await send(u, 'POST', '/push/device', d.sub)
    const id = await write(u)
    await ask(u, 'react', { id, kind: 'love' })
    await ask(b, 'react', { id, kind: 'love' })
    await ask(b, 'react', { id, kind: 'fire' })
    expect(d.open((await wait(d.path)).body)).toMatchObject({ url: '/clips', body: expect.stringContaining('reacted') as string })
    await ask(b, 'comment', { id, text: 'Strong!' })
    expect(d.open((await wait(d.path, 2)).body).body).toContain('Strong!')
    const [s] = await own(u, 'user_settings')
    const off = await push(u, 'user_settings', { ...s, community_notify: false })
    expect(off.status, JSON.stringify(off.body)).toBe(200)
    await ask(b, 'comment', { id, text: 'Again' })
    await new Promise((ok) => setTimeout(ok, 700))
    expect(got.filter((g) => g.path === d.path)).toHaveLength(2)
  })

  it('calls no other address, and forgets a device that is gone', async () => {
    const u = await newUser()
    const d = device()
    for (const endpoint of [
      'https://example.com/x',
      'http://web.push.apple.com/x',
      'https://web.push.apple.com.example.com/x',
      'https://web.push.apple.com:8443/x',
      'http://127.0.0.1:4174/x',
    ])
      expect((await send(u, 'POST', '/push/device', { ...d.sub, endpoint })).status).toBe(400)
    gone.add(d.path)
    await send(u, 'POST', '/push/device', d.sub)
    await send(u, 'POST', '/push/rest', { at: Date.now() + 200, url: '/workout/x' })
    await wait(d.path)
    await new Promise((ok) => setTimeout(ok, 400))
    await send(u, 'POST', '/push/rest', { at: Date.now() + 200, url: '/workout/x' })
    await new Promise((ok) => setTimeout(ok, 1500))
    expect(got.filter((g) => g.path === d.path)).toHaveLength(1)
  })

  it('does not let one person remove the device of another', async () => {
    const u = await newUser()
    const d = device()
    await send(u, 'POST', '/push/device', d.sub)
    await send(b, 'DELETE', '/push/device', { endpoint: d.sub.endpoint })
    await send(u, 'POST', '/push/rest', { at: Date.now() + 200, url: '/workout/x' })
    await wait(d.path)
  })
})
