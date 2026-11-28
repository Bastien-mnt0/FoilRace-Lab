import { useState } from 'react'
import { summarizeManeuvers } from '../lib/maneuvers.js'
import { boards } from '../lib/raceAnalysis.js'
import { compareSectors } from '../lib/sectors.js'
import { windOrigin } from '../lib/weather.js'
import { vmgWindText } from './SectorsPanel.jsx'
import {
  formatDelta,
  formatDistance,
  formatDuration,
  formatLoss,
  formatSeconds,
  formatSpeed,
} from '../lib/format.js'

const maneuverRows = (type, name) => {
  const read = (result, pick) =>
    result.maneuvers ? pick(summarizeManeuvers(result.maneuvers, type)) : '—'
  return [
    [`${name} : nombre`, ({ result }) => read(result, (s) => s.count)],
    [`${name} : durée moyenne`, ({ result }) => read(result, (s) => formatSeconds(s.duration))],
    [`${name} : perte moyenne`, ({ result }) => read(result, (s) => formatLoss(s.distanceLost))],
    [`${name} : relance moyenne`, ({ result }) => read(result, (s) => formatSeconds(s.recovery))],
    [`${name} : sans relance`, ({ result }) => read(result, (s) => s.unrecovered)],
  ]
}

const boardStats = (result, pick) => {
  const list = boards(result)
  return list ? pick(list.map((board) => board.seconds)) : '—'
}

const ROWS = [
  ['Origine du vent', ({ race }) => windOrigin(race)],
  ['Durée analysée', ({ result }) => formatDuration(result.stats.duration)],
  ['Distance', ({ result }) => formatDistance(result.stats.distance)],
  ['Vitesse moyenne', ({ result }) => formatSpeed(result.stats.averageSpeed)],
  ['Vitesse maximale', ({ result }) => formatSpeed(result.stats.maxSpeed)],
  ['VMG moyenne au près', ({ result }) => formatSpeed(result.sails?.upwind.vmg)],
  ['VMG moyenne au portant', ({ result }) => formatSpeed(result.sails?.downwind.vmg)],
  ['Nombre de bords', ({ result }) => boardStats(result, (list) => list.length)],
  [
    'Temps moyen par bord',
    ({ result }) =>
      boardStats(result, (list) => formatDuration(list.reduce((a, b) => a + b, 0) / list.length)),
  ],
  ['Bord le plus long', ({ result }) => boardStats(result, (list) => formatDuration(Math.max(...list)))],
  ...maneuverRows('tack', 'Virements'),
  ...maneuverRows('gybe', 'Empannages'),
]

const Head = ({ entries, first }) => (
  <thead>
    <tr>
      <th>{first}</th>
      {entries.map((entry) => (
        <th key={entry.id}>
          <i className="swatch" style={{ background: entry.color }} />
          {entry.race.name}
        </th>
      ))}
    </tr>
  </thead>
)

export default function CompareTables({ entries }) {
  const [referenceId, setReferenceId] = useState('')
  const reference = entries.find((entry) => entry.id === referenceId) ?? entries[0]
  const deltas = entries.map((entry) =>
    compareSectors(reference.result.sectors, entry.result.sectors),
  )
  const longest = Math.max(...entries.map((entry) => boards(entry.result)?.length ?? 0))

  return (
    <>
      <section>
        <h2>Performances</h2>
        <div className="scroll">
          <table>
            <Head entries={entries} first="Indicateur" />
            <tbody>
              {ROWS.map(([label, value]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {entries.map((entry) => (
                    <td key={entry.id}>{value(entry)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {longest > 0 && (
        <section>
          <h2>Temps par bord</h2>
          <p className="muted">
            Un bord va d'une manœuvre à la suivante (début et fin de course inclus). Le rang ne
            garantit pas que les bords soient équivalents d'une régate à l'autre.
          </p>
          <div className="scroll tall">
            <table>
              <Head entries={entries} first="Bord" />
              <tbody>
                {Array.from({ length: longest }, (_, i) => (
                  <tr key={i}>
                    <th scope="row">{i + 1}</th>
                    {entries.map((entry) => (
                      <td key={entry.id}>{formatDuration(boards(entry.result)?.[i]?.seconds)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <h2>Secteurs du parcours</h2>
        <label className="field">
          <span>Régate de référence</span>
          <select value={reference.id} onChange={(event) => setReferenceId(event.target.value)}>
            {entries.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.race.name}
              </option>
            ))}
          </select>
        </label>
        <p className="muted">
          Écarts de temps par rapport à la référence : positif signifie plus lent. Pour des
          parcours comparables, utilisez « Reprendre le parcours d'une autre régate ».
        </p>
        <div className="scroll">
          <table>
            <Head entries={entries} first="Secteur" />
            <tbody>
              {reference.result.sectors.map((sector, i) => (
                <tr key={`${i}-${sector.label}`}>
                  <th scope="row">{sector.label}</th>
                  {entries.map((entry, column) => {
                    const delta = deltas[column][i]
                    const other = entry.result.sectors[i]
                    if (delta.status === 'incompatible') return <td key={entry.id}>Non comparable</td>
                    if (!other.valid) return <td key={entry.id}>Non validé</td>
                    return (
                      <td key={entry.id}>
                        <b>{formatDuration(other.time)}</b>
                        {entry.id !== reference.id && delta.status === 'ok' && (
                          <em> {formatDelta(-delta.time, formatDuration)}</em>
                        )}
                        <span>{formatDistance(other.distance)}</span>
                        <span>Moy. {formatSpeed(other.averageSpeed)}</span>
                        <span>VMG bouée {formatSpeed(other.vmgMark)}</span>
                        <span>VMG vent {vmgWindText(other.vmgWind)}</span>
                        {other.interrupted && <span className="notice">GPS incomplet</span>}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}
