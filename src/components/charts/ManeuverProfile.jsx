import { useState } from 'react'
import { indexAt } from '../../lib/track.js'
import { KNOTS_PER_MS } from '../../lib/geo.js'
import { formatSeconds } from '../../lib/format.js'

const W = 600
const H = 150
const BEFORE = 10000
const AFTER = 25000

// Profil de vitesse autour d'une manœuvre, construit seulement quand on l'ouvre.
function Profile({ series, maneuver }) {
  const from = maneuver.start - BEFORE
  const to = Math.max(maneuver.end, maneuver.start + (maneuver.recovery ?? 0) * 1000) + AFTER
  const points = []
  for (let i = indexAt(series, from); i < series.length && series[i].t <= to; i += 1) {
    if (series[i].t >= from && series[i].part === maneuver.part) points.push(series[i])
  }
  if (points.length < 3) return <p className="muted">Trop peu de points autour de cette manœuvre.</p>
  const max = Math.max(...points.map((p) => p.speed)) * KNOTS_PER_MS
  const x = (t) => ((t - from) / (to - from)) * W
  const y = (speed) => H - 22 - ((speed * KNOTS_PER_MS) / max) * (H - 40)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.speed).toFixed(1)}`).join(' ')
  const target = maneuver.speedBefore * 0.95
  return (
    <figure className="mprofile">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Profil de vitesse de la manœuvre">
        <rect className="mp-zone" x={x(maneuver.start)} y="4" width={Math.max(2, x(maneuver.end) - x(maneuver.start))} height={H - 26} />
        <line className="grid" x1="0" x2={W} y1={y(target)} y2={y(target)} strokeDasharray="4 4" />
        <path className="ts-line tone-1" d={d} />
        <line className="mp-cross" x1={x(maneuver.t)} x2={x(maneuver.t)} y1="4" y2={H - 22} />
        <text className="polar-label" x="4" y={y(target) - 4}>95 % de la vitesse d'avant</text>
        <text className="polar-label" x={x(maneuver.t)} y={H - 6} textAnchor="middle">0</text>
        <text className="polar-label" x={W - 4} y={H - 6} textAnchor="end">+{formatSeconds((to - maneuver.t) / 1000)}</text>
      </svg>
      <figcaption className="muted">Zone grisée : manœuvre. Trait vertical : changement d'amure. Vitesses sur la surface.</figcaption>
    </figure>
  )
}

export default function ManeuverProfile({ series, maneuver, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <details open={defaultOpen || undefined} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Profil de vitesse</summary>
      {open && <Profile series={series} maneuver={maneuver} />}
    </details>
  )
}
