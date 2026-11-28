import { useState } from 'react'
import DirectionInput from './DirectionInput.jsx'
import Readings from './Readings.jsx'
import { addReading } from '../lib/conditions.js'
import { KNOTS_PER_MS } from '../lib/geo.js'
import { formatAngle, formatSpeed, formatTime } from '../lib/format.js'

export default function CurrentControl({ readings, update, time }) {
  const [direction, setDirection] = useState(null)
  const [knots, setKnots] = useState('')
  const speed = Number(knots.replace(',', '.')) / KNOTS_PER_MS
  const valid = direction !== null && knots.trim() !== '' && speed >= 0 && Number(knots.replace(',', '.')) <= 15

  return (
    <section>
      <h2>Courant</h2>
      <p className="muted">
        Direction vers laquelle porte le courant et vitesse en nœuds (15 nd maximum). Sans relevé,
        aucune correction n'est appliquée.
      </p>
      <DirectionInput label="Direction du courant" value={direction} onChange={setDirection} />
      <label className="field">
        <span>Vitesse du courant (nd)</span>
        <input inputMode="decimal" value={knots} onChange={(event) => setKnots(event.target.value)} />
      </label>
      <div className="row field">
        <button
          disabled={!valid}
          onClick={() => update({ current: [{ t: Math.round(time), direction, speed }] })}
        >
          Courant constant
        </button>
        <button
          disabled={!valid}
          onClick={() =>
            update((saved) => ({
              current: addReading(saved.current, { t: Math.round(time), direction, speed }),
            }))
          }
        >
          Relevé à {formatTime(time)}
        </button>
      </div>
      <Readings
        readings={readings}
        describe={(reading) => `${formatAngle(reading.direction)}, ${formatSpeed(reading.speed)}`}
        onRemove={(t) => update((saved) => ({ current: saved.current.filter((r) => r.t !== t) }))}
      />
    </section>
  )
}
