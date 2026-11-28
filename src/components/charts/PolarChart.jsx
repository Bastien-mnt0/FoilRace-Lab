import { useState } from 'react'
import { KNOTS_PER_MS } from '../../lib/geo.js'
import { formatDuration } from '../../lib/format.js'

const SIZE = 400
const C = SIZE / 2
const R = 166
const rad = (deg) => (deg * Math.PI) / 180

const niceStep = (max) => (max <= 12 ? 2 : max <= 30 ? 5 : 10)

// Polaire réelle : angle au vent (0° en haut), bâbord à gauche, tribord à droite.
export default function PolarChart({ bins }) {
  const [pick, setPick] = useState(null)
  const reliable = bins.filter((bin) => bin.reliable)
  if (reliable.length < 3) {
    return (
      <p className="muted">
        Pas assez de données pour une polaire : il faut au moins 10 s de navigation stable dans
        trois tranches d'angle de 10°.
      </p>
    )
  }
  const knots = (ms) => ms * KNOTS_PER_MS
  const max = Math.max(...reliable.map((bin) => knots(bin.max)))
  const step = niceStep(max)
  const top = Math.ceil(max / step) * step
  const radius = (ms) => (knots(ms) / top) * R
  const point = (bin, value) => {
    const sign = bin.tack === 'starboard' ? 1 : -1
    const r = radius(value)
    return [C + sign * r * Math.sin(rad(bin.mid)), C - r * Math.cos(rad(bin.mid))]
  }
  const curve = (tack, key) =>
    reliable
      .filter((bin) => bin.tack === tack)
      .map((bin, i) => `${i ? 'L' : 'M'}${point(bin, bin[key]).map((v) => v.toFixed(1)).join(' ')}`)
      .join(' ')
  const rings = []
  for (let value = step; value <= top; value += step) rings.push(value)
  const selected = pick ? bins.find((bin) => `${bin.tack}${bin.from}` === pick) : null

  return (
    <figure className="polar">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="Polaire de vitesse selon l'angle au vent">
        {rings.map((value) => (
          <g key={value}>
            <circle className="grid" cx={C} cy={C} r={(value / top) * R} fill="none" />
            <text className="polar-label" x={C + 4} y={C - (value / top) * R - 3}>
              {value} nd
            </text>
          </g>
        ))}
        {[0, 30, 60, 90, 120, 150, 180].map((a) => (
          <g key={a}>
            {[1, -1].map((side) => (
              <line
                key={side}
                className="grid"
                x1={C}
                y1={C}
                x2={C + side * R * Math.sin(rad(a))}
                y2={C - R * Math.cos(rad(a))}
              />
            ))}
            <text className="polar-angle" x={C + (R + 14) * Math.sin(rad(a))} y={C - (R + 14) * Math.cos(rad(a)) + 4} textAnchor="middle">
              {a}°
            </text>
          </g>
        ))}
        {['port', 'starboard'].map((tack) => (
          <g key={tack}>
            <path className={`polar-avg ${tack}`} d={curve(tack, 'avg')} />
            <path className={`polar-p90 ${tack}`} d={curve(tack, 'p90')} />
          </g>
        ))}
        {bins.map((bin) => {
          const [x, y] = point(bin, bin.p90)
          const key = `${bin.tack}${bin.from}`
          return (
            <g key={key} onClick={() => setPick(key)} className="polar-hit">
              <circle className={`polar-dot ${bin.tack}${bin.reliable ? '' : ' weak'}${pick === key ? ' on' : ''}`} cx={x} cy={y} r={bin.reliable ? 4 : 3} />
              <circle cx={x} cy={y} r="16" fill="transparent" />
            </g>
          )
        })}
        <text className="polar-side port" x="16" y="22">Bâbord</text>
        <text className="polar-side starboard" x={SIZE - 16} y="22" textAnchor="end">Tribord</text>
      </svg>
      <output className="polar-readout">
        {selected ? (
          <>
            <strong>
              {selected.from}° à {selected.to}° · {selected.tack === 'port' ? 'bâbord' : 'tribord'}
            </strong>
            <span>
              90e centile {(knots(selected.p90)).toFixed(1).replace('.', ',')} nd · moyenne {knots(selected.avg).toFixed(1).replace('.', ',')} nd · max {knots(selected.max).toFixed(1).replace('.', ',')} nd
            </span>
            <span className="muted">
              {formatDuration(selected.seconds)} de données
              {selected.reliable ? '' : ' : insuffisant, point non relié'}
            </span>
          </>
        ) : (
          <span className="muted">Touchez un point pour lire la vitesse de cette tranche d'angle.</span>
        )}
      </output>
      <figcaption className="muted">
        Trait plein : 90e centile (vitesse que vous atteignez régulièrement). Pointillés : moyenne.
        Points creux : moins de 10 s de données, non reliés.
      </figcaption>
    </figure>
  )
}
