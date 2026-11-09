import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { FieldSvg } from './Field'
import { FORMATIONS, playersFromFormation } from '../lib/formations'
import type { Play } from '../types'

const play = (): Play => ({
  id: 'p', name: 'T', notes: '', createdAt: '',
  players: playersFromFormation(FORMATIONS[5][0]),
  ball: null,
  carrierId: null,
  passerId: null,
  progression: [],
  kind: null,
})

describe('FieldSvg', () => {
  it('renders 5 player labels', () => {
    const { getByText } = render(<FieldSvg play={play()} />)
    ;['QB', 'CT', 'X', 'Y', 'Z'].forEach((l) => expect(getByText(l)).toBeTruthy())
  })

  it('renders a route path with arrow marker', () => {
    const p = play()
    p.players[4].route = { segments: [{ to: { x: 50, y: 50 }, curved: false }], style: 'dashed' }
    const { container } = render(<FieldSvg play={p} />)
    const path = container.querySelector('path[data-route]')!
    expect(path.getAttribute('d')).toContain('L 50 50')
    expect(path.getAttribute('stroke-dasharray')).toBeTruthy()
    expect(path.getAttribute('marker-end')).toContain('arrow')
  })
  it('implies a dashed throw to the starred catcher when no ball path is drawn', () => {
    const p = play()
    const z = p.players.find((pl) => pl.label === 'Z')!
    z.route = { segments: [{ to: { x: 80, y: 20 }, curved: false }], style: 'solid' }
    p.carrierId = z.id
    const { container } = render(<FieldSvg play={p} />)
    const ball = container.querySelector('[data-ball] path')!
    expect(ball).toBeTruthy()
    expect(ball.getAttribute('stroke-dasharray')).toBeTruthy()
    expect(ball.getAttribute('d')).toContain('80 20')
  })

  it('draws no ball line without a carrier or drawn path', () => {
    const { container } = render(<FieldSvg play={play()} />)
    expect(container.querySelector('[data-ball]')).toBeNull()
  })
describe('fit viewBox', () => {
  it('crops to the play content and stays inside the field', async () => {
    const { playBounds } = await import('../lib/geometry')
    const p = play()
    const b = playBounds(p)
    expect(b.w).toBeLessThan(100)
    expect(b.x).toBeGreaterThanOrEqual(0)
    expect(b.y).toBeGreaterThanOrEqual(0)
    expect(b.x + b.w).toBeLessThanOrEqual(100)
    expect(b.y + b.h).toBeLessThanOrEqual(85)
  })

  it('fit prop changes the rendered viewBox', () => {
    const full = render(<FieldSvg play={play()} />)
    const fit = render(<FieldSvg play={play()} fit />)
    const fullVb = full.container.querySelector('svg')!.getAttribute('viewBox')
    const fitVb = fit.container.querySelector('svg')!.getAttribute('viewBox')
    expect(fullVb).toBe('0 0 100 85')
    expect(fitVb).not.toBe(fullVb)
  })
})

  it('renders numbered read badges at route ends for the progression', () => {
    const p = play()
    const z = p.players.find((pl) => pl.label === 'Z')!
    const x = p.players.find((pl) => pl.label === 'X')!
    z.route = { segments: [{ to: { x: 60, y: 20 }, curved: false }], style: 'solid' }
    p.progression = [z.id, x.id]
    const { container } = render(<FieldSvg play={p} />)
    expect(container.querySelectorAll('[data-read]')).toHaveLength(2)
    expect(container.querySelector('[data-read="1"] text')!.textContent).toBe('1')
    expect(container.querySelector('[data-read="2"] text')!.textContent).toBe('2')
  })

  it('bold mode thickens routes and enlarges player marks', () => {
    const p = play()
    const z = p.players.find((pl) => pl.label === 'Z')!
    z.route = { segments: [{ to: { x: 60, y: 20 }, curved: false }], style: 'solid' }
    const normal = render(<FieldSvg play={p} />)
    const bold = render(<FieldSvg play={p} bold />)
    const nw = Number(normal.container.querySelector('path[data-route]')!.getAttribute('stroke-width'))
    const bw = Number(bold.container.querySelector('path[data-route]')!.getAttribute('stroke-width'))
    expect(bw).toBeCloseTo(nw * 1.5)
    const nr = Number(normal.container.querySelector('[data-player-id] circle[fill]:not([fill="transparent"])')!.getAttribute('r'))
    const br = Number(bold.container.querySelector('[data-player-id] circle[fill]:not([fill="transparent"])')!.getAttribute('r'))
    expect(br).toBeCloseTo(nr * 1.5)
  })
})

describe('FieldSvg defense and motion', () => {
  it.each(['4-1', '3-2', '1-3-1', '2-3'] as const)('draws five zone defenders and their zones for %s', (d) => {
    const { container } = render(<FieldSvg play={{ ...play(), defense: d }} />)
    const tris = container.querySelectorAll('[data-defense] polygon[data-defender]')
    expect(tris).toHaveLength(5)
    expect(container.querySelectorAll('[data-defense] ellipse')).toHaveLength(5)
  })

  it('draws no defense by default', () => {
    const { container } = render(<FieldSvg play={play()} />)
    expect(container.querySelector('[data-defense]')).toBeNull()
  })

  it('draws a zigzag motion line and starts the route at the snap spot', () => {
    const p = play()
    const z = p.players[4]
    z.motion = { x: 40, y: z.pos.y }
    z.route = { segments: [{ to: { x: 40, y: 20 }, curved: false }], style: 'solid' }
    const { container } = render(<FieldSvg play={p} />)
    const motion = container.querySelector('path[data-motion]')!.getAttribute('d')!
    expect(motion.startsWith(`M ${z.pos.x} ${z.pos.y}`)).toBe(true)
    expect(motion.endsWith('L 40 55')).toBe(true)
    expect(motion.split('L').length).toBeGreaterThan(4)
    expect(container.querySelector('path[data-route]')!.getAttribute('d')).toBe('M 40 55 L 40 20')
  })
})
