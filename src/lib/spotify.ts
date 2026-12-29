export interface Music {
  /** Opens the Spotify app, or its site. */
  open: string
  /** The player that can stand inside a page. Shared listening sessions and short links have none. */
  player: string | null
}
const KINDS = 'playlist|album|track|artist|show|episode'
/** Reads what "Share" in Spotify copies. Anything that is not a Spotify address is refused. */
export function readSpotify(text: string): Music | null {
  const s = text.trim()
  const uri = new RegExp(`^spotify:(${KINDS}):([A-Za-z0-9]{10,40})$`).exec(s)
  if (uri) return { open: `https://open.spotify.com/${uri[1]}/${uri[2]}`, player: `https://open.spotify.com/embed/${uri[1]}/${uri[2]}` }
  // People often paste the words around the link as well.
  const found = /https:\/\/[^\s"<>]+/.exec(s)?.[0]
  if (!found) return null
  let url: URL
  try {
    url = new URL(found)
  } catch {
    return null
  }
  if (url.username || url.port) return null
  if (url.hostname === 'spotify.link' || url.hostname === 'spotify.app.link') return { open: url.href, player: null }
  if (url.hostname !== 'open.spotify.com') return null
  const hit = new RegExp(`^/(?:intl-[a-z-]+/)?(?:embed/)?(${KINDS})/([A-Za-z0-9]{10,40})/?$`).exec(url.pathname)
  if (hit) return { open: `https://open.spotify.com/${hit[1]}/${hit[2]}`, player: `https://open.spotify.com/embed/${hit[1]}/${hit[2]}` }
  if (/^\/socialsession\/[A-Za-z0-9]+\/?$/.test(url.pathname)) return { open: url.href, player: null }
  return null
}
