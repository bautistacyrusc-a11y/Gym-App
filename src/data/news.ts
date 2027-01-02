import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { useApp } from '../app-context.tsx'
import { addDays, formatDate } from '../lib/dates.ts'
import { useNewVersion } from '../shell/update.ts'
import { ask } from './community.ts'
import { alive } from './repo.ts'

export interface ClipNews {
  type: 'react' | 'comment' | 'tag'
  post: string
  name: string
  text: string
  at: string
}
export interface Note {
  /** Changes when there is something new to see. */
  id: string
  icon: 'today' | 'move' | 'alert' | 'turn' | 'chat' | 'people' | 'plus' | 'camera'
  title: string
  text: string
  to: string
  /** When it happened. What is open now has no time. */
  at?: string
}

/** One line for each post, so ten reactions are not ten lines. */
export function clipNotes(news: ClipNews[]): Note[] {
  const out: Note[] = []
  const reacted = new Map<string, ClipNews[]>()
  for (const n of news) {
    if (n.type === 'react') reacted.set(n.post, [...(reacted.get(n.post) ?? []), n])
    else if (n.type === 'comment')
      out.push({ id: `comment-${n.post}-${n.at}`, icon: 'chat', title: `${n.name} commented`, text: n.text, to: '/clips', at: n.at })
    else
      out.push({ id: `tag-${n.post}`, icon: 'people', title: `${n.name} tagged you`, text: 'In a post in Clips.', to: '/clips', at: n.at })
  }
  for (const [post, all] of reacted) {
    const last = all.reduce((a, b) => (b.at > a.at ? b : a))
    const more = all.length - 1
    out.push({
      id: `react-${post}-${last.at}`,
      icon: 'camera',
      title: more ? `${last.name} and ${more} ${more === 1 ? 'other' : 'others'} reacted` : `${last.name} reacted`,
      text: 'To your post in Clips.',
      to: '/clips',
      at: last.at,
    })
  }
  return out.sort((a, b) => b.at!.localeCompare(a.at!))
}

const DAY = 86_400_000
/** Everything worth telling, from this device and from Clips. What was fetched last stays readable offline. */
export function useNotes() {
  const { db, account, today, online, signedIn, counts, plus } = useApp()
  const update = useNewVersion()
  useEffect(() => {
    if (!online || !signedIn) return
    let live = true
    void ask<{ news: ClipNews[] }>(account.id, 'news').then((r) => {
      if (live && r.ok) void db.meta.put({ key: 'news', value: r.data.news }).catch(() => {})
    })
    return () => void (live = false)
  }, [db, account.id, online, signedIn])
  const attention = counts.conflict + counts.error
  const data = useLiveQuery(async () => {
    const open = alive(await db.scheduled_sessions.where('scheduled_on').between(addDays(today, -14), today, true, true).toArray()).filter(
      (s) => s.status === 'planned' && !s.workout_id && s.routine_id,
    )
    const names = await db.routines.bulkGet(open.map((s) => s.routine_id!))
    return {
      open: open.map((s, i) => ({ id: s.id, on: s.scheduled_on, name: names[i]?.name ?? 'Workout' })),
      news: ((await db.meta.get('news'))?.value as ClipNews[] | undefined) ?? [],
      seen: ((await db.meta.get('seen'))?.value as string[] | undefined) ?? [],
    }
  }, [db, today])
  const now: Note[] = []
  if (attention)
    now.push({
      id: `sync-${attention}`,
      icon: 'alert',
      title: `${attention} ${attention === 1 ? 'change needs' : 'changes need'} your attention`,
      text: 'Choose what to keep.',
      to: '/settings/sync',
    })
  if (update) now.push({ id: 'update', icon: 'turn', title: 'A new version is ready', text: 'Your log is kept.', to: '/settings/app' })
  for (const s of data?.open.filter((x) => x.on === today) ?? [])
    now.push({
      id: `today-${s.id}-${s.on}`,
      icon: 'today',
      title: `${s.name} is planned today`,
      text: 'Open it when you are ready.',
      to: '/',
    })
  const missed = data?.open.filter((x) => x.on < today).sort((a, b) => b.on.localeCompare(a.on)) ?? []
  if (missed.length)
    now.push({
      id: `missed-${missed[0]!.id}-${missed.length}`,
      icon: 'move',
      title: missed.length === 1 ? `You missed ${missed[0]!.name}` : `You missed ${missed.length} workouts`,
      text: missed.length === 1 ? `It was planned on ${formatDate(missed[0]!.on)}. Move it or skip it.` : 'Move them or skip them.',
      to: '/',
    })
  const until = plus.on && plus.has && plus.until ? Date.parse(plus.until) : null
  const days = until && Math.ceil((until - Date.parse(`${today}T12:00:00Z`)) / DAY)
  if (days && days <= 3)
    now.push({
      id: `trial-${plus.until}`,
      icon: 'plus',
      title: `Your free trial ends in ${days} ${days === 1 ? 'day' : 'days'}`,
      text: 'Then you are on Free. Nothing is charged.',
      to: '/plus',
    })
  const clips = clipNotes(data?.news ?? [])
  const seen = new Set(data?.seen)
  return { ready: data !== undefined, now, clips, fresh: data ? [...now, ...clips].filter((n) => !seen.has(n.id)).map((n) => n.id) : [] }
}
