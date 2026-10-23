import { describe, it, expect } from 'vitest'
import { applyPreset, PRESETS } from './presets'
import { FIELD } from './field'

describe('applyPreset', () => {
  it('has all ten named presets', () => {
    expect(PRESETS.map((p) => p.name).sort()).toEqual(
      ['Corner', 'Drag', 'Flat', 'Go', 'Hitch', 'In', 'Out', 'Post', 'Slant', 'Wheel'].sort(),
    )
  })

  it('Out breaks toward the near sideline on the right side', () => {
    const r = applyPreset('Out', { x: 80, y: 90 })
    const last = r.segments[r.segments.length - 1].to
    expect(last.x).toBeGreaterThan(80)
  })

  it('Out mirrors on the left side', () => {
    const r = applyPreset('Out', { x: 20, y: 90 })
    const last = r.segments[r.segments.length - 1].to
    expect(last.x).toBeLessThan(20)
  })

  it('Slant breaks toward the middle from either side', () => {
    const right = applyPreset('Slant', { x: 80, y: 90 })
    const left = applyPreset('Slant', { x: 20, y: 90 })
    expect(right.segments.at(-1)!.to.x).toBeLessThan(80)
    expect(left.segments.at(-1)!.to.x).toBeGreaterThan(20)
  })

  it('mirrored routes are exact reflections', () => {
    const right = applyPreset('Post', { x: 70, y: 90 })
    const left = applyPreset('Post', { x: 30, y: 90 })
    right.segments.forEach((seg, i) => {
      expect(70 - seg.to.x).toBeCloseTo(left.segments[i].to.x - 30)
      expect(seg.to.y).toBeCloseTo(left.segments[i].to.y)
    })
  })

  it('clamps waypoints inside field bounds', () => {
    const r = applyPreset('Out', { x: 98, y: 90 })
    r.segments.forEach((s) => {
      expect(s.to.x).toBeGreaterThanOrEqual(0)
      expect(s.to.x).toBeLessThanOrEqual(FIELD.W)
    })
  })

  it('unknown preset throws a useful error', () => {
    expect(() => applyPreset('Banana', { x: 50, y: 90 })).toThrow(/unknown preset/i)
  })
})
