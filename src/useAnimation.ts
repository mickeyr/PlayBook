import { useEffect, useMemo, useRef, useState } from 'react'
import { buildTimeline, type Frame, type Timeline } from './lib/animate'
import type { Play } from './types'

export interface Animation {
  frame: Frame | null
  playing: boolean
  finished: boolean
  speed: number
  play(): void
  pause(): void
  stop(): void
  setSpeed(s: number): void
}

interface Clock {
  timeline: Timeline | null
  t: number | null
  playing: boolean
}

const IDLE: Clock = { timeline: null, t: null, playing: false }

/** Drives a play's timeline with requestAnimationFrame. `frame` is null while idle. */
export function useAnimation(play: Play | null): Animation {
  const timeline = useMemo(() => (play ? buildTimeline(play) : null), [play])
  const [stored, setClock] = useState<Clock>(IDLE)
  const [speed, setSpeed] = useState(1)
  const last = useRef<number | null>(null)

  // Clock state is tagged with the timeline it was built for; a different or
  // edited play makes the stored clock stale, which reads as idle.
  const clock = stored.timeline === timeline ? stored : IDLE
  const { t, playing } = clock

  useEffect(() => {
    if (!playing || !timeline) return
    let id = 0
    const tick = (now: number) => {
      const dt = last.current === null ? 0 : (now - last.current) / 1000
      last.current = now
      setClock((cur) => {
        if (cur.timeline !== timeline || !cur.playing) return cur
        const next = (cur.t ?? 0) + dt * speed
        return next >= timeline.duration
          ? { timeline, t: timeline.duration, playing: false }
          : { timeline, t: next, playing: true }
      })
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(id)
      last.current = null
    }
  }, [playing, timeline, speed])

  const finished = t !== null && timeline !== null && t >= timeline.duration
  return {
    frame: t !== null && timeline ? timeline.frameAt(t) : null,
    playing,
    finished,
    speed,
    play() {
      if (!timeline) return
      setClock({ timeline, t: finished ? 0 : (t ?? 0), playing: true })
    },
    pause: () => setClock((cur) => ({ ...cur, playing: false })),
    stop: () => setClock(IDLE),
    setSpeed,
  }
}
