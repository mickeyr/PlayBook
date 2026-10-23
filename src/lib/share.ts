import type { Playbook } from '../types'
import { parsePlaybook } from './playbookIO'

// The playbook travels in the URL fragment as gzip-compressed base64url.
// Fragments never reach a server, so there is no URL length limit to hit.

// A few KB of link can gzip-expand to gigabytes and freeze the tab of whoever
// opens it. 2 MB is thousands of plays — far past any real playbook.
const MAX_SHARE_JSON_BYTES = 2 * 1024 * 1024
// Browsers inflate each input chunk in full regardless of backpressure, so the
// input is fed in slices small enough (≤ ~1 MB inflated at deflate's max ratio)
// that stopping the reader actually stops the work.
const INPUT_SLICE_BYTES = 1024
const TOO_LARGE = new Error('This share link is too large to be a real playbook, so it was not opened.')

function pipeThrough(
  bytes: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): ReadableStream<Uint8Array> {
  let offset = 0
  const source = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) return controller.close()
      controller.enqueue(bytes.subarray(offset, (offset += INPUT_SLICE_BYTES)))
    },
  })
  return source.pipeThrough(stream as ReadableWritablePair<Uint8Array, Uint8Array>)
}

async function inflateCapped(bytes: Uint8Array): Promise<string> {
  const reader = pipeThrough(bytes, new DecompressionStream('gzip')).getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > MAX_SHARE_JSON_BYTES) {
      await reader.cancel()
      throw TOO_LARGE
    }
    chunks.push(value)
  }
  const json = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    json.set(chunk, offset)
    offset += chunk.length
  }
  return new TextDecoder().decode(json)
}

const toBase64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')

const fromBase64Url = (s: string): Uint8Array => {
  const b64 = s.replaceAll('-', '+').replaceAll('_', '/')
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

/**
 * Random UUIDs are incompressible and dominate the payload; ids only need to
 * be unique within one playbook, so the shared copy gets tiny sequential ones.
 */
function compactIds(pb: Playbook): Playbook {
  return {
    ...pb,
    plays: pb.plays.map((play, pi) => {
      const idMap = new Map(play.players.map((p, i) => [p.id, `${pi}.${i}`]))
      return {
        ...play,
        id: `p${pi}`,
        players: play.players.map((p) => ({ ...p, id: idMap.get(p.id)! })),
        carrierId: play.carrierId ? (idMap.get(play.carrierId) ?? null) : null,
        passerId: play.passerId ? (idMap.get(play.passerId) ?? null) : null,
        progression: play.progression.flatMap((id) => {
          const mapped = idMap.get(id)
          return mapped ? [mapped] : []
        }),
      }
    }),
  }
}

export async function encodeShare(pb: Playbook): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(compactIds(pb)))
  const compressed = new Uint8Array(await new Response(pipeThrough(json, new CompressionStream('gzip'))).arrayBuffer())
  return toBase64Url(compressed)
}

export async function decodeShare(encoded: string): Promise<Playbook> {
  let json: string
  if (encoded.length > MAX_SHARE_JSON_BYTES) throw TOO_LARGE
  try {
    json = await inflateCapped(fromBase64Url(encoded))
  } catch (err) {
    if (err === TOO_LARGE) throw err
    throw new Error('This share link is damaged or incomplete — ask for a fresh one.', { cause: err })
  }
  return parsePlaybook(json)
}

export const SHARE_HASH_PREFIX = '#share='
export const SHORT_HASH_PREFIX = '#pb='

/** Short-link store endpoint; same-origin `/pb` behind a reverse proxy by default. */
export const SHARE_API: string = (import.meta.env?.VITE_SHARE_API as string | undefined) ?? '/pb'

export function shareUrl(encoded: string): string {
  return `${location.origin}${location.pathname}${SHARE_HASH_PREFIX}${encoded}`
}

export function shortShareUrl(id: string): string {
  return `${location.origin}${location.pathname}${SHORT_HASH_PREFIX}${id}`
}

export function sharedPayloadFromHash(hash: string): string | null {
  return hash.startsWith(SHARE_HASH_PREFIX) ? hash.slice(SHARE_HASH_PREFIX.length) : null
}

export function shortIdFromHash(hash: string): string | null {
  const id = hash.startsWith(SHORT_HASH_PREFIX) ? hash.slice(SHORT_HASH_PREFIX.length) : ''
  return /^[A-Za-z0-9]+$/.test(id) ? id : null
}

/** Stores the payload in the short-link service; null when it is unreachable. */
export async function storeShare(encoded: string): Promise<string | null> {
  try {
    const res = await fetch(SHARE_API, { method: 'POST', body: encoded })
    if (!res.ok) return null
    const { id } = (await res.json()) as { id?: string }
    return typeof id === 'string' && id.length > 0 ? id : null
  } catch {
    return null
  }
}

export async function fetchShare(id: string): Promise<Playbook> {
  const res = await fetch(`${SHARE_API}/${id}`)
  if (!res.ok) {
    throw new Error('This shared playbook was not found — the link may be wrong or the share service is down.')
  }
  return decodeShare(await res.text())
}
