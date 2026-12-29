import { useState } from 'react'
import { useApp } from '../app-context.tsx'
import { readSpotify } from '../lib/spotify.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Field } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'

/** Music next to a workout: a playlist or a shared session from Spotify. */
export function MusicBar() {
  const { settings, online } = useApp()
  const [dialog, setDialog] = useState(false)
  const [player, setPlayer] = useState(false)
  const music = settings.music_url ? readSpotify(settings.music_url) : null
  return (
    <section className="section music" aria-label="Music">
      {music ? (
        <>
          <div className="btns">
            <a className="btn" href={music.open} target="_blank" rel="noreferrer">
              <Icon name="music" size={18} /> Open Spotify
            </a>
            {music.player && online && (
              <button type="button" className="btn" aria-expanded={player} onClick={() => setPlayer(!player)}>
                {player ? 'Hide player' : 'Play here'}
              </button>
            )}
            <button type="button" className="btn quiet" onClick={() => setDialog(true)}>
              Change
            </button>
          </div>
          {player && music.player && online && (
            <iframe
              title="Spotify player"
              src={music.player}
              height="152"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"
              loading="lazy"
            />
          )}
        </>
      ) : (
        <button type="button" className="btn quiet" onClick={() => setDialog(true)}>
          <Icon name="music" size={18} /> Add music from Spotify
        </button>
      )}
      {dialog && <MusicDialog onClose={() => setDialog(false)} />}
    </section>
  )
}

export function MusicDialog({ onClose }: { onClose: () => void }) {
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
      <p className="muted small">
        Whole songs play in the Spotify app. The player in Vigro may only play short samples. Vigro never sees your Spotify account.
      </p>
    </Dialog>
  )
}
