import { useState } from 'react'
import type { Play } from '../types'
import { activePlays, useStore } from '../store'
import { FieldSvg } from './Field'
import { useAnimation } from '../useAnimation'
import { PlaybackControls } from './PlaybackControls'

type Layout = 1 | 4 | 6 | 'wb' | 'wb4'

/** Splits `arr` into consecutive groups of at most `n` items each. */
const chunk = <T,>(arr: T[], n: number): T[][] =>
  arr.reduce<T[][]>((acc, x, i) => (i % n ? acc[acc.length - 1].push(x) : acc.push([x]), acc), [])

function PlayCard({ play, layout, num }: { play: Play; layout: Layout; num: number }) {
  const anim = useAnimation(play)
  return (
    <div className="print-play-card">
      <h3>
        {play.name}
        {play.kind && <span className={`kind-pill kind-pill-${play.kind}`}>{play.kind === 'run' ? 'RUN' : 'PASS'}</span>}
        <span className="card-num">{num}</span>
        <span className="no-print card-playback">
          <PlaybackControls anim={anim} />
        </span>
      </h3>
      <FieldSvg play={play} frame={anim.frame} />
      {layout === 1 && play.notes && <p className="print-notes">{play.notes}</p>}
    </div>
  )
}

export function PrintView({ onClose, plays: playsProp }: { onClose: () => void; plays?: Play[] }) {
  const storePlays = useStore(activePlays)
  const plays = playsProp ?? storePlays
  const [layout, setLayout] = useState<Layout>(1)
  // Phones get the play checklist collapsed so the first play is visible without scrolling.
  const [pickerOpen, setPickerOpen] = useState(
    () => !window.matchMedia?.('(max-width: 900px)').matches,
  )
  const [selected, setSelected] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(plays.map((p) => [p.id, true])),
  )

  const included = plays.filter((p) => selected[p.id] ?? true)
  const wristband = layout === 'wb' || layout === 'wb4'
  const perCard = layout === 'wb4' ? 4 : 8
  const pages = wristband ? [] : chunk(included, layout as number)
  // one wristband card = 8 plays (4x2) or 4 plays (2x2); three cards fit a letter sheet
  const cardPages = wristband ? chunk(chunk(included, perCard), 3) : []

  return (
    <div className="print-view">
      <div className="no-print print-setup-bar">
        <details className="print-play-picker" open={pickerOpen} onToggle={(e) => setPickerOpen(e.currentTarget.open)}>
          <summary>
            Plays ({included.length}/{plays.length})
          </summary>
          <ul className="print-play-checklist">
          {plays.map((p) => (
            <li key={p.id}>
              <label>
                <input
                  type="checkbox"
                  checked={selected[p.id] ?? true}
                  onChange={(e) => setSelected((s) => ({ ...s, [p.id]: e.target.checked }))}
                />
                {p.name}
              </label>
            </li>
          ))}
          </ul>
        </details>
        <fieldset className="print-layout-choice">
          <legend>Layout</legend>
          {(
            [
              [1, '1 per page'],
              [4, '4 per page'],
              [6, '6 per page'],
              ['wb', 'Wristband cards'],
              ['wb4', 'Wristband large'],
            ] as const
          ).map(([n, label]) => (
            <label key={n}>
              <input
                type="radio"
                name="print-layout"
                checked={layout === n}
                onChange={() => setLayout(n)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <button onClick={() => window.print()}>Print</button>
        <button onClick={onClose}>Back</button>
      </div>

      {}
      <style>{`@page { size: letter ${layout === 1 || layout === 4 ? 'landscape' : 'portrait'}; margin: 0.5in; }`}</style>

      {pages.map((pagePlays, i) => (
        <section key={i} className={`print-page layout-${layout}`}>
          {pagePlays.map((play, j) => (
            <PlayCard
              key={play.id}
              play={play}
              layout={layout}
              num={typeof layout === 'number' ? i * layout + j + 1 : j + 1}
            />
          ))}
        </section>
      ))}

      {cardPages.map((cards, pageIdx) => (
        <section key={pageIdx} className="print-page layout-wb">
          {cards.map((card, cardIdx) => (
            <div key={cardIdx} className={layout === 'wb4' ? 'wb-card wb-4' : 'wb-card'}>
              {card.map((play, cellIdx) => (
                <div key={play.id} className="wb-cell">
                  <FieldSvg play={play} fit bold={layout === 'wb4'} />
                  <div className={play.kind ? `wb-num wb-num-${play.kind}` : 'wb-num'}>
                    {play.kind && <span className="wb-kind-label">{play.kind === 'run' ? 'RUN' : 'PASS'}</span>}
                    {(pageIdx * 3 + cardIdx) * perCard + cellIdx + 1}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
