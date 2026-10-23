import type { Point, Route, Segment } from '../types'
import { FIELD } from './field'

type Tpl = [number, number, boolean][]

const TEMPLATES: Record<string, Tpl> = {
  Go:     [[0, -35, false]],
  Slant:  [[0, -4, false], [-16, -14, false]],
  Out:    [[0, -10, false], [13, -10, false]],
  In:     [[0, -10, false], [-16, -10, false]],
  Post:   [[0, -10, false], [-13, -25, false]],
  Corner: [[0, -10, false], [11, -23, false]],
  Hitch:  [[0, -10, false], [-2, -7, false]],
  Flat:   [[14, -3, false]],
  Wheel:  [[13, -2, true], [16, -12, true], [16, -30, false]],
  Drag:   [[0, -3, true], [-22, -6, true], [-38, -7, false]],
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

export const PRESETS = Object.entries(TEMPLATES).map(([name, tpl]) => ({
  name,
  build: (pos: Point, mirror: boolean): Segment[] =>
    tpl.map(([dx, dy, curved]) => ({
      to: {
        x: clamp(pos.x + (mirror ? -dx : dx), 0, FIELD.W),
        y: clamp(pos.y + dy, 0, FIELD.H),
      },
      curved,
    })),
}))

export function applyPreset(name: string, pos: Point): Route {
  const preset = PRESETS.find((p) => p.name === name)
  if (!preset) throw new Error(`Unknown preset route "${name}". Valid: ${PRESETS.map((p) => p.name).join(', ')}`)
  const mirror = pos.x < FIELD.W / 2
  return { segments: preset.build(pos, mirror), style: 'solid' }
}
