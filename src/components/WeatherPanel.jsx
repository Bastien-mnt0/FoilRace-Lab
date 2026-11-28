import { useEffect, useRef, useState } from 'react'
import Stat from './Stat.jsx'
import WeatherChart from './WeatherChart.jsx'
import WeatherCorrections from './WeatherCorrections.jsx'
import {
  fetchWeather,
  preferredSources,
  SOURCES,
  trackCentre,
  weatherAt,
  weatherSummary,
  windOrigin,
} from '../lib/weather.js'
import { KNOTS_PER_MS } from '../lib/geo.js'
import { formatAngle, formatDate, formatNumber, formatSpeed, formatTime } from '../lib/format.js'
import { askConfirm } from '../lib/dialog.js'

const range = (values, format) =>
  values ? `${format(values[0])} à ${format(values[1])}` : '—'

export default function WeatherPanel({ race, update, samples, analysis, time }) {
  const [choice, setChoice] = useState('auto')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mounted = useRef(true)
  const start = samples[0].t
  const end = samples.at(-1).t
  const { weather } = race

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const load = async () => {
    if (
      weather?.edits.length &&
      !(await askConfirm({
        title: 'Remplacer les données météo ?',
        message: 'Vos corrections manuelles seront effacées.',
        confirm: 'Remplacer',
        danger: true,
      }))
    ) {
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await fetchWeather(
        choice === 'auto' ? preferredSources(start) : [choice],
        trackCentre(samples, start, end),
        start,
        end,
      )
      if (mounted.current) update({ weather: result })
    } catch (failure) {
      if (mounted.current) setError(failure.message)
    }
    if (mounted.current) setBusy(false)
  }

  const now = weather && weatherAt(weather, time)
  const summary = weather && weatherSummary(weather, analysis.start, analysis.end)
  const temperature = (value) => `${formatNumber(value)} °C`

  return (
    <>
      <section>
        <h2>Météo historique</h2>
        <p className="muted">
          La récupération envoie à Open-Meteo les dates et la position moyenne arrondie à 0,01°
          (environ 1 km). La trace n'est pas envoyée. Usage gratuit réservé au non commercial.
        </p>
        <label className="field">
          <span>Source demandée</span>
          <select value={choice} onChange={(event) => setChoice(event.target.value)}>
            <option value="auto">La plus fine disponible (automatique)</option>
            <option value="detailed">Prévisions archivées (pas de 15 min)</option>
            <option value="archive">Archive historique (pas horaire)</option>
          </select>
        </label>
        <button className="primary wide" disabled={busy} onClick={load}>
          {busy ? 'Récupération…' : weather ? 'Actualiser la météo' : 'Récupérer la météo'}
        </button>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
      </section>

      {weather && (
        <>
          <section>
            <h2>Source et précision</h2>
            <p>
              <strong>{SOURCES[weather.source].label}</strong>
            </p>
            <p className="muted">{SOURCES[weather.source].precision}</p>
            <p className="muted">
              Récupérée le {formatDate(weather.fetchedAt)} à {formatTime(weather.fetchedAt)}.
              {weather.grid &&
                ` Point de grille : ${weather.grid.lat.toFixed(2)}, ${weather.grid.lon.toFixed(2)}.`}{' '}
              Valeurs de modèle à 10 m, et non des mesures prises sur le plan d'eau.
            </p>
            <p className="muted">
              <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                Weather data by Open-Meteo.com
              </a>{' '}
              (
              <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
                CC BY 4.0
              </a>
              ), valeurs converties et interpolées.
            </p>
            <p className="muted">Vent utilisé dans les calculs : {windOrigin(race)}.</p>
            <button
              className="wide"
              onClick={() =>
                update({ windSource: race.windSource === 'weather' ? 'manual' : 'weather' })
              }
            >
              {race.windSource === 'weather'
                ? 'Revenir au vent manuel'
                : 'Utiliser ce vent pour les calculs'}
            </button>
          </section>

          <section>
            <h2>Au curseur ({formatTime(time)})</h2>
            <div className="stats">
              <Stat label="Direction" value={formatAngle(now.direction)} />
              <Stat label="Vent moyen" value={formatSpeed(now.speed)} />
              <Stat label="Rafales (intervalle)" value={formatSpeed(now.gusts)} />
              <Stat label="Température" value={temperature(now.temperature)} />
              <Stat label="Pluie (intervalle)" value={`${formatNumber(now.precipitation)} mm`} />
            </div>
            <p className="muted">
              Direction, vent et température sont interpolés. Rafales et pluie portent sur un
              intervalle entier : elles ne sont pas interpolées.
            </p>
          </section>

          <section>
            <h2>Évolution pendant la course</h2>
            <div className="stats">
              <Stat label="Vent moyen" value={range(summary.speed, formatSpeed)} />
              <Stat label="Rafale maximale" value={formatSpeed(summary.maxGusts)} />
              <Stat
                label="Direction"
                value={`${formatAngle(summary.start.direction)} → ${formatAngle(summary.end.direction)}`}
              />
              <Stat
                label="Rotation nette"
                value={
                  Math.round(summary.veer) === 0
                    ? '0°'
                    : `${Math.abs(Math.round(summary.veer))}° ${summary.veer > 0 ? 'horaire' : 'antihoraire'}`
                }
              />
              <Stat label="Température" value={range(summary.temperature, temperature)} />
              <Stat label="Pluie estimée (prorata)" value={`${formatNumber(summary.precipitation, 2)} mm`} />
            </div>
            <WeatherChart
              timeline={summary.timeline}
              series={[['speed', 'Vent (nd)', KNOTS_PER_MS]]}
            />
            <WeatherChart timeline={summary.timeline} series={[['direction', 'Direction (°)', 1]]} />
          </section>

          <WeatherCorrections weather={weather} update={update} from={start} to={end} time={time} />
        </>
      )}
    </>
  )
}
