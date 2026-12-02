import { useEffect, useMemo, useRef, useState } from 'react'
import TrendChart from '../charts/TrendChart.jsx'
import { Confidence, Empty } from './shared.jsx'
import { listRaceHeads } from '../../lib/storage.js'
import { useLoadedRaces } from '../../hooks/useLoadedRaces.js'
import { analyzeRace } from '../../lib/raceAnalysis.js'
import { METRICS, dispersion, raceMetrics, trend } from '../../lib/progress.js'
import { formatDate, formatDelta, formatNumber, formatPercent } from '../../lib/format.js'

const shortDate = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

export default function ComparisonSection({ race, result }) {
  const [others, setOthers] = useState(null)
  const [error, setError] = useState('')
  const [picked, setPicked] = useState([])
  const [metricKey, setMetricKey] = useState('averageSpeed')
  const cache = useRef(new Map())
  const { loaded, pending, failed } = useLoadedRaces(picked)

  useEffect(() => {
    let active = true
    listRaceHeads()
      .then((found) => active && setOthers(found.filter((item) => item.id !== race.id)))
      .catch(() => {
        if (active) {
          setOthers([])
          setError('Le stockage local du navigateur est indisponible.')
        }
      })
    return () => {
      active = false
    }
  }, [race.id])

  const current = useMemo(() => ({ race, metrics: raceMetrics(result, race) }), [race, result])

  const entries = useMemo(() => {
    const chosen = picked
      .filter((id) => loaded.has(id))
      .map((id) => {
        const item = loaded.get(id)
        const key = `${item.id}:${item.date}:${item.marks.length}:${item.wind}:${item.windSource}:${item.startTime}`
        if (!cache.current.has(key)) {
          cache.current.set(key, { race: item, metrics: raceMetrics(analyzeRace(item), item) })
        }
        return cache.current.get(key)
      })
    return [current, ...chosen].sort((a, b) => a.race.date - b.race.date)
  }, [current, loaded, picked])

  const toggle = (id) =>
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]))

  const metric = METRICS.find(([key]) => key === metricKey)
  const [, label, format, better] = metric
  const items = entries.map((entry, i) => ({
    id: entry.race.id,
    name: entry.race.name,
    label: shortDate(entry.race.date),
    value: entry.metrics[metricKey],
    current: entry.race.id === race.id,
    index: i,
  }))
  const values = items.map((item) => item.value)
  const tendency = trend(values)
  const spread = dispersion(values)
  const winds = entries.map((entry) => entry.metrics.wind).filter(Number.isFinite)
  const windDiffers = winds.length >= 2 && Math.max(...winds) - Math.min(...winds) >= 3

  return (
    <div className="view">
      <section className="card pad">
        <h2>Régates à comparer</h2>
        <p className="muted">
          Choisissez d'autres régates enregistrées : elles sont comparées à celle-ci, chacune avec
          son vent et son parcours.
        </p>
        {error && <p className="alert">{error}</p>}
        {others === null && <p className="muted">Chargement…</p>}
        {failed && <p className="alert">Une régate n’a pas pu être lue.</p>}
        {pending > 0 && <p className="muted" role="status">Lecture de {pending} régate(s)…</p>}
        {others && others.length === 0 && !error && (
          <Empty>Importez au moins une autre régate pour comparer et suivre votre progression.</Empty>
        )}
        <ul className="pick-list">
          {(others ?? []).map((item) => (
            <li key={item.id}>
              <label className="check">
                <input type="checkbox" checked={picked.includes(item.id)} onChange={() => toggle(item.id)} />
                <span>
                  {item.name}
                  <small className="muted"> · {formatDate(item.date)}</small>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <a className="btn" href="#/compare">
          Comparer les trajectoires sur la carte
        </a>
      </section>

      {entries.length >= 2 && (
        <>
          <section className="card pad">
            <h2>Progression</h2>
            <label className="field">
              <span>Indicateur</span>
              <select value={metricKey} onChange={(event) => setMetricKey(event.target.value)}>
                {METRICS.map(([key, text]) => (
                  <option key={key} value={key}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            <TrendChart items={items} format={format} />
            {tendency ? (
              <p className="callout">
                <Confidence level="estimate" />
                Tendance sur {tendency.n} régates :{' '}
                {tendency.change === null
                  ? 'non calculable'
                  : `${tendency.change >= 0 ? '+' : '−'}${formatNumber(Math.abs(tendency.change) * 100, 0)} % entre la première et la dernière`}
                {better && tendency.change !== null && Math.abs(tendency.change) >= 0.02
                  ? (tendency.change > 0) === (better === 'high')
                    ? ' (évolution favorable)'
                    : ' (évolution défavorable)'
                  : ''}
                . Les conditions diffèrent d'une régate à l'autre : tendance indicative seulement.
              </p>
            ) : (
              <Empty>Au moins 3 régates avec cette mesure sont nécessaires pour dégager une tendance.</Empty>
            )}
            {spread !== null && (
              <p className="muted">
                Régularité : dispersion de {formatPercent(spread)} pour « {label} » sur ces régates.
              </p>
            )}
            {windDiffers && (
              <p className="notice">
                Le vent moyen varie de plus de 3 nd entre ces régates : un écart de vitesse peut venir des conditions.
              </p>
            )}
          </section>

          <section className="card pad">
            <h2>Indicateurs côte à côte</h2>
            <ul className="metric-list">
              {METRICS.map(([key, text, fmt, goal]) => {
                const rows = entries.map((entry) => ({ entry, value: entry.metrics[key] }))
                if (rows.every((row) => !Number.isFinite(row.value))) return null
                const known = rows.map((r) => r.value).filter(Number.isFinite)
                const best = goal ? (goal === 'high' ? Math.max(...known) : Math.min(...known)) : null
                return (
                  <li key={key} className="metric-block">
                    <h3>{text}</h3>
                    {rows.map(({ entry, value }) => (
                      <p key={entry.race.id} className={`metric-row${entry.race.id === race.id ? ' current' : ''}`}>
                        <span className="metric-name">{entry.race.name}</span>
                        <strong className={best !== null && value === best && Math.max(...known) !== Math.min(...known) ? 'best' : ''}>
                          {Number.isFinite(value) ? fmt(value) : '—'}
                        </strong>
                        {entry.race.id !== race.id && Number.isFinite(value) && Number.isFinite(current.metrics[key]) && (
                          <span className="muted">{formatDelta(value - current.metrics[key], fmt)}</span>
                        )}
                      </p>
                    ))}
                  </li>
                )
              })}
            </ul>
            <p className="muted">
              Écarts affichés par rapport à la régate ouverte. « — » : donnée absente (vent, parcours ou ligne non configurés).
            </p>
          </section>
        </>
      )}
    </div>
  )
}
