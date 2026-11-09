import type { Play, Player, Point } from '../types'
import { routePoints, routeToPath, snapPos } from './geometry'

/** Field units per second at 1x. The field is 100 units wide, so ~8s to cross it. */
export const RUN_SPEED = 12
/** Pass flight speed, once the passer and catcher have both finished their routes. */
const BALL_SPEED = 40
/** Pre-snap motion is a jog, not a sprint. */
const MOTION_SPEED = RUN_SPEED * 0.6
/** Minimum flight time for a pass, so a throw to a player already waiting still arcs visibly. */
const MIN_FLIGHT = 0.5

export interface MeasuredPath {
  length: number
  at(len: number): Point
}

/** Measures an SVG path `d` string. Browser: the path API; tests: the polyline fallback. */
export type PathSampler = (d: string, points: Point[]) => MeasuredPath

/** Straight-line measurement through the route's control points. Exact for straight segments. */
export const polylineSampler: PathSampler = (_d, points) => {
  const cum = [0]
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y))
  }
  const length = cum[cum.length - 1]
  return {
    length,
    at(len) {
      if (len <= 0 || points.length === 1) return points[0]
      if (len >= length) return points[points.length - 1]
      let i = 1
      while (cum[i] < len) i++
      const f = (len - cum[i - 1]) / (cum[i] - cum[i - 1])
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * f,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * f,
      }
    },
  }
}

let scratchSvg: SVGSVGElement | null = null
const measured = new Map<string, MeasuredPath>()

/** Real path geometry via getTotalLength/getPointAtLength, cached per `d`. Curves included. */
export const domSampler: PathSampler = (d, points) => {
  const hit = measured.get(d)
  if (hit) return hit
  if (typeof document === 'undefined') return polylineSampler(d, points)
  if (!scratchSvg) {
    scratchSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    scratchSvg.setAttribute('aria-hidden', 'true')
    scratchSvg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'
    document.body.appendChild(scratchSvg)
  }
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  el.setAttribute('d', d)
  scratchSvg.appendChild(el)
  // jsdom has no geometry; fall back so the same code runs under vitest.
  if (typeof el.getTotalLength !== 'function') return polylineSampler(d, points)
  const length = el.getTotalLength()
  const result: MeasuredPath = {
    length,
    at: (len) => {
      const p = el.getPointAtLength(Math.max(0, Math.min(length, len)))
      return { x: p.x, y: p.y }
    },
  }
  measured.set(d, result)
  return result
}

export interface Frame {
  positions: Record<string, Point>
  ball: Point | null
}

export interface Timeline {
  duration: number
  frameAt(t: number): Frame
}

/**
 * Motion players jog to their snap spots first; the ball is snapped once the
 * last of them arrives. Then everyone runs their route at RUN_SPEED and holds at the end. The ball
 * rides with the passer and is thrown once both the passer and the catcher have
 * finished their routes, so it never beats the receiver there. A handoff (solid
 * ball path) simply rides with the carrier.
 */
export function buildTimeline(play: Play, sampler: PathSampler = domSampler): Timeline {
  const runs = new Map<string, MeasuredPath>()
  const motions = new Map<string, MeasuredPath>()
  for (const p of play.players) {
    if (p.motion) motions.set(p.id, polylineSampler('', [p.pos, p.motion]))
    if (p.route && p.route.segments.length > 0) {
      const from = snapPos(p)
      runs.set(p.id, sampler(routeToPath(from, p.route), routePoints(from, p.route)))
    }
  }
  const snap = Math.max(0, ...[...motions.values()].map((m) => m.length / MOTION_SPEED))
  const posAt = (id: string, t: number): Point => {
    const player = play.players.find((p) => p.id === id)!
    if (t < snap) return motions.get(id)?.at(t * MOTION_SPEED) ?? player.pos
    const run = runs.get(id)
    return run ? run.at((t - snap) * RUN_SPEED) : snapPos(player)
  }
  const arrival = (id: string) => snap + (runs.get(id)?.length ?? 0) / RUN_SPEED

  let duration = Math.max(snap, ...play.players.map((p) => arrival(p.id)))
  const carrier = play.players.find((p) => p.id === play.carrierId) ?? null
  const passer = play.players.find((p) => p.id === play.passerId) ?? play.players.find((p) => p.label === 'QB') ?? null

  let ballAt: (t: number) => Point | null = () => null
  if (play.ball?.style === 'solid' && play.ball.segments.length > 0) {
    // Handoff: the ball rides the passer until the first exchange point, then the carrier.
    const holder = carrier ?? passer
    ballAt = holder ? (t) => posAt(holder.id, t) : () => null
  } else {
    const explicit = play.ball && play.ball.segments.length > 0 ? play.ball : null
    const target: Point | null = explicit
      ? explicit.segments[explicit.segments.length - 1].to
      : carrier
        ? posAt(carrier.id, Infinity)
        : null
    if (target && passer) {
      const origin = posAt(passer.id, Infinity)
      const flight = explicit
        ? sampler(routeToPath(origin, explicit), routePoints(origin, explicit))
        : polylineSampler('', [origin, target])
      // An unstarred ball path is caught by whoever finishes nearest where it lands.
      const miss = (p: Player) => {
        const end = posAt(p.id, Infinity)
        return Math.hypot(end.x - target.x, end.y - target.y)
      }
      const catcher =
        carrier ?? play.players.filter((p) => p.id !== passer.id).sort((a, b) => miss(a) - miss(b))[0] ?? null
      const t0 = Math.max(arrival(passer.id), catcher ? arrival(catcher.id) : 0)
      const t1 = t0 + Math.max(MIN_FLIGHT, flight.length / BALL_SPEED)
      duration = Math.max(duration, t1)
      ballAt = (t) => {
        if (t <= t0) return posAt(passer.id, t)
        if (t >= t1) return flight.at(flight.length)
        return flight.at((flight.length * (t - t0)) / (t1 - t0))
      }
    } else if (passer) {
      ballAt = (t) => posAt(passer.id, t)
    }
  }

  return {
    duration,
    frameAt(t) {
      const positions: Record<string, Point> = {}
      for (const p of play.players) positions[p.id] = posAt(p.id, t)
      return { positions, ball: ballAt(t) }
    },
  }
}

