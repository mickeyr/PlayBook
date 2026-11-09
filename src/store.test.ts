import { describe, it, expect, beforeEach } from 'vitest'
import { activeBook, emptyLibrary, useStore } from './store'

const reset = () =>
  useStore.setState({
    library: emptyLibrary(),
    currentPlayId: null,
    selectedPlayerId: null,
    past: [],
    future: [],
  })

beforeEach(reset)
const s = () => useStore.getState()
const book = () => activeBook(useStore.getState())

describe('playbook CRUD', () => {
  it('addPlay creates a 5-player play and selects it', () => {
    s().addPlay()
    const playbook = book()
    expect(playbook.plays).toHaveLength(1)
    expect(playbook.plays[0].players).toHaveLength(5)
    expect(s().currentPlayId).toBe(playbook.plays[0].id)
  })

  it('duplicatePlay deep-copies with new ids', () => {
    s().addPlay()
    const orig = book().plays[0]
    s().duplicatePlay(orig.id)
    const copy = book().plays[1]
    expect(copy.id).not.toBe(orig.id)
    expect(copy.name).toBe(`${orig.name} (copy)`)
    copy.players.forEach((p, i) => expect(p.id).not.toBe(orig.players[i].id))
  })

  it('movePlay reorders', () => {
    s().addPlay(); s().addPlay()
    const [a, b] = book().plays.map((p) => p.id)
    s().movePlay(b, -1)
    expect(book().plays.map((p) => p.id)).toEqual([b, a])
  })

  it('deletePlay clears selection when current deleted', () => {
    s().addPlay()
    const id = book().plays[0].id
    s().deletePlay(id)
    expect(book().plays).toHaveLength(0)
    expect(s().currentPlayId).toBeNull()
  })
})

describe('route editing', () => {
  const playerId = () => book().plays[0].players.find((p) => p.label === 'Z')!.id
  beforeEach(() => s().addPlay())

  it('addWaypoint starts and extends a route', () => {
    s().addWaypoint(playerId(), { x: 90, y: 70 })
    s().addWaypoint(playerId(), { x: 80, y: 60 })
    const z = book().plays[0].players.find((p) => p.id === playerId())!
    expect(z.route!.segments.map((seg) => seg.to)).toEqual([
      { x: 90, y: 70 }, { x: 80, y: 60 },
    ])
  })

  it('setPresetRoute applies a preset', () => {
    s().setPresetRoute(playerId(), 'Slant')
    const z = book().plays[0].players.find((p) => p.id === playerId())!
    expect(z.route!.segments.length).toBeGreaterThan(0)
  })

  it('toggleSegmentCurve and toggleRouteStyle flip flags', () => {
    s().addWaypoint(playerId(), { x: 90, y: 70 })
    s().toggleSegmentCurve(playerId(), 0)
    s().toggleRouteStyle(playerId())
    const z = book().plays[0].players.find((p) => p.id === playerId())!
    expect(z.route!.segments[0].curved).toBe(true)
    expect(z.route!.style).toBe('dashed')
  })

  it('deleteWaypoint removes one; clearRoute nulls', () => {
    s().addWaypoint(playerId(), { x: 90, y: 70 })
    s().addWaypoint(playerId(), { x: 80, y: 60 })
    s().deleteWaypoint(playerId(), 0)
    let z = book().plays[0].players.find((p) => p.id === playerId())!
    expect(z.route!.segments).toHaveLength(1)
    s().clearRoute(playerId())
    z = book().plays[0].players.find((p) => p.id === playerId())!
    expect(z.route).toBeNull()
  })
})

describe('undo/redo', () => {
  it('undoes and redoes a mutation', () => {
    s().addPlay()
    const pid = book().plays[0].players[0].id
    s().movePlayer(pid, { x: 5, y: 5 })
    s().undo()
    expect(book().plays[0].players[0].pos).not.toEqual({ x: 5, y: 5 })
    s().redo()
    expect(book().plays[0].players[0].pos).toEqual({ x: 5, y: 5 })
  })

  it('new mutation clears redo stack', () => {
    s().addPlay()
    s().undo()
    s().addPlay()
    expect(s().future).toHaveLength(0)
  })

  it('undo repairs currentPlayId when it no longer resolves to a play', () => {
    s().addPlay()
    const removedId = book().plays[0].id
    s().undo()
    expect(book().plays).toHaveLength(0)
    expect(s().currentPlayId).not.toBe(removedId)
    expect(s().currentPlayId).toBeNull()
  })

  it('redo repairs currentPlayId when it no longer resolves to a play', () => {
    s().addPlay()
    const firstId = book().plays[0].id
    s().addPlay()
    s().deletePlay(firstId)
    s().undo()
    s().selectPlay(firstId)
    s().redo()
    expect(book().plays).toHaveLength(1)
    expect(s().currentPlayId).not.toBe(firstId)
    expect(s().currentPlayId).toBeNull()
  })

  it('mutate skips the undo snapshot for a no-op mutation', () => {
    s().addPlay()
    const pastLen = s().past.length
    s().deletePlay('does-not-exist')
    expect(s().past).toHaveLength(pastLen)
  })
})

describe('gesture undo grouping', () => {
  it('beginGesture + movePlayerLive: a multi-move drag produces exactly one undo entry', () => {
    s().addPlay()
    const pid = book().plays[0].players[0].id
    const startPos = book().plays[0].players[0].pos
    const pastBefore = s().past.length

    s().beginGesture()
    s().movePlayerLive(pid, { x: 5, y: 5 })
    s().movePlayerLive(pid, { x: 6, y: 6 })
    s().movePlayerLive(pid, { x: 7, y: 7 })

    expect(s().past).toHaveLength(pastBefore + 1)
    expect(book().plays[0].players[0].pos).toEqual({ x: 7, y: 7 })

    s().undo()
    expect(book().plays[0].players[0].pos).toEqual(startPos)
  })

  it('beginGesture + moveWaypointLive: a multi-move waypoint drag produces exactly one undo entry', () => {
    s().addPlay()
    const pid = book().plays[0].players[0].id
    s().addWaypoint(pid, { x: 20, y: 20 })
    const pastBefore = s().past.length

    s().beginGesture()
    s().moveWaypointLive(pid, 0, { x: 25, y: 25 })
    s().moveWaypointLive(pid, 0, { x: 30, y: 30 })

    expect(s().past).toHaveLength(pastBefore + 1)
    expect(book().plays[0].players[0].route!.segments[0].to).toEqual({ x: 30, y: 30 })

    s().undo()
    expect(book().plays[0].players[0].route!.segments[0].to).toEqual({ x: 20, y: 20 })
  })

  it('beginGesture + setNotesLive: a run of keystrokes produces exactly one undo entry', () => {
    s().addPlay()
    const id = book().plays[0].id
    const pastBefore = s().past.length

    s().beginGesture()
    s().setNotesLive(id, 'h')
    s().setNotesLive(id, 'he')
    s().setNotesLive(id, 'hel')

    expect(s().past).toHaveLength(pastBefore + 1)
    expect(book().plays[0].notes).toBe('hel')

    s().undo()
    expect(book().plays[0].notes).toBe('')
  })
})

describe('ball path and carrier', () => {
  beforeEach(() => s().addPlay())
  const play = () => book().plays[0]

  it('addBallWaypoint creates a dashed ball route; delete last nulls it', () => {
    s().addBallWaypoint({ x: 60, y: 70 })
    expect(play().ball).toEqual({ segments: [{ to: { x: 60, y: 70 }, curved: false }], style: 'dashed' })
    s().deleteBallWaypoint(0)
    expect(play().ball).toBeNull()
  })

  it('moveBallWaypoint repositions; clearBall removes the path', () => {
    s().addBallWaypoint({ x: 60, y: 70 })
    s().moveBallWaypoint(0, { x: 40, y: 55 })
    expect(play().ball!.segments[0].to).toEqual({ x: 40, y: 55 })
    s().clearBall()
    expect(play().ball).toBeNull()
  })

  it('setCarrier marks a player and can be cleared; undo reverts it', () => {
    const target = play().players.find((p) => p.label === 'X')!
    s().setCarrier(target.id)
    expect(play().carrierId).toBe(target.id)
    s().undo()
    expect(play().carrierId).toBeNull()
    s().redo()
    expect(play().carrierId).toBe(target.id)
    s().setCarrier(null)
    expect(play().carrierId).toBeNull()
  })
})

describe('custom formations', () => {
  beforeEach(() => s().addPlay())

  it('saveFormation captures current positions and applyFormation restores them', () => {
    const qb = book().plays[0].players.find((p) => p.label === 'QB')!
    s().movePlayer(qb.id, { x: 20, y: 70 })
    s().saveFormation('My Set')
    expect(book().formations).toHaveLength(1)
    expect(book().formations[0].positions.QB).toEqual({ x: 20, y: 70 })

    s().movePlayer(qb.id, { x: 80, y: 60 })
    s().applyFormation('My Set')
    const after = book().plays[0].players.find((p) => p.id === qb.id)!
    expect(after.pos).toEqual({ x: 20, y: 70 })
  })

  it('saveFormation upserts by name and deleteFormation removes', () => {
    s().saveFormation('Dup')
    s().saveFormation('Dup')
    expect(book().formations).toHaveLength(1)
    s().deleteFormation('Dup')
    expect(book().formations).toHaveLength(0)
  })

  it('custom formation shadows a built-in with the same name', () => {
    const qb = book().plays[0].players.find((p) => p.label === 'QB')!
    s().movePlayer(qb.id, { x: 25, y: 68 })
    s().saveFormation('Tight')
    s().applyFormation('Tight')
    const after = book().plays[0].players.find((p) => p.id === qb.id)!
    expect(after.pos).toEqual({ x: 25, y: 68 })
  })
})

describe('passer', () => {
  beforeEach(() => s().addPlay())
  const play = () => book().plays[0]

  it('setPasser marks and clears the throwing player; undo reverts', () => {
    const b = play().players.find((p) => p.label === 'Y')!
    s().setPasser(b.id)
    expect(play().passerId).toBe(b.id)
    s().undo()
    expect(play().passerId).toBeNull()
    s().redo()
    s().setPasser(null)
    expect(play().passerId).toBeNull()
  })

  it('duplicatePlay remaps carrierId and passerId to the copied players', () => {
    const a = play().players.find((p) => p.label === 'X')!
    const b = play().players.find((p) => p.label === 'Y')!
    s().setCarrier(a.id)
    s().setPasser(b.id)
    s().duplicatePlay(play().id)
    const copy = book().plays[1]
    const copyIds = new Set(copy.players.map((p) => p.id))
    expect(copyIds.has(copy.carrierId!)).toBe(true)
    expect(copyIds.has(copy.passerId!)).toBe(true)
    expect(copy.carrierId).not.toBe(a.id)
    expect(copy.passerId).not.toBe(b.id)
    expect(copy.players.find((p) => p.id === copy.carrierId)!.label).toBe('X')
    expect(copy.players.find((p) => p.id === copy.passerId)!.label).toBe('Y')
  })
})

it('toggleBallStyle flips pass/handoff rendering', () => {
  useStore.getState().addPlay()
  useStore.getState().addBallWaypoint({ x: 60, y: 50 })
  expect(book().plays[0].ball!.style).toBe('dashed')
  useStore.getState().toggleBallStyle()
  expect(book().plays[0].ball!.style).toBe('solid')
  useStore.getState().undo()
  expect(book().plays[0].ball!.style).toBe('dashed')
})

it('reorderPlay moves a play to an arbitrary index and undo restores order', () => {
  const st = useStore.getState()
  st.addPlay(); st.addPlay(); st.addPlay()
  const [a, b, c] = book().plays.map((p) => p.id)
  useStore.getState().reorderPlay(c, 0)
  expect(book().plays.map((p) => p.id)).toEqual([c, a, b])
  useStore.getState().reorderPlay(a, 2)
  expect(book().plays.map((p) => p.id)).toEqual([c, b, a])
  useStore.getState().reorderPlay(a, 99)
  expect(book().plays.map((p) => p.id)).toEqual([c, b, a])
  useStore.getState().undo()
  expect(book().plays.map((p) => p.id)).toEqual([c, a, b])
})

describe('progressions', () => {
  beforeEach(() => useStore.getState().addPlay())
  const play = () => book().plays[0]
  const byLabel = (l: string) => play().players.find((p) => p.label === l)!

  it('toggling builds the read order and removes on second toggle', () => {
    useStore.getState().toggleProgression(byLabel('Z').id)
    useStore.getState().toggleProgression(byLabel('X').id)
    useStore.getState().toggleProgression(byLabel('Y').id)
    expect(play().progression).toEqual([byLabel('Z').id, byLabel('X').id, byLabel('Y').id])
    useStore.getState().toggleProgression(byLabel('X').id)
    expect(play().progression).toEqual([byLabel('Z').id, byLabel('Y').id])
    useStore.getState().undo()
    expect(play().progression).toEqual([byLabel('Z').id, byLabel('X').id, byLabel('Y').id])
  })

  it('duplicatePlay remaps the progression to the copied players', () => {
    useStore.getState().toggleProgression(byLabel('Z').id)
    useStore.getState().toggleProgression(byLabel('Y').id)
    useStore.getState().duplicatePlay(play().id)
    const copy = book().plays[1]
    expect(copy.progression).toHaveLength(2)
    expect(copy.progression.map((id) => copy.players.find((p) => p.id === id)!.label)).toEqual(['Z', 'Y'])
    expect(copy.progression[0]).not.toBe(play().progression[0])
  })
})

it('setPlayKind declares run or pass and undoes', () => {
  useStore.getState().addPlay()
  const play = () => book().plays[0]
  expect(play().kind).toBeNull()
  useStore.getState().setPlayKind('run')
  expect(play().kind).toBe('run')
  useStore.getState().setPlayKind('pass')
  expect(play().kind).toBe('pass')
  useStore.getState().undo()
  expect(play().kind).toBe('run')
  useStore.getState().setPlayKind(null)
  expect(play().kind).toBeNull()
})

describe('multiple playbooks', () => {
  const books = () => useStore.getState().library.books

  it('creates a 7v7 book whose first play has seven players in Spread', () => {
    s().createBook('Girls 7v7', 7)
    s().addPlay()
    const players = book().plays[0].players
    expect(book().size).toBe(7)
    expect(players.map((p) => p.label)).toEqual(['QB', 'CT', 'X', 'Y', 'Z', 'H', 'A'])
    expect(players.find((p) => p.label === 'H')!.pos.x).toBe(68)
  })

  it('applies only formations of the active book size', () => {
    s().createBook('Girls 7v7', 7)
    s().addPlay()
    s().applyFormation('Quads Right')
    expect(book().plays[0].players.find((p) => p.label === 'H')!.pos.x).toBe(93)
  })

  it('createBook adds an empty playbook, opens it, and keeps plays isolated', () => {
    s().addPlay()
    s().addPlay()
    const first = book().id
    expect(book().plays).toHaveLength(2)

    s().createBook('Week 2', 5)
    expect(books()).toHaveLength(2)
    expect(book().name).toBe('Week 2')
    expect(book().plays).toHaveLength(0)

    s().addPlay()
    expect(book().plays).toHaveLength(1)
    expect(books().find((b) => b.id === first)!.plays).toHaveLength(2)
  })

  it('switching playbooks resets undo history', () => {
    s().addPlay()
    expect(s().past.length).toBeGreaterThan(0)
    s().createBook('Other', 5)
    expect(s().past).toEqual([])
    expect(s().future).toEqual([])
    s().addPlay()
    s().selectBook(books()[0].id)
    expect(s().past).toEqual([])
    expect(book().plays).toHaveLength(1)
  })

  it('renameBook and duplicateBook', () => {
    s().addPlay()
    s().renameBook(book().id, 'Openers')
    expect(book().name).toBe('Openers')
    s().duplicateBook(book().id)
    expect(books()).toHaveLength(2)
    expect(book().name).toBe('Openers (copy)')
    expect(book().plays).toHaveLength(1)
    // the copy is independent
    s().addPlay()
    expect(book().plays).toHaveLength(2)
    expect(books()[0].plays).toHaveLength(1)
  })

  it('deleting the last playbook leaves an empty one behind', () => {
    s().addPlay()
    s().deleteBook(book().id)
    expect(books()).toHaveLength(1)
    expect(book().plays).toHaveLength(0)
    expect(s().currentPlayId).toBeNull()
  })

  it('deleting a background playbook keeps the open one open', () => {
    s().addPlay()
    const open = book().id
    s().createBook('Scratch', 5)
    const scratch = book().id
    s().selectBook(open)
    s().deleteBook(scratch)
    expect(books()).toHaveLength(1)
    expect(book().id).toBe(open)
    expect(book().plays).toHaveLength(1)
  })

  it('addBook lands an imported playbook beside the others and opens it', () => {
    s().addPlay()
    s().addBook({ version: 2, size: 5, plays: [], formations: [{ name: 'Imported Set', positions: {} }] }, 'From File')
    expect(books()).toHaveLength(2)
    expect(book().name).toBe('From File')
    expect(book().formations.map((f) => f.name)).toEqual(['Imported Set'])
    // formations stay per playbook
    expect(books()[0].formations).toEqual([])
  })

  it('saved formations belong to their own playbook', () => {
    s().addPlay()
    s().saveFormation('Book One Set')
    s().createBook('Two', 5)
    s().addPlay()
    expect(book().formations).toEqual([])
    s().saveFormation('Book Two Set')
    expect(book().formations.map((f) => f.name)).toEqual(['Book Two Set'])
    expect(books()[0].formations.map((f) => f.name)).toEqual(['Book One Set'])
  })
})

describe('defense and motion', () => {
  const current = () => book().plays[0]

  it('setDefense shows a zone on the current play and undoes', () => {
    s().addPlay()
    s().setDefense('1-3-1')
    expect(current().defense).toBe('1-3-1')
    s().setDefense(null)
    expect(current().defense).toBeNull()
    s().undo()
    expect(current().defense).toBe('1-3-1')
  })

  it('setMotion carries the route along so its shape is kept, and clearing brings it back', () => {
    s().addPlay()
    const z = current().players.find((p) => p.label === 'Z')!
    s().setPresetRoute(z.id, 'Go')
    const goFrom = (pt: { x: number; y: number }) => ({ x: pt.x, y: pt.y - 35 })
    s().setMotion(z.id, { x: z.pos.x + 20, y: z.pos.y })
    let moved = current().players.find((p) => p.id === z.id)!
    expect(moved.pos).toEqual(z.pos)
    expect(moved.motion).toEqual({ x: z.pos.x + 20, y: z.pos.y })
    expect(moved.route!.segments[0].to).toEqual(goFrom(moved.motion!))
    s().setMotion(z.id, null)
    moved = current().players.find((p) => p.id === z.id)!
    expect(moved.motion).toBeNull()
    expect(moved.route!.segments[0].to).toEqual(goFrom(z.pos))
  })

  it('a preset route starts from the snap spot, not the alignment', () => {
    s().addPlay()
    const z = current().players.find((p) => p.label === 'Z')!
    s().setMotion(z.id, { x: 40, y: z.pos.y })
    s().setPresetRoute(z.id, 'Go')
    expect(current().players.find((p) => p.id === z.id)!.route!.segments[0].to).toEqual({ x: 40, y: z.pos.y - 35 })
  })

  it('applying a formation clears motion with the routes', () => {
    s().addPlay()
    const z = current().players.find((p) => p.label === 'Z')!
    s().setMotion(z.id, { x: 40, y: z.pos.y })
    s().applyFormation('Trips Right')
    expect(current().players.find((p) => p.id === z.id)!.motion).toBeNull()
  })
})

describe('motion snapping', () => {
  it('a tap just off the player line keeps the motion level', () => {
    s().addPlay()
    const z = book().plays[0].players.find((p) => p.label === 'Z')!
    s().setMotion(z.id, { x: 40, y: z.pos.y + 1.5 })
    expect(book().plays[0].players.find((p) => p.id === z.id)!.motion).toEqual({ x: 40, y: z.pos.y })
    s().setMotion(z.id, { x: 40, y: z.pos.y + 8 })
    expect(book().plays[0].players.find((p) => p.id === z.id)!.motion).toEqual({ x: 40, y: z.pos.y + 8 })
  })
})
