import { describe, it, expect } from 'vitest'
import { buildTimeline, polylineSampler, RUN_SPEED } from './animate'
import type { Play, Player } from '../types'

const player = (id: string, label: string, x: number, y: number, to: { x: number; y: number }[] = []): Player => ({
  id,
  label,
  pos: { x, y },
  route: to.length ? { segments: to.map((p) => ({ to: p, curved: false })), style: 'solid' } : null,
})

const play = (over: Partial<Play> = {}): Play => ({
  id: 'p',
  name: 'p',
  notes: '',
  progression: [],
  kind: null,
  players: [
    player('qb', 'QB', 50, 65),
    player('ct', 'CT', 50, 55),
    player('z', 'Z', 10, 55, [{ x: 10, y: 31 }]), // 24 units straight up
    player('x', 'X', 90, 55, [{ x: 90, y: 43 }]), // 12 units
  ],
  ball: null,
  carrierId: null,
  passerId: null,
  createdAt: '',
  ...over,
})

describe('buildTimeline', () => {
  it('players start at their spots, run at RUN_SPEED, and hold at the route end', () => {
    const tl = buildTimeline(play(), polylineSampler)
    expect(tl.frameAt(0).positions.z).toEqual({ x: 10, y: 55 })
    expect(tl.frameAt(1).positions.z).toEqual({ x: 10, y: 55 - RUN_SPEED })
    expect(tl.frameAt(100).positions.z).toEqual({ x: 10, y: 31 })
    expect(tl.frameAt(100).positions.ct).toEqual({ x: 50, y: 55 })
    expect(tl.duration).toBeCloseTo(24 / RUN_SPEED)
  })

  it('an implied throw waits in the QB hands until the starred catcher finishes their route', () => {
    const tl = buildTimeline(play({ carrierId: 'z' }), polylineSampler)
    const release = 24 / RUN_SPEED
    expect(tl.frameAt(release).ball).toEqual({ x: 50, y: 65 })
    const mid = tl.frameAt(release + 0.1).ball!
    expect(mid.x).toBeGreaterThan(10)
    expect(mid.x).toBeLessThan(50)
    expect(tl.duration).toBeGreaterThan(release)
    expect(tl.frameAt(tl.duration).ball).toEqual({ x: 10, y: 31 })
  })

  it('an unstarred ball path waits for the player whose route ends nearest its landing spot', () => {
    const p = play({ ball: { segments: [{ to: { x: 11, y: 32 }, curved: false }], style: 'dashed' } })
    const tl = buildTimeline(p, polylineSampler)
    const release = 24 / RUN_SPEED
    expect(tl.frameAt(release).ball).toEqual({ x: 50, y: 65 })
    expect(tl.frameAt(tl.duration).ball).toEqual({ x: 11, y: 32 })
  })

  it('the ball waits for a passer to finish their route before it flies', () => {
    const p = play({ carrierId: 'z', passerId: 'x' })
    const tl = buildTimeline(p, polylineSampler)
    const t0 = 12 / RUN_SPEED
    expect(tl.frameAt(t0 / 2).ball).toEqual(tl.frameAt(t0 / 2).positions.x)
    expect(tl.frameAt(t0).ball).toEqual({ x: 90, y: 43 })
    expect(tl.frameAt(10).ball).toEqual({ x: 10, y: 31 })
  })

  it('a handoff rides with the carrier', () => {
    const p = play({
      carrierId: 'z',
      ball: { segments: [{ to: { x: 30, y: 60 }, curved: false }], style: 'solid' },
    })
    const tl = buildTimeline(p, polylineSampler)
    expect(tl.frameAt(1).ball).toEqual(tl.frameAt(1).positions.z)
  })

  it('no ball path and no catcher: the ball stays with the QB', () => {
    const tl = buildTimeline(play(), polylineSampler)
    expect(tl.frameAt(5).ball).toEqual({ x: 50, y: 65 })
  })
})

describe('pre-snap motion', () => {
  it('the motion player jogs to the snap spot before anyone runs, then routes start from there', () => {
    const p = play()
    // Z motions 12 units inside, then runs a 24-unit Go from the snap spot
    p.players[2] = { ...player('z', 'Z', 10, 55, [{ x: 22, y: 31 }]), motion: { x: 22, y: 55 } }
    const tl = buildTimeline(p, polylineSampler)
    const snap = 12 / (RUN_SPEED * 0.6)
    expect(tl.frameAt(snap / 2).positions.z).toEqual({ x: 16, y: 55 })
    expect(tl.frameAt(snap / 2).positions.x).toEqual({ x: 90, y: 55 }) // everyone else is set
    expect(tl.frameAt(snap).positions.z).toEqual({ x: 22, y: 55 })
    expect(tl.frameAt(snap + 1).positions.z).toEqual({ x: 22, y: 55 - RUN_SPEED })
    expect(tl.frameAt(snap + 1).positions.x).toEqual({ x: 90, y: 55 - RUN_SPEED })
    expect(tl.duration).toBeCloseTo(snap + 24 / RUN_SPEED)
  })

  it('the throw still waits for the catcher, counting the motion', () => {
    const p = play({ carrierId: 'z' })
    p.players[2] = { ...player('z', 'Z', 10, 55, [{ x: 22, y: 31 }]), motion: { x: 22, y: 55 } }
    const tl = buildTimeline(p, polylineSampler)
    const release = 12 / (RUN_SPEED * 0.6) + 24 / RUN_SPEED
    expect(tl.frameAt(release).ball).toEqual({ x: 50, y: 65 })
    expect(tl.frameAt(tl.duration).ball).toEqual({ x: 22, y: 31 })
  })
})
