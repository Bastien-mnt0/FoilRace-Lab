import { useMemo } from 'react'
import { intervalEvent } from '../../lib/events.js'
import RaceMap from '../RaceMap.jsx'
import ReplayControls from '../ReplayControls.jsx'
import SpeedChart from '../SpeedChart.jsx'
import WeatherChart from '../WeatherChart.jsx'
import Stat from '../Stat.jsx'
import Icon from '../ui/Icon.jsx'
import { compassName, windOverview } from '../../lib/autoWind.js'
import { summarizeManeuvers } from '../../lib/maneuvers.js'
import { SOURCES, weatherAt } from '../../lib/weather.js'
import { KNOTS_PER_MS } from '../../lib/geo.js'
import {
  formatAngle,
  formatDistance,
  formatDuration,
  formatSpeed,
  formatTime,
} from '../../lib/format.js'

// Portions les plus rapides proposées (durées présentes dans performance.bestDurations)
const FAST_PORTIONS = [
  [10, 'Meilleure vitesse sur 10 s'],
  [60, 'Meilleure minute'],
  [300, 'Meilleurs 5 minutes'],
]

const OPEN_METEO = (
  <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
    Weather data by Open-Meteo.com
  </a>
)

function WindStatus({ status, error, retry, weather, corrected }) {
  if (status === 'loading') {
    return (
      <p className="basic-note" role="status">
        <Icon name="wind" size={18} />
        <span>Récupération du vent auprès d’Open-Meteo…</span>
      </p>
    )
  }
  if (status === 'error') {
    return (
      <div className="basic-note error" role="alert">
        <Icon name="alert" size={18} />
        <span>
          <strong>Vent indisponible.</strong> {error} L’analyse continue sans vent : les virements, les
          empannages et la VMG ne peuvent pas être calculés.
        </span>
        <button onClick={retry}>Réessayer</button>
      </div>
    )
  }
  if (weather) {
    return (
      <p className="basic-note">
        <Icon name="wind" size={18} />
        <span>
          Vent estimé par un modèle météo ({SOURCES[weather.source].label}), pas mesuré sur le plan d’eau :
          à prendre comme une indication.{corrected ? ' Corrigé manuellement en mode Avancé.' : ''} {OPEN_METEO}.
        </span>
      </p>
    )
  }
  return null
}

function windFacts(overview, manualDirection) {
  const direction = overview?.direction ?? manualDirection
  if (!Number.isFinite(direction)) return null
  const name = compassName(direction)
  return `du ${name} · ${formatAngle(direction)}${overview?.gusts ? ` · rafales ${formatSpeed(overview.gusts)}` : ''}`
}

function buildSummary({ stats, maneuvers, overview, best, counts, status }) {
  const lines = [
    `Sortie de ${formatDuration(stats.duration)} pour ${formatDistance(stats.distance)} parcourus, à ${formatSpeed(
      stats.averageSpeed,
    )} de moyenne. Pointe à ${formatSpeed(stats.maxSpeed)}.`,
  ]
  if (maneuvers) {
    lines.push(
      counts.tacks + counts.gybes === 0
        ? 'Aucune manœuvre fiable détectée.'
        : `${counts.tacks} virement${counts.tacks > 1 ? 's' : ''} et ${counts.gybes} empannage${counts.gybes > 1 ? 's' : ''} détectés.`,
    )
  }
  if (best?.speed) lines.push(`Votre meilleure portion de 10 secondes : ${formatSpeed(best.speed)}, vers ${formatTime(best.start)}.`)
  if (overview?.speed != null) {
    const name = compassName(overview.direction)
    lines.push(
      `Vent estimé : ${formatSpeed(overview.speed)} en moyenne${name ? `, du ${name}` : ''}${
        overview.gusts ? `, rafales jusqu’à ${formatSpeed(overview.gusts)}` : ''
      }.`,
    )
  } else if (status === 'error') {
    lines.push('Le vent n’a pas pu être récupéré : analyse faite sans vent.')
  }
  return lines
}

export default function BasicSection({
  race, result, samples, position, replay, start, end, windNow, performance, autoWind, onAdvanced, trackView, onShow,
}) {
  const { stats, maneuvers, conditions, analysis } = result
  const { weather } = race

  const overview = useMemo(
    () => (weather ? windOverview(weather, analysis.start, analysis.end) : null),
    [weather, analysis.start, analysis.end],
  )
  const reliable = useMemo(() => (maneuvers ?? []).filter((item) => !item.uncertain), [maneuvers])
  const counts = useMemo(
    () => ({ tacks: summarizeManeuvers(reliable, 'tack').count, gybes: summarizeManeuvers(reliable, 'gybe').count }),
    [reliable],
  )
  const best10 = performance.bestDurations.find((item) => item.seconds === 10)
  const portions = FAST_PORTIONS.map(([seconds, label]) => ({
    seconds,
    label,
    ...performance.bestDurations.find((item) => item.seconds === seconds),
  })).filter((item) => item.speed)
  const summary = buildSummary({ stats, maneuvers, overview, best: best10, counts, status: autoWind.status })

  const manualDirection = !weather && conditions.wind !== null ? conditions.wind : null
  const facts = windFacts(overview, manualDirection)
  const cursorWind = weather ? weatherAt(weather, replay.time) : null

  const windStatus = (
    <WindStatus
      status={autoWind.status}
      error={autoWind.error}
      retry={autoWind.retry}
      weather={weather}
      corrected={overview?.corrected}
    />
  )

  return (
    <div className="view basic-view">
      {autoWind.status !== 'ready' && windStatus}

      <div className="replay-view overview">
        <div className="replay-main">
          <RaceMap
            samples={samples}
            position={position}
            race={race}
            placing={null}
            wind={windNow}
            current={null}
            readOnly
            endpoints
            track={trackView}
            onPlace={() => {}}
            onMoveMark={() => {}}
            onMoveLine={() => {}}
          >
            <ReplayControls replay={replay} start={start} end={end} />
          </RaceMap>
          <section className="card pad" aria-label="Statistiques principales">
            <div className="kpis">
              <Stat label="Durée de navigation" value={formatDuration(stats.duration)} />
              <Stat label="Distance parcourue" value={formatDistance(stats.distance)} />
              <Stat label="Vitesse moyenne" value={formatSpeed(stats.averageSpeed)} />
              <Stat label="Vitesse maximale" hint="Lissée sur 3 s" value={formatSpeed(stats.maxSpeed)} />
              <Stat
                label="Virements"
                hint={maneuvers ? 'Mesures fiables uniquement' : 'Nécessite le vent'}
                value={maneuvers ? String(counts.tacks) : '—'}
              />
              <Stat
                label="Empannages"
                hint={maneuvers ? 'Mesures fiables uniquement' : 'Nécessite le vent'}
                value={maneuvers ? String(counts.gybes) : '—'}
              />
              <Stat label="Meilleure portion" hint="Meilleure vitesse tenue pendant 10 s" value={formatSpeed(best10?.speed)} />
              <div className="stat" title="Estimation d’un modèle météo, pas une mesure">
                <span>Vent estimé</span>
                <strong>{overview?.speed != null ? formatSpeed(overview.speed) : '—'}</strong>
                <em className="stat-sub">{facts ?? (autoWind.status === 'loading' ? 'Récupération…' : 'Non disponible')}</em>
              </div>
            </div>
          </section>
          {autoWind.status === 'ready' && windStatus}
          <section className="live card" aria-label="Valeurs à l'instant du curseur">
            <Stat label="Vitesse" hint="Sur le fond" value={position.gap ? '—' : formatSpeed(position.speed)} />
            <div className="stats">
              <Stat label="Distance parcourue" value={formatDistance(position.dist)} />
              <Stat
                label="Vent estimé"
                hint="Interpolé entre les relevés du modèle"
                value={cursorWind && Number.isFinite(cursorWind.speed) ? formatSpeed(cursorWind.speed) : '—'}
              />
            </div>
            {position.gap && <p className="notice">Interruption de l'enregistrement GPS</p>}
          </section>
          <SpeedChart samples={samples} time={replay.time} onSeek={replay.seek} />
          {overview && (
            <section className="card pad">
              <h2>Évolution du vent</h2>
              <WeatherChart timeline={overview.timeline} series={[['speed', 'Vent (nd)', KNOTS_PER_MS]]} />
              <WeatherChart timeline={overview.timeline} series={[['direction', 'Direction (°)', 1]]} />
              <p className="muted">
                La direction indique d’où vient le vent. Valeurs de modèle, interpolées dans le temps.
              </p>
            </section>
          )}
        </div>

        <div className="replay-rail">
          <section className="card pad">
            <h2>Portions les plus rapides</h2>
            {portions.length === 0 ? (
              <p className="muted">Trace trop courte pour isoler des portions.</p>
            ) : (
              <ul className="basic-list">
                {portions.map((item) => (
                  <li key={item.seconds}>
                    <span>
                      <strong>{formatSpeed(item.speed)}</strong>
                      <small>{item.label}</small>
                    </span>
                    <button onClick={() => onShow(intervalEvent('portion', item.start, item.start + item.seconds * 1000, item.label))} aria-label={`Voir ${item.label.toLowerCase()} sur le parcours`}>
                      Voir à {formatTime(item.start)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card pad">
            <h2>Bilan de la session</h2>
            <ul className="basic-summary">
              {summary.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <button className="wide" onClick={onAdvanced}>
              Passer en mode Avancé pour le détail (VMG, manœuvres, tactique)
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}
