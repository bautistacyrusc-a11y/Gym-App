import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useApp } from '../app-context.tsx'
import {
  connect,
  devices,
  disconnect,
  finishConnect,
  known,
  look,
  move,
  open,
  play,
  playlists,
  previous,
  search,
  skip,
  toggle,
  useMusic,
  type Choice,
  type Now,
} from '../data/spotify.ts'
import { call } from '../lib/api.ts'
import { readSpotify } from '../lib/spotify.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Field } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'

const Art = ({ of, size }: { of: string | null; size: number }) =>
  of ? (
    <img src={of} alt="" width={size} height={size} loading="lazy" />
  ) : (
    <span className="art" style={{ width: size, height: size }}>
      <Icon name="music" size={size / 2.4} />
    </span>
  )

/** Music in a workout: chosen, played and paused here once Spotify is connected, or a pasted link. */
export function MusicCard() {
  const { db, account, online, settings } = useApp()
  const { pathname } = useLocation()
  const music = useMusic()
  const [id, setId] = useState('')
  const [dialog, setDialog] = useState<'choose' | 'link' | null>(null)
  const [player, setPlayer] = useState(false)
  useEffect(() => {
    let live = true
    void call<{ clientId: string }>('GET', '/music', { account: account.id }).then((r) => {
      if (!live) return
      const found = r.ok ? r.data.clientId : known()
      setId(found)
      void open(db, found)
    })
    return () => void (live = false)
  }, [db, account.id, online])
  const { now, link, busy, problem, open: openUrl, recent } = music
  // Another device changes songs without telling, so it is asked now and then.
  const other = Boolean(now)
  useEffect(() => {
    if (link !== 'on') return
    const see = () => document.visibilityState === 'visible' && void look()
    const beat = other ? setInterval(see, 15_000) : undefined
    document.addEventListener('visibilitychange', see)
    return () => {
      clearInterval(beat)
      document.removeEventListener('visibilitychange', see)
    }
  }, [link, other])
  const pasted = settings.music_url ? readSpotify(settings.music_url) : null
  const on = link === 'on' && online

  return (
    <section className="tunes" aria-label="Music">
      <img className="spotify-logo" src="/spotify/logo-white.svg" alt="Spotify" />
      {on ? (
        <>
          <div className="playing">
            <Art of={now?.art ?? null} size={92} />
            <div className="what">
              {now ? (
                <>
                  <a href={now.link} target="_blank" rel="noreferrer">
                    <strong>{now.title}</strong>
                  </a>
                  <span>{now.artist}</span>
                  <span className="small">Spotify on {now.device.name}</span>
                </>
              ) : (
                <>
                  <strong>Pick your music</strong>
                  <span>Search Spotify or use your playlists.</span>
                </>
              )}
            </div>
          </div>
          {now && <Along now={now} />}
          <div className="keys">
            {now && (
              <>
                <button type="button" aria-label="Previous song" disabled={busy} onClick={() => void previous()}>
                  <Icon name="before" size={26} />
                </button>
                <button
                  type="button"
                  className="main"
                  aria-label={now.paused ? 'Play music' : 'Pause music'}
                  disabled={busy}
                  onClick={() => void toggle()}
                >
                  <Icon name={now.paused ? 'play' : 'pause'} size={30} />
                </button>
                <button type="button" aria-label="Next song" disabled={busy} onClick={() => void skip()}>
                  <Icon name="after" size={26} />
                </button>
              </>
            )}
            <button type="button" className={now ? 'wide' : 'wide main'} onClick={() => setDialog('choose')}>
              <Icon name="search" size={20} /> {now ? 'Choose' : 'Choose music'}
            </button>
          </div>
          {recent.length > 0 && (!now || now.paused) && (
            <ul className="shelf" aria-label="Played before">
              {recent.map((c) => (
                <li key={c.uri}>
                  <button type="button" aria-label={`Play ${c.name}`} disabled={busy} onClick={() => void play(c)}>
                    <Art of={c.art} size={72} />
                    <span className="small">{c.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <div className="playing">
            <Art of={null} size={64} />
            <div className="what">
              <strong>{pasted ? 'Your music' : 'Train with music'}</strong>
              <span>{online ? (id ? 'Pick songs here. They play in your Spotify app.' : 'From Spotify') : 'You are offline.'}</span>
            </div>
          </div>
          <div className="keys">
            {id && online && (
              <button type="button" className="wide main" onClick={() => void connect(id, pathname)}>
                Connect Spotify
              </button>
            )}
            {pasted ? (
              <>
                {pasted.player && online && (
                  <button type="button" className={id ? 'wide' : 'wide main'} aria-expanded={player} onClick={() => setPlayer(!player)}>
                    <Icon name={player ? 'cross' : 'play'} size={20} /> {player ? 'Hide player' : 'Play here'}
                  </button>
                )}
                <a className="wide" href={pasted.open} target="_blank" rel="noreferrer">
                  Open Spotify
                </a>
                <button type="button" className="wide" onClick={() => setDialog('link')}>
                  Change
                </button>
              </>
            ) : (
              <button type="button" className={id ? 'wide' : 'wide main'} onClick={() => setDialog('link')}>
                Paste a Spotify link
              </button>
            )}
          </div>
          {player && pasted?.player && online && (
            <iframe
              title="Spotify player"
              src={pasted.player}
              height="152"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"
              loading="lazy"
            />
          )}
        </>
      )}
      {problem && (
        <p className="small" role="alert">
          {problem}
        </p>
      )}
      {openUrl && (
        <div className="keys">
          <a className="wide main" href={openUrl} target="_blank" rel="noreferrer">
            Open Spotify
          </a>
        </div>
      )}
      {dialog === 'link' && <LinkDialog onClose={() => setDialog(null)} />}
      {dialog === 'choose' && <Chooser onClose={() => setDialog(null)} />}
    </section>
  )
}

/** How far the song is. */
function Along({ now }: { now: Now }) {
  const [time, setTime] = useState(() => Date.now())
  useEffect(() => {
    if (now.paused) return
    const beat = setInterval(() => setTime(Date.now()), 1000)
    return () => clearInterval(beat)
  }, [now.paused])
  const at = Math.min(now.duration, now.position + (now.paused ? 0 : Math.max(0, time - now.at)))
  return (
    <div className="along" aria-hidden="true">
      <i style={{ width: `${now.duration ? (at / now.duration) * 100 : 0}%` }} />
    </div>
  )
}

const IDEAS = ['Gym', 'Powerlifting', 'Hip hop workout', 'Rock workout', 'Running', 'Chill']
function Chooser({ onClose }: { onClose: () => void }) {
  const { problem, now, recent } = useMusic()
  const { settings } = useApp()
  const [q, setQ] = useState('')
  const [own, setOwn] = useState<Choice[] | null>(null)
  const [found, setFound] = useState<{ q: string; songs: Choice[]; playlists: Choice[]; albums: Choice[] } | null>(null)
  const [wrong, setWrong] = useState('')
  const [places, setPlaces] = useState<{ id: string; name: string }[]>([])
  const fail = (e: unknown) => setWrong(e instanceof Error ? e.message : 'Spotify did not answer.')
  useEffect(() => {
    playlists().then(setOwn, fail)
    devices().then(setPlaces, () => {})
  }, [])
  const want = q.trim()
  useEffect(() => {
    if (!want) return
    let live = true
    const wait = setTimeout(() => {
      search(want).then(
        (r) => {
          if (!live) return
          setWrong('')
          setFound({ q: want, ...r })
        },
        (e) => live && fail(e),
      )
    }, 450)
    return () => {
      live = false
      clearTimeout(wait)
    }
  }, [want])
  const list = (title: string, items: Choice[]) =>
    items.length > 0 && (
      <section aria-label={title}>
        <h3>{title}</h3>
        <ul className="rows">
          {items.map((c) => (
            <li key={c.uri}>
              <button
                type="button"
                className="row"
                onClick={() => {
                  void play(c)
                  onClose()
                }}
              >
                <Art of={c.art} size={52} />
                <span className="grow">
                  {c.name}
                  <br />
                  <span className="muted small">{c.by}</span>
                </span>
                <Icon name="play" size={20} />
              </button>
            </li>
          ))}
        </ul>
      </section>
    )
  const pasted = settings.music_url ? readSpotify(settings.music_url)?.open.match(/\/(playlist|album|track)\/(\w+)$/) : null
  return (
    <Dialog title="Choose music" onClose={onClose} tall>
      <img className="spotify-logo themed" src="/spotify/logo-white.svg" alt="Spotify" />
      <Field label="Search Spotify">
        <input
          type="search"
          value={q}
          maxLength={80}
          autoComplete="off"
          placeholder="Song, artist or playlist"
          onChange={(e) => setQ(e.target.value)}
        />
      </Field>
      {!want && (
        <div className="btns" role="group" aria-label="Ideas">
          {IDEAS.map((x) => (
            <button key={x} type="button" className="btn" onClick={() => setQ(x)}>
              {x}
            </button>
          ))}
        </div>
      )}
      {(wrong || problem) && (
        <p className="note alert" role="alert">
          {wrong || problem}
        </p>
      )}
      <div className="choices" aria-live="polite">
        {want ? (
          found?.q === want ? (
            <>
              {list('Songs', found.songs)}
              {list('Playlists', found.playlists)}
              {list('Albums', found.albums)}
              {!found.songs.length && !found.playlists.length && !found.albums.length && <p className="muted">Nothing found.</p>}
            </>
          ) : (
            !wrong && <p className="muted">Searching</p>
          )
        ) : (
          <>
            {pasted &&
              list('Saved link', [{ uri: `spotify:${pasted[1]}:${pasted[2]}`, name: 'Your saved music', by: 'Spotify', art: null }])}
            {list('Played before', recent.slice(0, 4))}
            {own ? list('Your playlists', own) : !wrong && <p className="muted">Loading your playlists</p>}
          </>
        )}
      </div>
      {places.length > 1 && (
        <Field label="Play on">
          <select value={places.find((p) => p.id === now?.device.id)?.id ?? places[0]!.id} onChange={(e) => void move(e.target.value)}>
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <button type="button" className="btn quiet" onClick={() => void disconnect().then(onClose)}>
        Disconnect Spotify
      </button>
      <p className="muted small">Your Spotify sign-in stays on this device.</p>
    </Dialog>
  )
}

/** Spotify leads back to this page after its sign-in. */
export function SpotifyReturn() {
  const { db, notify } = useApp()
  const navigate = useNavigate()
  const { search: query } = useLocation()
  const once = useRef(false)
  useEffect(() => {
    if (once.current) return
    once.current = true
    void finishConnect(db, new URLSearchParams(query)).then(({ back, problem }) => {
      notify(problem ?? 'Spotify is connected.')
      void navigate(back, { replace: true })
    })
  }, [db, notify, navigate, query])
  return (
    <p className="empty" role="status">
      Connecting Spotify
    </p>
  )
}

function LinkDialog({ onClose }: { onClose: () => void }) {
  const { settings, updateSettings, notify } = useApp()
  const [text, setText] = useState(settings.music_url ?? '')
  const [wrong, setWrong] = useState(false)
  return (
    <Dialog title="Spotify" onClose={onClose}>
      <ol className="steps">
        <li>Open a playlist in Spotify, or start a Jam to listen with friends.</li>
        <li>Tap Share, then Copy link.</li>
        <li>Paste it here.</li>
      </ol>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          const music = readSpotify(text)
          if (!music) return setWrong(true)
          void updateSettings({ music_url: music.open }).then(() => {
            notify('Music saved.')
            onClose()
          })
        }}
      >
        <Field label="Spotify link">
          <input
            value={text}
            inputMode="url"
            autoComplete="off"
            maxLength={300}
            aria-invalid={wrong || undefined}
            onChange={(e) => {
              setText(e.target.value)
              setWrong(false)
            }}
          />
        </Field>
        {wrong && (
          <p className="note alert" role="alert">
            That is not a Spotify link. Use Share, then Copy link, in Spotify.
          </p>
        )}
        <button className="btn primary">Save music</button>
      </form>
      {settings.music_url && (
        <button type="button" className="btn quiet" onClick={() => void updateSettings({ music_url: null }).then(onClose)}>
          Remove music
        </button>
      )}
      <p className="muted small">Whole songs play in the Spotify app. The player in Vigro may only play short samples.</p>
    </Dialog>
  )
}
