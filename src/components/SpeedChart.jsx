import { useId, useMemo } from 'react'
import { formatDuration, formatSpeed } from '../lib/format.js'

const WIDTH = 1000
const HEIGHT = 120
const COLUMNS = 500

const commands = (points) =>
  points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')

export default function SpeedChart({ samples, time, onSeek }) {
  const gradient = useId().replace(/:/g, '')
  const start = samples[0].t
  const span = samples[samples.length - 1].t - start

  const { line, area, peak, points } = useMemo(() => {
    const columns = new Map()
    let highest = 0
    for (const sample of samples) {
      const column = Math.round(((sample.t - start) / span) * COLUMNS)
      const key = `${sample.part}:${column}`
      const known = columns.get(key)
      if (!known || sample.speed > known.speed) {
        columns.set(key, { column, speed: sample.speed, part: sample.part })
      }
      highest = Math.max(highest, sample.speed)
    }

    const segments = []
    const flat = []
    for (const { column, speed, part } of columns.values()) {
      const point = [
        (column / COLUMNS) * WIDTH,
        HEIGHT - (speed / (highest || 1)) * (HEIGHT - 4),
      ]
      if (segments.at(-1)?.part !== part) segments.push({ part, points: [] })
      segments.at(-1).points.push(point)
      flat.push(point)
    }

    return {
      line: segments.map((segment) => commands(segment.points)).join(' '),
      area: segments
        .filter((segment) => segment.points.length > 1)
        .map(({ points: list }) => {
          const first = list[0]
          const last = list.at(-1)
          return `${commands(list)} L${last[0].toFixed(1)} ${HEIGHT} L${first[0].toFixed(1)} ${HEIGHT} Z`
        })
        .join(' '),
      peak: highest,
      points: flat,
    }
  }, [samples, start, span])

  const seekFromEvent = (event) => {
    const box = event.currentTarget.getBoundingClientRect()
    onSeek(start + ((event.clientX - box.left) / box.width) * span)
  }

  const ratio = Math.min(1, Math.max(0, (time - start) / span))
  const cursor = ratio * WIDTH

  // Point de la courbe le plus proche du curseur, pour poser le repère dessus
  let nearest = points[0]
  for (const point of points) {
    if (Math.abs(point[0] - cursor) < Math.abs(nearest[0] - cursor)) nearest = point
    if (point[0] > cursor) break
  }
  const rest = `${(ratio * 100).toFixed(2)}%`

  return (
    <figure className="chart card">
      <figcaption>
        <span>
          <strong>Vitesse</strong>
          <em>lissée 3 s</em>
        </span>
        <span>Max {formatSpeed(peak)}</span>
      </figcaption>
      <div
        className="chart-plot"
        onPointerDown={seekFromEvent}
        onPointerMove={(event) => event.buttons === 1 && seekFromEvent(event)}
      >
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <clipPath id={`${gradient}-played`}>
              <rect x="0" y="0" width={cursor} height={HEIGHT} />
            </clipPath>
          </defs>
          <line className="grid" x1="0" x2={WIDTH} y1="4" y2="4" />
          <line className="grid" x1="0" x2={WIDTH} y1={HEIGHT / 2 + 2} y2={HEIGHT / 2 + 2} />
          <path className="area dim" d={area} />
          <path className="line dim" d={line} />
          <g clipPath={`url(#${gradient}-played)`}>
            <path className="area on" d={area} />
            <path className="line on" d={line} />
          </g>
        </svg>
        <i className="chart-cursor" style={{ left: rest }} />
        <i className="chart-dot" style={{ left: rest, top: `${(nearest[1] / HEIGHT) * 100}%` }} />
        <span className="chart-axis top">{formatSpeed(peak)}</span>
        <span className="chart-axis bottom">0</span>
      </div>
      <div className="chart-foot">
        <span>{formatDuration(0)}</span>
        <span>{formatDuration(span / 1000)}</span>
      </div>
    </figure>
  )
}
