import { useState } from 'react'
import type { ChangeEvent } from 'react'
import { activeBook, useStore } from '../store'
import { parseImport, serializeBundle, serializePlaybook } from '../lib/playbookIO'
import { encodeShare, shareUrl, shortShareUrl, storeShare } from '../lib/share'

function downloadJson(json: string, filename: string) {
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/**
 * Native share sheet where there is one (phones, iPad), clipboard elsewhere.
 * Safari refuses clipboard writes that happen after an await, so if the copy
 * fails the link is shown in a prompt the user can copy by hand.
 */
async function shareLink(url: string, count: number, longLink: boolean) {
  const longNote = longLink ? '\n\nShare service unreachable — this is a long self-contained link.' : ''
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: 'PlayBook', url })
      return
    } catch (err) {
      if ((err as Error).name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    alert(`Share link copied (${count} plays). Anyone with the link can view and print.` + longNote)
  } catch {
    window.prompt(`Copy this share link (${count} plays):` + longNote, url)
  }
}

export function Sidebar({ open = false, onPick }: { open?: boolean; onPick?: () => void } = {}) {
  const library = useStore((s) => s.library)
  const playbook = useStore(activeBook)
  const currentPlayId = useStore((s) => s.currentPlayId)
  const addPlay = useStore((s) => s.addPlay)
  const deletePlay = useStore((s) => s.deletePlay)
  const duplicatePlay = useStore((s) => s.duplicatePlay)
  const renamePlay = useStore((s) => s.renamePlay)
  const beginGesture = useStore((s) => s.beginGesture)
  const setNotesLive = useStore((s) => s.setNotesLive)
  const movePlay = useStore((s) => s.movePlay)
  const reorderPlay = useStore((s) => s.reorderPlay)
  const selectPlay = useStore((s) => s.selectPlay)
  const addBook = useStore((s) => s.addBook)
  const createBook = useStore((s) => s.createBook)
  const renameBook = useStore((s) => s.renameBook)
  const duplicateBook = useStore((s) => s.duplicateBook)
  const deleteBook = useStore((s) => s.deleteBook)
  const selectBook = useStore((s) => s.selectBook)

  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)

  const currentPlay = playbook.plays.find((p) => p.id === currentPlayId) ?? null

  const commitRename = (id: string, fallback: string) => {
    renamePlay(id, renameValue.trim() || fallback)
    setRenamingId(null)
  }

  const handleImport = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const result = parseImport(String(reader.result))
        const fallback = file.name.replace(/\.json$/i, '')
        if (result.kind === 'bundle') {
          for (const entry of result.playbooks) addBook(entry.playbook, entry.name)
        } else {
          addBook(result.playbook, fallback || 'Imported Playbook')
        }
        onPick?.()
      } catch (err) {
        alert((err as Error).message)
      }
    }
    reader.readAsText(file)
  }

  return (
    <aside className={open ? 'sidebar open' : 'sidebar'}>
      <div className="book-bar">
        <select
          aria-label="Playbook"
          value={playbook.id}
          onChange={(e) => selectBook(e.target.value)}
        >
          {library.books.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} · {b.size}v{b.size} ({b.plays.length})
            </option>
          ))}
        </select>
        <div className="book-bar-actions">
          <button
            onClick={() => {
              const name = window.prompt('Name the new playbook:', `Playbook ${library.books.length + 1}`)
              if (name?.trim()) {
                createBook(name, 5)
                onPick?.()
              }
            }}
          >
            New 5v5
          </button>
          <button
            onClick={() => {
              const name = window.prompt('Name the new playbook:', `Playbook ${library.books.length + 1}`)
              if (name?.trim()) {
                createBook(name, 7)
                onPick?.()
              }
            }}
          >
            New 7v7
          </button>
          <button
            onClick={() => {
              const name = window.prompt('Rename playbook:', playbook.name)
              if (name?.trim()) renameBook(playbook.id, name)
            }}
          >
            Rename
          </button>
          <button onClick={() => duplicateBook(playbook.id)}>Copy</button>
          <button
            className="danger"
            onClick={() => {
              if (window.confirm(`Delete the playbook "${playbook.name}" and all ${playbook.plays.length} of its plays?`)) {
                deleteBook(playbook.id)
              }
            }}
          >
            Delete
          </button>
        </div>
      </div>

      <div className="sidebar-actions">
        <button
          onClick={() => {
            addPlay()
            onPick?.()
          }}
        >
          New Play
        </button>
        <button onClick={() => downloadJson(serializePlaybook(playbook), `${playbook.name || 'playbook'}.json`)}>
          Export
        </button>
        <button
          disabled={library.books.length < 2}
          title="Download every playbook in one file"
          onClick={() => downloadJson(serializeBundle(library.books), 'playbooks.json')}
        >
          Export all
        </button>
        <button
          disabled={playbook.plays.length === 0}
          onClick={async () => {
            try {
              const encoded = await encodeShare(playbook)
              const id = await storeShare(encoded)
              const url = id ? shortShareUrl(id) : shareUrl(encoded)
              await shareLink(url, playbook.plays.length, id === null)
            } catch (err) {
              alert(`Could not build the share link: ${(err as Error).message}`)
            }
          }}
        >
          Share
        </button>
        <label className="import-label">
          Import
          <input type="file" accept="application/json" onChange={handleImport} hidden />
        </label>
      </div>

      <ul className="play-list">
        {playbook.plays.map((play, idx) => (
          <li
            key={play.id}
            className={[
              play.id === currentPlayId ? 'active' : '',
              dragOverIndex === idx ? 'drag-over' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            draggable={renamingId !== play.id}
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', play.id)
              e.dataTransfer.effectAllowed = 'move'
            }}
            onDragOver={(e) => {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              setDragOverIndex(idx)
            }}
            onDragLeave={() => setDragOverIndex((cur) => (cur === idx ? null : cur))}
            onDrop={(e) => {
              e.preventDefault()
              setDragOverIndex(null)
              const draggedId = e.dataTransfer.getData('text/plain')
              if (draggedId && draggedId !== play.id) reorderPlay(draggedId, idx)
            }}
            onDragEnd={() => setDragOverIndex(null)}
          >
            {renamingId === play.id ? (
              <input
                autoFocus
                className="rename-input"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onBlur={() => commitRename(play.id, play.name)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename(play.id, play.name)
                  if (e.key === 'Escape') setRenamingId(null)
                }}
              />
            ) : (
              <span
                className="play-name"
                onClick={() => {
                  selectPlay(play.id)
                  onPick?.()
                }}
                onDoubleClick={() => {
                  setRenamingId(play.id)
                  setRenameValue(play.name)
                }}
              >
                {play.name}
              </span>
            )}
            {renamingId !== play.id && (
              <button
                className="rename-button"
                aria-label={`Rename ${play.name}`}
                onClick={() => {
                  setRenamingId(play.id)
                  setRenameValue(play.name)
                }}
              >
                ✎
              </button>
            )}
            <div className="play-row-actions">
              <button
                aria-label={`Move ${play.name} up`}
                onClick={() => movePlay(play.id, -1)}
                disabled={idx === 0}
              >
                ↑
              </button>
              <button
                aria-label={`Move ${play.name} down`}
                onClick={() => movePlay(play.id, 1)}
                disabled={idx === playbook.plays.length - 1}
              >
                ↓
              </button>
              <button onClick={() => duplicatePlay(play.id)}>Duplicate</button>
              <button
                className="danger"
                onClick={() => {
                  if (window.confirm(`Delete "${play.name}"?`)) deletePlay(play.id)
                }}
              >
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>

      {currentPlay && (
        <div className="notes">
          <label htmlFor="play-notes">Notes</label>
          <textarea
            id="play-notes"
            value={currentPlay.notes}
            onFocus={beginGesture}
            onChange={(e) => setNotesLive(currentPlay.id, e.target.value)}
          />
        </div>
      )}
    </aside>
  )
}
