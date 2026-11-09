import { describe, it, expect } from 'vitest'
import { parseImport, parsePlaybook, serializeBundle, serializePlaybook } from './playbookIO'
import type { NamedPlaybook, Play, Playbook } from '../types'

const valid: Playbook = {
  version: 2,
  size: 5,
  plays: [{
    id: 'p1', name: 'Test', notes: '', createdAt: '2026-09-01T00:00:00Z',
    players: ['QB', 'CT', 'X', 'Y', 'Z'].map((label, i) => ({
      id: `pl${i}`, label, pos: { x: 10 * i, y: 90 },
      route: label === 'Z' ? { segments: [{ to: { x: 90, y: 60 }, curved: true }], style: 'solid' as const } : null,
    })),
    ball: { segments: [{ to: { x: 80, y: 66 }, curved: false }], style: 'dashed' as const },
    carrierId: 'pl4',
    passerId: 'pl0',
    progression: ['pl2', 'pl4'],
    kind: 'pass' as const,
  }],
  formations: [{ name: 'My Set', positions: { QB: { x: 50, y: 98 }, CT: { x: 50, y: 90 }, X: { x: 40, y: 90 }, Y: { x: 60, y: 90 }, Z: { x: 12, y: 90 } } }],
}

describe('playbook IO', () => {
  it('round-trips defense and motion', () => {
    const pb: Playbook = structuredClone(valid)
    pb.plays[0].defense = '2-3'
    pb.plays[0].players[4].motion = { x: 40, y: 90 }
    expect(parsePlaybook(serializePlaybook(pb))).toEqual(pb)
  })
  it('rejects an unknown defense', () => {
    const pb = { ...valid, plays: [{ ...valid.plays[0], defense: 'toString' }] }
    expect(() => parsePlaybook(JSON.stringify(pb))).toThrow(/unknown defense "toString"/)
  })
  it('rejects a motion spot without coordinates', () => {
    const pb: Playbook = structuredClone(valid)
    ;(pb.plays[0].players[4] as unknown as { motion: unknown }).motion = { x: 'a' }
    expect(() => parsePlaybook(JSON.stringify(pb))).toThrow(/motion spot/)
  })
  it('round-trips', () => {
    expect(parsePlaybook(serializePlaybook(valid))).toEqual(valid)
  })
  it('rejects invalid JSON', () => {
    expect(() => parsePlaybook('{nope')).toThrow(/not valid JSON/i)
  })
  it('rejects wrong version', () => {
    expect(() => parsePlaybook(JSON.stringify({ ...valid, version: 99 }))).toThrow(/version/i)
  })
  it('rejects play without 5 players', () => {
    const bad = structuredClone(valid)
    bad.plays[0].players.pop()
    expect(() => parsePlaybook(JSON.stringify(bad))).toThrow(/5 players/i)
  })
  it('rejects non-numeric coordinates', () => {
    const bad = structuredClone(valid) as unknown as { plays: { players: { pos: { x: unknown } }[] }[] }
    bad.plays[0].players[0].pos.x = 'left'
    expect(() => parsePlaybook(JSON.stringify(bad))).toThrow(/coordinate/i)
  })
  it('rejects missing createdAt naming the play', () => {
    const bad = structuredClone(valid) as unknown as { plays: Partial<typeof valid.plays[number]>[] }
    delete bad.plays[0].createdAt
    expect(() => parsePlaybook(JSON.stringify(bad))).toThrow(/Test.*createdAt|createdAt.*Test/i)
  })
  it('rejects missing notes naming the play', () => {
    const bad = structuredClone(valid) as unknown as { plays: Partial<typeof valid.plays[number]>[] }
    delete bad.plays[0].notes
    expect(() => parsePlaybook(JSON.stringify(bad))).toThrow(/Test.*notes|notes.*Test/i)
  })
  it('rejects missing id with play index', () => {
    const bad = structuredClone(valid) as unknown as { plays: Partial<typeof valid.plays[number]>[] }
    delete bad.plays[0].id
    expect(() => parsePlaybook(JSON.stringify(bad))).toThrow(/play.*0|index.*0/i)
  })
  it('rejects missing name with play index', () => {
    const bad = structuredClone(valid) as unknown as { plays: Partial<typeof valid.plays[number]>[] }
    delete bad.plays[0].name
    expect(() => parsePlaybook(JSON.stringify(bad))).toThrow(/play.*0|index.*0/i)
  })
  it('accepts a playbook without ball/carrierId/formations (older export)', () => {
    const old = structuredClone(valid) as unknown as Record<string, unknown>
    delete old.formations
    const plays = old.plays as Record<string, unknown>[]
    delete plays[0].ball
    delete plays[0].carrierId
    const parsed = parsePlaybook(JSON.stringify(old))
    expect(parsed.plays[0].ball).toBeNull()
    expect(parsed.plays[0].carrierId).toBeNull()
    expect(parsed.formations).toEqual([])
  })
  it('rejects a malformed ball path naming the play', () => {
    const bad = structuredClone(valid) as unknown as { plays: { ball: unknown }[] }
    bad.plays[0].ball = { segments: 'nope', style: 'dashed' }
    expect(() => parsePlaybook(JSON.stringify(bad))).toThrow(/Test.*ball|ball.*segments/i)
  })
  it('rejects a formation with non-numeric coordinates', () => {
    const bad = structuredClone(valid) as unknown as { formations: { positions: Record<string, unknown> }[] }
    bad.formations[0].positions.QB = { x: 'mid', y: 98 }
    expect(() => parsePlaybook(JSON.stringify(bad))).toThrow(/My Set.*QB/i)
  })
})

describe('library bundles', () => {
  it('round-trips every playbook with its name', () => {
    const books = [
      { id: 'b1', name: 'Week 1', ...valid },
      { id: 'b2', name: 'Week 2', ...structuredClone(valid) },
    ]
    const result = parseImport(serializeBundle(books))
    expect(result.kind).toBe('bundle')
    if (result.kind !== 'bundle') throw new Error('expected a bundle')
    expect(result.playbooks.map((p) => p.name)).toEqual(['Week 1', 'Week 2'])
    expect(result.playbooks[0].playbook.plays).toEqual(valid.plays)
  })

  it('reads a plain single-playbook file as one playbook', () => {
    const result = parseImport(serializePlaybook(valid))
    expect(result.kind).toBe('playbook')
    if (result.kind !== 'playbook') throw new Error('expected a playbook')
    expect(result.playbook).toEqual(valid)
  })

  it('rejects an empty bundle and a bundle holding a broken playbook', () => {
    expect(() => parseImport(JSON.stringify({ version: 1, playbooks: [] }))).toThrow(/no playbooks/i)
    const broken = structuredClone(valid) as unknown as { plays: { players: unknown[] }[] }
    broken.plays[0].players.pop()
    expect(() =>
      parseImport(JSON.stringify({ version: 1, playbooks: [{ name: 'Bad', ...broken }] })),
    ).toThrow(/5 players/i)
  })
})

const makePlay = (labels: string[]): Play => ({
  id: 'p1', name: 'Test', notes: '', createdAt: '2026-09-01T00:00:00Z',
  players: labels.map((label, i) => ({ id: `pl${i}`, label, pos: { x: 10 * i, y: 90 }, route: null })),
  ball: null, carrierId: null, passerId: null, progression: [], kind: null,
})
const FIVE = ['QB', 'CT', 'X', 'Y', 'Z']
const SEVEN = ['QB', 'CT', 'X', 'Y', 'Z', 'A', 'B']
const sevenBook: Playbook = { version: 2, size: 7, plays: [makePlay(SEVEN)], formations: [] }
const sizeless = (plays: Play[], version = 1) => JSON.stringify({ version, plays, formations: [] })

describe('team size', () => {
  it('accepts a 7-player play when the playbook says size 7', () => {
    const pb = parsePlaybook(JSON.stringify(sevenBook))
    expect(pb.size).toBe(7)
    expect(pb.plays[0].players).toHaveLength(7)
  })
  it('rejects a 5-player play in a size-7 playbook', () => {
    expect(() => parsePlaybook(JSON.stringify({ ...sevenBook, plays: [makePlay(FIVE)] })))
      .toThrow(/must have exactly 7 players/i)
  })
  it('rejects an explicit size that is neither 5 nor 7', () => {
    expect(() => parsePlaybook(JSON.stringify({ ...sevenBook, size: 6 }))).toThrow(/5 or 7/i)
  })
  it('infers 5v5 from a version-1 playbook with no size', () => {
    expect(parsePlaybook(sizeless([makePlay(FIVE)])).size).toBe(5)
  })
  it('infers 7v7 from a sizeless playbook whose plays all have seven players', () => {
    expect(parsePlaybook(sizeless([makePlay(SEVEN)])).size).toBe(7)
    expect(parsePlaybook(sizeless([makePlay(SEVEN)], 2)).size).toBe(7)
  })
  it('infers 5v5 for a sizeless playbook with no plays', () => {
    expect(parsePlaybook(sizeless([])).size).toBe(5)
  })
  it('rejects a sizeless playbook whose plays disagree on player count', () => {
    expect(() => parsePlaybook(sizeless([makePlay(FIVE), makePlay(SEVEN)])))
      .toThrow(/must have exactly 5 players/i)
  })
  it('rejects a sizeless playbook with an unsupported player count', () => {
    expect(() => parsePlaybook(sizeless([makePlay([...FIVE, 'A'])]))).toThrow(/5 or 7/i)
  })
  it('does not validate player labels', () => {
    expect(parsePlaybook(sizeless([makePlay(['QB', 'CT', 'A', 'B', 'C'])])).plays[0].players[2].label).toBe('A')
  })
  it('round-trips an empty 7v7 playbook through a bundle', () => {
    const books: NamedPlaybook[] = [{ ...sevenBook, id: 'b1', name: 'Seven', plays: [] }]
    const json = serializeBundle(books)
    expect(JSON.parse(json).version).toBe(2)
    const result = parseImport(json)
    expect(result.kind).toBe('bundle')
    if (result.kind === 'bundle') expect(result.playbooks[0].playbook.size).toBe(7)
  })
})
