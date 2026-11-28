import { normalizeDegrees } from '../lib/geo.js'

export default function DirectionInput({ label, value, onChange }) {
  const set = (next) => onChange(normalizeDegrees(Math.round(next)))

  return (
    <div className="row">
      <input
        type="number"
        aria-label={`${label} en degrés`}
        placeholder="—"
        value={value ?? ''}
        onChange={(event) =>
          event.target.value === '' ? onChange(null) : set(Number(event.target.value))
        }
      />
      <input
        type="range"
        aria-label={`Régler : ${label}`}
        min="0"
        max="359"
        value={value ?? 0}
        onChange={(event) => set(Number(event.target.value))}
      />
    </div>
  )
}
