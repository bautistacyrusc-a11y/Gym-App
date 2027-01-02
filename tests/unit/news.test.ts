import { expect, it } from 'vitest'
import { clipNotes, type ClipNews } from '../../src/data/news.ts'

const n = (type: ClipNews['type'], name: string, at: string, post = 'p', text = ''): ClipNews => ({ type, post, name, text, at })

it('puts the reactions to one post on one line, with the newest first', () => {
  const notes = clipNotes([
    n('react', 'Ana', '2027-01-01T10:00:00Z'),
    n('react', 'Ben', '2027-01-01T12:00:00Z'),
    n('comment', 'Cy', '2027-01-01T11:00:00Z', 'p', 'Nice'),
    n('react', 'Di', '2027-01-01T09:00:00Z', 'q'),
  ])
  expect(notes.map((x) => x.title)).toEqual(['Ben and 1 other reacted', 'Cy commented', 'Di reacted'])
})
it('counts a later reaction as something new', () => {
  const first = n('react', 'Ana', '2027-01-01T10:00:00Z')
  const [a] = clipNotes([first])
  const [b] = clipNotes([first, n('react', 'Ben', '2027-01-02T10:00:00Z')])
  expect(a!.id).not.toBe(b!.id)
})
