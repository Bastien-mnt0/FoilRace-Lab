import { normalizeDegrees } from '../lib/geo.js'

const PRESETS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']

export default function WindControl({ wind, onChange }) {
  const set = (value) => onChange(normalizeDegrees(Math.round(value)))

  return (
    <section>
      <h2>Direction du vent</h2>
      <p className="muted">Direction d'où vient le vent, en degrés vrais (0° = nord).</p>
      <div className="row">
        <input
          type="number"
          aria-label="Direction du vent en degrés"
          placeholder="—"
          value={wind ?? ''}
          onChange={(event) =>
            event.target.value === '' ? onChange(null) : set(Number(event.target.value))
          }
        />
        <input
          type="range"
          aria-label="Régler la direction du vent"
          min="0"
          max="359"
          value={wind ?? 0}
          onChange={(event) => set(Number(event.target.value))}
        />
      </div>
      <div className="presets">
        {PRESETS.map((label, i) => (
          <button key={label} aria-pressed={wind === i * 45} onClick={() => set(i * 45)}>
            {label}
          </button>
        ))}
      </div>
    </section>
  )
}
