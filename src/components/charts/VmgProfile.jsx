import { useState } from 'react'
import { KNOTS_PER_MS } from '../../lib/geo.js'
import { formatDuration } from '../../lib/format.js'

const W = 600
const H = 200
const PAD = { left: 8, right: 8, top: 14, bottom: 26 }

// VMG moyenne par tranche de 5° d'angle au vent, avec l'angle moyen réellement tenu.
export default function VmgProfile({ profile }) {
  const [pick, setPick] = useState(null)
  const { bins, best, actual, kind } = profile
  if (!bins.length) return <p className="muted">Aucune navigation à cette allure.</p>
  const [lo, hi] = kind === 'upwind' ? [20, 75] : [105, 180]
  const knots = (ms) => ms * KNOTS_PER_MS
  const values = bins.map((bin) => knots(bin.vmg))
  const max = Math.max(0.5, ...values)
  const min = Math.min(0, ...values)
  const x = (angle) => PAD.left + ((angle - lo) / (hi - lo)) * (W - PAD.left - PAD.right)
  const y = (value) => PAD.top + ((max - value) / (max - min)) * (H - PAD.top - PAD.bottom)
  const barWidth = ((W - PAD.left - PAD.right) / (hi - lo)) * 5 - 3
  const peak = Math.max(...bins.map((bin) => bin.seconds))
  const shown = bins.filter((bin) => bin.angle >= lo && bin.angle <= hi)
  const selected = shown.find((bin) => bin.angle === pick)

  return (
    <figure className="vmgp">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="VMG par angle au vent">
        <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} />
        {shown.map((bin) => {
          const isBest = best && bin.angle === best.angle
          const reliable = bin.seconds >= 15
          return (
            <g key={bin.angle} onClick={() => setPick(bin.angle)} className="polar-hit">
              <rect
                className={`vmg-bar${isBest ? ' best' : ''}${reliable ? '' : ' weak'}${pick === bin.angle ? ' on' : ''}`}
                x={x(bin.angle - 2.5) + 1.5}
                y={Math.min(y(0), y(knots(bin.vmg)))}
                width={barWidth}
                height={Math.max(1, Math.abs(y(0) - y(knots(bin.vmg))))}
                rx="3"
                opacity={reliable ? 0.4 + 0.6 * (bin.seconds / peak) : 0.3}
              />
              <rect x={x(bin.angle - 2.5)} y={PAD.top} width={barWidth + 3} height={H - PAD.top - PAD.bottom} fill="transparent" />
            </g>
          )
        })}
        {actual && actual.angle >= lo && actual.angle <= hi && (
          <g>
            <line className="vmg-actual" x1={x(actual.angle)} x2={x(actual.angle)} y1={PAD.top - 6} y2={H - PAD.bottom} />
            <text className="polar-label" x={x(actual.angle)} y={PAD.top - 8} textAnchor="middle">
              moyenne {Math.round(actual.angle)}°
            </text>
          </g>
        )}
        {[0, 1, 2, 3, 4].map((i) => {
          const angle = lo + ((hi - lo) / 4) * i
          return (
            <text key={i} className="polar-label" x={x(angle)} y={H - 8} textAnchor="middle">
              {Math.round(angle)}°
            </text>
          )
        })}
      </svg>
      <output className="polar-readout">
        {selected ? (
          <>
            <strong>
              {selected.angle - 2.5}° à {selected.angle + 2.5}°
            </strong>
            <span>
              VMG moyenne {knots(selected.vmg).toFixed(1).replace('.', ',')} nd · vitesse{' '}
              {knots(selected.speed).toFixed(1).replace('.', ',')} nd
            </span>
            <span className="muted">
              {formatDuration(selected.seconds)} de données{selected.seconds < 15 ? ' : insuffisant pour conclure' : ''}
            </span>
          </>
        ) : (
          <span className="muted">Touchez une barre. Opacité : temps passé dans la tranche.</span>
        )}
      </output>
    </figure>
  )
}
