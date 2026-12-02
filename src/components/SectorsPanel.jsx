import { useEffect, useRef, useState } from 'react'
import Stat from './Stat.jsx'
import { listRaceHeads } from '../lib/storage.js'
import { useLoadedRaces } from '../hooks/useLoadedRaces.js'
import { analyzeRace } from '../lib/raceAnalysis.js'
import { compareSectors } from '../lib/sectors.js'
import {
  formatDelta,
  formatDistance,
  formatDuration,
  formatSpeed,
  formatTime,
} from '../lib/format.js'

export const vmgWindText = (value) =>
  value === null || value === undefined
    ? '—'
    : `${formatSpeed(Math.abs(value))} ${value >= 0 ? 'au vent' : 'sous le vent'}`

const DELTA_STATUS = {
  incompatible: 'parcours différent : pas d’écart calculé.',
  incomplete: 'secteur non validé sur l’une des deux régates.',
}

export default function SectorsPanel({ raceId, sectors, onSeek }) {
  const [others, setOthers] = useState([])
  const [selected, setSelected] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    listRaceHeads()
      .then((races) => setOthers(races.filter((race) => race.id !== raceId)))
      .catch(() => setError('Impossible de lire les autres régates.'))
  }, [raceId])

  // Les traces des autres régates ne sont lues que pour celles qui sont cochées.
  const { loaded } = useLoadedRaces(selected)
  const analyses = useRef(new WeakMap())
  const comparisons = selected
    .filter((id) => loaded.has(id))
    .map((id) => {
      const race = loaded.get(id)
      if (!analyses.current.has(race)) analyses.current.set(race, analyzeRace(race).sectors)
      return { race, deltas: compareSectors(sectors, analyses.current.get(race)) }
    })

  const toggle = (id) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )

  return (
    <>
      <section>
        <h2>Comparer avec</h2>
        {error && <p className="alert">{error}</p>}
        {others.length === 0 && <p className="muted">Aucune autre régate enregistrée.</p>}
        {others.map((race) => (
          <label key={race.id} className="check">
            <input type="checkbox" checked={selected.includes(race.id)} onChange={() => toggle(race.id)} />
            {race.name} ({formatTime(race.date)})
          </label>
        ))}
        {others.length > 0 && (
          <p className="muted">
            Les secteurs sont comparés s'ils ont le même rang et des extrémités à moins de 75 m.
            Écart positif : valeur de cette régate supérieure.
          </p>
        )}
      </section>
      <section>
        <h2>Secteurs</h2>
        {sectors.map((sector, i) => (
          <article key={`${i}-${sector.label}`} className="block sector">
            <h3>
              {i + 1}. {sector.label}
            </h3>
            {!sector.valid ? (
              <p className="muted">Secteur non validé : voir le résumé.</p>
            ) : (
              <>
                {sector.interrupted && (
                  <p className="notice">Trou ou interruption GPS : valeurs potentiellement imprécises.</p>
                )}
                <div className="stats">
                  <Stat label="Temps" value={formatDuration(sector.time)} />
                  <Stat label="Distance" value={formatDistance(sector.distance)} />
                  <Stat label="Vitesse moyenne" value={formatSpeed(sector.averageSpeed)} />
                  <Stat label="VMG bouée" hint="Rapprochement de la cible, sur le fond" value={formatSpeed(sector.vmgMark)} />
                  <Stat label="VMG vent nette" value={vmgWindText(sector.vmgWind)} />
                  <Stat label="Manœuvres" value={sector.maneuvers ?? '—'} />
                </div>
                <button className="wide" onClick={() => onSeek(sector.from)}>
                  Voir le secteur
                </button>
              </>
            )}
            {comparisons.map(({ race, deltas }) => (
              <p key={race.id} className="delta">
                <b>Écart avec {race.name} : </b>
                {deltas[i].status === 'ok'
                  ? `temps ${formatDelta(deltas[i].time, formatDuration)}, distance ${formatDelta(deltas[i].distance, formatDistance)}, vitesse ${formatDelta(deltas[i].averageSpeed, formatSpeed)}`
                  : DELTA_STATUS[deltas[i].status]}
              </p>
            ))}
          </article>
        ))}
      </section>
    </>
  )
}
