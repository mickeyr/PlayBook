import type { ReactNode } from 'react'
import type { Play, Player, Point } from '../types'
import type { Frame } from '../lib/animate'
import { FIELD } from '../lib/field'
import { PLAYER_COLORS, playerColor } from '../lib/formations'
import { motionPath, playBounds, routeToPath, snapPos } from '../lib/geometry'
import { defenders } from '../lib/defense'

function FieldBackground() {
  const lines: number[] = []
  for (let y = 0; y < FIELD.LOS_Y; y += 11) lines.push(y)

  return (
    <g>
      <rect className="field-bg" x={0} y={0} width={FIELD.W} height={FIELD.H} />
      {lines.map((y) => (
        <line key={y} className="field-line" x1={0} y1={y} x2={FIELD.W} y2={y} strokeWidth={0.25} />
      ))}
      <line className="field-los" x1={0} y1={FIELD.LOS_Y} x2={FIELD.W} y2={FIELD.LOS_Y} strokeWidth={0.6} />
    </g>
  )
}

/** Zone defense: shaded zones under grey defender triangles pointing at the line. */
function Defense({ play }: { play: Play }) {
  if (!play.defense) return null
  const ds = defenders(play.defense)
  return (
    <g data-defense={play.defense} style={{ pointerEvents: 'none' }}>
      {ds.map((d, i) => (
        <ellipse key={i} cx={d.pos.x} cy={d.pos.y} rx={d.rx} ry={7} fill="#6b7280" opacity={0.14} />
      ))}
      {ds.map((d, i) => (
        <polygon
          key={i}
          data-defender
          points={`${d.pos.x - 3},${d.pos.y - 2.6} ${d.pos.x + 3},${d.pos.y - 2.6} ${d.pos.x},${d.pos.y + 2.6}`}
          fill="#6b7280"
          stroke="#111"
          strokeWidth={0.3}
        />
      ))}
    </g>
  )
}

function MotionPath({ player, k = 1 }: { player: Player; k?: number }) {
  if (!player.motion) return null
  return (
    <path
      data-motion
      d={motionPath(player.pos, player.motion)}
      fill="none"
      stroke={playerColor(player.label)}
      strokeWidth={0.8 * k}
      strokeLinejoin="round"
    />
  )
}

function RoutePath({ player, highlighted, k = 1 }: { player: Player; highlighted?: boolean; k?: number }) {
  if (!player.route || player.route.segments.length === 0) return null
  const d = routeToPath(snapPos(player), player.route)
  return (
    <path
      data-route
      d={d}
      fill="none"
      stroke={playerColor(player.label)}
      strokeWidth={(highlighted ? 1.5 : 1.1) * k}
      strokeDasharray={player.route.style === 'dashed' ? `${2.4 * k} ${1.8 * k}` : undefined}
      markerEnd={`url(#arrow-${player.label})`}
    />
  )
}

/** Dashed black ball path from the center's position, football at the end. */
function BallPath({ play, k = 1 }: { play: Play; k?: number }) {
  // With no drawn ball path, a starred catcher implies the throw: dashed
  // line from the passer to the end of the catcher's route.
  if (!play.ball || play.ball.segments.length === 0) {
    const carrier = play.players.find((p) => p.id === play.carrierId)
    if (!carrier) return null
    const target =
      carrier.route && carrier.route.segments.length > 0
        ? carrier.route.segments[carrier.route.segments.length - 1].to
        : snapPos(carrier)
    return <BallPath k={k} play={{ ...play, ball: { segments: [{ to: target, curved: false }], style: 'dashed' } }} />
  }
  if (play.ball.style === 'solid') {
    return (
      <g data-ball>
        {play.ball.segments.map((seg, i) => (
          <text key={i} x={seg.to.x} y={seg.to.y} fontSize={7 * k} textAnchor="middle" dominantBaseline="central">
            🏈
          </text>
        ))}
      </g>
    )
  }
  const passer =
    play.players.find((p) => p.id === play.passerId) ?? play.players.find((p) => p.label === 'QB')
  const origin: Point = passer
    ? passer.route && passer.route.segments.length > 0
      ? passer.route.segments[passer.route.segments.length - 1].to
      : snapPos(passer)
    : { x: FIELD.W / 2, y: FIELD.LOS_Y }
  const d = routeToPath(origin, play.ball)
  const end = play.ball.segments[play.ball.segments.length - 1].to
  return (
    <g data-ball>
      <path d={d} fill="none" stroke="#111" strokeWidth={1.1 * k} strokeDasharray={`${2.6 * k} ${2 * k}`} />
      <text x={end.x} y={end.y} fontSize={7 * k} textAnchor="middle" dominantBaseline="central">
        🏈
      </text>
    </g>
  )
}

function starPoints(cx: number, cy: number, outer: number, inner: number): string {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`)
  }
  return pts.join(' ')
}

function PlayerDot({
  player,
  isCarrier,
  selected,
  at,
  k = 1,
}: {
  player: Player
  isCarrier: boolean
  selected: boolean
  at?: Point
  k?: number
}) {
  const { x, y } = at ?? player.pos
  const color = playerColor(player.label)
  return (
    <g data-player-id={player.id}>
      {at && (
        // ghost of the starting spot so the formation stays readable mid-play
        <circle cx={player.pos.x} cy={player.pos.y} r={3.8} fill={color} opacity={0.25} />
      )}
      {/* invisible finger-sized hit area; the visible marker is only ~4 units */}
      <circle cx={x} cy={y} r={7} fill="transparent" />
      {selected && <circle cx={x} cy={y} r={5.4} fill="none" stroke="#ff8800" strokeWidth={0.8} />}
      {isCarrier ? (
        <polygon points={starPoints(x, y, 5.4 * k, 2.4 * k)} fill={color} stroke="#111" strokeWidth={0.2} />
      ) : player.label === 'CT' ? (
        <rect x={x - 3.6 * k} y={y - 3.6 * k} width={7.2 * k} height={7.2 * k} fill={color} stroke="#111" strokeWidth={0.3} />
      ) : (
        <circle cx={x} cy={y} r={3.8 * k} fill={color} stroke="#111" strokeWidth={0.3} />
      )}
      <text
        x={x}
        y={y}
        fontSize={(player.label.length > 1 ? 3 : 3.8) * k}
        fontWeight="bold"
        textAnchor="middle"
        dominantBaseline="central"
        fill="#fff"
        stroke="none"
        style={{ pointerEvents: 'none' }}
      >
        {player.label}
      </text>
    </g>
  )
}

export function FieldSvg({
  play,
  selectedPlayerId,
  interactive,
  frame,
  fit = false,
  bold = false,
}: {
  play: Play
  selectedPlayerId?: string | null
  interactive?: ReactNode
  /** Animation frame: players (and the ball) render at these positions instead of their spots. */
  frame?: Frame | null
  /** Crop the view to the play's content — small formats read bolder. */
  fit?: boolean
  /** Heavier ink for tiny print formats: thicker routes, larger marks. */
  bold?: boolean
  children?: never
}) {
  const box = fit ? playBounds(play) : { x: 0, y: 0, w: FIELD.W, h: FIELD.H }
  const k = bold ? 1.5 : 1
  return (
    <svg
      className="field"
      viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        {Object.entries(PLAYER_COLORS).map(([label, color]) => (
          <marker
            key={label}
            id={`arrow-${label}`}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth={4.5 * (bold ? 1.4 : 1)}
            markerHeight={4.5 * (bold ? 1.4 : 1)}
            orient="auto-start-reverse"
          >
            <path d="M 0 0 L 10 5 L 0 10 z" fill={color} />
          </marker>
        ))}
      </defs>
      <FieldBackground />
      <Defense play={play} />
      {play.players.map((player) => <MotionPath key={player.id} player={player} k={k} />)}
      {play.players.map((player) => (
        <RoutePath key={player.id} player={player} highlighted={player.id === selectedPlayerId} k={k} />
      ))}
      {!frame && <BallPath play={play} k={k} />}
      {play.players.map((player) => (
        <PlayerDot
          key={player.id}
          player={player}
          isCarrier={player.id === play.carrierId}
          selected={player.id === selectedPlayerId}
          at={frame?.positions[player.id]}
          k={k}
        />
      ))}
      {!frame &&
        play.progression.map((id, i) => {
          const reader = play.players.find((p) => p.id === id)
          if (!reader) return null
          const at =
            reader.route && reader.route.segments.length > 0
              ? reader.route.segments[reader.route.segments.length - 1].to
              : snapPos(reader)
          const bx = Math.min(FIELD.W - 3 * k, at.x + 4.5)
          const by = Math.max(3 * k, at.y - 4.5)
          return (
            <g key={id} data-read={i + 1}>
              <circle cx={bx} cy={by} r={2.8 * k} fill="#fff" stroke="#111" strokeWidth={0.45 * k} />
              <text
                x={bx}
                y={by}
                fontSize={3.4 * k}
                fontWeight="bold"
                textAnchor="middle"
                dominantBaseline="central"
                fill="#111"
              >
                {i + 1}
              </text>
            </g>
          )
        })}
      {frame?.ball && (
        <text
          data-ball-live
          x={frame.ball.x}
          y={frame.ball.y - 4}
          fontSize={7}
          textAnchor="middle"
          dominantBaseline="central"
          style={{ pointerEvents: 'none' }}
        >
          🏈
        </text>
      )}
      {!frame && interactive}
    </svg>
  )
}
