import type { DefenseName, Point } from '../types'
import { FIELD } from './field'

/** Defender x positions, front row first — the names read the same way (1-3-1 = 1 up, 3 across, 1 deep). */
const ROWS: Record<DefenseName, number[][]> = {
  '4-1': [[14, 38, 62, 86], [50]],
  '3-2': [[20, 50, 80], [30, 70]],
  '1-3-1': [[50], [18, 50, 82], [50]],
  '2-3': [[30, 70], [18, 50, 82]],
}

export const DEFENSES = Object.keys(ROWS) as DefenseName[]

export interface Defender {
  pos: Point
  /** Half-width of the zone this defender covers; fewer players in a row means wider zones. */
  rx: number
}

// ponytail: fixed zone spots, assume zone only; draggable defenders / man coverage when someone asks
export function defenders(name: DefenseName): Defender[] {
  const rows = ROWS[name]
  const depths = rows.length === 2 ? [10, 28] : [8, 20, 34]
  return rows.flatMap((xs, r) =>
    xs.map((x) => ({ pos: { x, y: FIELD.LOS_Y - depths[r] }, rx: Math.min(22, 50 / xs.length) })),
  )
}

export function isDefense(value: unknown): value is DefenseName {
  return typeof value === 'string' && Object.hasOwn(ROWS, value)
}
