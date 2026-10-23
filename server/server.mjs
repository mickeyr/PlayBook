import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// Write-once short-link store for shared playbooks. Reads are public but ids
// are unguessable capability tokens; entries are immutable (no update or
// delete endpoints exist), so a leaked link can never change under a reader.

const MAX_PAYLOAD_BYTES = 64 * 1024
const ID_LENGTH = 10
const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
const PAYLOAD_SHAPE = /^[A-Za-z0-9_-]+$/

// One JSON line per share event on stdout; Alloy tails the container into Loki,
// so `{container="playbook"} | json` is the whole monitoring story.
function log(event, fields) {
  console.log(JSON.stringify({ event, at: new Date().toISOString(), ...fields }))
}

function newId() {
  const bytes = randomBytes(ID_LENGTH)
  let id = ''
  for (const b of bytes) id += ID_ALPHABET[b % ID_ALPHABET.length]
  return id
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain',
  '.map': 'application/json',
  '.woff2': 'font/woff2',
}

export function makeApp(dbPath, publicDir) {
  const staticRoot = publicDir ? resolve(publicDir) : null
  const db = new DatabaseSync(dbPath)
  db.exec(`
    CREATE TABLE IF NOT EXISTS playbooks (
      id TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `)
  const insert = db.prepare('INSERT INTO playbooks (id, payload, created_at) VALUES (?, ?, ?)')
  const select = db.prepare('SELECT payload FROM playbooks WHERE id = ?')

  return createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok')
      return
    }

    if (req.method === 'POST' && req.url === '/pb') {
      const chunks = []
      let size = 0
      req.on('data', (chunk) => {
        size += chunk.length
        if (size > MAX_PAYLOAD_BYTES) {
          log('share_rejected', { reason: 'too_large', bytes: size })
          res.writeHead(413, { 'Content-Type': 'text/plain' }).end('Playbook too large (64KB max)')
          req.destroy()
          return
        }
        chunks.push(chunk)
      })
      req.on('end', () => {
        if (res.writableEnded) return
        const payload = Buffer.concat(chunks).toString('utf8')
        if (!payload || !PAYLOAD_SHAPE.test(payload)) {
          log('share_rejected', { reason: 'not_base64url', bytes: payload.length })
          res
            .writeHead(400, { 'Content-Type': 'text/plain' })
            .end('Body must be a base64url share payload')
          return
        }
        for (let attempt = 0; attempt < 3; attempt++) {
          const id = newId()
          try {
            insert.run(id, payload, new Date().toISOString())
            log('share_created', { id, bytes: payload.length })
            res.writeHead(201, { 'Content-Type': 'application/json' }).end(JSON.stringify({ id }))
            return
          } catch (err) {
            if (String(err).includes('UNIQUE')) continue
            log('share_failed', { reason: 'db_error', error: String(err) })
            res.writeHead(500, { 'Content-Type': 'text/plain' }).end('Could not store the playbook')
            return
          }
        }
        log('share_failed', { reason: 'id_collision' })
        res.writeHead(500, { 'Content-Type': 'text/plain' }).end('Could not allocate an id')
      })
      return
    }

    const shortLink = req.method === 'GET' && /^\/pb\/[A-Za-z0-9]+$/.exec(req.url ?? '')
    if (shortLink) {
      const id = req.url.slice('/pb/'.length)
      const row = select.get(id)
      if (!row) {
        res.writeHead(404, { 'Content-Type': 'text/plain' }).end('No playbook with that id')
        return
      }
      res
        .writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'public, max-age=31536000, immutable' })
        .end(row.payload)
      return
    }

    if (staticRoot && req.method === 'GET') {
      serveStatic(staticRoot, req, res)
      return
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
  })
}

async function serveStatic(root, req, res) {
  let pathname
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain' }).end('Bad request')
    return
  }
  const candidate = resolve(root, `.${pathname}`)
  const withinRoot = candidate === root || candidate.startsWith(root + sep)
  const target = withinRoot && extname(candidate) ? candidate : resolve(root, 'index.html')
  try {
    const body = await readFile(target)
    res
      .writeHead(200, {
        'Content-Type': MIME[extname(target)] ?? 'application/octet-stream',
        // hashed build assets are immutable; the SPA shell must revalidate
        'Cache-Control': pathname.startsWith('/assets/')
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      })
      .end(body)
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
  }
}
