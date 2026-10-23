import { describe, it, expect, beforeEach } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { PrintView } from './PrintView'
import { activeBook, emptyLibrary, useStore } from '../store'

beforeEach(() => {
  useStore.setState({
    library: emptyLibrary(), currentPlayId: null,
    selectedPlayerId: null, past: [], future: [],
  })
  useStore.getState().addPlay()
  useStore.getState().addPlay()
  useStore.getState().addPlay()
  useStore.getState().addPlay()
  useStore.getState().addPlay()
})

describe('PrintView', () => {
  it('renders all plays, one page each, in 1-per-page layout', () => {
    const { container, getByLabelText } = render(<PrintView onClose={() => {}} />)
    fireEvent.click(getByLabelText(/1 per page/i))
    expect(container.querySelectorAll('.print-page')).toHaveLength(5)
  })

  it('chunks 5 plays into 2 pages in 4-per-page layout', () => {
    const { container, getByLabelText } = render(<PrintView onClose={() => {}} />)
    fireEvent.click(getByLabelText(/4 per page/i))
    expect(container.querySelectorAll('.print-page')).toHaveLength(2)
  })

  it('unchecking a play removes it', () => {
    const { container, getByLabelText } = render(<PrintView onClose={() => {}} />)
    fireEvent.click(getByLabelText('New Play 1'))
    fireEvent.click(getByLabelText(/1 per page/i))
    expect(container.querySelectorAll('.print-page')).toHaveLength(4)
  })
})

describe('wristband layout', () => {
  const pick = (getByLabelText: (t: RegExp | string) => HTMLElement) =>
    fireEvent.click(getByLabelText(/wristband cards/i))

  it('chunks 5 plays into one card page with one card', () => {
    const { container, getByLabelText } = render(<PrintView onClose={() => {}} />)
    pick(getByLabelText)
    expect(container.querySelectorAll('.print-page')).toHaveLength(1)
    expect(container.querySelectorAll('.wb-card')).toHaveLength(1)
    expect(container.querySelectorAll('.wb-cell')).toHaveLength(5)
  })

  it('numbers plays sequentially across cards and pages', () => {
    for (let i = 0; i < 20; i++) useStore.getState().addPlay()
    const { container, getByLabelText } = render(<PrintView onClose={() => {}} />)
    pick(getByLabelText)
    const nums = [...container.querySelectorAll('.wb-num')].map((n) => Number(n.textContent))
    expect(nums).toHaveLength(25)
    expect(nums).toEqual([...Array(25)].map((_, i) => i + 1))
    expect(container.querySelectorAll('.wb-card')).toHaveLength(4)
    expect(container.querySelectorAll('.print-page')).toHaveLength(2)
  })
})

it('page layouts show the wristband call number beside each play name', () => {
  const { container, getByLabelText } = render(<PrintView onClose={() => {}} />)
  fireEvent.click(getByLabelText(/4 per page/i))
  const nums = [...container.querySelectorAll('.card-num')].map((n) => Number(n.textContent))
  expect(nums).toEqual([1, 2, 3, 4, 5])
})

it('wristband large puts 4 plays per card with continuous numbering', () => {
  for (let i = 0; i < 4; i++) useStore.getState().addPlay()
  const { container, getByLabelText } = render(<PrintView onClose={() => {}} />)
  fireEvent.click(getByLabelText(/wristband large/i))
  expect(container.querySelectorAll('.wb-card.wb-4')).toHaveLength(3)
  expect(container.querySelectorAll('.wb-cell')).toHaveLength(9)
  const nums = [...container.querySelectorAll('.wb-num')].map((n) => Number(n.textContent))
  expect(nums).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
})

it('wristband number bars take the play kind color and spell it out', () => {
  const [a, b] = activeBook(useStore.getState()).plays
  useStore.getState().selectPlay(a.id)
  useStore.getState().setPlayKind('run')
  useStore.getState().selectPlay(b.id)
  useStore.getState().setPlayKind('pass')
  const { container, getByLabelText } = render(<PrintView onClose={() => {}} />)
  fireEvent.click(getByLabelText(/wristband cards/i))
  expect(container.querySelectorAll('.wb-num-run')).toHaveLength(1)
  expect(container.querySelectorAll('.wb-num-pass')).toHaveLength(1)
  const labels = [...container.querySelectorAll('.wb-kind-label')].map((n) => n.textContent)
  expect(labels.sort()).toEqual(['PASS', 'RUN'])
  expect(container.querySelectorAll('.wb-num')).toHaveLength(5)
})

it('page layouts show a colored run/pass pill beside the name', () => {
  const [a, b] = activeBook(useStore.getState()).plays
  useStore.getState().selectPlay(a.id)
  useStore.getState().setPlayKind('run')
  useStore.getState().selectPlay(b.id)
  useStore.getState().setPlayKind('pass')
  const { container, getByLabelText } = render(<PrintView onClose={() => {}} />)
  fireEvent.click(getByLabelText(/6 per page/i))
  expect(container.querySelectorAll('.kind-pill-run')).toHaveLength(1)
  expect(container.querySelectorAll('.kind-pill-pass')).toHaveLength(1)
  const texts = [...container.querySelectorAll('.kind-pill')].map((n) => n.textContent)
  expect(texts.sort()).toEqual(['PASS', 'RUN'])
})
