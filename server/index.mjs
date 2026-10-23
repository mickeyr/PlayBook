import { makeApp } from './server.mjs'

const port = Number(process.env.PORT ?? 8787)
const dbPath = process.env.DB_PATH ?? '/data/playbooks.db'
const publicDir = process.env.PUBLIC_DIR

makeApp(dbPath, publicDir).listen(port, () => {
  console.log(
    `playbook server listening on :${port}, db at ${dbPath}${publicDir ? `, serving UI from ${publicDir}` : ' (API only)'}`,
  )
})
