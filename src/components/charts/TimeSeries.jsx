import { useMemo, useRef, useState } from 'react'
import { formatDuration, formatTime } from '../../lib/format.js'

const W = 1000
const H = 190

const nearest = (data, t) => {
  let low = 0
  let high = data.length - 1
  while (low < high) {
    const middle = (low + high) >> 1
    if (data[middle].t < t) low = middle + 1
    else high = middle
  }
  const previous = data[low - 1]
  return previous && Math.abs(previous.t - t) < Math.abs(data[low].t - t) ? previous : data[low]
}

// Courbes temporelles interactives (toucher ou survol : valeurs lues à l'instant choisi).
// `lines` : [{ key, label, tone }] ; `scale` convertit les valeurs (m/s → nœuds, par exemple).
export default function TimeSeries({ data, lines, scale = 1, unit, from, to, onShow, digits = 1 }) {
  const [hidden, setHidden] = useState([])
  const [hover, setHover] = useState(null)
  const box = useRef(null)
  const visible = lines.filter((line) => !hidden.includes(line.key))
  const span = Math.max(1, to - from)

  const { paths, low, high } = useMemo(() => {
    let min = 0
    let max = 0
    for (const point of data) {
      for (const line of visible) {
        const value = point[line.key]
        if (Number.isFinite(value)) {
          min = Math.min(min, value * scale)
          max = Math.max(max, value * scale)
        }
      }
    }
    if (max === min) max = min + 1
    const y = (value) => H - 6 - ((value * scale - min) / (max - min)) * (H - 14)
    const built = visible.map((line) => {
      let d = ''
      let pen = false
      let part = null
      for (const point of data) {
        const value = point[line.key]
        if (!Number.isFinite(value)) {
          pen = false
          continue
        }
        const x = ((point.t - from) / span) * W
        d += `${pen && part === point.part ? 'L' : 'M'}${x.toFixed(1)} ${y(value).toFixed(1)}`
        pen = true
        part = point.part
      }
      return { ...line, d }
    })
    return { paths: built, low: min, high: max }
  }, [data, visible.map((l) => l.key).join(), scale, from, span])

  const locate = (event) => {
    const rect = box.current.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    setHover(nearest(data, from + ratio * span))
  }
  const zeroY = H - 6 - ((0 - low) / (high - low)) * (H - 14)
  const cursorX = hover ? ((hover.t - from) / span) * 100 : null

  return (
    <figure className="chart card ts">
      <div className="ts-legend">
        {lines.map((line) => (
          <button
            key={line.key}
            className={`chip tone-${line.tone}`}
            aria-pressed={!hidden.includes(line.key)}
            onClick={() =>
              setHidden((list) =>
                list.includes(line.key) ? list.filter((k) => k !== line.key) : [...list, line.key],
              )
            }
          >
            <i />
            {line.label}
          </button>
        ))}
      </div>
      <output className="ts-readout" aria-live="polite">
        {hover ? (
          <>
            <span className="ts-time">
              {formatDuration((hover.t - from) / 1000)} · {formatTime(hover.t)}
            </span>
            {visible.map((line) => (
              <span key={line.key} className={`ts-value tone-${line.tone}`}>
                <i />
                {Number.isFinite(hover[line.key])
                  ? `${(hover[line.key] * scale).toFixed(digits).replace('.', ',')} ${unit}`
                  : '—'}
              </span>
            ))}
            {onShow && (
              <button className="track-link link" onClick={() => onShow(hover.t)}>
                Voir sur le parcours
              </button>
            )}
          </>
        ) : (
          <span className="muted">Touchez ou survolez le graphique pour lire les valeurs.</span>
        )}
      </output>
      <div
        className="ts-plot"
        ref={box}
        onPointerDown={locate}
        onPointerMove={(event) => (event.buttons === 1 || event.pointerType === 'mouse') && locate(event)}
        onPointerLeave={(event) => event.pointerType === 'mouse' && setHover(null)}
        role="slider"
        tabIndex={0}
        aria-label="Lire les valeurs du graphique : flèches gauche et droite pour se déplacer, Début et Fin pour les extrémités"
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.round(span / 1000)}
        aria-valuenow={hover ? Math.round((hover.t - from) / 1000) : 0}
        aria-valuetext={
          hover
            ? `${formatDuration((hover.t - from) / 1000)}, ${visible
                .map((line) => `${line.label} ${Number.isFinite(hover[line.key]) ? `${(hover[line.key] * scale).toFixed(digits).replace('.', ',')} ${unit}` : 'indisponible'}`)
                .join(', ')}`
            : 'Aucune position sélectionnée'
        }
        onKeyDown={(event) => {
          const step = span / (event.shiftKey ? 20 : 100)
          const current = hover ? hover.t : from
          const target = { ArrowRight: current + step, ArrowLeft: current - step, Home: from, End: from + span }[event.key]
          if (target === undefined) return
          event.preventDefault()
          setHover(nearest(data, Math.min(from + span, Math.max(from, target))))
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <line className="grid" x1="0" x2={W} y1={zeroY} y2={zeroY} />
          <line className="grid" x1="0" x2={W} y1="8" y2="8" />
          {paths.map((line) => (
            <path key={line.key} className={`ts-line tone-${line.tone}`} d={line.d} />
          ))}
        </svg>
        {cursorX !== null && <i className="chart-cursor" style={{ left: `${cursorX}%` }} />}
        <span className="chart-axis top">{high.toFixed(0)} {unit}</span>
        {low < 0 && <span className="chart-axis bottom">{low.toFixed(0)} {unit}</span>}
      </div>
      <div className="chart-foot">
        <span>{formatDuration(0)}</span>
        <span>{formatDuration(span / 1000)}</span>
      </div>
    </figure>
  )
}
