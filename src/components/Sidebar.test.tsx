import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import App from '../App'
import { activeBook, emptyLibrary, useStore } from '../store'

beforeEach(() => {
  useStore.setState({
    library: emptyLibrary(),
    currentPlayId: null,
    selectedPlayerId: null,
    past: [],
    future: [],
  })
  localStorage.clear()
})

describe('Sidebar notes', () => {
  it('a run of keystrokes within one focus session creates exactly one undo entry', () => {
    const { getByRole, getByLabelText } = render(<App />)
    fireEvent.click(getByRole('button', { name: /new play/i }))
    const pastBefore = useStore.getState().past.length

    const textarea = getByLabelText(/notes/i)
    fireEvent.focus(textarea)
    fireEvent.change(textarea, { target: { value: 'h' } })
    fireEvent.change(textarea, { target: { value: 'he' } })
    fireEvent.change(textarea, { target: { value: 'hel' } })

    expect(useStore.getState().past).toHaveLength(pastBefore + 1)
    expect(activeBook(useStore.getState()).plays[0].notes).toBe('hel')

    fireEvent.click(getByRole('button', { name: /^undo$/i }))
    expect(activeBook(useStore.getState()).plays[0].notes).toBe('')
  })
})

describe('touch affordances', () => {
  it('rename button opens the rename input without a double-click', () => {
    const { getByRole, container } = render(<App />)
    fireEvent.click(getByRole('button', { name: /new play/i }))
    fireEvent.click(getByRole('button', { name: /rename new play 1/i }))
    expect(container.querySelector('.rename-input')).toBeTruthy()
  })

  it('Share uses the native share sheet when the browser has one', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch
    const { getByRole } = render(<App />)
    fireEvent.click(getByRole('button', { name: /new play/i }))
    fireEvent.click(getByRole('button', { name: /^share$/i }))
    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    expect(share.mock.calls[0][0].url).toContain('#')
  })
})

describe('playbook size', () => {
  it('offers separate buttons for the two sizes', () => {
    const { getByRole } = render(<App />)
    expect(getByRole('button', { name: 'New 5v5' })).toBeTruthy()
    expect(getByRole('button', { name: 'New 7v7' })).toBeTruthy()
  })

  it('creates a book of the size whose button was pressed', () => {
    vi.spyOn(window, 'prompt').mockReturnValue('Girls')
    const { getByRole } = render(<App />)
    fireEvent.click(getByRole('button', { name: 'New 7v7' }))
    expect(activeBook(useStore.getState()).size).toBe(7)
    fireEvent.click(getByRole('button', { name: 'New 5v5' }))
    expect(activeBook(useStore.getState()).size).toBe(5)
  })

  it('shows each book’s size in the switcher', () => {
    useStore.getState().createBook('Girls', 7)
    const { getByRole } = render(<App />)
    expect(getByRole('option', { name: 'Girls · 7v7 (0)' })).toBeTruthy()
  })
})
