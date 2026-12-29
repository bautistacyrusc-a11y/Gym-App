import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import { ask, KINDS, mediaUrl, why, type Comment, type Feed, type Kind, type Me, type Post, type SharedWorkout } from '../data/community.ts'
import { workoutDetail } from '../data/queries.ts'
import { trainedMs } from '../lib/elapsed.ts'
import { isWorking } from '../lib/training.ts'
import { buzz } from '../shell/haptics.ts'
import { Page } from '../shell/Page.tsx'
import { Compose } from './Compose.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Check, Field } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'

const kinds = Object.keys(KINDS) as Kind[]
const face = (k: Kind) => `/art/react/${k}.webp`

function ago(time: string) {
  const min = Math.max(0, Math.floor((Date.now() - Date.parse(time)) / 60_000))
  if (min < 1) return 'now'
  if (min < 60) return `${min} min`
  if (min < 1440) return `${Math.floor(min / 60)} h`
  const d = Math.floor(min / 1440)
  return `${d} ${d === 1 ? 'day' : 'days'}`
}

/** The feed, or only the posts of one person. */
export function CommunityPage() {
  const by = useSearchParams()[0].get('by')
  return <Clips key={by} by={by} />
}
function Clips({ by }: { by: string | null }) {
  const { account, db, online, notify } = useApp()
  const navigate = useNavigate()
  const [search] = useSearchParams()
  const share = search.get('share')
  const [data, setData] = useState<Feed | null>(null)
  const [problem, setProblem] = useState('')
  const [writing, setWriting] = useState(false)
  const [workout, setWorkout] = useState<SharedWorkout | null>(null)
  const loading = useRef(false)
  /** A new number builds the feed again from the top. */
  const [sound, setSound] = useState(false)
  const [round, setRound] = useState(0)

  const load = useCallback(async () => {
    const r = await ask<Feed>(account.id, 'feed', { by })
    setProblem(why(r))
    if (r.ok) setData(r.data)
  }, [account.id, by])
  useEffect(() => {
    let live = true
    void ask<Feed>(account.id, 'feed', { by }).then((r) => {
      if (!live) return
      setProblem(why(r))
      if (r.ok) setData(r.data)
    })
    return () => void (live = false)
  }, [account.id, online, by])

  // A post chosen from someone's page is shown first.
  const first = search.get('at')
  const ready = Boolean(data)
  useEffect(() => {
    if (ready && first) document.querySelector(`[data-post="${CSS.escape(first)}"]`)?.scrollIntoView({ behavior: 'instant' })
  }, [ready, first])

  const more = async () => {
    const last = data?.posts.at(-1)
    if (!last || !data?.more || loading.current) return
    loading.current = true
    const r = await ask<Feed>(account.id, 'feed', { by, before: [last.created_at, last.id] })
    loading.current = false
    if (r.ok)
      setData(
        (d) => d && { ...d, more: r.data.more, posts: [...d.posts, ...r.data.posts.filter((p) => !d.posts.some((x) => x.id === p.id))] },
      )
  }

  // "Share" on a finished workout leads here.
  const joined = Boolean(data?.me)
  useEffect(() => {
    if (!share || !joined) return
    void Promise.all([db.workouts.get(share), workoutDetail(db, share)]).then(([w, detail]) => {
      if (!w?.finished_at) return
      setWorkout({
        name: w.name,
        minutes: Math.max(1, Math.round(trainedMs(w) / 60_000)),
        sets: detail.reduce((n, d) => n + d.sets.filter(isWorking).length, 0),
        exercises: detail.map((d) => d.exercise.exercise_name),
      })
      setWriting(true)
    })
  }, [share, joined, db])

  const change = (id: string, f: (p: Post) => Post | null) =>
    setData((d) => d && { ...d, posts: d.posts.flatMap((p) => (p.id === id ? (f(p) ?? []) : [p])) })
  const close = () => {
    setWriting(false)
    setWorkout(null)
    if (share) void navigate('/clips', { replace: true })
  }
  const post = (
    <button type="button" className="btn" onClick={() => setWriting(true)}>
      <Icon name="plus" size={18} /> Post
    </button>
  )
  return (
    <Page
      title={by ? (data?.posts[0]?.name ?? 'Clips') : 'Clips'}
      back={by ? '/clips' : undefined}
      actions={data?.me ? post : <span />}
      wide
    >
      {!data ? (
        <div className="empty" role="status">
          <p>{problem || 'Loading posts.'}</p>
          {problem && (
            <button type="button" className="btn" onClick={() => void load()}>
              Try again
            </button>
          )}
        </div>
      ) : !data.me ? (
        <Join onDone={() => void load()} />
      ) : data.posts.length === 0 ? (
        <div className="empty">
          <h2>No posts yet</h2>
          <p>Be the first. Post a photo, a short video or a finished workout.</p>
        </div>
      ) : (
        <div className="reel" role="feed" aria-label="Posts" tabIndex={0} key={round}>
          {data.posts.map((p, i) => (
            <PostView
              key={p.id}
              post={p}
              me={data.me!}
              place={i + 1}
              onNear={i >= data.posts.length - 3 ? () => void more() : undefined}
              change={(f) => change(p.id, f)}
              reload={() => void load()}
              sound={sound}
              onSound={setSound}
            />
          ))}
        </div>
      )}
      {writing && data?.me && (
        <Compose
          me={data.me}
          workout={workout}
          onClose={close}
          onPosted={() => {
            close()
            notify('Posted.')
            void load().then(() => setRound((n) => n + 1))
          }}
        />
      )}
    </Page>
  )
}

function Join({ onDone }: { onDone: () => void }) {
  const { account } = useApp()
  const [name, setName] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [problem, setProblem] = useState('')
  return (
    <section className="section signup">
      <div className="smiles" aria-hidden="true">
        {kinds.map((k) => (
          <img key={k} src={face(k)} alt="" width="44" height="44" />
        ))}
      </div>
      <h2>Train together</h2>
      <p>Share photos, short videos and workouts. Swipe up for the next post.</p>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          void ask<{ me: Me }>(account.id, 'join', { name, agreed }).then((r) => (r.ok ? onDone() : setProblem(why(r))))
        }}
      >
        <Field label="Your name here" hint="Everyone in Vigro can see this name. Your email stays private.">
          <input value={name} required minLength={2} maxLength={24} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </Field>
        <Check
          label="I will be kind and only post what is mine"
          hint="No nudity, hate, threats or spam. Ask people before you film them. Posts that break this are hidden."
          checked={agreed}
          onChange={setAgreed}
        />
        {problem && (
          <p className="note alert" role="alert">
            {problem}
          </p>
        )}
        <button className="btn primary big" disabled={!agreed}>
          Join
        </button>
      </form>
    </section>
  )
}

/** Tells when most of a post is on the screen. */
function useOnScreen(near?: () => void) {
  const ref = useRef<HTMLElement>(null)
  const [on, setOn] = useState(false)
  const call = useRef(near)
  useEffect(() => void (call.current = near))
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([e]) => {
        setOn(e!.isIntersecting)
        if (e!.isIntersecting) call.current?.()
      },
      { threshold: 0.6 },
    )
    watch.observe(ref.current!)
    return () => watch.disconnect()
  }, [])
  return [ref, on] as const
}

/** A new file takes a moment to reach every place in the world, so a failed one is asked for again. */
function useRetry(id: string) {
  const [n, setN] = useState(0)
  const failed = () => n < 3 && void setTimeout(() => setN(n + 1), 2500 * (n + 1))
  return { src: n ? `${mediaUrl(id)}?again=${n}` : mediaUrl(id), onError: failed }
}
const Photo = ({ id, alt }: { id: string; alt: string }) => <img {...useRetry(id)} alt={alt} loading="lazy" draggable={false} />

/** One tap does one thing, two quick taps give a heart. */
function useTaps(single: () => void, twice: (x: number, y: number) => void) {
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(wait.current), [])
  return (e: React.MouseEvent) => {
    // A keyboard or screen reader has no double tap to wait for.
    if (e.detail === 0) return single()
    if (wait.current) {
      clearTimeout(wait.current)
      wait.current = undefined
      return twice(e.clientX, e.clientY)
    }
    wait.current = setTimeout(() => {
      wait.current = undefined
      single()
    }, 260)
  }
}

function Clip({
  id,
  on,
  name,
  sound,
  onSound,
  onHeart,
}: {
  id: string
  on: boolean
  name: string
  sound: boolean
  onSound: (on: boolean) => void
  onHeart: (x: number, y: number) => void
}) {
  const { settings } = useApp()
  const file = useRetry(id)
  const ref = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const calm = settings.reduce_motion || matchMedia('(prefers-reduced-motion: reduce)').matches
  const play = useCallback(() => {
    const v = ref.current!
    v.play().catch(() => {
      // A phone may refuse to start with sound. Then it starts without.
      if (v.muted) return
      onSound(false)
      v.muted = true
      v.play().catch(() => {})
    })
  }, [onSound])
  useEffect(() => {
    const v = ref.current!
    // Safari only starts a video by itself when this is written in the page.
    v.setAttribute('muted', '')
    if (on && !calm) play()
    else {
      v.pause()
      if (!on && v.currentTime) v.currentTime = 0
    }
  }, [on, calm, file.src, play])
  const tap = useTaps(() => (ref.current!.paused ? play() : ref.current!.pause()), onHeart)
  return (
    <>
      <video
        ref={ref}
        {...file}
        muted={!sound}
        loop
        playsInline
        preload={on ? 'auto' : 'metadata'}
        aria-label={`Video by ${name}`}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <button type="button" className="cover" aria-label={playing ? 'Pause video' : 'Play video'} onClick={tap}>
        {!playing && <Icon name="play" size={64} />}
      </button>
      <button type="button" className="btn icon mute" aria-label="Sound" aria-pressed={sound} onClick={() => onSound(!sound)}>
        <Icon name={sound ? 'sound' : 'silent'} />
      </button>
    </>
  )
}

/** What someone posted, as small pictures. */
function Person({ person, onClose }: { person: { id: string; name: string }; onClose: () => void }) {
  const { account } = useApp()
  const [posts, setPosts] = useState<Post[] | null>(null)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    void ask<Feed>(account.id, 'feed', { by: person.id }).then((r) => (r.ok ? setPosts(r.data.posts) : setProblem(why(r))))
  }, [account.id, person.id])
  return (
    <Dialog title={person.name} onClose={onClose}>
      {problem && <p role="alert">{problem}</p>}
      {posts?.length === 0 && <p className="muted">No posts yet.</p>}
      <div className="wall">
        {posts?.map((p, i) => {
          const m = p.media[0]
          return (
            <Link key={p.id} to={`/clips?by=${person.id}&at=${p.id}`} aria-label={`Post ${i + 1} by ${person.name}`} onClick={onClose}>
              {!m ? (
                <span className="small">{p.caption || p.workout?.name}</span>
              ) : m.type.startsWith('video/') ? (
                <>
                  <video src={`${mediaUrl(m.id)}#t=0.1`} muted playsInline preload="metadata" />
                  <Icon name="play" />
                </>
              ) : (
                <img src={mediaUrl(m.id)} alt="" loading="lazy" />
              )}
            </Link>
          )
        })}
      </div>
    </Dialog>
  )
}

function PostView({
  post,
  me,
  place,
  onNear,
  change,
  reload,
  sound,
  onSound,
}: {
  post: Post
  me: Me
  place: number
  onNear?: () => void
  change: (f: (p: Post) => Post | null) => void
  reload: () => void
  sound: boolean
  onSound: (on: boolean) => void
}) {
  const { account, notify } = useApp()
  const [ref, on] = useOnScreen(onNear)
  const [open, setOpen] = useState<'comments' | 'more' | null>(null)
  const react = (kind: Kind | null) => {
    const before = { mine: post.mine, reactions: post.reactions }
    const reactions = { ...post.reactions }
    if (post.mine) reactions[post.mine] = Math.max(0, (reactions[post.mine] ?? 1) - 1)
    if (kind) reactions[kind] = (reactions[kind] ?? 0) + 1
    change((p) => ({ ...p, mine: kind, reactions }))
    void ask(account.id, 'react', { id: post.id, kind }).then((r) => {
      if (r.ok) return
      change((p) => ({ ...p, ...before }))
      notify(why(r))
    })
  }
  const act = (path: string, done: string) =>
    void ask(account.id, path, { id: path === 'block' ? post.author : post.id }).then((r) => {
      setOpen(null)
      if (!r.ok) return notify(why(r))
      notify(done)
      if (path === 'block') reload()
      else change(() => null)
    })
  const mine = post.author === me.id
  const [person, setPerson] = useState<{ id: string; name: string } | null>(null)
  const [hearts, setHearts] = useState<{ id: number; x: number; y: number }[]>([])
  const heart = (x: number, y: number) => {
    const box = ref.current!.getBoundingClientRect()
    setHearts((h) => [...h, { id: performance.now(), x: x - box.left, y: y - box.top }])
    buzz('done')
    // Two taps never take a heart back.
    if (post.mine !== 'love') react('love')
  }
  const tap = useTaps(() => {}, heart)
  const w = post.workout
  return (
    <article className="post" ref={ref} aria-label={`Post by ${post.name}`} aria-posinset={place} aria-setsize={-1} data-post={post.id}>
      {post.media.length > 0 ? (
        <div className="shots" tabIndex={post.media.length > 1 ? 0 : undefined} role="group" aria-label="Photos and videos">
          {post.media.map((m, i) => (
            <div className="frame" key={m.id} onClick={m.type.startsWith('video/') ? undefined : tap}>
              {m.type.startsWith('video/') ? (
                <Clip id={m.id} on={on} name={post.name} sound={sound} onSound={onSound} onHeart={heart} />
              ) : (
                <Photo id={m.id} alt={`Photo${post.media.length > 1 ? ` ${i + 1} of ${post.media.length}` : ''} by ${post.name}`} />
              )}
              {post.media.length > 1 && (
                <span className="place" aria-hidden="true">
                  {i + 1}/{post.media.length}
                </span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="words" onClick={tap}>
          {!w && <p>{post.caption}</p>}
        </div>
      )}
      <div className="about">
        <p>
          <button type="button" className="who" onClick={() => setPerson({ id: post.author, name: post.name })}>
            {post.name}
          </button>{' '}
          <span className="small">{ago(post.created_at)}</span>
        </p>
        {post.tags.length > 0 && (
          <p className="with">
            with{' '}
            {post.tags.map((t) => (
              <button key={t.id} type="button" className="who" onClick={() => setPerson(t)}>
                {t.name}
              </button>
            ))}
          </p>
        )}
        {post.caption && (post.media.length > 0 || w) && <p className="caption">{post.caption}</p>}
        {w && (
          <div className="shared">
            <strong>{w.name}</strong>
            <span className="small">
              {w.minutes} min, {w.sets} {w.sets === 1 ? 'set' : 'sets'}
            </span>
            <span className="small">{w.exercises.join(', ')}</span>
          </div>
        )}
      </div>
      <div className="acts">
        <React post={post} onPick={react} />
        <button type="button" className="act" onClick={() => setOpen('comments')} aria-label={`Comments, ${post.comments}`}>
          <Icon name="chat" size={28} />
          <span aria-hidden="true">{post.comments}</span>
        </button>
        <button type="button" className="act" onClick={() => setOpen('more')} aria-label="More about this post">
          <Icon name="more" size={28} />
        </button>
      </div>
      {hearts.map((h) => (
        <img
          key={h.id}
          className="heart"
          src={face('love')}
          alt=""
          style={{ left: h.x, top: h.y }}
          onAnimationEnd={() => setHearts((all) => all.filter((x) => x.id !== h.id))}
        />
      ))}
      {person && <Person person={person} onClose={() => setPerson(null)} />}
      {open === 'comments' && <Comments post={post} me={me} change={change} onClose={() => setOpen(null)} />}
      {open === 'more' && (
        <Dialog title={mine ? 'Your post' : post.name} onClose={() => setOpen(null)}>
          <div className="btns stacked">
            {(mine || me.moderator) && (
              <button type="button" className="btn danger" onClick={() => act('delete', 'Post deleted.')}>
                Delete post
              </button>
            )}
            {post.tags.some((t) => t.id === me.id) && (
              <button
                type="button"
                className="btn"
                onClick={() =>
                  void ask(account.id, 'untag', { id: post.id }).then((r) => {
                    setOpen(null)
                    if (r.ok) change((p) => ({ ...p, tags: p.tags.filter((t) => t.id !== me.id) }))
                    notify(r.ok ? 'Your tag was removed.' : why(r))
                  })
                }
              >
                Remove my tag
              </button>
            )}
            {!mine && (
              <>
                <button type="button" className="btn" onClick={() => act('report', 'Thank you. You will not see this post again.')}>
                  Report post
                </button>
                <button type="button" className="btn" onClick={() => act('block', `You and ${post.name} no longer see each other.`)}>
                  Block {post.name}
                </button>
              </>
            )}
          </div>
        </Dialog>
      )}
    </article>
  )
}

/** Tap for a quick reaction. Hold and slide to choose another one. */
function React({ post, onPick }: { post: Post; onPick: (k: Kind | null) => void }) {
  const [open, setOpen] = useState(false)
  const [over, setOver] = useState<Kind | null>(null)
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** The end of a hold is followed by a click that must not count. */
  const held = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const total = kinds.reduce((n, k) => n + (post.reactions[k] ?? 0), 0)
  const best = kinds.filter((k) => post.reactions[k]).sort((a, b) => post.reactions[b]! - post.reactions[a]!)
  const pick = (k: Kind) => {
    buzz('done')
    onPick(k === post.mine ? null : k)
    setOpen(false)
    setOver(null)
  }
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false)
    }
    addEventListener('pointerdown', away)
    addEventListener('keydown', away)
    return () => {
      removeEventListener('pointerdown', away)
      removeEventListener('keydown', away)
    }
  }, [open])
  useEffect(() => () => clearTimeout(wait.current), [])
  const under = (e: React.PointerEvent) =>
    (document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-kind]')?.dataset.kind as Kind | undefined) ?? null
  return (
    <div className="react" ref={box} data-own-buzz>
      {open && (
        <div className="picker" role="group" aria-label="Choose a reaction">
          {kinds.map((k) => (
            <button
              key={k}
              type="button"
              data-kind={k}
              className={over === k ? 'over' : undefined}
              aria-label={KINDS[k]}
              aria-pressed={post.mine === k}
              onClick={() => pick(k)}
            >
              <img src={face(k)} alt="" width="40" height="40" draggable={false} />
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        className="act"
        aria-label={`React, ${total} ${total === 1 ? 'reaction' : 'reactions'}${post.mine ? `, yours is ${KINDS[post.mine]}` : ''}`}
        aria-expanded={open}
        aria-pressed={post.mine !== null}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button) return
          held.current = false
          e.currentTarget.setPointerCapture(e.pointerId)
          clearTimeout(wait.current)
          wait.current = setTimeout(() => {
            held.current = true
            setOpen(true)
            buzz('tap')
          }, 260)
        }}
        onPointerMove={(e) => {
          if (!held.current) return
          const k = under(e)
          if (k && k !== over) buzz('pick')
          setOver(k)
        }}
        onPointerUp={(e) => {
          clearTimeout(wait.current)
          const k = held.current ? under(e) : null
          if (k) pick(k)
          setOver(null)
        }}
        onPointerCancel={() => {
          clearTimeout(wait.current)
          setOver(null)
        }}
        onClick={(e) => {
          if (held.current) return void (held.current = false)
          // A keyboard or screen reader cannot hold, so it gets the choices at once.
          if (e.detail === 0) return setOpen(!open)
          if (open) return setOpen(false)
          pick(post.mine ?? 'strong')
        }}
      >
        <img
          src={face(post.mine ?? best[0] ?? 'strong')}
          alt=""
          width="34"
          height="34"
          draggable={false}
          className={post.mine ? 'on' : ''}
        />
        <span aria-hidden="true">{total}</span>
      </button>
    </div>
  )
}

function Comments({ post, me, change, onClose }: { post: Post; me: Me; change: (f: (p: Post) => Post) => void; onClose: () => void }) {
  const { account } = useApp()
  const [list, setList] = useState<Comment[] | null>(null)
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const [sending, setSending] = useState(false)
  const set = (comments: Comment[]) => {
    setList(comments)
    change((p) => ({ ...p, comments: comments.length }))
  }
  const load = async () => {
    const r = await ask<{ comments: Comment[] }>(account.id, 'comments', { id: post.id })
    setProblem(why(r))
    if (r.ok) set(r.data.comments)
  }
  const first = useRef(load)
  useEffect(() => void first.current(), [])
  const act = async (path: 'delete' | 'report', id: string) => {
    const r = await ask(account.id, path, { id })
    setProblem(why(r))
    if (r.ok) await load()
  }
  return (
    <Dialog title="Comments" onClose={onClose}>
      {list?.length === 0 && <p className="muted">No comments yet.</p>}
      {!list && !problem && <p role="status">Loading comments.</p>}
      <ul className="rows comments">
        {list?.map((c) => (
          <li className="row" key={c.id}>
            <span className="grow">
              <strong>{c.name}</strong> <span className="muted small">{ago(c.created_at)}</span>
              <span className="block">{c.text}</span>
            </span>
            {c.author === me.id || me.moderator ? (
              <button
                type="button"
                className="btn icon quiet"
                aria-label={`Delete comment by ${c.name}`}
                onClick={() => void act('delete', c.id)}
              >
                <Icon name="bin" size={18} />
              </button>
            ) : (
              <button
                type="button"
                className="btn quiet small"
                aria-label={`Report comment by ${c.name}`}
                onClick={() => void act('report', c.id)}
              >
                Report
              </button>
            )}
          </li>
        ))}
      </ul>
      {problem && (
        <p className="note alert" role="alert">
          {problem}
        </p>
      )}
      <form
        className="say"
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim() || sending) return
          setSending(true)
          void ask(account.id, 'comment', { id: post.id, text }).then(async (r) => {
            setSending(false)
            if (!r.ok) return setProblem(why(r))
            setText('')
            await load()
          })
        }}
      >
        <input
          aria-label="Your comment"
          placeholder="Say something nice"
          maxLength={300}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn primary" disabled={!text.trim() || sending}>
          Send
        </button>
      </form>
    </Dialog>
  )
}

/** Name, blocking and leaving, shown in Settings. */
export function CommunitySettings() {
  const { account, notify } = useApp()
  const [me, setMe] = useState<Me | null | undefined>()
  const [name, setName] = useState('')
  const [sure, setSure] = useState(false)
  const navigate = useNavigate()
  useEffect(() => {
    let live = true
    void ask<{ me: Me | null }>(account.id, 'me').then((r) => {
      if (!live) return
      setMe(r.ok ? r.data.me : undefined)
      if (r.ok) setName(r.data.me?.name ?? '')
    })
    return () => void (live = false)
  }, [account.id])
  if (me === undefined) return <p className="muted">Connect to the internet to change your community profile.</p>
  if (me === null)
    return (
      <button type="button" className="btn" onClick={() => void navigate('/clips')}>
        Join the community
      </button>
    )
  return (
    <>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          void ask<{ me: Me }>(account.id, 'join', { name, agreed: true }).then((r) => notify(r.ok ? 'Name saved.' : why(r)))
        }}
      >
        <Field label="Your name in the community">
          <input value={name} required minLength={2} maxLength={24} autoComplete="off" onChange={(e) => setName(e.target.value)} />
        </Field>
        <button className="btn">Save name</button>
      </form>
      <div className="btns">
        <button
          type="button"
          className="btn"
          onClick={() => void ask(account.id, 'unblock').then((r) => notify(r.ok ? 'Nobody is blocked now.' : why(r)))}
        >
          Unblock everyone
        </button>
        <button type="button" className="btn danger" onClick={() => setSure(true)}>
          Leave the community
        </button>
      </div>
      {sure && (
        <Dialog title="Leave the community?" onClose={() => setSure(false)}>
          <p>All your posts, comments and reactions are deleted. Your training log stays.</p>
          <button
            type="button"
            className="btn danger"
            onClick={() =>
              void ask(account.id, 'leave').then((r) => {
                setSure(false)
                if (!r.ok) return notify(why(r))
                setMe(null)
                notify('You left the community.')
              })
            }
          >
            Leave and delete my posts
          </button>
        </Dialog>
      )}
    </>
  )
}
