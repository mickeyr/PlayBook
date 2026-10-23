import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import App from '../App'
import { activeBook, emptyLibrary, useStore } from '../store'

beforeEach(() => {
  useStore.setState({
    library: emptyLibrary(), currentPlayId: null,
    selectedPlayerId: null, past: [], future: [],
  })
  localStorage.clear()
})

describe('Editor', () => {
  it('New Play button creates and shows a play', () => {
    const { getByRole, getByText } = render(<App />)
    fireEvent.click(getByRole('button', { name: /new play/i }))
    expect(activeBook(useStore.getState()).plays).toHaveLength(1)
    expect(getByText('New Play 1')).toBeTruthy()
  })

  it('selecting a player shows route controls and applies preset', () => {
    const { getByRole, container } = render(<App />)
    fireEvent.click(getByRole('button', { name: /new play/i }))
    const z = activeBook(useStore.getState()).plays[0].players.find((p) => p.label === 'Z')!
    fireEvent.pointerDown(container.querySelector(`[data-player-id="${z.id}"]`)!)
    fireEvent.pointerUp(container.querySelector(`[data-player-id="${z.id}"]`)!)
    fireEvent.click(getByRole('button', { name: /slant/i }))
    const updated = activeBook(useStore.getState()).plays[0].players.find((p) => p.id === z.id)!
    expect(updated.route).not.toBeNull()
  })

  it('undo button reverts preset', () => {
    const { getByRole, container } = render(<App />)
    fireEvent.click(getByRole('button', { name: /new play/i }))
    const z = activeBook(useStore.getState()).plays[0].players.find((p) => p.label === 'Z')!
    fireEvent.pointerDown(container.querySelector(`[data-player-id="${z.id}"]`)!)
    fireEvent.pointerUp(container.querySelector(`[data-player-id="${z.id}"]`)!)
    fireEvent.click(getByRole('button', { name: /slant/i }))
    fireEvent.click(getByRole('button', { name: /^undo$/i }))
    const updated = activeBook(useStore.getState()).plays[0].players.find((p) => p.id === z.id)!
    expect(updated.route).toBeNull()
  })

  it('dragging a player across several pointermoves creates exactly one undo entry', () => {
    const { getByRole, container } = render(<App />)
    fireEvent.click(getByRole('button', { name: /new play/i }))
    const z = activeBook(useStore.getState()).plays[0].players.find((p) => p.label === 'Z')!
    const startPos = z.pos
    const el = container.querySelector(`[data-player-id="${z.id}"]`)!
    const pastBefore = useStore.getState().past.length

    fireEvent.pointerDown(el, { clientX: startPos.x, clientY: startPos.y, pointerId: 1 })
    fireEvent.pointerMove(el, { clientX: startPos.x + 5, clientY: startPos.y + 5, pointerId: 1 })
    fireEvent.pointerMove(el, { clientX: startPos.x + 10, clientY: startPos.y + 3, pointerId: 1 })
    fireEvent.pointerMove(el, { clientX: startPos.x + 15, clientY: startPos.y + 1, pointerId: 1 })
    fireEvent.pointerUp(el, { pointerId: 1 })

    expect(useStore.getState().past).toHaveLength(pastBefore + 1)
    const moved = activeBook(useStore.getState()).plays[0].players.find((p) => p.id === z.id)!
    expect(moved.pos).not.toEqual(startPos)

    fireEvent.click(getByRole('button', { name: /^undo$/i }))
    const restored = activeBook(useStore.getState()).plays[0].players.find((p) => p.id === z.id)!
    expect(restored.pos).toEqual(startPos)
  })
})

describe('touch tap slop', () => {
  it('a press that wanders a few pixels selects the player without moving it', () => {
    const { getByRole, container } = render(<App />)
    fireEvent.click(getByRole('button', { name: /new play/i }))
    const z = activeBook(useStore.getState()).plays[0].players.find((p) => p.label === 'Z')!
    const el = container.querySelector(`[data-player-id="${z.id}"]`)!
    const pastBefore = useStore.getState().past.length

    fireEvent.pointerDown(el, { clientX: z.pos.x, clientY: z.pos.y, pointerId: 1 })
    fireEvent.pointerMove(el, { clientX: z.pos.x + 3, clientY: z.pos.y + 4, pointerId: 1 })
    fireEvent.pointerUp(el, { pointerId: 1 })

    const after = activeBook(useStore.getState()).plays[0].players.find((p) => p.id === z.id)!
    expect(after.pos).toEqual(z.pos)
    expect(useStore.getState().past).toHaveLength(pastBefore)
    expect(useStore.getState().selectedPlayerId).toBe(z.id)
  })

  it('Delete point and Done buttons replace the Delete/Escape keys', () => {
    const { getByRole, container } = render(<App />)
    fireEvent.click(getByRole('button', { name: /new play/i }))
    const z = activeBook(useStore.getState()).plays[0].players.find((p) => p.label === 'Z')!
    const el = container.querySelector(`[data-player-id="${z.id}"]`)!
    fireEvent.pointerDown(el, { pointerId: 1 })
    fireEvent.pointerUp(el, { pointerId: 1 })
    fireEvent.click(getByRole('button', { name: /^slant$/i }))
    const segments = () =>
      activeBook(useStore.getState()).plays[0].players.find((p) => p.id === z.id)!.route!.segments.length
    const before = segments()
    expect(before).toBeGreaterThan(0)

    const deleteBtn = getByRole('button', { name: /delete point/i }) as HTMLButtonElement
    expect(deleteBtn.disabled).toBe(true)
    const wp = container.querySelector('[data-waypoint-index="0"]')!
    fireEvent.pointerDown(wp, { pointerId: 1 })
    fireEvent.pointerUp(wp, { pointerId: 1 })
    expect(deleteBtn.disabled).toBe(false)
    fireEvent.click(deleteBtn)
    expect(segments()).toBe(before - 1)

    fireEvent.click(getByRole('button', { name: /^done$/i }))
    expect(useStore.getState().selectedPlayerId).toBeNull()
  })
})

describe('play animation', () => {
  it('Play moves the receivers along their routes and Replay appears when done', async () => {
    const { getByRole, container } = render(<App />)
    fireEvent.click(getByRole('button', { name: /new play/i }))
    const z = activeBook(useStore.getState()).plays[0].players.find((p) => p.label === 'Z')!
    const el = container.querySelector(`[data-player-id="${z.id}"]`)!
    fireEvent.pointerDown(el, { pointerId: 1 })
    fireEvent.pointerUp(el, { pointerId: 1 })
    fireEvent.click(getByRole('button', { name: /^go$/i }))
    fireEvent.click(getByRole('button', { name: /^done$/i }))

    const dot = () => container.querySelector(`[data-player-id="${z.id}"] circle:not([opacity])`)!
    const startY = dot().getAttribute('cy')
    fireEvent.click(getByRole('button', { name: /^play$/i }))
    await vi.waitFor(() => expect(getByRole('button', { name: /^replay$/i })).toBeTruthy(), { timeout: 5000 })
    expect(dot().getAttribute('cy')).not.toBe(startY)
    expect(container.querySelector('[data-ball-live]')).toBeTruthy()
  })
})

describe('formation picker by size', () => {
  it('offers only 5v5 formations in a 5v5 playbook', () => {
    const { getByRole, queryByRole } = render(<App />)
    expect(getByRole('option', { name: 'Twins Right' })).toBeTruthy()
    expect(queryByRole('option', { name: 'Quads Right' })).toBeNull()
  })

  it('offers only 7v7 formations in a 7v7 playbook', () => {
    useStore.getState().createBook('Girls', 7)
    const { getByRole, queryByRole } = render(<App />)
    expect(getByRole('option', { name: 'Quads Right' })).toBeTruthy()
    expect(queryByRole('option', { name: 'Twins Right' })).toBeNull()
  })
})
