import type { Player, Point, SavedFormation, TeamSize } from '../types'
import { FIELD } from './field'

export const PLAYER_LABELS: Record<TeamSize, readonly string[]> = {
  5: ['QB', 'CT', 'X', 'Y', 'Z'],
  7: ['QB', 'CT', 'X', 'Y', 'Z', 'H', 'A'],
}

/** One fixed color per position, matching the coach's existing playbook diagrams. Flat because Field builds one arrow marker per label. */
export const PLAYER_COLORS: Record<string, string> = {
  QB: '#111111',
  CT: '#e6b800',
  X: '#d62828',
  Y: '#2e9e44',
  Z: '#2b6cdf',
  H: '#7b2fbe',
  A: '#e07b00',
}

export function playerColor(label: string): string {
  return PLAYER_COLORS[label] ?? '#555555'
}

export type Formation = { name: string; positions: Record<string, Point> }

const LOS = FIELD.LOS_Y
const FIVE: Formation[] = [
  { name: 'Tight',       positions: { QB: { x: 50, y: LOS + 10 }, CT: { x: 50, y: LOS }, X: { x: 42, y: LOS }, Y: { x: 58, y: LOS }, Z: { x: 12, y: LOS } } },
  { name: 'Trips Right', positions: { QB: { x: 50, y: LOS + 10 }, CT: { x: 50, y: LOS }, X: { x: 62, y: LOS }, Y: { x: 74, y: LOS }, Z: { x: 86, y: LOS } } },
  { name: 'Trips Left',  positions: { QB: { x: 50, y: LOS + 10 }, CT: { x: 50, y: LOS }, X: { x: 38, y: LOS }, Y: { x: 26, y: LOS }, Z: { x: 14, y: LOS } } },
  { name: 'Twins Right', positions: { QB: { x: 50, y: LOS + 10 }, CT: { x: 50, y: LOS }, X: { x: 68, y: LOS }, Y: { x: 88, y: LOS }, Z: { x: 12, y: LOS } } },
  { name: 'Twins Left',  positions: { QB: { x: 50, y: LOS + 10 }, CT: { x: 50, y: LOS }, X: { x: 32, y: LOS }, Y: { x: 12, y: LOS }, Z: { x: 88, y: LOS } } },
]

const SEVEN: Formation[] = [
  { name: 'Spread', positions: { QB: { x: 50, y: 65 }, CT: { x: 50, y: 55 }, X: { x: 14, y: 55 }, Y: { x: 32, y: 55 }, Z: { x: 86, y: 55 }, H: { x: 68, y: 55 }, A: { x: 50, y: 73 } } },
  { name: 'Trips Right', positions: { QB: { x: 50, y: 65 }, CT: { x: 50, y: 55 }, X: { x: 62, y: 55 }, Y: { x: 74, y: 55 }, Z: { x: 86, y: 55 }, H: { x: 14, y: 55 }, A: { x: 50, y: 73 } } },
  { name: 'Trips Left', positions: { QB: { x: 50, y: 65 }, CT: { x: 50, y: 55 }, X: { x: 38, y: 55 }, Y: { x: 26, y: 55 }, Z: { x: 14, y: 55 }, H: { x: 86, y: 55 }, A: { x: 50, y: 73 } } },
  { name: 'Quads Right', positions: { QB: { x: 50, y: 65 }, CT: { x: 50, y: 55 }, X: { x: 60, y: 55 }, Y: { x: 71, y: 55 }, Z: { x: 82, y: 55 }, H: { x: 93, y: 55 }, A: { x: 50, y: 73 } } },
  { name: 'Quads Left', positions: { QB: { x: 50, y: 65 }, CT: { x: 50, y: 55 }, X: { x: 40, y: 55 }, Y: { x: 29, y: 55 }, Z: { x: 18, y: 55 }, H: { x: 7, y: 55 }, A: { x: 50, y: 73 } } },
  { name: 'Empty', positions: { QB: { x: 50, y: 65 }, CT: { x: 50, y: 55 }, X: { x: 8, y: 55 }, Y: { x: 22, y: 55 }, Z: { x: 90, y: 55 }, H: { x: 72, y: 55 }, A: { x: 36, y: 55 } } },
  { name: 'Bunch Right', positions: { QB: { x: 50, y: 65 }, CT: { x: 50, y: 55 }, X: { x: 65, y: 62 }, Y: { x: 71, y: 55 }, Z: { x: 77, y: 62 }, H: { x: 14, y: 55 }, A: { x: 50, y: 73 } } },
  { name: 'Bunch Left', positions: { QB: { x: 50, y: 65 }, CT: { x: 50, y: 55 }, X: { x: 35, y: 62 }, Y: { x: 29, y: 55 }, Z: { x: 23, y: 62 }, H: { x: 86, y: 55 }, A: { x: 50, y: 73 } } },
  { name: 'Gun I', positions: { QB: { x: 50, y: 64 }, CT: { x: 50, y: 55 }, X: { x: 14, y: 55 }, Y: { x: 30, y: 55 }, Z: { x: 86, y: 55 }, H: { x: 70, y: 55 }, A: { x: 50, y: 75 } } },
]

export const FORMATIONS: Record<TeamSize, Formation[]> = { 5: FIVE, 7: SEVEN }

export function playersFromFormation(f: Formation): Player[] {
  return Object.entries(f.positions).map(([label, pos]) => ({
    id: crypto.randomUUID(),
    label,
    pos: { ...pos },
    route: null,
  }))
}

/** Looks up a formation by name — user-saved formations first, then built-ins. */
export function findFormation(name: string, custom: SavedFormation[], size: TeamSize): SavedFormation | Formation | undefined {
  return custom.find((f) => f.name === name) ?? FORMATIONS[size].find((f) => f.name === name)
}
