import { isDefense } from './defense'
import type { NamedPlaybook, TeamSize, Playbook, Play, Player, Route, SavedFormation, Segment } from '../types'

/** Validates a route-shaped value (player route or ball path); `owner` names it in errors. */
function parseRoute(value: unknown, owner: string): Route {
  if (typeof value !== 'object' || value === null) {
    throw new Error(`${owner} has an invalid route`)
  }
  const r = value as Record<string, unknown>
  if (!Array.isArray(r.segments)) {
    throw new Error(`${owner} route must have segments array`)
  }
  const segments: Segment[] = (r.segments as unknown[]).map((seg: unknown) => {
    if (typeof seg !== 'object' || seg === null) {
      throw new Error(`${owner} has an invalid route segment`)
    }
    const s = seg as Record<string, unknown>
    if (typeof s.to !== 'object' || s.to === null) {
      throw new Error(`${owner} route segment must have a to point`)
    }
    const to = s.to as Record<string, unknown>
    if (typeof to.x !== 'number' || typeof to.y !== 'number') {
      throw new Error(`${owner} has a non-numeric coordinate`)
    }
    if (typeof s.curved !== 'boolean') {
      throw new Error(`${owner} route segment must specify curved`)
    }
    return { to: { x: to.x, y: to.y }, curved: s.curved }
  })
  if (typeof r.style !== 'string' || !['solid', 'dashed'].includes(r.style)) {
    throw new Error(`${owner} route style must be 'solid' or 'dashed'`)
  }
  return { segments, style: r.style as 'solid' | 'dashed' }
}

export function serializePlaybook(pb: Playbook): string {
  return JSON.stringify(pb, null, 2)
}

export function parsePlaybook(json: string): Playbook {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('Playbook file is not valid JSON')
  }
  return validatePlaybook(data)
}

function resolveSize(obj: Record<string, unknown>, plays: unknown[]): TeamSize {
  if (obj.size !== undefined) {
    if (obj.size !== 5 && obj.size !== 7) {
      throw new Error(`A playbook's recorded size must be 5 or 7, not ${JSON.stringify(obj.size)}`)
    }
    return obj.size
  }
  // Older files and share links predate the size field, so the first play decides.
  const first = plays[0] as { players?: unknown } | null | undefined
  if (!Array.isArray(first?.players)) return 5
  const n = first.players.length
  if (n !== 5 && n !== 7) {
    throw new Error(`A playbook must have 5 or 7 players per play, not ${n}`)
  }
  return n
}

/** Validates an already-parsed playbook object — shared by file import and bundle import. */
function validatePlaybook(data: unknown): Playbook {
  // Validate version
  if (typeof data !== 'object' || data === null) {
    throw new Error('Playbook file is not valid JSON')
  }
  const obj = data as Record<string, unknown>
  if (obj.version !== 1 && obj.version !== 2) {
    throw new Error(`Unsupported playbook version ${obj.version} — expected 1 or 2`)
  }

  // Validate plays is an array
  if (!Array.isArray(obj.plays)) {
    throw new Error('Playbook must have a plays array')
  }

  const size = resolveSize(obj, obj.plays)

  // Validate each play
  const plays: Play[] = obj.plays.map((play: unknown, playIdx: number) => {
    if (typeof play !== 'object' || play === null) {
      throw new Error('Each play must be an object')
    }
    const p = play as Record<string, unknown>

    // Check id and name exist (need these to identify the play)
    if (typeof p.id !== 'string') {
      throw new Error(`Play ${playIdx} is missing an id`)
    }
    if (typeof p.name !== 'string') {
      throw new Error(`Play ${playIdx} is missing a name`)
    }

    const playName = p.name as string
    const playId = p.id as string

    // Validate required string fields (no defaults - be pure)
    if (typeof p.notes !== 'string') {
      throw new Error(`Play "${playName}" (${playId}) is missing notes`)
    }
    if (typeof p.createdAt !== 'string') {
      throw new Error(`Play "${playName}" (${playId}) is missing createdAt`)
    }

    // Validate players array
    if (!Array.isArray(p.players) || p.players.length !== size) {
      throw new Error(`Play "${playName}" must have exactly ${size} players`)
    }

    // Validate each player
    const players: Player[] = (p.players as unknown[]).map((player: unknown, idx: number) => {
      if (typeof player !== 'object' || player === null) {
        throw new Error(`Play "${playName}" has an invalid player at index ${idx}`)
      }
      const pl = player as Record<string, unknown>

      // Check id and label
      if (typeof pl.id !== 'string') {
        throw new Error(`Play "${playName}" has a player without an id`)
      }
      if (typeof pl.label !== 'string') {
        throw new Error(`Play "${playName}" has a player without a label`)
      }

      const playerLabel = pl.label

      // Validate pos
      if (typeof pl.pos !== 'object' || pl.pos === null) {
        throw new Error(`Player "${playerLabel}" has no position`)
      }
      const pos = pl.pos as Record<string, unknown>
      if (typeof pos.x !== 'number' || typeof pos.y !== 'number') {
        throw new Error(`Player "${playerLabel}" has a non-numeric coordinate`)
      }

      // Validate route (optional)
      let route: Route | null = null
      if (pl.route !== null && pl.route !== undefined) {
        route = parseRoute(pl.route, `Player "${playerLabel}"`)
      }

      let motion: { x: number; y: number } | null = null
      if (pl.motion !== null && pl.motion !== undefined) {
        const m = pl.motion as Record<string, unknown>
        if (typeof m.x !== 'number' || typeof m.y !== 'number') {
          throw new Error(`Player "${playerLabel}" has a motion spot without numeric x/y`)
        }
        motion = { x: m.x, y: m.y }
      }

      return {
        id: pl.id as string,
        label: playerLabel,
        pos: { x: pos.x as number, y: pos.y as number },
        route,
        ...(motion && { motion }),
      }
    })

    let ball: Route | null = null
    if (p.ball !== null && p.ball !== undefined) {
      ball = parseRoute(p.ball, `Play "${playName}" ball`)
    }
    if (p.carrierId !== null && p.carrierId !== undefined && typeof p.carrierId !== 'string') {
      throw new Error(`Play "${playName}" has an invalid carrierId`)
    }
    if (p.passerId !== null && p.passerId !== undefined && typeof p.passerId !== 'string') {
      throw new Error(`Play "${playName}" has an invalid passerId`)
    }
    if (p.kind !== undefined && p.kind !== null && p.kind !== 'run' && p.kind !== 'pass') {
      throw new Error(`Play "${playName}" kind must be 'run' or 'pass'`)
    }
    if (p.defense !== undefined && p.defense !== null && !isDefense(p.defense)) {
      throw new Error(`Play "${playName}" has an unknown defense ${JSON.stringify(p.defense)}`)
    }
    if (
      p.progression !== undefined &&
      (!Array.isArray(p.progression) || p.progression.some((id: unknown) => typeof id !== 'string'))
    ) {
      throw new Error(`Play "${playName}" has an invalid progression`)
    }

    // Build validated play (notes and createdAt already validated as strings above)
    return {
      id: playId,
      name: playName,
      notes: p.notes as string,
      players,
      ball,
      carrierId: (p.carrierId as string | undefined) ?? null,
      passerId: (p.passerId as string | undefined) ?? null,
      progression: (p.progression as string[] | undefined) ?? [],
      kind: (p.kind as 'run' | 'pass' | undefined) ?? null,
      ...(isDefense(p.defense) && { defense: p.defense }),
      createdAt: p.createdAt as string,
    }
  })

  const formations: SavedFormation[] = []
  if (obj.formations !== undefined) {
    if (!Array.isArray(obj.formations)) {
      throw new Error('Playbook formations must be an array')
    }
    for (const f of obj.formations as unknown[]) {
      if (typeof f !== 'object' || f === null) {
        throw new Error('Playbook has an invalid formation entry')
      }
      const fo = f as Record<string, unknown>
      if (typeof fo.name !== 'string' || !fo.name.trim()) {
        throw new Error('A saved formation is missing a name')
      }
      if (typeof fo.positions !== 'object' || fo.positions === null) {
        throw new Error(`Formation "${fo.name}" is missing positions`)
      }
      const positions: Record<string, { x: number; y: number }> = {}
      for (const [label, pt] of Object.entries(fo.positions as Record<string, unknown>)) {
        if (typeof pt !== 'object' || pt === null) {
          throw new Error(`Formation "${fo.name}" has an invalid position for ${label}`)
        }
        const point = pt as Record<string, unknown>
        if (typeof point.x !== 'number' || typeof point.y !== 'number') {
          throw new Error(`Formation "${fo.name}" has a non-numeric coordinate for ${label}`)
        }
        positions[label] = { x: point.x, y: point.y }
      }
      formations.push({ name: fo.name, positions })
    }
  }

  return {
    version: 2,
    size,
    plays,
    formations,
  }
}

/** A multi-playbook export: everything in the library, one file. */
export function serializeBundle(books: NamedPlaybook[]): string {
  return JSON.stringify(
    {
      version: 2,
      playbooks: books.map((b) => ({ name: b.name, version: 2, size: b.size, plays: b.plays, formations: b.formations })),
    },
    null,
    2,
  )
}

export type ImportResult =
  | { kind: 'playbook'; playbook: Playbook }
  | { kind: 'bundle'; playbooks: { name: string; playbook: Playbook }[] }

/** Accepts either a single-playbook file or a bundle written by `serializeBundle`. */
export function parseImport(json: string): ImportResult {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('Playbook file is not valid JSON')
  }
  const obj = data as Record<string, unknown> | null
  if (obj && Array.isArray(obj.playbooks)) {
    const entries = obj.playbooks as unknown[]
    if (entries.length === 0) throw new Error('That bundle has no playbooks in it')
    return {
      kind: 'bundle',
      playbooks: entries.map((entry, i) => {
        const e = entry as Record<string, unknown>
        const name = typeof e?.name === 'string' && e.name.trim() ? e.name.trim() : `Playbook ${i + 1}`
        return { name, playbook: validatePlaybook(entry) }
      }),
    }
  }
  return { kind: 'playbook', playbook: validatePlaybook(data) }
}
