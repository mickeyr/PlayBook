import type { Play, Point, Route } from '../types'
import { FIELD } from './field'

export function routePoints(origin: Point, route: Route): Point[] {
  return [origin, ...route.segments.map((s) => s.to)]
}

const fmt = (n: number) => {
  const r = Math.round(n * 100) / 100
  return Object.is(r, -0) ? '0' : String(r)
}
const pt = (p: Point) => `${fmt(p.x)} ${fmt(p.y)}`

function catmullRomCubic(p0: Point, p1: Point, p2: Point, p3: Point): string {
  const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }
  const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 }
  return `C ${pt(c1)}, ${pt(c2)}, ${pt(p2)}`
}

export function routeToPath(origin: Point, route: Route): string {
  const pts = routePoints(origin, route)
  const parts = [`M ${pt(origin)}`]
  for (let i = 1; i < pts.length; i++) {
    if (route.segments[i - 1].curved) {
      const p0 = pts[i - 2] ?? pts[i - 1]
      const p3 = pts[i + 1] ?? pts[i]
      parts.push(catmullRomCubic(p0, pts[i - 1], pts[i], p3))
    } else {
      parts.push(`L ${pt(pts[i])}`)
    }
  }
  return parts.join(' ')
}

/** Tight viewBox around everything a play draws, for small-format rendering. */
export function playBounds(play: Play, pad = 7): { x: number; y: number; w: number; h: number } {
  const points: Point[] = []
  for (const p of play.players) {
    points.push(p.pos)
    for (const seg of p.route?.segments ?? []) points.push(seg.to)
  }
  for (const seg of play.ball?.segments ?? []) points.push(seg.to)
  const minX = Math.max(0, Math.min(...points.map((p) => p.x)) - pad)
  const maxX = Math.min(FIELD.W, Math.max(...points.map((p) => p.x)) + pad)
  const minY = Math.max(0, Math.min(...points.map((p) => p.y)) - pad)
  const maxY = Math.min(FIELD.H, Math.max(...points.map((p) => p.y)) + pad)
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}
