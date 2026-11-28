import { FIELDS, setCorrection, SOURCES, weatherAt, weatherRows } from '../lib/weather.js'
import { KNOTS_PER_MS } from '../lib/geo.js'
import { formatTime } from '../lib/format.js'

const KNOT_FIELDS = ['speed', 'gusts']
const factor = (key) => (KNOT_FIELDS.includes(key) ? KNOTS_PER_MS : 1)
const shown = (key, value) =>
  Number.isFinite(value) ? String(Math.round(value * factor(key) * 10) / 10) : ''

export default function WeatherCorrections({ weather, update, from, to, time }) {
  const margin = SOURCES[weather.source].stepMinutes * 60000
  const rows = weatherRows(weather).filter(
    (row) => row.observation || (row.t > from - margin && row.t < to + margin),
  )

  const change = (changes) =>
    update((saved) => ({
      weather: {
        ...saved.weather,
        edits: changes.reduce(
          (edits, [t, key, value]) => setCorrection(edits, t, key, value),
          saved.weather.edits,
        ),
      },
    }))

  const commit = (row, field, input) => {
    const text = input.value.trim().replace(',', '.')
    if (text === shown(field.key, row[field.key])) return
    const value = Number(text)
    if (text === '') change([[row.t, field.key, null]])
    else if (Number.isFinite(value) && value >= field.min && value <= field.max) {
      change([[row.t, field.key, value / factor(field.key)]])
    } else input.value = shown(field.key, row[field.key])
  }

  const observe = () => {
    const t = Math.round(time / 1000) * 1000
    const { direction } = weatherAt(weather, t)
    change([[t, 'direction', Math.round(direction ?? 0)]])
  }

  return (
    <section>
      <h2>Corrections manuelles</h2>
      <p className="muted">
        Modifiez une valeur puis quittez le champ. Un champ vidé reprend la valeur d'origine. Les
        données reçues restent conservées.
      </p>
      <button className="wide" onClick={observe}>
        Ajouter une observation à {formatTime(time)}
      </button>
      {rows.map((row) => (
        <fieldset key={row.t} className="reading">
          <legend>
            {formatTime(row.t)}
            {row.observation ? ' · observation' : row.edited.length ? ' · corrigé' : ''}
          </legend>
          {FIELDS.filter(
            (field) => !row.observation || !['gusts', 'precipitation'].includes(field.key),
          ).map((field) => (
            <label key={field.key} className={row.edited.includes(field.key) ? 'edited' : ''}>
              <span>
                {field.label} ({field.unit})
              </span>
              <input
                key={shown(field.key, row[field.key])}
                aria-label={`${field.label} à ${formatTime(row.t)}`}
                inputMode="decimal"
                defaultValue={shown(field.key, row[field.key])}
                onBlur={(event) => commit(row, field, event.target)}
                onKeyDown={(event) => event.key === 'Enter' && event.target.blur()}
              />
            </label>
          ))}
          {row.edited.length > 0 && (
            <button onClick={() => change(row.edited.map((key) => [row.t, key, null]))}>
              {row.observation ? 'Supprimer' : 'Rétablir'}
            </button>
          )}
        </fieldset>
      ))}
    </section>
  )
}
