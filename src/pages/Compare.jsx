import { useEffect, useMemo, useRef, useState } from 'react'
import CompareMap, { trackParts } from '../components/CompareMap.jsx'
import CompareTables from '../components/CompareTables.jsx'
import CompareMarks from '../components/CompareMarks.jsx'
import { CompareSkeleton, SkWait } from '../components/ui/Skeleton.jsx'
import { useSkeletonGate } from '../hooks/useSkeletonGate.js'
import { listRaceHeads } from '../lib/storage.js'
import { useLoadedRaces } from '../hooks/useLoadedRaces.js'
import { analyzeRace } from '../lib/raceAnalysis.js'
import { trajectoriesAround } from '../lib/trajectories.js'
import { formatDate, formatTime } from '../lib/format.js'

export const COLORS = ['#38e0cf', '#ffb020', '#ff7aa8', '#8fe05a', '#6aa8ff', '#ff6b4a']

export default function Compare() {
  const [races, setRaces] = useState(null)
  const [selected, setSelected] = useState([])
  const [markKey, setMarkKey] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    listRaceHeads()
      .then(setRaces)
      .catch(() => {
        setRaces([])
        setError('Le stockage local du navigateur est indisponible.')
      })
  }, [])

  // Les traces ne sont lues que pour les régates cochées, et chaque analyse n'est calculée qu'une fois.
  const { loaded, pending, failed } = useLoadedRaces(selected)
  const results = useRef(new WeakMap())
  const ready = selected.filter((id) => loaded.has(id)).join()
  const analyses = useMemo(
    () =>
      selected
        .filter((id) => loaded.has(id))
        .map((id) => {
          const race = loaded.get(id)
          if (!results.current.has(race)) results.current.set(race, analyzeRace(race))
          return { id, race, result: results.current.get(race) }
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selected, ready],
  )

  const markOptions = analyses.flatMap(({ race }) =>
    race.marks.map((mark) => ({ key: `${race.id}:${mark.id}`, mark, raceName: race.name })),
  )
  const focus = markOptions.find((option) => option.key === markKey)?.mark ?? null

  const entries = useMemo(
    () =>
      analyses.map(({ id, race, result }, i) => {
        const { start, end } = result.analysis
        return {
          id,
          race,
          result,
          color: COLORS[i],
          parts: trackParts(result.samples, start, end),
          runs: focus ? trajectoriesAround(result.samples, start, end, focus) : [],
        }
      }),
    [analyses, focus],
  )
  const marks = useMemo(() => (focus ? [focus] : (analyses[0]?.race.marks ?? [])), [analyses, focus])

  const gate = useSkeletonGate(races === null)

  const toggle = (id) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )

  if (gate) return gate === 'show' ? <CompareSkeleton /> : <SkWait />

  return (
    <div className="compare">
      <header className="page-head">
        <div>
          <p className="eyebrow">Analyse croisée</p>
          <h1>Comparer des régates</h1>
        </div>
      </header>
      {error && <p className="alert">{error}</p>}
      {failed && <p className="alert">Une régate n’a pas pu être lue.</p>}
      {pending > 0 && <p className="muted" role="status">Lecture de {pending} régate(s)…</p>}
      {races && races.length < 2 && (
        <div className="empty">
          <p>Enregistrez au moins deux régates pour les comparer.</p>
          <a className="btn primary" href="#/">
            Importer une trace
          </a>
        </div>
      )}
      {races && races.length >= 2 && (
        <section className="card picker pad">
          <p className="muted">Choisissez de 2 à {COLORS.length} régates. La première sert de référence.</p>
          {races.map((race) => {
            const index = selected.indexOf(race.id)
            return (
              <label key={race.id} className="check">
                <input
                  type="checkbox"
                  checked={index !== -1}
                  disabled={index === -1 && selected.length === COLORS.length}
                  onChange={() => toggle(race.id)}
                />
                {index !== -1 && <i className="swatch" style={{ background: COLORS[index] }} />}
                {race.name} · {formatDate(race.date)}, {formatTime(race.date)}
              </label>
            )
          })}
        </section>
      )}
      {entries.length >= 2 && (
        <>
          <p className="muted compare-intro">
            Chaque régate est analysée sur sa fenêtre de course, avec son propre vent et son propre
            parcours. Des conditions différentes empêchent d'attribuer un écart à la seule
            performance.
          </p>
          <label className="field">
            <span>Vue de la carte</span>
            <select value={focus ? markKey : ''} onChange={(event) => setMarkKey(event.target.value)}>
              <option value="">Traces complètes de course</option>
              {markOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  Autour de {option.mark.name} ({option.raceName})
                </option>
              ))}
            </select>
          </label>
          <ul className="legend">
            {entries.map((entry) => (
              <li key={entry.id}>
                <i className="swatch" style={{ background: entry.color }} />
                <a href={`#/race/${entry.id}`}>{entry.race.name}</a>
              </li>
            ))}
          </ul>
          <CompareMap entries={entries} marks={marks} focus={focus} />
          {focus && <CompareMarks entries={entries} mark={focus} />}
          <CompareTables entries={entries} />
        </>
      )}
    </div>
  )
}
