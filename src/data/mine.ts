import type { Face } from '../coach/face.ts'
import type { Style } from '../coach/figure.ts'
import type { LocalDb } from './db.ts'

/** How somebody wants to see their own 3D body. It is kept in this device's copy of the log and never sent. */
export interface Mine {
  /** Shown in place of the man or woman. */
  on: boolean
  /** Made once, so "Me" has something to show. */
  made: boolean
  who: 'man' | 'woman'
  hair: Style | 'none' | null
  dye: string | null
  /** Chosen by eye, from 0 to 1. Without it the tape measurements decide. */
  muscle: number | null
  /** When the face was made. The face itself is stored apart, because it is large. */
  face: number | null
}
export const NO_MINE: Mine = { on: false, made: false, who: 'man', hair: null, dye: null, muscle: null, face: null }

export const loadFace = async (db: LocalDb) => ((await db.meta.get('mine.face'))?.value as Face | undefined) ?? null
const put = (db: LocalDb, patch: Partial<Mine>) =>
  db.meta.get('mine').then((old) => db.meta.put({ key: 'mine', value: { ...NO_MINE, ...(old?.value as Mine | undefined), ...patch } }))
export const keepFace = (db: LocalDb, face: Face) =>
  db.transaction('rw', db.meta, async () => {
    await db.meta.put({ key: 'mine.face', value: face })
    await put(db, { face: Date.now(), made: true })
  })
export const dropFace = (db: LocalDb) =>
  db.transaction('rw', db.meta, async () => {
    await db.meta.delete('mine.face')
    await put(db, { face: null })
  })
