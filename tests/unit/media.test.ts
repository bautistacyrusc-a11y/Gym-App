import { describe, expect, it } from 'vitest'
import { clean, mediaType } from '../../src/lib/media.ts'
import { readSpotify } from '../../src/lib/spotify.ts'

const bytes = (...parts: (string | number[])[]) =>
  Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)))
const text = (b: Uint8Array) => String.fromCharCode(...b)
const box = (kind: string, body: Uint8Array) => {
  const n = body.length + 8
  return bytes([0, 0, n >> 8, n & 255], kind, [...body])
}

describe('files for the community', () => {
  it('knows files by their content', () => {
    expect(mediaType(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
    expect(mediaType(bytes([0, 0, 0, 16], 'ftypqt  '))).toBe('video/mp4')
    expect(mediaType(bytes([0, 0, 0, 16], 'ftypheic'))).toBeNull()
    expect(mediaType(bytes('<svg xmlns='))).toBeNull()
    expect(mediaType(new Uint8Array())).toBeNull()
  })
  it('blanks the place in a video and keeps every other byte where it was', () => {
    const place = box('udta', bytes('+52.5200+013.4050/'))
    const film = bytes(
      [...box('ftyp', bytes('isom'))],
      [...box('moov', bytes([...box('mvhd', bytes('keep'))], [...place]))],
      [...box('mdat', bytes('udta+pictures'))],
    )
    const out = clean(film.slice(), 'video/mp4')
    expect(out.length).toBe(film.length)
    expect(text(out)).not.toContain('+52.52')
    expect(text(out)).toContain('keep')
    // The film itself may contain any bytes and is left alone.
    expect(text(out)).toContain('udta+pictures')
  })
  it('survives a broken video', () => {
    const film = bytes([0, 0, 0, 12], 'ftypisom', [0, 0, 0, 3], 'moov')
    expect(clean(film.slice(), 'video/mp4')).toEqual(film)
  })
  it('drops the camera notes of a photo', () => {
    const jpeg = bytes([0xff, 0xd8, 0xff, 0xe1, 0, 8], 'GPS!!!', [0xff, 0xdb, 0, 4, 1, 2, 0xff, 0xda, 0, 2], 'picture', [0xff, 0xd9])
    const out = clean(jpeg, 'image/jpeg')
    expect(text(out)).not.toContain('GPS')
    expect(text(out)).toContain('picture')
    expect([...out.slice(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xdb])
  })
})

describe('Spotify links', () => {
  const id = '37i9dQZF1DX76Wlfdnj7AP'
  it('reads what Spotify copies', () => {
    const want = { open: `https://open.spotify.com/playlist/${id}`, player: `https://open.spotify.com/embed/playlist/${id}` }
    expect(readSpotify(`https://open.spotify.com/playlist/${id}?si=abc`)).toEqual(want)
    expect(readSpotify(`Listen: https://open.spotify.com/intl-de/playlist/${id}`)).toEqual(want)
    expect(readSpotify(`spotify:playlist:${id}`)).toEqual(want)
    expect(readSpotify('https://open.spotify.com/socialsession/4kZbYq')).toEqual({
      open: 'https://open.spotify.com/socialsession/4kZbYq',
      player: null,
    })
    expect(readSpotify('https://spotify.link/AbC123')?.player).toBeNull()
  })
  it('refuses everything else', () => {
    for (const bad of [
      '',
      'gym mix',
      'javascript:alert(1)',
      `http://open.spotify.com/playlist/${id}`,
      `https://open.spotify.com.evil.example/playlist/${id}`,
      `https://open.spotify.com@evil.example/playlist/${id}`,
      'https://open.spotify.com/authorize?x=1',
    ])
      expect(readSpotify(bad), bad).toBeNull()
  })
})
