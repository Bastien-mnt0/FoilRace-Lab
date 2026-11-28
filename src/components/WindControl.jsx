import { useState } from 'react'
import DirectionInput from './DirectionInput.jsx'
import Readings from './Readings.jsx'
import { addReading } from '../lib/conditions.js'
import { formatAngle, formatTime } from '../lib/format.js'

const PRESETS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']

export default function WindControl({ race, update, time, windNow }) {
  const [draft, setDraft] = useState(null)
  const { wind, windShifts } = race

  return (
    <section>
      <h2>Direction du vent</h2>
      <p className="muted">Direction d'où vient le vent, en degrés vrais (0° = nord).</p>
      {windShifts.length === 0 ? (
        <>
          <DirectionInput label="Direction du vent" value={wind} onChange={(value) => update({ wind: value })} />
          <div className="presets">
            {PRESETS.map((label, i) => (
              <button key={label} aria-pressed={wind === i * 45} onClick={() => update({ wind: i * 45 })}>
                {label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="muted">
          Vent variable actif : {formatAngle(windNow)} à l'instant du curseur. Supprimez tous les
          relevés pour revenir à un vent constant.
        </p>
      )}

      <div className="field">
        <span>Variation du vent : relevé à {formatTime(time)}</span>
        <DirectionInput label="Direction du relevé de vent" value={draft} onChange={setDraft} />
        <button
          disabled={draft === null}
          onClick={() =>
            update((saved) => ({
              windShifts: addReading(saved.windShifts, { t: Math.round(time), direction: draft }),
            }))
          }
        >
          Ajouter le relevé de vent
        </button>
      </div>
      <Readings
        readings={windShifts}
        describe={(reading) => formatAngle(reading.direction)}
        onRemove={(t) =>
          update((saved) => ({ windShifts: saved.windShifts.filter((r) => r.t !== t) }))
        }
      />
      {windShifts.length > 0 && (
        <p className="muted">
          Interpolation entre deux relevés. Avant le premier et après le dernier, la valeur la plus
          proche est conservée.
        </p>
      )}
    </section>
  )
}
