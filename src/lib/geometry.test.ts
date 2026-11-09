import { describe, it, expect } from 'vitest'
import { motionPath, routeToPath, routePoints } from './geometry'
import type { Route } from '../types'

const straight = (pts: [number, number][]): Route => ({
  segments: pts.map(([x, y]) => ({ to: { x, y }, curved: false })),
  style: 'solid',
})

describe('routeToPath', () => {
  it('renders straight segments as L commands', () => {
    const d = routeToPath({ x: 50, y: 90 }, straight([[50, 70], [60, 60]]))
    expect(d).toBe('M 50 90 L 50 70 L 60 60')
  })

  it('renders empty route as bare move', () => {
    const d = routeToPath({ x: 10, y: 20 }, { segments: [], style: 'solid' })
    expect(d).toBe('M 10 20')
  })

  it('curved segments produce C commands and pass through every waypoint', () => {
    const route: Route = {
      segments: [
        { to: { x: 50, y: 70 }, curved: true },
        { to: { x: 60, y: 55 }, curved: true },
        { to: { x: 75, y: 50 }, curved: true },
      ],
      style: 'solid',
    }
    const d = routeToPath({ x: 50, y: 90 }, route)
    expect(d.startsWith('M 50 90')).toBe(true)
    expect(d.match(/C /g)).toHaveLength(3)
    expect(d).toContain('50 70')
    expect(d).toContain('60 55')
    expect(d).toContain('75 50')
  })

  it('mixes straight and curved segments', () => {
    const route: Route = {
      segments: [
        { to: { x: 50, y: 70 }, curved: false },
        { to: { x: 65, y: 60 }, curved: true },
      ],
      style: 'solid',
    }
    const d = routeToPath({ x: 50, y: 90 }, route)
    expect(d).toContain('L 50 70')
    expect(d).toContain('C ')
    expect(d).toContain('65 60')
  })
})

describe('routePoints', () => {
  it('returns origin plus waypoints in order', () => {
    const pts = routePoints({ x: 1, y: 2 }, straight([[3, 4], [5, 6]]))
    expect(pts).toEqual([{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }])
  })
})

describe('motionPath', () => {
  it('stays small for an absurd motion spot from an untrusted share link', () => {
    const d = motionPath({ x: 0, y: 0 }, { x: 1e9, y: 0 })
    expect(d.split('L').length).toBeLessThanOrEqual(61)
  })
})
