import type { Animation } from '../useAnimation'

const SPEEDS = [0.5, 1, 2]

/** Play/pause/replay + speed for a play animation. Shared by the editor and the shared view. */
export function PlaybackControls({ anim, disabled = false }: { anim: Animation; disabled?: boolean }) {
  const label = anim.playing ? '⏸ Pause' : anim.finished ? '↻ Replay' : '▶ Play'
  return (
    <span className="playback">
      <button
        className={anim.frame ? 'active' : undefined}
        onClick={() => (anim.playing ? anim.pause() : anim.play())}
        disabled={disabled}
        aria-label={anim.playing ? 'Pause' : anim.finished ? 'Replay' : 'Play'}
      >
        {label}
      </button>
      <button
        onClick={() => anim.setSpeed(SPEEDS[(SPEEDS.indexOf(anim.speed) + 1) % SPEEDS.length])}
        disabled={disabled}
        aria-label="Playback speed"
      >
        {anim.speed}x
      </button>
    </span>
  )
}
