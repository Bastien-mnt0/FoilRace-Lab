import { memo } from 'react'
import Stat from '../Stat.jsx'
import NotesField from '../NotesField.jsx'
import Collapsible from '../ui/Collapsible.jsx'
import Icon from '../ui/Icon.jsx'
import { Confidence } from './shared.jsx'
import { summarizeManeuvers } from '../../lib/maneuvers.js'
import { SOURCES, weatherSummary, windOrigin } from '../../lib/weather.js'
import { hasWind } from '../../lib/conditions.js'
import { formatAngle, formatDistance, formatDuration, formatNumber, formatSpeed } from '../../lib/format.js'

export function Conditions({ race, result }) {
  const { conditions, analysis } = result
  const origin = windOrigin(race)
  let weather = null
  if (race.weather) {
    const summary = weatherSummary(race.weather, analysis.start, analysis.end)
    weather = summary
  }
  return (
    <div className="conditions">
      <p>
        <Icon name="wind" size={18} />
        {hasWind(conditions) ? (
          <span>
            {conditions.windShifts.length > 1 ? 'Vent variable' : 'Vent constant'}
            {conditions.wind !== null && conditions.windShifts.length === 0
              ? ` ${formatAngle(conditions.wind)}`
              : ''}{' '}
            <span className="muted">({origin})</span>
          </span>
        ) : (
          <span className="muted">Vent non configuré : VMG, angles et manœuvres indisponibles.</span>
        )}
      </p>
      {weather ? (
        <p className="muted">
          {weather.speed ? `Vent moyen ${formatNumber(weather.speed[0], 0)} à ${formatNumber(weather.speed[1], 0)} nd` : 'Vitesse du vent absente'}
          {weather.maxGusts ? `, rafales jusqu'à ${formatNumber(weather.maxGusts, 0)} nd` : ''}
          {weather.temperature ? `, ${formatNumber(weather.temperature[0], 0)} à ${formatNumber(weather.temperature[1], 0)} °C` : ''}
          {' · '}
          {SOURCES[race.weather.source].label}
        </p>
      ) : (
        <p className="muted">
          Météo historique non chargée : elle se récupère dans Vue d’ensemble › Météo, à partir de la date
          et de la position de la régate.
        </p>
      )}
      {conditions.current.length > 0 && <p className="muted">Courant saisi : vitesses calculées sur la surface.</p>}
    </div>
  )
}

export function Preview({ debrief, onGo }) {
  const strengths = debrief.strengths.slice(0, 2)
  const errors = debrief.errors.slice(0, 2)
  if (!strengths.length && !errors.length) {
    return (
      <p className="muted">
        Pas assez de données pour un bilan automatique. Ajoutez le vent, le parcours et la ligne de
        départ pour l'enrichir.
      </p>
    )
  }
  return (
    <div className="preview-list">
      {strengths.map((item, i) => (
        <p key={`s${i}`} className="point good">
          <Icon name="check" size={16} />
          <span>{item.text}</span>
          <Confidence level={item.confidence} />
        </p>
      ))}
      {errors.map((item, i) => (
        <p key={`e${i}`} className="point bad">
          <Icon name="flag" size={16} />
          <span>{item.text}</span>
          <Confidence level={item.confidence} />
        </p>
      ))}
      <button className="wide" onClick={() => onGo('tactics')}>
        Voir le bilan tactique complet
      </button>
    </div>
  )
}

// Cartes de synthèse, affichées avec la carte et le replay dans la vue d'ensemble.
function KpiCardView({ result, performance }) {
  const { stats, sails, analysis, maneuvers } = result
  const passed = analysis.legs.filter((leg) => leg.passage).length
  const status =
    analysis.legs.length === 0
      ? 'Aucun parcours défini : analyse du départ à la fin de la trace.'
      : analysis.completed
        ? 'Parcours complet : tous les contrôles sont validés.'
        : `${passed}/${analysis.legs.length} étape(s) validée(s) : bilan jusqu'à la fin de la trace.`
  const reliable = (maneuvers ?? []).filter((m) => !m.uncertain)
  const tacks = summarizeManeuvers(reliable, 'tack')
  const gybes = summarizeManeuvers(reliable, 'gybe')
  const best10 = performance.bestDurations.find((item) => item.seconds === 10)

  return (
    <section className="card pad">
      <p className="muted">{status}</p>
      <div className="kpis">
        <Stat label={analysis.completed ? 'Temps de course' : 'Durée analysée'} value={formatDuration(stats.duration)} />
        <Stat label="Distance" value={formatDistance(stats.distance)} />
        <Stat label="Vitesse moyenne" value={formatSpeed(stats.averageSpeed)} />
        <Stat label="Vitesse max" hint="Lissée sur 3 s" value={formatSpeed(stats.maxSpeed)} />
        <Stat label="Meilleure 10 s" value={formatSpeed(best10?.speed)} />
        <Stat label="VMG au près" value={sails?.upwind.vmg == null ? '—' : formatSpeed(sails.upwind.vmg)} />
        <Stat label="VMG au portant" value={sails?.downwind.vmg == null ? '—' : formatSpeed(sails.downwind.vmg)} />
        <Stat
          label="Virements · empannages"
          value={maneuvers ? `${tacks.count} · ${gybes.count}` : '—'}
          hint="Mesures fiables uniquement"
        />
      </div>
    </section>
  )
}

function ConditionsCardView({ race, result }) {
  return (
    <section className="card pad">
      <h2>Conditions</h2>
      <Conditions race={race} result={result} />
    </section>
  )
}

function DebriefCardView({ tactics, onGo }) {
  return (
    <section className="card pad">
      <h2>Bilan en bref</h2>
      <Preview debrief={tactics.debrief} onGo={onGo} />
    </section>
  )
}

function NotesFoldView({ race, update }) {
  return (
    <Collapsible title="Notes" hint="Conditions, réglages, ressenti">
      <NotesField notes={race.notes} update={update} />
    </Collapsible>
  )
}

export const KpiCard = memo(KpiCardView)

export const ConditionsCard = memo(ConditionsCardView)

export const DebriefCard = memo(DebriefCardView)

export const NotesFold = memo(NotesFoldView)
