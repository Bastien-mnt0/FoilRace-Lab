import { useState } from 'react'

const W = 600
const H = 180

// Évolution d'un indicateur d'une régate à l'autre (ordre chronologique).
export default function TrendChart({ items, format, scale = 1 }) {
  const [pick, setPick] = useState(null)
  const values = items.map((item) => (Number.isFinite(item.value) ? item.value * scale : null))
  const known = values.filter((v) => v !== null)
  if (known.length < 2) return <p className="muted">Pas assez de valeurs pour tracer une évolution.</p>
  const min = Math.min(...known)
  const max = Math.max(...known)
  const span = max - min || 1
  const x = (i) => 30 + (items.length === 1 ? 0 : (i / (items.length - 1)) * (W - 60))
  const y = (v) => 24 + (1 - (v - min) / span) * (H - 64)
  let d = ''
  let pen = false
  values.forEach((v, i) => {
    if (v === null) {
      pen = false
      return
    }
    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`
    pen = true
  })
  const selected = pick === null ? null : items[pick]

  return (
    <figure className="trend">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Évolution de l'indicateur">
        <line className="grid" x1="20" x2={W - 20} y1={H - 30} y2={H - 30} />
        <path className="ts-line tone-1" d={d} />
        {values.map((v, i) =>
          v === null ? null : (
            <g key={items[i].id} className="polar-hit" onClick={() => setPick(i)}>
              <circle className={`trend-dot${items[i].current ? ' current' : ''}${pick === i ? ' on' : ''}`} cx={x(i)} cy={y(v)} r="6" />
              <circle cx={x(i)} cy={y(v)} r="20" fill="transparent" />
            </g>
          ),
        )}
        {items.map((item, i) => (
          <text key={item.id} className="polar-label" x={x(i)} y={H - 10} textAnchor="middle">
            {item.label}
          </text>
        ))}
      </svg>
      <output className="polar-readout">
        {selected ? (
          <>
            <strong>{selected.name}</strong>
            <span>{Number.isFinite(selected.value) ? format(selected.value) : 'Donnée absente'}</span>
          </>
        ) : (
          <span className="muted">Touchez un point pour lire la valeur.</span>
        )}
      </output>
    </figure>
  )
}
