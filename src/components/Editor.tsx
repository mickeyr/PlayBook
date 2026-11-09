import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, MouseEvent as ReactMouseEvent } from 'react'
import { FieldSvg } from './Field'
import { RouteControls } from './RouteControls'
import { BALL, activeBook, useStore } from '../store'
import { FIELD } from '../lib/field'
import { FORMATIONS } from '../lib/formations'
import { useAnimation } from '../useAnimation'
import { PlaybackControls } from './PlaybackControls'
import { DEFENSES } from '../lib/defense'
import type { DefenseName, Point } from '../types'

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Converts a pointer/mouse event's screen coordinates into field-space coordinates. */
function eventToField(svg: SVGSVGElement, evt: { clientX: number; clientY: number }): Point {
  const ctm = svg.getScreenCTM()
  if (!ctm) return { x: 0, y: 0 }
  const inv = ctm.inverse()
  const x = evt.clientX * inv.a + evt.clientY * inv.c + inv.e
  const y = evt.clientX * inv.b + evt.clientY * inv.d + inv.f
  return { x: clamp(x, 0, FIELD.W), y: clamp(y, 0, FIELD.H) }
}

/**
 * Screen distance a pointer may wander before a press becomes a drag. Measured
 * in pixels, not field units: a finger jitters 3-6px on a phone, where one
 * field unit is only ~3px, so a unit-based slop turned every tap into a nudge.
 */
const TAP_SLOP_PX = 8

/** Pixels per field unit for this svg's current on-screen size. */
function pxPerUnit(svg: SVGSVGElement): number {
  const ctm = svg.getScreenCTM()
  return ctm ? Math.hypot(ctm.a, ctm.b) || 1 : 1
}

type DragState =
  | {
      kind: 'player'
      playerId: string
      start: Point
      slop: number
      dragging: boolean
      el: Element
      svg: SVGSVGElement
      pointerId: number
    }
  | {
      kind: 'waypoint'
      playerId: string
      index: number
      start: Point
      slop: number
      dragging: boolean
      el: Element
      svg: SVGSVGElement
      pointerId: number
    }

function releaseCapture(el: Element, pointerId: number) {
  try {
    el.releasePointerCapture(pointerId)
  } catch {
    // capture was never acquired (unsupported browser, or already released) — ignore
  }
}

export function Editor({ onPrint, onMenu }: { onPrint: () => void; onMenu?: () => void }) {
  const playbook = useStore(activeBook)
  const currentPlayId = useStore((s) => s.currentPlayId)
  const selectedPlayerId = useStore((s) => s.selectedPlayerId)
  const selectPlayer = useStore((s) => s.selectPlayer)
  const addWaypoint = useStore((s) => s.addWaypoint)
  const addBallWaypoint = useStore((s) => s.addBallWaypoint)
  const beginGesture = useStore((s) => s.beginGesture)
  const movePlayerLive = useStore((s) => s.movePlayerLive)
  const moveWaypointLive = useStore((s) => s.moveWaypointLive)
  const moveBallWaypointLive = useStore((s) => s.moveBallWaypointLive)
  const deleteWaypoint = useStore((s) => s.deleteWaypoint)
  const deleteBallWaypoint = useStore((s) => s.deleteBallWaypoint)
  const applyFormation = useStore((s) => s.applyFormation)
  const saveFormation = useStore((s) => s.saveFormation)
  const setPlayKind = useStore((s) => s.setPlayKind)
  const setDefense = useStore((s) => s.setDefense)
  const setMotion = useStore((s) => s.setMotion)
  const deleteFormation = useStore((s) => s.deleteFormation)
  const undo = useStore((s) => s.undo)
  const redo = useStore((s) => s.redo)
  const past = useStore((s) => s.past)
  const future = useStore((s) => s.future)

  const [waypointSelection, setWaypointSelection] = useState<{ playerId: string; index: number } | null>(
    null,
  )
  /** Player whose snap spot the next field tap sets. */
  const [motionFor, setMotionFor] = useState<string | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const justDraggedRef = useRef(false)

  const currentPlay = playbook.plays.find((p) => p.id === currentPlayId) ?? null
  const anim = useAnimation(currentPlay)
  const ballSelected = selectedPlayerId === BALL
  const selectedPlayer = currentPlay?.players.find((p) => p.id === selectedPlayerId) ?? null
  const selectedWaypoint =
    waypointSelection && waypointSelection.playerId === selectedPlayerId ? waypointSelection.index : null
  const customFormations = playbook.formations

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }

      if (e.key === 'Escape') {
        setMotionFor(null)
        selectPlayer(null)
        setWaypointSelection(null)
        return
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedPlayerId && selectedWaypoint !== null) {
        e.preventDefault()
        if (selectedPlayerId === BALL) deleteBallWaypoint(selectedWaypoint)
        else deleteWaypoint(selectedPlayerId, selectedWaypoint)
        setWaypointSelection(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo, redo, selectPlayer, selectedPlayerId, selectedWaypoint, deleteWaypoint, deleteBallWaypoint])

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    // Touching the field while a play runs stops it and goes back to editing.
    if (anim.frame) {
      anim.stop()
      return
    }
    const target = e.target as Element
    const svg = target.closest('svg')
    if (!svg) return

    const waypointEl = target.closest('[data-waypoint-index]')
    if (waypointEl && selectedPlayerId) {
      const index = Number(waypointEl.getAttribute('data-waypoint-index'))
      setWaypointSelection({ playerId: selectedPlayerId, index })
      const start = eventToField(svg, e)
      try {
        waypointEl.setPointerCapture(e.pointerId)
      } catch {
        // unsupported — drag still works via delegated pointermove
      }
      dragRef.current = {
        kind: 'waypoint',
        playerId: selectedPlayerId,
        index,
        start,
        slop: TAP_SLOP_PX / pxPerUnit(svg),
        dragging: false,
        el: waypointEl,
        svg,
        pointerId: e.pointerId,
      }
      return
    }

    const playerEl = target.closest('[data-player-id]')
    if (playerEl) {
      const playerId = playerEl.getAttribute('data-player-id')
      if (!playerId) return
      selectPlayer(playerId)
      const start = eventToField(svg, e)
      try {
        playerEl.setPointerCapture(e.pointerId)
      } catch {
        // unsupported — drag still works via delegated pointermove
      }
      dragRef.current = {
        kind: 'player',
        playerId,
        start,
        slop: TAP_SLOP_PX / pxPerUnit(svg),
        dragging: false,
        el: playerEl,
        svg,
        pointerId: e.pointerId,
      }
    }
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag) return
    const p = eventToField(drag.svg, e)
    const dist = Math.hypot(p.x - drag.start.x, p.y - drag.start.y)
    if (!drag.dragging) {
      if (dist <= drag.slop) return
      drag.dragging = true
      beginGesture()
    }
    if (drag.kind === 'player') movePlayerLive(drag.playerId, p)
    else if (drag.playerId === BALL) moveBallWaypointLive(drag.index, p)
    else moveWaypointLive(drag.playerId, drag.index, p)
  }

  function handlePointerUp() {
    const drag = dragRef.current
    if (drag) {
      releaseCapture(drag.el, drag.pointerId)
      justDraggedRef.current = drag.dragging
    }
    dragRef.current = null
  }

  function handleFieldClick(e: ReactMouseEvent<HTMLDivElement>) {
    if (anim.frame) return
    if (justDraggedRef.current) {
      justDraggedRef.current = false
      return
    }
    const target = e.target as Element
    if (target.closest('[data-player-id]') || target.closest('[data-waypoint-index]')) return
    if (!selectedPlayerId) return
    const svg = target.closest('svg')
    if (!svg) return
    const p = eventToField(svg, e)
    if (motionFor === selectedPlayerId) {
      setMotion(selectedPlayerId, p)
      setMotionFor(null)
    } else if (ballSelected) addBallWaypoint(p)
    else addWaypoint(selectedPlayerId, p)
  }

  function handleSaveFormation() {
    const name = window.prompt('Save current positions as formation named:')
    if (!name?.trim()) return
    saveFormation(name)
  }

  function handleDeleteFormation(name: string) {
    if (window.confirm(`Delete saved formation "${name}"?`)) deleteFormation(name)
  }

  const editWaypoints = ballSelected ? (currentPlay?.ball?.segments ?? null) : (selectedPlayer?.route?.segments ?? null)

  // Touch has no Delete or Escape key; the route panel exposes both as buttons.
  const deleteSelectedWaypoint = () => {
    if (!selectedPlayerId || selectedWaypoint === null) return
    if (selectedPlayerId === BALL) deleteBallWaypoint(selectedWaypoint)
    else deleteWaypoint(selectedPlayerId, selectedWaypoint)
    setWaypointSelection(null)
  }
  const done = () => {
    setMotionFor(null)
    selectPlayer(null)
    setWaypointSelection(null)
  }

  return (
    <div className="editor">
      <div className="toolbar">
        <button className="menu-button" onClick={onMenu} aria-label="Open play list">
          ☰ Plays
        </button>
        <select
          aria-label="Formation"
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) applyFormation(e.target.value)
            e.target.value = ''
          }}
          disabled={!currentPlay}
        >
          <option value="" disabled>
            Formation…
          </option>
          <optgroup label="Built-in">
            {FORMATIONS[playbook.size].map((f) => (
              <option key={f.name} value={f.name}>
                {f.name}
              </option>
            ))}
          </optgroup>
          {customFormations.length > 0 && (
            <optgroup label="Custom">
              {customFormations.map((f) => (
                <option key={f.name} value={f.name}>
                  {f.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <button onClick={handleSaveFormation} disabled={!currentPlay}>
          Save formation
        </button>
        <select
          aria-label="Defense"
          value={currentPlay?.defense ?? ''}
          onChange={(e) => setDefense((e.target.value || null) as DefenseName | null)}
          disabled={!currentPlay}
        >
          <option value="">No defense</option>
          {DEFENSES.map((d) => (
            <option key={d} value={d}>
              {d} zone
            </option>
          ))}
        </select>
        {currentPlay && (
          <span className="kind-toggle">
            {(['run', 'pass'] as const).map((k) => (
              <button
                key={k}
                className={currentPlay.kind === k ? 'active' : undefined}
                onClick={() => setPlayKind(currentPlay.kind === k ? null : k)}
              >
                {k === 'run' ? 'Run' : 'Pass'}
              </button>
            ))}
          </span>
        )}
        <button
          className={ballSelected ? 'active' : undefined}
          onClick={() => {
            selectPlayer(ballSelected ? null : BALL)
            setWaypointSelection(null)
          }}
          disabled={!currentPlay}
        >
          🏈 Ball
        </button>
        <PlaybackControls anim={anim} disabled={!currentPlay} />
        <button onClick={undo} disabled={past.length === 0}>
          Undo
        </button>
        <button onClick={redo} disabled={future.length === 0}>
          Redo
        </button>
        <button className="print-button" onClick={onPrint}>
          Print
        </button>
      </div>

      <div className="editor-body">
        {currentPlay ? (
          <div
            className="field-wrap"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onClick={handleFieldClick}
          >
            <FieldSvg
              play={currentPlay}
              frame={anim.frame}
              selectedPlayerId={ballSelected ? null : selectedPlayerId}
              interactive={
                editWaypoints ? (
                  <g>
                    {editWaypoints.map((seg, i) => (
                      <g key={i} data-waypoint-index={i}>
                        {/* invisible finger-sized hit area behind the visible handle */}
                        <circle cx={seg.to.x} cy={seg.to.y} r={5} fill="transparent" />
                        <circle
                          cx={seg.to.x}
                          cy={seg.to.y}
                          r={2}
                          fill={i === selectedWaypoint ? '#ffd23f' : 'rgba(255,210,63,0.55)'}
                          stroke="#111"
                          strokeWidth={0.3}
                        />
                      </g>
                    ))}
                  </g>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="empty-state">Select or create a play to begin.</div>
        )}

        {ballSelected && currentPlay ? (
          <BallControls
            ballStyle={currentPlay.ball?.style ?? null}
            canDeleteWaypoint={selectedWaypoint !== null}
            onDeleteWaypoint={deleteSelectedWaypoint}
            onDone={done}
          />
        ) : (
          selectedPlayer && (
            <RouteControls
              player={selectedPlayer}
              carrierId={currentPlay?.carrierId ?? null}
              passerId={currentPlay?.passerId ?? null}
              progression={currentPlay?.progression ?? []}
              selectedWaypoint={selectedWaypoint}
              placingMotion={motionFor === selectedPlayer.id}
              onPlaceMotion={() => setMotionFor(motionFor === selectedPlayer.id ? null : selectedPlayer.id)}
              onDeleteWaypoint={deleteSelectedWaypoint}
              onDone={done}
            />
          )
        )}
      </div>

      {customFormations.length > 0 && (
        <div className="custom-formations no-print">
          {customFormations.map((f) => (
            <span key={f.name} className="custom-formation-chip">
              {f.name}
              <button aria-label={`Delete formation ${f.name}`} onClick={() => handleDeleteFormation(f.name)}>
                ✕
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function BallControls({
  ballStyle,
  canDeleteWaypoint,
  onDeleteWaypoint,
  onDone,
}: {
  ballStyle: 'solid' | 'dashed' | null
  canDeleteWaypoint: boolean
  onDeleteWaypoint: () => void
  onDone: () => void
}) {
  const clearBall = useStore((s) => s.clearBall)
  const toggleBallStyle = useStore((s) => s.toggleBallStyle)
  return (
    <div className="route-controls">
      <h3>Ball path</h3>
      <p className="hint">
        Tap the field to lay the ball's path from the passer. Drag points to adjust; select a point and
        use Delete point to remove it. Pass draws a dashed flight line; Handoff shows a football at each
        exchange point.
      </p>
      <div className="route-actions">
        <button onClick={onDeleteWaypoint} disabled={!canDeleteWaypoint}>
          Delete point
        </button>
        <button onClick={onDone}>Done</button>
      </div>
      <button onClick={toggleBallStyle} disabled={ballStyle === null}>
        {ballStyle === 'solid' ? '🏈 Handoff' : '🏈 Pass'}
      </button>
      <button className="danger" onClick={clearBall} disabled={ballStyle === null}>
        Clear ball path
      </button>
    </div>
  )
}
