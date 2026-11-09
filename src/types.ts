export interface Point {
  x: number
  y: number
}

export interface Segment {
  to: Point
  curved: boolean
}

export interface Route {
  segments: Segment[]
  style: 'solid' | 'dashed'
}

export interface Player {
  id: string
  label: string
  pos: Point
  route: Route | null
  /** Pre-snap motion: where the player is at the snap. The route starts here. */
  motion?: Point | null
}

export interface Play {
  id: string
  name: string
  notes: string
  players: Player[]
  /** Ball flight/handoff path, drawn dashed from the center's position. */
  ball: Route | null
  /** Player receiving/carrying the ball — rendered as a star. */
  carrierId: string | null
  /** Player the ball leaves from (trick plays); null = the QB. */
  passerId: string | null
  /** Pass-read order: player ids for read 1, read 2, ... Empty = no progression. */
  progression: string[]
  /** Play call type shown as a wristband badge; null = undeclared. */
  kind: 'run' | 'pass' | null
  /** Zone defense shown against the play; absent = no defense drawn. */
  defense?: DefenseName | null
  createdAt: string
}

export type DefenseName = '4-1' | '3-2' | '1-3-1' | '2-3'

export interface SavedFormation {
  name: string
  positions: Record<string, Point>
}

/** Players per side. A playbook fixes this at creation and never changes it. */
export type TeamSize = 5 | 7

export interface Playbook {
  version: 2
  size: TeamSize
  plays: Play[]
  /** User-saved custom formations (built-ins live in code). */
  formations: SavedFormation[]
}

/** A playbook with an identity, so several can live side by side. */
export interface NamedPlaybook extends Playbook {
  id: string
  name: string
}

/** Every playbook the coach has, plus which one is open. */
export interface Library {
  version: 3
  books: NamedPlaybook[]
  currentBookId: string
}
