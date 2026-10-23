import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { DatabaseSync } from 'node:sqlite'
import { makeApp } from './server.mjs'

let server: Server
let base: string
let dir: string

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'pb-share-'))
  server = makeApp(join(dir, 'test.db'))
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const address = server.address()
  if (typeof address === 'string' || address === null) throw new Error('no port')
  base = `http://127.0.0.1:${address.port}`
})

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve))
  rmSync(dir, { recursive: true, force: true })
})

describe('share store', () => {
  it('stores a payload and serves it back by id', async () => {
    const post = await fetch(`${base}/pb`, { method: 'POST', body: 'AbC123_-xyz' })
    expect(post.status).toBe(201)
    const { id } = (await post.json()) as { id: string }
    expect(id).toMatch(/^[A-Za-z0-9]{10}$/)

    const get = await fetch(`${base}/pb/${id}`)
    expect(get.status).toBe(200)
    expect(await get.text()).toBe('AbC123_-xyz')
  })

  it('404s unknown ids and unknown routes', async () => {
    expect((await fetch(`${base}/pb/zzzzzzzzzz`)).status).toBe(404)
    expect((await fetch(`${base}/nope`)).status).toBe(404)
  })

  it('rejects bodies that are not base64url payloads', async () => {
    const res = await fetch(`${base}/pb`, { method: 'POST', body: '<script>alert(1)</script>' })
    expect(res.status).toBe(400)
    expect(await res.text()).toMatch(/base64url/)
  })

  it('rejects oversized payloads', async () => {
    const res = await fetch(`${base}/pb`, { method: 'POST', body: 'A'.repeat(65 * 1024) }).catch(() => null)
    if (res) expect(res.status).toBe(413)
  })

  it('entries are write-once: no route can change or remove them', async () => {
    const post = await fetch(`${base}/pb`, { method: 'POST', body: 'Original1' })
    const { id } = (await post.json()) as { id: string }
    expect((await fetch(`${base}/pb/${id}`, { method: 'DELETE' })).status).toBe(404)
    expect((await fetch(`${base}/pb/${id}`, { method: 'PUT', body: 'Changed1' })).status).toBe(404)
    expect(await (await fetch(`${base}/pb/${id}`)).text()).toBe('Original1')
  })

  it('answers health checks', async () => {
    expect((await fetch(`${base}/healthz`)).status).toBe(200)
  })

  it('does not invite other sites to write to the store', async () => {
    const res = await fetch(`${base}/pb`, {
      method: 'POST',
      body: 'NoCors01',
      headers: { Origin: 'https://elsewhere.example' },
    })
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('answers a storage failure with 500 and stays up', async () => {
    const path = join(dir, 'broken.db')
    const broken = makeApp(path)
    await new Promise<void>((resolve) => broken.listen(0, resolve))
    const url = `http://127.0.0.1:${(broken.address() as AddressInfo).port}`
    new DatabaseSync(path).exec('DROP TABLE playbooks')

    expect((await fetch(`${url}/pb`, { method: 'POST', body: 'Doomed01' })).status).toBe(500)
    expect((await fetch(`${url}/healthz`)).status).toBe(200)
    await new Promise((resolve) => broken.close(resolve))
  })
})

describe('share logging', () => {
  const lines: Record<string, unknown>[] = []
  let spy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    lines.length = 0
    spy = vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
      if (typeof line === 'string' && line.startsWith('{')) lines.push(JSON.parse(line))
    })
  })
  afterEach(() => spy.mockRestore())

  it('logs one share_created line carrying the id and payload size', async () => {
    const post = await fetch(`${base}/pb`, { method: 'POST', body: 'LoggedMe01' })
    const { id } = (await post.json()) as { id: string }

    const created = lines.filter((l) => l.event === 'share_created')
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({ id, bytes: 'LoggedMe01'.length })
    expect(Date.parse(created[0].at as string)).not.toBeNaN()
  })

  it('logs rejected shares so failures are not silent', async () => {
    await fetch(`${base}/pb`, { method: 'POST', body: 'not a payload!' })
    expect(lines).toContainEqual(expect.objectContaining({ event: 'share_rejected', reason: 'not_base64url' }))
  })

  it('stays quiet on reads, which are not new playbooks', async () => {
    const post = await fetch(`${base}/pb`, { method: 'POST', body: 'QuietRead1' })
    const { id } = (await post.json()) as { id: string }
    lines.length = 0
    await fetch(`${base}/pb/${id}`)
    expect(lines).toEqual([])
  })
})

describe('static UI serving', () => {
  let uiServer: Server
  let uiBase: string
  let uiDir: string

  beforeAll(async () => {
    uiDir = mkdtempSync(join(tmpdir(), 'pb-ui-'))
    mkdirSync(join(uiDir, 'assets'))
    writeFileSync(join(uiDir, 'index.html'), '<title>Play Designer</title>')
    writeFileSync(join(uiDir, 'assets', 'app.js'), 'console.log(1)')
    uiServer = makeApp(join(uiDir, 'ui.db'), uiDir)
    await new Promise<void>((resolve) => uiServer.listen(0, resolve))
    const address = uiServer.address()
    if (typeof address === 'string' || address === null) throw new Error('no port')
    uiBase = `http://127.0.0.1:${address.port}`
  })

  afterAll(async () => {
    await new Promise((resolve) => uiServer.close(resolve))
    rmSync(uiDir, { recursive: true, force: true })
  })

  it('serves the app at the root', async () => {
    const res = await fetch(uiBase + '/')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(await res.text()).toContain('Play Designer')
  })

  it('serves hashed assets immutable', async () => {
    const res = await fetch(uiBase + '/assets/app.js')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('immutable')
    expect(await res.text()).toBe('console.log(1)')
  })

  it('falls back to the app shell for unknown routes (SPA)', async () => {
    const res = await fetch(uiBase + '/whatever/deep/link')
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('Play Designer')
  })

  it('never escapes the public directory', async () => {
    const res = await fetch(uiBase + '/..%2f..%2f..%2fetc%2fpasswd')
    const body = await res.text()
    expect(body).not.toContain('root:')
  })

  it('keeps the API routes working alongside the UI', async () => {
    const post = await fetch(uiBase + '/pb', { method: 'POST', body: 'WithUi123' })
    expect(post.status).toBe(201)
    const { id } = (await post.json()) as { id: string }
    expect(await (await fetch(`${uiBase}/pb/${id}`)).text()).toBe('WithUi123')
  })
})
