import { PRESETS } from '../lib/presets'
import { useStore } from '../store'
import type { Player } from '../types'

export function RouteControls({
  player,
  carrierId,
  passerId,
  progression,
  selectedWaypoint,
  placingMotion,
  onPlaceMotion,
  onDeleteWaypoint,
  onDone,
}: {
  player: Player
  carrierId: string | null
  passerId: string | null
  progression: string[]
  selectedWaypoint: number | null
  placingMotion: boolean
  onPlaceMotion: () => void
  onDeleteWaypoint: () => void
  onDone: () => void
}) {
  const setPresetRoute = useStore((s) => s.setPresetRoute)
  const toggleSegmentCurve = useStore((s) => s.toggleSegmentCurve)
  const toggleRouteStyle = useStore((s) => s.toggleRouteStyle)
  const clearRoute = useStore((s) => s.clearRoute)
  const setCarrier = useStore((s) => s.setCarrier)
  const setPasser = useStore((s) => s.setPasser)
  const toggleProgression = useStore((s) => s.toggleProgression)
  const setMotion = useStore((s) => s.setMotion)
  const readIndex = progression.indexOf(player.id)
  const isCarrier = carrierId === player.id
  const isPasser = passerId === player.id

  const segment =
    selectedWaypoint !== null ? (player.route?.segments[selectedWaypoint] ?? null) : null

  return (
    <div className="route-controls">
      <h3>{player.label} route</h3>

      <div className="route-actions">
        <button onClick={onDeleteWaypoint} disabled={selectedWaypoint === null}>
          Delete point
        </button>
        <button onClick={onDone}>Done</button>
      </div>

      <div className="preset-grid">
        {PRESETS.map((preset) => (
          <button key={preset.name} onClick={() => setPresetRoute(player.id, preset.name)}>
            {preset.name}
          </button>
        ))}
      </div>

      <div className="route-toggle-row">
        <button
          onClick={() => selectedWaypoint !== null && toggleSegmentCurve(player.id, selectedWaypoint)}
          disabled={segment === null}
        >
          {segment?.curved ? 'Curved' : 'Straight'} segment
        </button>
      </div>

      <div className="route-toggle-row">
        <button onClick={() => toggleRouteStyle(player.id)} disabled={!player.route}>
          {player.route?.style === 'dashed' ? 'Dashed' : 'Solid'} line
        </button>
      </div>

      <div className="route-toggle-row">
        <button
          className={isCarrier ? 'active' : undefined}
          onClick={() => setCarrier(isCarrier ? null : player.id)}
        >
          {isCarrier ? '★ Gets the ball' : '☆ Gets the ball'}
        </button>
      </div>

      <div className="route-toggle-row">
        <button
          className={isPasser ? 'active' : undefined}
          onClick={() => setPasser(isPasser ? null : player.id)}
          title="Ball path starts from this player (end of their route) instead of the QB"
        >
          {isPasser ? '🏈 Throws the ball' : 'Throws the ball'}
        </button>
      </div>

      <div className="route-toggle-row">
        <button
          className={readIndex >= 0 ? 'active' : undefined}
          onClick={() => toggleProgression(player.id)}
          title="Add or remove this player from the pass-read order"
        >
          {readIndex >= 0 ? `Read #${readIndex + 1} — remove` : 'Add to reads'}
        </button>
      </div>

      <div className="route-toggle-row">
        <button
          className={placingMotion ? 'active' : undefined}
          onClick={onPlaceMotion}
          title="Pre-snap motion: tap the field where this player should be at the snap"
        >
          {placingMotion ? 'Tap field for snap spot…' : player.motion ? '〰 Move motion' : '〰 Add motion'}
        </button>
        {player.motion && <button onClick={() => setMotion(player.id, null)}>Clear motion</button>}
      </div>

      <button className="danger" onClick={() => clearRoute(player.id)} disabled={!player.route}>
        Clear route
      </button>
    </div>
  )
}
