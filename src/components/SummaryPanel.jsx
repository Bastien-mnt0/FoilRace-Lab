import Stat from './Stat.jsx'
import StartReport from './StartReport.jsx'
import {
  formatAngle,
  formatDistance,
  formatDuration,
  formatPercent,
  formatSpeed,
  formatTime,
} from '../lib/format.js'
import { DOWNWIND_LIMIT, UPWIND_LIMIT } from '../lib/stats.js'

const SAILS = [
  ['upwind', `Près (moins de ${UPWIND_LIMIT}°)`],
  ['reach', `Travers (${UPWIND_LIMIT}° à ${DOWNWIND_LIMIT}°)`],
  ['downwind', `Portant (plus de ${DOWNWIND_LIMIT}°)`],
]

const SIDES = { port: 'à bâbord', starboard: 'à tribord' }

const FAILURES = {
  'wrong-side': 'Contournement du mauvais côté détecté.',
  'wrong-direction': 'Ligne franchie uniquement dans le mauvais sens.',
  'not-detected': 'Passage non détecté.',
  blocked: 'Non évalué : une étape précédente n’est pas validée.',
}

const verification = (leg) => {
  if (leg.finish) return leg.directionChecked ? 'Sens vérifié' : 'Sens non vérifiable'
  if (!leg.side) return 'Côté libre : distance seule'
  return leg.sideChecked ? `Laissée ${SIDES[leg.side]} : vérifié` : 'Côté non vérifiable'
}

export default function SummaryPanel({
  analysis,
  stats,
  water,
  sails,
  conditions,
  origin,
  warnings,
  onSeek,
  onShowQuality,
}) {
  const passed = analysis.legs.filter((leg) => leg.passage).length
  const status =
    analysis.legs.length === 0
      ? 'Aucun parcours défini : du départ à la fin de la trace.'
      : analysis.completed
        ? 'Parcours complet : tous les contrôles demandés sont validés.'
        : analysis.line && !analysis.line.passage
          ? "Départ non validé : bilan jusqu'à la fin de la trace."
          : `${passed}/${analysis.legs.length} étape(s) validée(s) : bilan jusqu'à la fin de la trace.`

  return (
    <>
      <section>
        <h2>Résumé de performance</h2>
        <p className="muted">{status}</p>
        {warnings.length > 0 && (
          <button className="wide warning" onClick={onShowQuality}>
            {warnings.length} alerte(s) de précision : voir « Qualité »
          </button>
        )}
        <div className="stats">
          <Stat label={analysis.completed ? 'Temps de course' : 'Durée analysée'} value={formatDuration(stats.duration)} />
          <Stat label="Distance parcourue" value={formatDistance(stats.distance)} />
          <Stat label="Vitesse moyenne" value={formatSpeed(stats.averageSpeed)} />
          <Stat label="Vitesse max" value={formatSpeed(stats.maxSpeed)} />
          {water && (
            <>
              <Stat label="Distance surface" value={formatDistance(water.distance)} />
              <Stat label="Moyenne surface" value={formatSpeed(water.averageSpeed)} />
            </>
          )}
        </div>
      </section>

      {analysis.line && <StartReport analysis={analysis} onSeek={onSeek} />}

      <section>
        <h2>Allures et VMG</h2>
        {!sails && <p className="muted">Configurez la direction du vent pour calculer la VMG.</p>}
        {sails &&
          SAILS.map(([key, title]) => {
            const sail = sails[key]
            return (
              <article key={key} className="block">
                <h3>{title}</h3>
                {sail.seconds === 0 ? (
                  <p className="muted">Aucune navigation à cette allure.</p>
                ) : (
                  <div className="stats">
                    <Stat label="Temps" value={formatDuration(sail.seconds)} />
                    <Stat label="Distance" value={formatDistance(sail.distance)} />
                    <Stat label="Vitesse moy." value={formatSpeed(sail.speed)} />
                    <Stat label="Angle moy." value={formatAngle(sail.angle)} />
                    {key !== 'reach' && (
                      <>
                        <Stat label="VMG moyenne" value={formatSpeed(sail.vmg)} />
                        <Stat label="Meilleure VMG (3 s)" value={formatSpeed(sail.bestVmg)} />
                      </>
                    )}
                    <Stat label="Bâbord amures" value={formatPercent(sail.portShare)} />
                    <Stat label="Tribord amures" value={formatPercent(1 - sail.portShare)} />
                  </div>
                )}
              </article>
            )
          })}
        {sails && (
          <p className="muted">
            {conditions.windShifts.length > 1 ? 'Vent variable' : 'Vent constant'} ({origin}),{' '}
            {conditions.current.length
              ? 'allures calculées sur la surface après correction du courant saisi.'
              : 'allures calculées sur le fond : aucun courant saisi.'}{' '}
            Au portant, une VMG positive signifie une progression sous le vent.
          </p>
        )}
      </section>

      {analysis.legs.length > 0 && (
        <section>
          <h2>Bords du parcours</h2>
          {analysis.legs.map((leg, i) => (
            <article key={`${leg.mark.id}-${i}`} className="block">
              <h3>
                {i + 1}. Vers {leg.finish ? "la ligne d'arrivée" : leg.mark.name}
              </h3>
              {!leg.passage ? (
                <>
                  <p className={leg.wrong ? 'notice' : 'muted'}>{FAILURES[leg.reason]}</p>
                  {leg.wrong && (
                    <button className="wide" onClick={() => onSeek(leg.wrong.t)}>
                      Voir à {formatTime(leg.wrong.t)}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <p className="muted">{verification(leg)}</p>
                  <div className="stats">
                    <Stat label="Temps" value={formatDuration(leg.stats.duration)} />
                    <Stat label="Distance" value={formatDistance(leg.stats.distance)} />
                    <Stat label="Vitesse moy." value={formatSpeed(leg.stats.averageSpeed)} />
                    <Stat label="VMG bouée moy." hint="Rapprochement de la bouée divisé par le temps du bord" value={formatSpeed(leg.vmc)} />
                    <Stat
                      label="Allongement"
                      hint="Distance parcourue divisée par le rapprochement direct"
                      value={leg.extraRatio ? `×${leg.extraRatio.toFixed(2).replace('.', ',')}` : '—'}
                    />
                    {!leg.finish && (
                      <Stat
                        label={leg.sideChecked ? 'Distance au contrôle' : 'Passage au plus près'}
                        value={formatDistance(leg.passage.distance)}
                      />
                    )}
                  </div>
                  <button className="wide" onClick={() => onSeek(leg.passage.t)}>
                    Voir le passage à {formatTime(leg.passage.t)}
                  </button>
                </>
              )}
            </article>
          ))}
        </section>
      )}
    </>
  )
}
