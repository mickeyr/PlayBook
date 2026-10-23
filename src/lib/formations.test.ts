import { describe, it, expect } from 'vitest'
import { FORMATIONS, PLAYER_LABELS, findFormation, playerColor, playersFromFormation } from './formations'
import { FIELD } from './field'

describe('FORMATIONS', () => {
  it('includes Tight, Trips Right, Trips Left, Twins Right, and Twins Left at 5v5', () => {
    const names = FORMATIONS[5].map((f) => f.name)
    expect(names).toEqual(
      expect.arrayContaining(['Tight', 'Trips Right', 'Trips Left', 'Twins Right', 'Twins Left']),
    )
  })

  it('has five labels at 5v5 and seven at 7v7', () => {
    expect(PLAYER_LABELS[5]).toEqual(['QB', 'CT', 'X', 'Y', 'Z'])
    expect(PLAYER_LABELS[7]).toEqual(['QB', 'CT', 'X', 'Y', 'Z', 'H', 'A'])
  })

  it('every built-in formation places exactly its size of players, in bounds', () => {
    for (const size of [5, 7] as const)
      for (const f of FORMATIONS[size]) {
        expect(Object.keys(f.positions).sort()).toEqual([...PLAYER_LABELS[size]].sort())
        for (const { x, y } of Object.values(f.positions)) {
          expect(x).toBeGreaterThanOrEqual(0)
          expect(x).toBeLessThanOrEqual(FIELD.W)
          expect(y).toBeGreaterThanOrEqual(0)
          expect(y).toBeLessThanOrEqual(FIELD.H)
        }
      }
  })

  it('keeps no player downfield of the line of scrimmage', () => {
    for (const size of [5, 7] as const)
      for (const f of FORMATIONS[size])
        for (const [label, p] of Object.entries(f.positions))
          expect(`${f.name}/${label}: ${p.y}`).toBe(`${f.name}/${label}: ${Math.max(p.y, FIELD.LOS_Y)}`)
  })

  it('starts the 7v7 list with Spread and defines nine formations', () => {
    expect(FORMATIONS[7][0].name).toBe('Spread')
    expect(FORMATIONS[7]).toHaveLength(9)
  })

  it('Tight formation keeps X and Y tight to the center', () => {
    const tight = FORMATIONS[5].find((f) => f.name === 'Tight')!
    const center = tight.positions.CT
    for (const label of ['X', 'Y'] as const) {
      expect(Math.abs(tight.positions[label].x - center.x)).toBeLessThanOrEqual(10)
    }
  })

  it('findFormation prefers custom formations over built-ins', () => {
    const custom = [{ name: 'Tight', positions: { QB: { x: 1, y: 1 } } }]
    expect(findFormation('Tight', custom, 5)).toBe(custom[0])
    expect(findFormation('Trips Right', custom, 5)?.name).toBe('Trips Right')
    expect(findFormation('Nope', custom, 5)).toBeUndefined()
  })

  it('finds a built-in formation only within its own size', () => {
    expect(findFormation('Quads Right', [], 7)).toBeDefined()
    expect(findFormation('Quads Right', [], 5)).toBeUndefined()
    expect(findFormation('Twins Right', [], 5)).toBeDefined()
    expect(findFormation('Twins Right', [], 7)).toBeUndefined()
  })

  it('gives every label of both sizes a colour', () => {
    for (const size of [5, 7] as const)
      for (const label of PLAYER_LABELS[size]) expect(playerColor(label)).not.toBe('#555555')
    expect(playerColor('H')).toBe('#7b2fbe')
    expect(playerColor('A')).toBe('#e07b00')
    expect(playerColor('??')).toBe('#555555')
  })
})

describe('formation label order', () => {
  it.each([5, 7] as const)('playersFromFormation returns PLAYER_LABELS[%i] order for every built-in', (size) => {
    for (const f of FORMATIONS[size]) {
      expect(playersFromFormation(f).map((p) => p.label), f.name).toEqual([...PLAYER_LABELS[size]])
    }
  })
})
