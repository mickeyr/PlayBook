import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { DefenseName, Library, NamedPlaybook, Play, Player, Playbook, Point, Route, TeamSize } from './types'
import { FIELD } from './lib/field'
import { FORMATIONS, findFormation, playersFromFormation } from './lib/formations'
import { applyPreset } from './lib/presets'
import { snapPos } from './lib/geometry'

/** Sentinel used as `selectedPlayerId` while the ball path is being edited. */
export const BALL = '__ball__'

/** Stable stand-in so `activeBook` never returns a fresh object (selector identity). */
const NO_BOOK: NamedPlaybook = { id: 'none', name: 'Playbook', version: 2, size: 5, plays: [], formations: [] }

export function emptyBook(name: string, size: TeamSize = 5): NamedPlaybook {
  return { id: crypto.randomUUID(), name, version: 2, size, plays: [], formations: [] }
}

export function emptyLibrary(name = 'My Playbook'): Library {
  const book = emptyBook(name)
  return { version: 3, books: [book], currentBookId: book.id }
}

/** The playbook currently open for editing. */
export const activeBook = (s: { library: Library }): NamedPlaybook =>
  s.library.books.find((b) => b.id === s.library.currentBookId) ?? s.library.books[0] ?? NO_BOOK

/** Plays of the open playbook — a stable selector for components that only need the list. */
export const activePlays = (s: { library: Library }): Play[] => activeBook(s).plays

const UNDO_CAP = 100

/**
 * Node 22+ defines a global `localStorage` getter that throws/returns undefined
 * unless run with --localstorage-file, which shadows jsdom's working
 * implementation inside Vitest's jsdom environment. Falls back to an
 * in-memory store so persistence degrades gracefully instead of crashing.
 */
function resolvePersistStorage(): Storage {
  try {
    const probeKey = '__flag_playbook_probe__'
    window.localStorage.setItem(probeKey, '1')
    window.localStorage.removeItem(probeKey)
    return window.localStorage
  } catch {
    const memory = new Map<string, string>()
    return {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => void memory.set(key, value),
      removeItem: (key) => void memory.delete(key),
      clear: () => memory.clear(),
      key: (index) => Array.from(memory.keys())[index] ?? null,
      get length() {
        return memory.size
      },
    }
  }
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

type State = {
  library: Library
  currentPlayId: string | null
  selectedPlayerId: string | null
  past: Play[][]
  future: Play[][]
  addPlay(): void
  deletePlay(id: string): void
  duplicatePlay(id: string): void
  renamePlay(id: string, name: string): void
  setNotes(id: string, notes: string): void
  movePlay(id: string, dir: -1 | 1): void
  reorderPlay(id: string, toIndex: number): void
  selectPlay(id: string | null): void
  /** Adds `pb` as a new playbook and opens it — import and shared links both land here. */
  addBook(pb: Playbook, name: string): void
  createBook(name: string, size: TeamSize): void
  renameBook(id: string, name: string): void
  duplicateBook(id: string): void
  deleteBook(id: string): void
  selectBook(id: string): void
  selectPlayer(id: string | null): void
  movePlayer(playerId: string, pos: Point): void
  applyFormation(name: string): void
  setPresetRoute(playerId: string, presetName: string): void
  addWaypoint(playerId: string, p: Point): void
  moveWaypoint(playerId: string, index: number, p: Point): void
  deleteWaypoint(playerId: string, index: number): void
  toggleSegmentCurve(playerId: string, index: number): void
  toggleRouteStyle(playerId: string): void
  clearRoute(playerId: string): void
  setCarrier(playerId: string | null): void
  setPasser(playerId: string | null): void
  toggleProgression(playerId: string): void
  setPlayKind(kind: 'run' | 'pass' | null): void
  setDefense(name: DefenseName | null): void
  /** Sets (or clears, with null) the player's snap spot; the route moves with it so its shape is kept. */
  setMotion(playerId: string, to: Point | null): void
  addBallWaypoint(p: Point): void
  moveBallWaypoint(index: number, p: Point): void
  moveBallWaypointLive(index: number, p: Point): void
  deleteBallWaypoint(index: number): void
  clearBall(): void
  toggleBallStyle(): void
  saveFormation(name: string): void
  deleteFormation(name: string): void
  /**
   * Pushes one undo snapshot of the current plays without changing them. Call once at the
   * start of a multi-step gesture (a drag, a run of textarea keystrokes); follow with the
   * `*Live` setters below, which mutate state without snapshotting, so the whole gesture
   * collapses into a single undo entry instead of one per intermediate event.
   */
  beginGesture(): void
  movePlayerLive(playerId: string, pos: Point): void
  moveWaypointLive(playerId: string, index: number, p: Point): void
  setNotesLive(id: string, notes: string): void
  undo(): void
  redo(): void
}

export const useStore = create<State>()(
  persist(
    (set, get) => {
      /** Pushes `plays` onto `past` (capped) and clears `future` — the shared bookkeeping behind an undo snapshot. */
      const pushUndoSnapshot = (s: State, plays: Play[]) => ({
        past: [...s.past.slice(-(UNDO_CAP - 1)), plays],
        future: [],
      })

      /**
       * Applies `fn` to a deep-cloned copy of `plays`, recording the pre-mutation snapshot for
       * undo — unless `fn` produced no actual change (e.g. deleting an id that isn't present),
       * in which case no snapshot is pushed and no-op calls don't pollute undo history.
       */
      /** Replaces the open playbook with `fn`'s result, leaving the other playbooks alone. */
      const writeActive = (s: State, fn: (book: NamedPlaybook) => NamedPlaybook) => {
        const openId = activeBook(s).id
        return { library: { ...s.library, books: s.library.books.map((b) => (b.id === openId ? fn(b) : b)) } }
      }

      const mutate = (fn: (plays: Play[]) => Play[]) =>
        set((s) => {
          const plays = activeBook(s).plays
          const nextPlays = fn(structuredClone(plays))
          const changed = JSON.stringify(nextPlays) !== JSON.stringify(plays)
          return {
            ...(changed ? pushUndoSnapshot(s, plays) : {}),
            ...writeActive(s, (b) => ({ ...b, plays: nextPlays })),
          }
        })

      /** Like `mutate`, but never touches `past`/`future` — for steps within a gesture already opened by `beginGesture`. */
      const mutateLive = (fn: (plays: Play[]) => Play[]) =>
        set((s) => writeActive(s, (b) => ({ ...b, plays: fn(structuredClone(b.plays)) })))

      /** Updates one player within the current play, leaving other plays untouched. */
      const withPlayer = (plays: Play[], playerId: string, fn: (p: Player) => Player) => {
        const currentPlayId = get().currentPlayId
        return plays.map((play) =>
          play.id !== currentPlayId
            ? play
            : { ...play, players: play.players.map((p) => (p.id === playerId ? fn(p) : p)) },
        )
      }

      /** Updates the current play's ball route. */
      const withBall = (plays: Play[], fn: (ball: Route | null) => Route | null) => {
        const currentPlayId = get().currentPlayId
        return plays.map((play) => (play.id === currentPlayId ? { ...play, ball: fn(play.ball) } : play))
      }

      return {
        library: emptyLibrary(),
        currentPlayId: null,
        selectedPlayerId: null,
        past: [],
        future: [],

        addPlay: () => {
          const newPlay: Play = {
            id: crypto.randomUUID(),
            name: `New Play ${activeBook(get()).plays.length + 1}`,
            notes: '',
            players: playersFromFormation(FORMATIONS[activeBook(get()).size][0]),
            ball: null,
            carrierId: null,
            passerId: null,
            progression: [],
            kind: null,
            createdAt: new Date().toISOString(),
          }
          mutate((plays) => [...plays, newPlay])
          set({ currentPlayId: newPlay.id })
        },

        deletePlay: (id) => {
          mutate((plays) => plays.filter((p) => p.id !== id))
          if (get().currentPlayId === id) set({ currentPlayId: null })
        },

        duplicatePlay: (id) => {
          mutate((plays) => {
            const idx = plays.findIndex((p) => p.id === id)
            if (idx === -1) return plays
            const orig = plays[idx]
            const players = orig.players.map((p) => ({ ...structuredClone(p), id: crypto.randomUUID() }))
            const idMap = new Map(orig.players.map((p, i) => [p.id, players[i].id]))
            const copy: Play = {
              ...structuredClone(orig),
              id: crypto.randomUUID(),
              name: `${orig.name} (copy)`,
              players,
              carrierId: orig.carrierId ? (idMap.get(orig.carrierId) ?? null) : null,
              passerId: orig.passerId ? (idMap.get(orig.passerId) ?? null) : null,
              progression: orig.progression.flatMap((id) => (idMap.has(id) ? [idMap.get(id)!] : [])),
            }
            return [...plays.slice(0, idx + 1), copy, ...plays.slice(idx + 1)]
          })
        },

        renamePlay: (id, name) => {
          mutate((plays) => plays.map((p) => (p.id === id ? { ...p, name } : p)))
        },

        setNotes: (id, notes) => {
          mutate((plays) => plays.map((p) => (p.id === id ? { ...p, notes } : p)))
        },

        movePlay: (id, dir) => {
          mutate((plays) => {
            const idx = plays.findIndex((p) => p.id === id)
            const target = idx + dir
            if (idx === -1 || target < 0 || target >= plays.length) return plays
            const next = [...plays]
            ;[next[idx], next[target]] = [next[target], next[idx]]
            return next
          })
        },

        reorderPlay: (id, toIndex) => {
          mutate((plays) => {
            const idx = plays.findIndex((p) => p.id === id)
            const target = clamp(toIndex, 0, plays.length - 1)
            if (idx === -1 || idx === target) return plays
            const next = [...plays]
            const [moved] = next.splice(idx, 1)
            next.splice(target, 0, moved)
            return next
          })
        },

        selectPlay: (id) => set({ currentPlayId: id, selectedPlayerId: null }),

        addBook: (pb, name) => {
          const book: NamedPlaybook = {
            id: crypto.randomUUID(),
            name: name.trim() || 'Playbook',
            version: 2,
            size: pb.size,
            plays: structuredClone(pb.plays),
            formations: structuredClone(pb.formations),
          }
          set((s) => ({
            library: { ...s.library, books: [...s.library.books, book], currentBookId: book.id },
            currentPlayId: null,
            selectedPlayerId: null,
            past: [],
            future: [],
          }))
        },

        createBook: (name, size) => {
          const book = emptyBook(name.trim() || `Playbook ${get().library.books.length + 1}`, size)
          set((s) => ({
            library: { ...s.library, books: [...s.library.books, book], currentBookId: book.id },
            currentPlayId: null,
            selectedPlayerId: null,
            past: [],
            future: [],
          }))
        },

        renameBook: (id, name) => {
          if (!name.trim()) return
          set((s) => ({
            library: {
              ...s.library,
              books: s.library.books.map((b) => (b.id === id ? { ...b, name: name.trim() } : b)),
            },
          }))
        },

        duplicateBook: (id) => {
          set((s) => {
            const source = s.library.books.find((b) => b.id === id)
            if (!source) return {}
            const copy: NamedPlaybook = { ...structuredClone(source), id: crypto.randomUUID(), name: `${source.name} (copy)` }
            const idx = s.library.books.findIndex((b) => b.id === id)
            const books = [...s.library.books.slice(0, idx + 1), copy, ...s.library.books.slice(idx + 1)]
            return {
              library: { ...s.library, books, currentBookId: copy.id },
              currentPlayId: null,
              selectedPlayerId: null,
              past: [],
              future: [],
            }
          })
        },

        deleteBook: (id) => {
          set((s) => {
            const remaining = s.library.books.filter((b) => b.id !== id)
            // never leave the coach with nothing to edit
            const books = remaining.length > 0 ? remaining : [emptyBook('My Playbook')]
            const stillOpen = books.some((b) => b.id === s.library.currentBookId)
            return {
              library: {
                ...s.library,
                books,
                currentBookId: stillOpen ? s.library.currentBookId : books[0].id,
              },
              ...(stillOpen ? {} : { currentPlayId: null, selectedPlayerId: null, past: [], future: [] }),
            }
          })
        },

        selectBook: (id) => {
          set((s) =>
            s.library.books.some((b) => b.id === id)
              ? {
                  library: { ...s.library, currentBookId: id },
                  currentPlayId: null,
                  selectedPlayerId: null,
                  past: [],
                  future: [],
                }
              : {},
          )
        },

        selectPlayer: (id) => set({ selectedPlayerId: id }),

        movePlayer: (playerId, pos) => {
          const clamped = { x: clamp(pos.x, 0, FIELD.W), y: clamp(pos.y, 0, FIELD.H) }
          mutate((plays) => withPlayer(plays, playerId, (p) => ({ ...p, pos: clamped })))
        },

        applyFormation: (name) => {
          const formation = findFormation(name, activeBook(get()).formations, activeBook(get()).size)
          if (!formation) return
          const positions: Record<string, Point> = formation.positions
          mutate((plays) => {
            const currentPlayId = get().currentPlayId
            return plays.map((play) => {
              if (play.id !== currentPlayId) return play
              return {
                ...play,
                players: play.players.map((p) =>
                  positions[p.label] ? { ...p, pos: { ...positions[p.label] }, route: null, motion: null } : p,
                ),
              }
            })
          })
        },

        saveFormation: (name) => {
          const play = activeBook(get()).plays.find((p) => p.id === get().currentPlayId)
          if (!play || !name.trim()) return
          const positions = Object.fromEntries(play.players.map((p) => [p.label, { ...p.pos }]))
          set((s) =>
            writeActive(s, (b) => ({
              ...b,
              formations: [...b.formations.filter((f) => f.name !== name.trim()), { name: name.trim(), positions }],
            })),
          )
        },

        deleteFormation: (name) => {
          set((s) => writeActive(s, (b) => ({ ...b, formations: b.formations.filter((f) => f.name !== name) })))
        },

        setPresetRoute: (playerId, presetName) => {
          mutate((plays) =>
            withPlayer(plays, playerId, (p) => ({ ...p, route: applyPreset(presetName, snapPos(p)) })),
          )
        },

        addWaypoint: (playerId, p) => {
          mutate((plays) =>
            withPlayer(plays, playerId, (player) => {
              const route = player.route ?? { segments: [], style: 'solid' as const }
              return {
                ...player,
                route: { ...route, segments: [...route.segments, { to: p, curved: false }] },
              }
            }),
          )
        },

        moveWaypoint: (playerId, index, p) => {
          mutate((plays) =>
            withPlayer(plays, playerId, (player) => {
              if (!player.route) return player
              const segments = player.route.segments.map((seg, i) => (i === index ? { ...seg, to: p } : seg))
              return { ...player, route: { ...player.route, segments } }
            }),
          )
        },

        deleteWaypoint: (playerId, index) => {
          mutate((plays) =>
            withPlayer(plays, playerId, (player) => {
              if (!player.route) return player
              const segments = player.route.segments.filter((_, i) => i !== index)
              return { ...player, route: segments.length === 0 ? null : { ...player.route, segments } }
            }),
          )
        },

        toggleSegmentCurve: (playerId, index) => {
          mutate((plays) =>
            withPlayer(plays, playerId, (player) => {
              if (!player.route) return player
              const segments = player.route.segments.map((seg, i) =>
                i === index ? { ...seg, curved: !seg.curved } : seg,
              )
              return { ...player, route: { ...player.route, segments } }
            }),
          )
        },

        toggleRouteStyle: (playerId) => {
          mutate((plays) =>
            withPlayer(plays, playerId, (player) => {
              if (!player.route) return player
              return { ...player, route: { ...player.route, style: player.route.style === 'solid' ? 'dashed' : 'solid' } }
            }),
          )
        },

        clearRoute: (playerId) => {
          mutate((plays) => withPlayer(plays, playerId, (player) => ({ ...player, route: null })))
        },

        setCarrier: (playerId) => {
          const currentPlayId = get().currentPlayId
          mutate((plays) =>
            plays.map((play) => (play.id === currentPlayId ? { ...play, carrierId: playerId } : play)),
          )
        },

        setPasser: (playerId) => {
          const currentPlayId = get().currentPlayId
          mutate((plays) =>
            plays.map((play) => (play.id === currentPlayId ? { ...play, passerId: playerId } : play)),
          )
        },

        setPlayKind: (kind) => {
          const currentPlayId = get().currentPlayId
          mutate((plays) => plays.map((play) => (play.id === currentPlayId ? { ...play, kind } : play)))
        },

        setDefense: (name) => {
          const currentPlayId = get().currentPlayId
          mutate((plays) => plays.map((play) => (play.id === currentPlayId ? { ...play, defense: name } : play)))
        },

        setMotion: (playerId, to) => {
          mutate((plays) =>
            withPlayer(plays, playerId, (p) => {
              // a tap a hair off the player's line still means motion along it
              const motion = to && {
                x: clamp(to.x, 0, FIELD.W),
                y: Math.abs(to.y - p.pos.y) < 4 ? p.pos.y : clamp(to.y, 0, FIELD.H),
              }
              const from = snapPos(p)
              const next = motion ?? p.pos
              const shift = (pt: Point) => ({
                x: clamp(pt.x + next.x - from.x, 0, FIELD.W),
                y: clamp(pt.y + next.y - from.y, 0, FIELD.H),
              })
              const route = p.route && { ...p.route, segments: p.route.segments.map((seg) => ({ ...seg, to: shift(seg.to) })) }
              return { ...p, motion, route }
            }),
          )
        },

        toggleProgression: (playerId) => {
          const currentPlayId = get().currentPlayId
          mutate((plays) =>
            plays.map((play) => {
              if (play.id !== currentPlayId) return play
              const progression = play.progression.includes(playerId)
                ? play.progression.filter((id) => id !== playerId)
                : [...play.progression, playerId]
              return { ...play, progression }
            }),
          )
        },

        addBallWaypoint: (p) => {
          mutate((plays) =>
            withBall(plays, (ball) => {
              const route = ball ?? { segments: [], style: 'dashed' as const }
              return { ...route, segments: [...route.segments, { to: p, curved: false }] }
            }),
          )
        },

        moveBallWaypoint: (index, p) => {
          mutate((plays) =>
            withBall(plays, (ball) => {
              if (!ball) return ball
              return { ...ball, segments: ball.segments.map((seg, i) => (i === index ? { ...seg, to: p } : seg)) }
            }),
          )
        },

        moveBallWaypointLive: (index, p) => {
          mutateLive((plays) =>
            withBall(plays, (ball) => {
              if (!ball) return ball
              return { ...ball, segments: ball.segments.map((seg, i) => (i === index ? { ...seg, to: p } : seg)) }
            }),
          )
        },

        deleteBallWaypoint: (index) => {
          mutate((plays) =>
            withBall(plays, (ball) => {
              if (!ball) return ball
              const segments = ball.segments.filter((_, i) => i !== index)
              return segments.length === 0 ? null : { ...ball, segments }
            }),
          )
        },

        clearBall: () => {
          mutate((plays) => withBall(plays, () => null))
        },

        toggleBallStyle: () => {
          mutate((plays) =>
            withBall(plays, (ball) =>
              ball ? { ...ball, style: ball.style === 'dashed' ? 'solid' : 'dashed' } : ball,
            ),
          )
        },

        beginGesture: () => {
          set((s) => pushUndoSnapshot(s, activeBook(s).plays))
        },

        movePlayerLive: (playerId, pos) => {
          const clamped = { x: clamp(pos.x, 0, FIELD.W), y: clamp(pos.y, 0, FIELD.H) }
          mutateLive((plays) => withPlayer(plays, playerId, (p) => ({ ...p, pos: clamped })))
        },

        moveWaypointLive: (playerId, index, p) => {
          mutateLive((plays) =>
            withPlayer(plays, playerId, (player) => {
              if (!player.route) return player
              const segments = player.route.segments.map((seg, i) => (i === index ? { ...seg, to: p } : seg))
              return { ...player, route: { ...player.route, segments } }
            }),
          )
        },

        setNotesLive: (id, notes) => {
          mutateLive((plays) => plays.map((p) => (p.id === id ? { ...p, notes } : p)))
        },

        undo: () => {
          const { past } = get()
          if (past.length === 0) return
          set((s) => {
            const plays = past[past.length - 1]
            const stillCurrent = plays.some((p) => p.id === s.currentPlayId)
            return {
              past: s.past.slice(0, -1),
              future: [...s.future, activeBook(s).plays],
              ...writeActive(s, (b) => ({ ...b, plays })),
              currentPlayId: stillCurrent ? s.currentPlayId : null,
              selectedPlayerId: stillCurrent ? s.selectedPlayerId : null,
            }
          })
        },

        redo: () => {
          const { future } = get()
          if (future.length === 0) return
          set((s) => {
            const plays = future[future.length - 1]
            const stillCurrent = plays.some((p) => p.id === s.currentPlayId)
            return {
              future: s.future.slice(0, -1),
              past: [...s.past, activeBook(s).plays],
              ...writeActive(s, (b) => ({ ...b, plays })),
              currentPlayId: stillCurrent ? s.currentPlayId : null,
              selectedPlayerId: stillCurrent ? s.selectedPlayerId : null,
            }
          })
        },
      }
    },
    {
      name: 'flag-playbook',
      version: 10,
      partialize: (s) => ({ library: s.library, currentPlayId: s.currentPlayId }),
      storage: createJSONStorage(resolvePersistStorage),
      migrate: (persisted, fromVersion) => {
        const state = persisted as (Partial<State> & { playbook?: Playbook }) | undefined
        if (!state) return persisted as Partial<State>
        const legacyLos = 90
        const mapY = (y: number) => {
          if (fromVersion >= 4) return y
          if (fromVersion === 3) return Math.min(FIELD.H, y <= FIELD.LOS_Y ? y : FIELD.LOS_Y + (y - FIELD.LOS_Y) * 1.5)
          return Math.min(FIELD.H, y <= legacyLos ? (y * FIELD.LOS_Y) / legacyLos : FIELD.LOS_Y + (y - legacyLos))
        }
        const mapRoute = (r: Route | null | undefined): Route | null =>
          r ? { ...r, segments: r.segments.map((seg) => ({ ...seg, to: { ...seg.to, y: mapY(seg.to.y) } })) } : null
        // v6 renamed the receivers A/B/C to X/Y/Z
        const mapLabel = (label: string) =>
          fromVersion >= 6 ? label : ({ A: 'X', B: 'Y', C: 'Z' }[label] ?? label)
        const migrateContents = (pb: Playbook) => ({
          ...pb,
          formations: (pb.formations ?? []).map((f) => ({
            ...f,
            positions: Object.fromEntries(
              Object.entries(f.positions).map(([label, p]) => [mapLabel(label), { ...p, y: mapY(p.y) }]),
            ),
          })),
          plays: (pb.plays ?? []).map((p) => ({
            ...p,
            players: p.players.map((pl) => ({
              ...pl,
              label: mapLabel(pl.label),
              pos: { ...pl.pos, y: mapY(pl.pos.y) },
              route: mapRoute(pl.route),
            })),
            ball: mapRoute(p.ball),
            carrierId: p.carrierId ?? null,
            passerId: p.passerId ?? null,
            progression: p.progression ?? [],
            kind: p.kind ?? null,
          })),
        })

        // v9 wrapped the single playbook into a library of named playbooks
        if (state.library) {
          const books = state.library.books.map((b) => ({ ...b, ...migrateContents(b), size: b.size === 7 ? 7 : 5, version: 2 as const }))
          const currentBookId = books.some((b) => b.id === state.library!.currentBookId)
            ? state.library.currentBookId
            : (books[0]?.id ?? '')
          return { ...state, library: { ...state.library, version: 3, books, currentBookId } }
        }
        if (!state.playbook) return { ...state, library: emptyLibrary() }
        const wrapped: NamedPlaybook = {
          id: crypto.randomUUID(),
          name: 'My Playbook',
          ...migrateContents(state.playbook),
          size: 5,
        }
        return { ...state, library: { version: 3, books: [wrapped], currentBookId: wrapped.id } }
      },
    },
  ),
)
