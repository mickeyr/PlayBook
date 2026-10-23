import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { Play } from './types'

/**
 * The persist migration is the only code that touches a coach's already-saved
 * work, so it is exercised through real rehydration: seed localStorage with an
 * old-shaped entry, then import a fresh copy of the store.
 */
const play = (name: string): Play => ({
  id: `play-${name}`,
  name,
  notes: '',
  players: ['QB', 'CT', 'X', 'Y', 'Z'].map((label, i) => ({
    id: `${name}-${i}`,
    label,
    pos: { x: 10 + i * 10, y: 55 },
    route: null,
  })),
  ball: null,
  carrierId: null,
  passerId: null,
  progression: [],
  kind: null,
  createdAt: '2026-09-01T00:00:00Z',
})

const seed = (version: number, state: unknown) =>
  localStorage.setItem('flag-playbook', JSON.stringify({ version, state }))

const freshStore = async () => {
  vi.resetModules()
  return await import('./store')
}

beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})

describe('persist migration into the playbook library', () => {
  it('wraps a v8 single playbook into one named playbook, keeping its plays', async () => {
    seed(8, {
      playbook: { version: 1, plays: [play('Sweep'), play('Slant')], formations: [{ name: 'Tight', positions: {} }] },
      currentPlayId: 'play-Sweep',
    })
    const { useStore, activeBook } = await freshStore()
    const s = useStore.getState()
    expect(s.library.books).toHaveLength(1)
    expect(s.library.books[0].name).toBe('My Playbook')
    expect(s.library.currentBookId).toBe(s.library.books[0].id)
    expect(activeBook(s).plays.map((p) => p.name)).toEqual(['Sweep', 'Slant'])
    expect(activeBook(s).formations.map((f) => f.name)).toEqual(['Tight'])
    expect(s.currentPlayId).toBe('play-Sweep')
  })

  it('still applies the old per-play migrations while wrapping (v5 renames A/B/C)', async () => {
    const legacy = play('Old')
    legacy.players = legacy.players.map((p, i) => ({ ...p, label: ['QB', 'CT', 'A', 'B', 'C'][i] }))
    seed(5, { playbook: { version: 1, plays: [legacy], formations: [] }, currentPlayId: null })
    const { useStore, activeBook } = await freshStore()
    expect(activeBook(useStore.getState()).plays[0].players.map((p) => p.label)).toEqual([
      'QB',
      'CT',
      'X',
      'Y',
      'Z',
    ])
  })

  it('leaves an already-migrated library alone', async () => {
    seed(9, {
      library: {
        version: 2,
        books: [
          { id: 'b1', name: 'Week 1', version: 1, plays: [play('A')], formations: [] },
          { id: 'b2', name: 'Week 2', version: 1, plays: [], formations: [] },
        ],
        currentBookId: 'b2',
      },
      currentPlayId: null,
    })
    const { useStore, activeBook } = await freshStore()
    const s = useStore.getState()
    expect(s.library.books.map((b) => b.name)).toEqual(['Week 1', 'Week 2'])
    expect(activeBook(s).name).toBe('Week 2')
  })

  it('repairs a library whose open playbook no longer exists', async () => {
    seed(9, {
      library: {
        version: 2,
        books: [{ id: 'b1', name: 'Only', version: 1, plays: [], formations: [] }],
        currentBookId: 'gone',
      },
      currentPlayId: null,
    })
    const { useStore, activeBook } = await freshStore()
    expect(activeBook(useStore.getState()).id).toBe('b1')
  })

  it('gives a brand new browser an empty starting playbook', async () => {
    const { useStore, activeBook } = await freshStore()
    const s = useStore.getState()
    expect(s.library.books).toHaveLength(1)
    expect(activeBook(s).plays).toEqual([])
  })

  it('stamps size 5 on every book from a version-9 library', async () => {
    seed(9, {
      library: {
        version: 2,
        books: [
          { id: 'b1', name: 'One', version: 2, plays: [play('Slant')], formations: [] },
          { id: 'b2', name: 'Two', version: 2, plays: [play('Post')], formations: [] },
        ],
        currentBookId: 'b1',
      },
      currentPlayId: null,
    })
    const { useStore } = await freshStore()
    const { library } = useStore.getState()
    expect(library.version).toBe(3)
    expect(library.books.map((b) => b.size)).toEqual([5, 5])
    expect(library.books[0].plays).toHaveLength(1)
  })

  it('stamps size 5 on a wrapped v8 single playbook', async () => {
    seed(8, { playbook: { version: 1, plays: [play('Sweep')], formations: [] }, currentPlayId: null })
    const { useStore } = await freshStore()
    expect(useStore.getState().library.books[0].size).toBe(5)
  })

  it('leaves a size already present alone, and does not rename its A', async () => {
    const seven = play('Seven')
    seven.players = ['QB', 'CT', 'X', 'Y', 'Z', 'H', 'A'].map((label, i) => ({
      id: `s-${i}`,
      label,
      pos: { x: 10 + i * 10, y: 55 },
      route: null,
    }))
    seed(9, {
      library: {
        version: 3,
        books: [{ id: 'b1', name: 'Girls', version: 2, size: 7, plays: [seven], formations: [] }],
        currentBookId: 'b1',
      },
      currentPlayId: null,
    })
    const { useStore } = await freshStore()
    const b = useStore.getState().library.books[0]
    expect(b.size).toBe(7)
    expect(b.plays[0].players.map((p) => p.label)).toEqual(['QB', 'CT', 'X', 'Y', 'Z', 'H', 'A'])
  })
})
