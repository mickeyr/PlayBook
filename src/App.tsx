import { useEffect, useState } from 'react'
import { Editor } from './components/Editor'
import { Sidebar } from './components/Sidebar'
import { PrintView } from './components/PrintView'
import { decodeShare, fetchShare, sharedPayloadFromHash, shortIdFromHash } from './lib/share'
import { useStore } from './store'
import type { Playbook } from './types'

export default function App() {
  const [view, setView] = useState<'edit' | 'print'>('edit')
  const [menuOpen, setMenuOpen] = useState(false)
  const [shared, setShared] = useState<Playbook | null>(null)
  const [shareError, setShareError] = useState<string | null>(null)
  const addBook = useStore((s) => s.addBook)

  useEffect(() => {
    const check = () => {
      const shortId = shortIdFromHash(location.hash)
      const payload = sharedPayloadFromHash(location.hash)
      const load = shortId ? fetchShare(shortId) : payload ? decodeShare(payload) : null
      if (!load) return
      load.then(setShared).catch((err: Error) => setShareError(err.message))
    }
    check()
    window.addEventListener('hashchange', check)
    return () => window.removeEventListener('hashchange', check)
  }, [])

  const leaveShared = () => {
    history.replaceState(null, '', location.pathname)
    setShared(null)
    setShareError(null)
  }

  if (shareError) {
    return (
      <div className="empty-state" style={{ height: '100vh' }}>
        <div>
          <p>{shareError}</p>
          <button onClick={leaveShared}>Go to the editor</button>
        </div>
      </div>
    )
  }

  if (shared) {
    return (
      <div>
        <div className="no-print shared-banner">
          <span>
            Shared playbook — {shared.plays.length} play{shared.plays.length === 1 ? '' : 's'} (view only)
          </span>
          <button
            onClick={() => {
              const name = window.prompt('Save this shared playbook as:', 'Shared Playbook')
              if (name?.trim()) {
                addBook(shared, name)
                leaveShared()
              }
            }}
          >
            Save as new playbook
          </button>
        </div>
        <PrintView plays={shared.plays} onClose={leaveShared} />
      </div>
    )
  }

  if (view === 'print') {
    return <PrintView onClose={() => setView('edit')} />
  }

  return (
    <div className="app">
      <Sidebar open={menuOpen} onPick={() => setMenuOpen(false)} />
      {menuOpen && <div className="drawer-backdrop" onClick={() => setMenuOpen(false)} />}
      <Editor onPrint={() => setView('print')} onMenu={() => setMenuOpen(true)} />
    </div>
  )
}
