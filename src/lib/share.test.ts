import { describe, it, expect } from 'vitest'
import { decodeShare, encodeShare, sharedPayloadFromHash, SHARE_HASH_PREFIX } from './share'
import type { Playbook } from '../types'

const makePlay = (id: string, name: string) => ({
  id,
  name,
  notes: 'keep the edge',
  createdAt: '2026-09-01T00:00:00Z',
  players: ['QB', 'CT', 'X', 'Y', 'Z'].map((label, i) => ({
    id: `${id}-pl${i}`,
    label,
    pos: { x: 10 * i + 10, y: 90 },
    route:
      label === 'Z'
        ? { segments: [{ to: { x: 90, y: 60 }, curved: true }], style: 'solid' as const }
        : null,
  })),
  ball: { segments: [{ to: { x: 80, y: 66 }, curved: false }], style: 'dashed' as const },
  carrierId: `${id}-pl4`,
  passerId: `${id}-pl0`,
  progression: [`${id}-pl2`, `${id}-pl4`],
  kind: 'pass' as const,
})

const makePlaybook = (): Playbook => ({
  version: 2,
  size: 5,
  plays: [makePlay('a', 'Z Slant'), makePlay('b', 'Y Corner')],
  formations: [
    {
      name: 'Split Backs',
      positions: { QB: { x: 50, y: 98 }, CT: { x: 50, y: 90 }, X: { x: 40, y: 90 }, Y: { x: 60, y: 90 }, Z: { x: 12, y: 90 } },
    },
  ],
})

describe('share codec', () => {
  it('round-trips a playbook, rewriting only the ids', async () => {
    const pb = makePlaybook()
    const encoded = await encodeShare(pb)
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/)
    const decoded = await decodeShare(encoded)

    const stripIds = (b: typeof pb) => ({
      ...b,
      plays: b.plays.map((play) => ({
        ...play,
        id: '',
        carrierId: play.carrierId && play.players.find((p) => p.id === play.carrierId)!.label,
        passerId: play.passerId && play.players.find((p) => p.id === play.passerId)!.label,
        players: play.players.map((p) => ({ ...p, id: '' })),
        progression: play.progression.map((id) => play.players.find((p) => p.id === id)!.label),
      })),
    })
    expect(stripIds(decoded)).toEqual(stripIds(pb))

    for (const play of decoded.plays) {
      if (play.carrierId) expect(play.players.some((p) => p.id === play.carrierId)).toBe(true)
      if (play.passerId) expect(play.players.some((p) => p.id === play.passerId)).toBe(true)
      for (const id of play.progression) expect(play.players.some((p) => p.id === id)).toBe(true)
    }
  })

  it('stays small enough to travel comfortably as a URL fragment', async () => {
    const encoded = await encodeShare(makePlaybook())
    expect(encoded.length).toBeLessThan(4000)
  })

  it('rejects a damaged link with a useful error', async () => {
    await expect(decodeShare('not-a-real-payload')).rejects.toThrow(/share link/i)
  })

  it('refuses a link that inflates far past any real playbook', async () => {
    const zipped = await new Response(
      new Response(' '.repeat(3 * 1024 * 1024)).body!.pipeThrough(new CompressionStream('gzip')),
    ).arrayBuffer()
    const bomb = btoa(String.fromCharCode(...new Uint8Array(zipped)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '')
    await expect(decodeShare(bomb)).rejects.toThrow(/too large/i)
  })

  it('still opens a very large real playbook', async () => {
    const pb = { ...makePlaybook(), plays: Array.from({ length: 300 }, (_, i) => makePlay(`p${i}`, `Play ${i}`)) }
    expect((await decodeShare(await encodeShare(pb))).plays).toHaveLength(300)
  })

  it('rejects a payload that inflates to an invalid playbook', async () => {
    const pb = makePlaybook()
    pb.plays[0].players.pop()
    await expect(decodeShare(await encodeShare(pb))).rejects.toThrow(/5 players/i)
  })

  it('decodes a share link minted before sizes existed as 5v5', async () => {
    const legacy = await encodeShare({ version: 1, plays: [makePlay('a', 'Old')], formations: [] } as unknown as Playbook)
    expect((await decodeShare(legacy)).size).toBe(5)
  })

  it('round-trips a 7v7 playbook through a share link', async () => {
    const play = makePlay('s', 'Seven')
    play.players.push(
      { id: 's-pl5', label: 'A', pos: { x: 20, y: 90 }, route: null },
      { id: 's-pl6', label: 'B', pos: { x: 80, y: 90 }, route: null },
    )
    const seven: Playbook = { version: 2, size: 7, plays: [play], formations: [] }
    const decoded = await decodeShare(await encodeShare(seven))
    expect(decoded.size).toBe(7)
    expect(decoded.plays[0].players).toHaveLength(7)
  })

  it('still decodes a link whose receivers carry the pre-v6 labels A, B and C', async () => {
    const play = makePlay('l', 'Legacy')
    ;['A', 'B', 'C'].forEach((label, i) => { play.players[2 + i].label = label })
    const pb = await decodeShare(await encodeShare({ version: 2, size: 5, plays: [play], formations: [] }))
    expect(pb.plays[0].players.map((p) => p.label)).toContain('A')
  })

  it('extracts the payload only from share hashes', () => {
    expect(sharedPayloadFromHash(`${SHARE_HASH_PREFIX}abc`)).toBe('abc')
    expect(sharedPayloadFromHash('#other=abc')).toBeNull()
    expect(sharedPayloadFromHash('')).toBeNull()
  })
})

describe('short links', () => {
  it('extracts ids only from well-formed pb hashes', async () => {
    const { shortIdFromHash } = await import('./share')
    expect(shortIdFromHash('#pb=Ab3xYz9QwE')).toBe('Ab3xYz9QwE')
    expect(shortIdFromHash('#pb=../etc')).toBeNull()
    expect(shortIdFromHash('#share=abc')).toBeNull()
    expect(shortIdFromHash('')).toBeNull()
  })
})
