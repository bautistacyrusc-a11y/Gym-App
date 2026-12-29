import { useEffect, useRef, useState, type RefObject } from 'react'
import { useApp } from '../app-context.tsx'
import { ask, send, why, type Me, type SharedWorkout } from '../data/community.ts'
import { finish, MAX_FILM, paint, sizeOf, UNTOUCHED, type Edit } from '../data/edit.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Check, Field } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'

interface Pick {
  file: File
  url: string
  edit: Edit
  /** Seconds, 0 until it is known. */
  length: number
}
const isFilm = (p: Pick) => p.file.type.startsWith('video/')
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor((s * 10) % 10)}`
interface Person {
  id: string
  name: string
}

export function Compose({
  me,
  workout,
  onClose,
  onPosted,
}: {
  me: Me
  workout: SharedWorkout | null
  onClose: () => void
  onPosted: () => void
}) {
  const { account } = useApp()
  const [picks, setPicks] = useState<Pick[]>([])
  const [at, setAt] = useState(0)
  const [page, setPage] = useState<'edit' | 'post'>('edit')
  const [big, setBig] = useState(false)
  const [caption, setCaption] = useState('')
  const [tags, setTags] = useState<Person[]>([])
  const [withWorkout, setWithWorkout] = useState(true)
  const [problem, setProblem] = useState('')
  const [step, setStep] = useState('')
  const film = useRef<HTMLVideoElement>(null)
  // Stays the same when sending is tried again, so nothing is posted twice.
  const [id] = useState(() => crypto.randomUUID())
  const sent = useRef(new Map<string, string>())
  const stop = useRef(false)
  const shown = useRef<Pick[]>([])
  useEffect(() => void (shown.current = picks), [picks])
  useEffect(() => {
    stop.current = false
    return () => {
      stop.current = true
      shown.current.forEach((p) => URL.revokeObjectURL(p.url))
    }
  }, [])
  const card = withWorkout ? workout : null
  const pick = picks[at]
  const change = (url: string, patch: Partial<Edit>, length?: number) =>
    setPicks((list) => list.map((p) => (p.url === url ? { ...p, length: length ?? p.length, edit: { ...p.edit, ...patch } } : p)))

  const add = (list: FileList | null) => {
    const files = [...(list ?? [])].filter((f) => /^(image|video)\//.test(f.type)).slice(0, 4 - picks.length)
    if (!files.length) return
    setPicks([...picks, ...files.map((file) => ({ file, url: URL.createObjectURL(file), edit: UNTOUCHED, length: 0 }))])
    setAt(picks.length)
    setPage('edit')
  }
  const go = async () => {
    setProblem('')
    try {
      const media: string[] = []
      for (const [i, p] of picks.entries()) {
        const part = picks.length > 1 ? ` ${i + 1} of ${picks.length}` : ''
        const key = `${p.url} ${JSON.stringify(p.edit)}`
        if (!sent.current.has(key)) {
          setStep(`Preparing${part}`)
          const blob = await finish(p.file, p.edit, p.length, (x) => setStep(`Preparing${part}, ${Math.floor(x * 100)}%`))
          if (stop.current) return
          setStep(`Sending${part}`)
          sent.current.set(key, await send(account.id, blob))
        }
        if (stop.current) return
        media.push(sent.current.get(key)!)
      }
      setStep('Posting')
      const r = await ask(account.id, 'post', { id, caption, workout: card, media, tags: tags.map((t) => t.id) })
      if (!r.ok) throw new Error(why(r))
      if (!stop.current) onPosted()
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'That did not work. Try again.')
      setStep('')
    }
  }
  const stage = pick && (
    <div className="proof">
      <Preview key={pick.url} pick={pick} film={film} onLength={(s) => change(pick.url, { end: Math.min(s, MAX_FILM) }, s)} />
      {page === 'post' && (
        <>
          <div className="over" aria-hidden="true">
            <strong>{me.name}</strong>
            {tags.length > 0 && <span className="small">with {tags.map((t) => t.name).join(', ')}</span>}
            {caption && <span className="small">{caption}</span>}
          </div>
          <button
            type="button"
            className="cover"
            aria-label={big ? 'Make preview smaller' : 'Make preview bigger'}
            onClick={() => setBig(!big)}
          >
            <span className="grow-icon">
              <Icon name={big ? 'shrink' : 'expand'} />
            </span>
          </button>
        </>
      )}
    </div>
  )
  const strip = (
    <div className="strip">
      {picks.map((p, i) => (
        <button
          key={p.url}
          type="button"
          className="thumb"
          aria-label={`Edit ${isFilm(p) ? 'video' : 'photo'} ${i + 1}`}
          aria-pressed={i === at}
          onClick={() => setAt(i)}
        >
          {isFilm(p) ? <video src={p.url} muted playsInline preload="metadata" /> : <img src={p.url} alt="" />}
        </button>
      ))}
      {picks.length < 4 && (
        <label className={picks.length ? 'thumb add' : 'add'}>
          <Icon name={picks.length ? 'plus' : 'camera'} size={picks.length ? 24 : 40} />
          <span className={picks.length ? 'sr-only' : ''}>{picks.length ? 'Add more' : 'Photo or video'}</span>
          <input
            type="file"
            accept="image/*,video/*"
            multiple
            onChange={(e) => {
              add(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
      )}
    </div>
  )
  return (
    <Dialog title={page === 'edit' && pick ? 'Edit' : 'New post'} onClose={onClose} tall>
      <div className={`studio${big && page === 'post' && pick ? ' big' : ''}`}>
        {stage}
        {pick && page === 'edit' && (
          <>
            {isFilm(pick) && pick.length > 0 && (
              <Trim
                pick={pick}
                onChange={(start, end, look) => {
                  change(pick.url, { start, end })
                  if (film.current) film.current.currentTime = look
                }}
              />
            )}
            <Tools
              pick={pick}
              change={(patch) => change(pick.url, patch)}
              onRemove={() => {
                URL.revokeObjectURL(pick.url)
                setPicks(picks.filter((p) => p !== pick))
                setAt(Math.max(0, at - 1))
              }}
            />
            {strip}
            <button type="button" className="btn primary big" onClick={() => setPage('post')}>
              Next
            </button>
          </>
        )}
        {(!pick || page === 'post') && (
          <div className="write">
            {!pick && strip}
            {workout && (
              <Check
                label={`Show my workout: ${workout.name}`}
                hint="Its name, time, sets and exercises. Your weights stay private."
                checked={withWorkout}
                onChange={setWithWorkout}
              />
            )}
            <Field label="Write something">
              <textarea rows={2} maxLength={500} value={caption} onChange={(e) => setCaption(e.target.value)} />
            </Field>
            <TagPeople tags={tags} onChange={setTags} />
            {problem && (
              <p className="note alert" role="alert">
                {problem}
              </p>
            )}
            <div className="btns">
              {pick && (
                <button type="button" className="btn" disabled={!!step} onClick={() => setPage('edit')}>
                  Back to editing
                </button>
              )}
            </div>
            <button
              type="button"
              className="btn primary big"
              disabled={!!step || (!picks.length && !caption.trim() && !card)}
              onClick={() => void go()}
            >
              {step || 'Post'}
            </button>
            <p className="muted small">
              Everyone in Clips can see this. The place where it was filmed is removed first.{' '}
              {step ? 'Keep Vigro open until it is posted.' : ''}
            </p>
          </div>
        )}
      </div>
    </Dialog>
  )
}

/** Shows the photo or video exactly as it will be posted. */
function Preview({ pick, film, onLength }: { pick: Pick; film: RefObject<HTMLVideoElement | null>; onLength: (seconds: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const now = useRef(pick)
  const redraw = useRef(() => {})
  const video = isFilm(pick)
  useEffect(() => {
    now.current = pick
    redraw.current()
  }, [pick])
  useEffect(() => {
    let frame = 0
    const draw = () => {
      const source = film.current ?? image.current
      const c = canvas.current?.getContext('2d')
      if (!source || !c) return
      const [w, h] =
        source instanceof HTMLVideoElement ? [source.videoWidth, source.videoHeight] : [source.naturalWidth, source.naturalHeight]
      if (!w || !h) return
      const { edit } = now.current
      const size = sizeOf(w, h, edit, 960)
      if (c.canvas.width !== size.width || c.canvas.height !== size.height) Object.assign(c.canvas, size)
      paint(c, (x, y, dw, dh) => c.drawImage(source, x, y, dw, dh), w, h, edit)
    }
    redraw.current = draw
    if (!video) return
    const v = film.current!
    const tick = () => {
      const { start, end } = now.current.edit
      // Plays the chosen part again and again.
      if (end && (v.currentTime >= end || v.currentTime < start - 0.3)) v.currentTime = start
      if (v.readyState >= 2) draw()
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [video, film])
  return (
    <>
      <canvas ref={canvas} role="img" aria-label="Preview" />
      {video ? (
        <video
          ref={film}
          className="source"
          src={pick.url}
          muted={pick.edit.quiet}
          loop
          playsInline
          preload="auto"
          aria-hidden="true"
          tabIndex={-1}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget
            const known = () => {
              if (!pick.length && Number.isFinite(v.duration)) onLength(v.duration)
              v.play().catch(() => {
                v.muted = true
                v.play().catch(() => {})
              })
            }
            if (Number.isFinite(v.duration)) return known()
            // Some recordings only tell their length once their end was looked at.
            v.addEventListener(
              'durationchange',
              () => {
                v.currentTime = 0
                known()
              },
              { once: true },
            )
            v.currentTime = 1e6
          }}
        />
      ) : (
        <img ref={image} className="source" src={pick.url} alt="" onLoad={() => redraw.current()} />
      )}
    </>
  )
}

function Trim({ pick, onChange }: { pick: Pick; onChange: (start: number, end: number, look: number) => void }) {
  const { length, url } = pick
  const { start, end } = pick.edit
  const strip = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    // Small pictures along the video, so the right moment is easy to find.
    const v = Object.assign(document.createElement('video'), { src: url, muted: true, playsInline: true, preload: 'auto' })
    const c = strip.current!.getContext('2d')!
    const n = 8
    let i = 0
    const next = () => i < n && (v.currentTime = ((i + 0.5) / n) * length)
    v.onloadeddata = next
    v.onseeked = () => {
      const [w, h] = [c.canvas.width / n, c.canvas.height]
      const k = Math.max(w / v.videoWidth, h / v.videoHeight)
      c.save()
      c.beginPath()
      c.rect(i * w, 0, w, h)
      c.clip()
      c.drawImage(v, i * w + (w - v.videoWidth * k) / 2, (h - v.videoHeight * k) / 2, v.videoWidth * k, v.videoHeight * k)
      c.restore()
      i++
      next()
    }
    return () => {
      v.onseeked = v.onloadeddata = null
      v.removeAttribute('src')
      v.load()
    }
  }, [url, length])
  const least = Math.min(1, length)
  const set = (side: 'start' | 'end', value: number) => {
    if (side === 'start') {
      const s = Math.min(value, length - least)
      onChange(s, Math.min(Math.max(end, s + least), s + MAX_FILM), s)
    } else {
      const e = Math.max(value, least)
      onChange(Math.max(Math.min(start, e - least), e - MAX_FILM), e, Math.max(0, e - 0.4))
    }
  }
  return (
    <div className="trim">
      <div className="frames">
        <canvas ref={strip} width="640" height="96" aria-hidden="true" />
        <i style={{ left: 0, width: `${(start / length) * 100}%` }} />
        <i style={{ right: 0, width: `${(1 - end / length) * 100}%` }} />
        {(['start', 'end'] as const).map((side) => (
          <input
            key={side}
            type="range"
            min={0}
            max={length}
            step={0.1}
            value={side === 'start' ? start : end}
            aria-label={side === 'start' ? 'Start of the video' : 'End of the video'}
            aria-valuetext={`${(side === 'start' ? start : end).toFixed(1)} seconds`}
            onChange={(e) => set(side, Number(e.target.value))}
          />
        ))}
      </div>
      <p className="small num">
        {clock(start)} to {clock(end)}, {(end - start).toFixed(1)} seconds
      </p>
    </div>
  )
}

function Tools({ pick, change, onRemove }: { pick: Pick; change: (patch: Partial<Edit>) => void; onRemove: () => void }) {
  const { edit } = pick
  const [writing, setWriting] = useState(Boolean(edit.text))
  return (
    <>
      <div className="edits" role="group" aria-label="Edit">
        <button type="button" aria-pressed={edit.fill} onClick={() => change({ fill: !edit.fill })}>
          <Icon name="crop" /> Fill screen
        </button>
        <button type="button" onClick={() => change({ turn: (edit.turn + 1) % 4 })}>
          <Icon name="turn" /> Turn
        </button>
        <button type="button" aria-pressed={writing} onClick={() => setWriting(!writing)}>
          <Icon name="text" /> Text
        </button>
        {isFilm(pick) && (
          <button type="button" aria-pressed={!edit.quiet} onClick={() => change({ quiet: !edit.quiet })}>
            <Icon name={edit.quiet ? 'silent' : 'sound'} /> Sound
          </button>
        )}
        <button type="button" onClick={onRemove}>
          <Icon name="bin" /> Remove
        </button>
      </div>
      {writing && (
        <div className="texting">
          <input
            aria-label="Text on the picture"
            placeholder="Text on the picture"
            maxLength={80}
            value={edit.text}
            onChange={(e) => change({ text: e.target.value })}
          />
          <select aria-label="Place of the text" value={edit.at} onChange={(e) => change({ at: e.target.value as Edit['at'] })}>
            <option value="top">Top</option>
            <option value="middle">Middle</option>
            <option value="bottom">Bottom</option>
          </select>
        </div>
      )}
    </>
  )
}

function TagPeople({ tags, onChange }: { tags: Person[]; onChange: (tags: Person[]) => void }) {
  const { account } = useApp()
  const [q, setQ] = useState('')
  const [found, setFound] = useState<{ q: string; people: Person[] } | null>(null)
  const want = q.trim().replace(/^@/, '')
  useEffect(() => {
    if (!want) return
    let live = true
    const wait = setTimeout(
      () =>
        void ask<{ people: Person[] }>(account.id, 'people', { q: want }).then(
          (r) => live && setFound({ q: want, people: r.ok ? r.data.people : [] }),
        ),
      200,
    )
    return () => {
      live = false
      clearTimeout(wait)
    }
  }, [want, account.id])
  const people = want ? found?.people.filter((p) => !tags.some((t) => t.id === p.id)) : undefined
  return (
    <div className="tagging">
      {tags.length > 0 && (
        <ul className="tags" aria-label="Tagged people">
          {tags.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                className="btn"
                aria-label={`Remove tag ${t.name}`}
                onClick={() => onChange(tags.filter((x) => x !== t))}
              >
                {t.name} <Icon name="cross" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {tags.length < 10 && (
        <Field label="Tag people">
          <input
            type="search"
            value={q}
            maxLength={24}
            placeholder="Their name in Clips"
            autoComplete="off"
            onChange={(e) => setQ(e.target.value)}
          />
        </Field>
      )}
      {people && people.length > 0 && (
        <ul className="rows" aria-label="People">
          {people.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="row"
                onClick={() => {
                  onChange([...tags, p])
                  setQ('')
                }}
              >
                <span className="grow">{p.name}</span>
                <Icon name="plus" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {people?.length === 0 && found?.q === want && (
        <p className="muted small" role="status">
          Nobody with that name.
        </p>
      )}
    </div>
  )
}
