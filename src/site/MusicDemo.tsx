import { useState } from 'react'
import { readSpotify } from '../lib/spotify.ts'

/** Spotify's own player, for a link that the visitor brings. Nothing is asked of Spotify before that. */
export function MusicDemo() {
  const [text, setText] = useState('')
  const [src, setSrc] = useState<string | null>(null)
  const [wrong, setWrong] = useState(false)
  return (
    <div className="site-panel">
      <img src="/spotify/logo-white.svg" alt="Spotify" className="site-spotify" />
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const player = readSpotify(text)?.player
          setWrong(!player)
          if (player) setSrc(player)
        }}
      >
        <label className="site-search">
          <span>Link to a playlist, album or song</span>
          <input
            type="url"
            inputMode="url"
            value={text}
            maxLength={300}
            autoComplete="off"
            aria-invalid={wrong}
            aria-describedby={wrong ? 'music-wrong' : undefined}
            onChange={(e) => {
              setText(e.target.value)
              setWrong(false)
            }}
          />
        </label>
        <button className="btn primary">Show the player</button>
      </form>
      {wrong && (
        <p id="music-wrong" className="note alert" role="alert">
          That link has no player. In Spotify, open a playlist, tap Share, then Copy link.
        </p>
      )}
      {src && (
        <iframe
          title="Spotify player"
          src={src}
          height="152"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"
        />
      )}
      <p className="site-note">
        The player may only play short samples. Whole songs play in the Spotify app. Vigro is not made or endorsed by Spotify.
      </p>
    </div>
  )
}
