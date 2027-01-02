/** Posts, pictures, videos, reactions and comments. Others see a chosen name and never an account. */
import { clean, mediaType } from '../src/lib/media.ts'
import { HttpError, type Env } from './env.ts'
import { tell } from './push.ts'

const PAGE = 8
/** The store takes up to 25 MB for one file. */
const MAX_FILE = 24 * 1024 * 1024
/** The free store holds 1 GB. New files are refused before it is full. */
const MAX_ALL = 900 * 1024 * 1024
const MAX_DAY = { posts: 20, files: 40, comments: 200 }
const REPORTS = 3
export const KINDS = ['strong', 'fire', 'love', 'clap', 'wow', 'laugh']

const now = () => new Date().toISOString()
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()
const file = (id: string) => `media/${id}`

interface Member {
  id: string
  name: string
  moderator: number
}
const memberOf = (db: D1Database, userId: string) =>
  db.prepare('select id, name, moderator from members where user_id = ?').bind(userId).first<Member>()
async function need(db: D1Database, userId: string) {
  const m = await memberOf(db, userId)
  if (!m) throw new HttpError(403, 'join-first')
  return m
}
/** Not reported by the reader or by several people, and nobody has blocked the other. ?1 is the reader. */
const seen = (t: string) => `not exists (select 1 from community_reports x where x.target_id = ${t}.id and x.member_id = ?1)
  and (${t}.member_id = ?1 or (select count(*) from community_reports x where x.target_id = ${t}.id) < ${REPORTS})
  and not exists (select 1 from blocks b where (b.member_id = ?1 and b.blocked_id = ${t}.member_id) or (b.member_id = ${t}.member_id and b.blocked_id = ?1))`

const words = (v: unknown, max: number) => {
  if (typeof v !== 'string') throw new HttpError(400, 'bad-request')
  // Control characters and marks that turn text around are left out.
  const s = v
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (s.length > max) throw new HttpError(400, 'too-long')
  return s
}
const field = (body: unknown, key: string) => (body as Record<string, unknown> | null)?.[key]
const idIn = (body: unknown, key = 'id') => {
  const v = field(body, key)
  if (typeof v !== 'string' || v.length > 60) throw new HttpError(400, 'bad-request')
  return v
}
async function under(db: D1Database, table: 'posts' | 'post_media' | 'comments', member: string, max: number) {
  const n = await db
    .prepare(`select count(*) as n from ${table} where member_id = ? and created_at > ?`)
    .bind(member, daysAgo(1))
    .first<number>('n')
  if (n! >= max) throw new HttpError(429, 'slow-down')
}

async function join(env: Env, userId: string, body: unknown) {
  const name = words(field(body, 'name'), 24).replace(/\s+/g, ' ')
  if (name.length < 2 || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'-]*$/u.test(name)) throw new HttpError(400, 'name')
  if (field(body, 'agreed') !== true) throw new HttpError(400, 'rules')
  try {
    await env.DB.prepare(
      'insert into members (id, user_id, name, created_at) values (?, ?, ?, ?) on conflict (user_id) do update set name = excluded.name',
    )
      .bind(crypto.randomUUID(), userId, name, now())
      .run()
  } catch (e) {
    if (e instanceof Error && /unique/i.test(e.message)) throw new HttpError(409, 'taken')
    throw e
  }
  const m = await need(env.DB, userId)
  return { me: { id: m.id, name: m.name } }
}

async function feed(env: Env, userId: string, body: unknown) {
  const m = await memberOf(env.DB, userId)
  if (!m) return { me: null, posts: [], more: false }
  const before = field(body, 'before')
  const [time, id] = Array.isArray(before) && before.every((x) => typeof x === 'string') ? (before as string[]) : ['9', '']
  const by = field(body, 'by') ?? ''
  const { results } = await env.DB.prepare(
    `select p.id, p.caption, p.workout, p.created_at, a.id as author, a.name,
       (select count(*) from comments c where c.post_id = p.id and ${seen('c')}) as comments,
       (select kind from reactions r where r.post_id = p.id and r.member_id = ?1) as mine,
       (select json_group_object(kind, n) from (select kind, count(*) as n from reactions r where r.post_id = p.id group by kind)) as reactions,
       (select json_group_array(json_object('id', id, 'type', type)) from (select id, type from post_media f where f.post_id = p.id order by position)) as media,
       (select json_group_array(json_object('id', x.id, 'name', x.name)) from post_tags g join members x on x.id = g.member_id where g.post_id = p.id) as tags
     from posts p join members a on a.id = p.member_id
     where (p.created_at < ?2 or (p.created_at = ?2 and p.id < ?3)) and (?4 = '' or p.member_id = ?4) and ${seen('p')}
     order by p.created_at desc, p.id desc limit ${PAGE + 1}`,
  )
    .bind(m.id, time, id ?? '', typeof by === 'string' ? by : '')
    .all<Record<string, string | null>>()
  return {
    me: { id: m.id, name: m.name, moderator: m.moderator === 1 },
    posts: results.slice(0, PAGE).map((p) => ({
      ...p,
      reactions: JSON.parse(p.reactions!) as object,
      media: JSON.parse(p.media!) as object[],
      tags: JSON.parse(p.tags!) as object[],
      workout: p.workout ? (JSON.parse(p.workout) as object) : null,
    })),
    more: results.length > PAGE,
  }
}

async function upload(req: Request, env: Env, userId: string) {
  const m = await need(env.DB, userId)
  if (Number(req.headers.get('content-length') ?? 0) > MAX_FILE) throw new HttpError(413, 'too-large')
  await under(env.DB, 'post_media', m.id, MAX_DAY.files)
  // Files that were sent but never posted are cleared away.
  const old = await env.DB.prepare('select id from post_media where member_id = ? and post_id is null and created_at < ?')
    .bind(m.id, daysAgo(1))
    .all<{ id: string }>()
  await remove(
    env,
    old.results.map((x) => x.id),
  )
  if (old.results.length)
    await env.DB.prepare('delete from post_media where member_id = ? and post_id is null and created_at < ?').bind(m.id, daysAgo(1)).run()
  const used = await env.DB.prepare('select coalesce(sum(bytes), 0) as n from post_media').first<number>('n')
  const raw = new Uint8Array(await req.arrayBuffer())
  if (raw.length > MAX_FILE) throw new HttpError(413, 'too-large')
  if (used! + raw.length > MAX_ALL) throw new HttpError(507, 'full')
  const type = mediaType(raw)
  if (!type) throw new HttpError(415, 'file')
  const bytes = clean(raw, type)
  const id = crypto.randomUUID()
  await env.MEDIA.put(file(id), bytes as Uint8Array<ArrayBuffer>)
  await env.DB.prepare('insert into post_media (id, member_id, type, bytes, created_at) values (?, ?, ?, ?, ?)')
    .bind(id, m.id, type, bytes.length, now())
    .run()
  return { id, type }
}
const remove = (env: Env, ids: string[]) => Promise.all(ids.map((id) => env.MEDIA.delete(file(id))))

/** Sends a picture or video to people who may see its post. Phones ask for videos in pieces. */
export async function media(req: Request, env: Env, userId: string, id: string): Promise<Response> {
  const m = await need(env.DB, userId)
  const row = await env.DB.prepare(
    `select f.type from post_media f left join posts p on p.id = f.post_id
     where f.id = ?2 and ((p.id is null and f.member_id = ?1) or (p.id is not null and ${seen('p')}))`,
  )
    .bind(m.id, id)
    .first<{ type: string }>()
  const bytes = row && (await env.MEDIA.get(file(id), { type: 'arrayBuffer', cacheTtl: 3600 }))
  if (!bytes) throw new HttpError(404, 'not-found')
  const headers = {
    'content-type': row.type,
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=3600',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'",
    'cross-origin-resource-policy': 'same-origin',
  }
  const all = bytes.byteLength
  const asked = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '')
  if (!asked || (!asked[1] && !asked[2])) return new Response(bytes, { headers })
  const from = asked[1] ? Number(asked[1]) : Math.max(0, all - Number(asked[2]))
  const to = asked[1] && asked[2] ? Math.min(all - 1, Number(asked[2])) : all - 1
  if (from > to || from >= all) return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${all}` } })
  return new Response(new Uint8Array(bytes, from, to - from + 1), {
    status: 206,
    headers: { ...headers, 'content-range': `bytes ${from}-${to}/${all}` },
  })
}

/** Only these parts of a workout are ever shared. */
function workoutOf(v: unknown) {
  if (v === null || v === undefined) return null
  const w = v as { name?: unknown; minutes?: unknown; sets?: unknown; exercises?: unknown }
  const n = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < 10_000 ? x : 0)
  if (!Array.isArray(w.exercises)) throw new HttpError(400, 'bad-request')
  return JSON.stringify({
    name: words(w.name, 120),
    minutes: n(w.minutes),
    sets: n(w.sets),
    exercises: w.exercises.slice(0, 12).map((e) => words(e, 100)),
  })
}
/** People to tag, found by the start of any word in their name. */
async function people(env: Env, userId: string, body: unknown) {
  const m = await need(env.DB, userId)
  const q = words(field(body, 'q'), 24)
  if (!q) return { people: [] }
  const { results } = await env.DB.prepare(
    `select id, name from members a where id <> ?1 and instr(' ' || lower(name), ' ' || lower(?2)) > 0
     and not exists (select 1 from blocks b where (b.member_id = ?1 and b.blocked_id = a.id) or (b.member_id = a.id and b.blocked_id = ?1))
     order by name limit 6`,
  )
    .bind(m.id, q)
    .all()
  return { people: results }
}
async function untag(env: Env, userId: string, body: unknown) {
  const m = await need(env.DB, userId)
  await env.DB.prepare('delete from post_tags where post_id = ? and member_id = ?').bind(idIn(body), m.id).run()
  return {}
}
async function post(env: Env, ctx: ExecutionContext, userId: string, body: unknown) {
  const m = await need(env.DB, userId)
  const id = idIn(body)
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(400, 'bad-request')
  const caption = words(field(body, 'caption') ?? '', 500)
  const workout = workoutOf(field(body, 'workout'))
  const files = field(body, 'media') ?? []
  if (!Array.isArray(files) || files.length > 4 || !files.every((f) => typeof f === 'string') || new Set(files).size !== files.length)
    throw new HttpError(400, 'bad-request')
  const tags = field(body, 'tags') ?? []
  if (!Array.isArray(tags) || tags.length > 10 || !tags.every((t) => typeof t === 'string')) throw new HttpError(400, 'bad-request')
  if (!caption && !workout && !files.length) throw new HttpError(400, 'empty')
  // The same post sent again, after an answer was lost, is not posted twice.
  if (await env.DB.prepare('select 1 from posts where id = ? and member_id = ?').bind(id, m.id).first()) return {}
  await under(env.DB, 'posts', m.id, MAX_DAY.posts)
  const list = JSON.stringify(files)
  const mine = await env.DB.prepare(
    'select count(*) as n from post_media where member_id = ? and post_id is null and id in (select value from json_each(?))',
  )
    .bind(m.id, list)
    .first<number>('n')
  if (mine !== files.length) throw new HttpError(400, 'missing')
  await env.DB.batch([
    env.DB.prepare('insert into posts (id, member_id, caption, workout, created_at) values (?, ?, ?, ?, ?)').bind(
      id,
      m.id,
      caption,
      workout,
      now(),
    ),
    ...files.map((f, i) =>
      env.DB.prepare('update post_media set post_id = ?, position = ? where id = ? and member_id = ? and post_id is null').bind(
        id,
        i,
        f,
        m.id,
      ),
    ),
    env.DB.prepare(
      `insert into post_tags (post_id, member_id) select ?1, a.id from members a
       where a.id in (select value from json_each(?2)) and a.id <> ?3
       and not exists (select 1 from blocks b where (b.member_id = ?3 and b.blocked_id = a.id) or (b.member_id = a.id and b.blocked_id = ?3))`,
    ).bind(id, JSON.stringify(tags), m.id),
  ])
  if (tags.length) {
    const { results } = await env.DB.prepare(
      'select a.id, a.user_id from post_tags g join members a on a.id = g.member_id where g.post_id = ?',
    )
      .bind(id)
      .all<{ id: string; user_id: string }>()
    ctx.waitUntil(Promise.all(results.map((p) => announce(env, m, p, `${m.name} tagged you in a post.`, `tag-${id}`))))
  }
  return {}
}

/** The owner of a post the reader can see. */
async function visible(db: D1Database, m: Member, post: string) {
  const p = await db
    .prepare(`select a.id, a.user_id from posts p join members a on a.id = p.member_id where p.id = ?2 and ${seen('p')}`)
    .bind(m.id, post)
    .first<{ id: string; user_id: string }>()
  if (!p) throw new HttpError(404, 'not-found')
  return p
}
async function announce(env: Env, m: Member, owner: { id: string; user_id: string }, body: string, tag: string) {
  if (owner.id === m.id) return
  const wants = await env.DB.prepare('select community_notify from user_settings where user_id = ?')
    .bind(owner.user_id)
    .first<number>('community_notify')
  if (wants === 1) await tell(env, owner.user_id, { title: 'Clips', body, tag, url: '/clips' }, 86_400)
}

async function react(env: Env, ctx: ExecutionContext, userId: string, body: unknown) {
  const m = await need(env.DB, userId)
  const id = idIn(body)
  const kind = field(body, 'kind')
  if (kind === null) {
    await env.DB.prepare('delete from reactions where post_id = ? and member_id = ?').bind(id, m.id).run()
    return {}
  }
  if (!KINDS.includes(kind as string)) throw new HttpError(400, 'bad-request')
  const owner = await visible(env.DB, m, id)
  const first = !(await env.DB.prepare('select 1 from reactions where post_id = ? and member_id = ?').bind(id, m.id).first())
  await env.DB.prepare(
    'insert into reactions (post_id, member_id, kind, created_at) values (?, ?, ?, ?) on conflict do update set kind = excluded.kind',
  )
    .bind(id, m.id, kind, now())
    .run()
  if (first) ctx.waitUntil(announce(env, m, owner, `${m.name} reacted to your post.`, `react-${id}`))
  return {}
}

async function comments(env: Env, userId: string, body: unknown) {
  const m = await need(env.DB, userId)
  const id = idIn(body)
  await visible(env.DB, m, id)
  const { results } = await env.DB.prepare(
    `select c.id, c.text, c.created_at, a.id as author, a.name from comments c join members a on a.id = c.member_id
     where c.post_id = ?2 and ${seen('c')} order by c.created_at desc limit 100`,
  )
    .bind(m.id, id)
    .all()
  return { comments: results.reverse() }
}
async function comment(env: Env, ctx: ExecutionContext, userId: string, body: unknown) {
  const m = await need(env.DB, userId)
  const id = idIn(body)
  const text = words(field(body, 'text'), 300)
  if (!text) throw new HttpError(400, 'empty')
  const owner = await visible(env.DB, m, id)
  await under(env.DB, 'comments', m.id, MAX_DAY.comments)
  await env.DB.prepare('insert into comments (id, post_id, member_id, text, created_at) values (?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), id, m.id, text, now())
    .run()
  ctx.waitUntil(announce(env, m, owner, `${m.name}: ${text.slice(0, 120)}`, `comment-${id}`))
  return {}
}

/** What others did with one's posts in the last 30 days, newest first. Only what the reader may see. */
async function news(env: Env, userId: string) {
  const m = await memberOf(env.DB, userId)
  if (!m) return { news: [] }
  const { results } = await env.DB.prepare(
    `select * from (
       select 'react' as type, r.post_id as post, a.name, '' as text, r.created_at as at
         from reactions r join posts p on p.id = r.post_id join members a on a.id = r.member_id
         where p.member_id = ?1 and a.id <> ?1
           and not exists (select 1 from blocks b where (b.member_id = ?1 and b.blocked_id = a.id) or (b.member_id = a.id and b.blocked_id = ?1))
       union all
       select 'comment', c.post_id, a.name, substr(c.text, 1, 120), c.created_at
         from comments c join posts p on p.id = c.post_id join members a on a.id = c.member_id
         where p.member_id = ?1 and a.id <> ?1 and ${seen('c')}
       union all
       select 'tag', p.id, a.name, '', p.created_at
         from post_tags g join posts p on p.id = g.post_id join members a on a.id = p.member_id
         where g.member_id = ?1 and ${seen('p')}
     ) where at > ?2 order by at desc limit 50`,
  )
    .bind(m.id, daysAgo(30))
    .all()
  return { news: results }
}

/** Takes away one's own post or comment. The person who looks after the community can take away any. */
async function drop(env: Env, userId: string, body: unknown) {
  const m = await need(env.DB, userId)
  const id = idIn(body)
  const may = m.moderator ? '' : ' and member_id = ?2'
  const args = m.moderator ? [id] : [id, m.id]
  const own = await env.DB.prepare(`select 1 from posts where id = ?1${may}`)
    .bind(...args)
    .first()
  if (own) {
    const files = await env.DB.prepare('select id from post_media where post_id = ?').bind(id).all<{ id: string }>()
    await env.DB.prepare('delete from posts where id = ?').bind(id).run()
    await remove(
      env,
      files.results.map((f) => f.id),
    )
  } else
    await env.DB.prepare(`delete from comments where id = ?1${may}`)
      .bind(...args)
      .run()
  return {}
}
async function report(env: Env, userId: string, body: unknown) {
  const m = await need(env.DB, userId)
  await env.DB.prepare(
    `insert into community_reports (target_id, member_id, created_at)
     select id, ?2, ?3 from (select id, member_id from posts union all select id, member_id from comments) where id = ?1 and member_id <> ?2
     on conflict do nothing`,
  )
    .bind(idIn(body), m.id, now())
    .run()
  return {}
}
async function block(env: Env, userId: string, body: unknown) {
  const m = await need(env.DB, userId)
  await env.DB.prepare(
    'insert into blocks (member_id, blocked_id) select ?1, id from members where id = ?2 and id <> ?1 on conflict do nothing',
  )
    .bind(m.id, idIn(body))
    .run()
  return {}
}
async function unblock(env: Env, userId: string) {
  const m = await need(env.DB, userId)
  await env.DB.prepare('delete from blocks where member_id = ?').bind(m.id).run()
  return {}
}
/** Takes the files of someone who leaves out of the store. The rows go with the account. */
export async function forgetFiles(env: Env, userId: string) {
  const { results } = await env.DB.prepare('select f.id from post_media f join members m on m.id = f.member_id where m.user_id = ?')
    .bind(userId)
    .all<{ id: string }>()
  await remove(
    env,
    results.map((f) => f.id),
  )
}
async function leave(env: Env, userId: string) {
  await forgetFiles(env, userId)
  await env.DB.prepare('delete from members where user_id = ?').bind(userId).run()
  return {}
}

export async function community(req: Request, env: Env, ctx: ExecutionContext, userId: string, path: string, body: () => Promise<unknown>) {
  if (path === 'media') return upload(req, env, userId)
  const b = await body()
  switch (path) {
    case 'me': {
      const m = await memberOf(env.DB, userId)
      return { me: m && { id: m.id, name: m.name } }
    }
    case 'join':
      return join(env, userId, b)
    case 'leave':
      return leave(env, userId)
    case 'feed':
      return feed(env, userId, b)
    case 'post':
      return post(env, ctx, userId, b)
    case 'news':
      return news(env, userId)
    case 'people':
      return people(env, userId, b)
    case 'untag':
      return untag(env, userId, b)
    case 'react':
      return react(env, ctx, userId, b)
    case 'comments':
      return comments(env, userId, b)
    case 'comment':
      return comment(env, ctx, userId, b)
    case 'delete':
      return drop(env, userId, b)
    case 'report':
      return report(env, userId, b)
    case 'block':
      return block(env, userId, b)
    case 'unblock':
      return unblock(env, userId)
  }
  throw new HttpError(404, 'not-found')
}
