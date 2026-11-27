import Stat from './Stat.jsx'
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

export default function SummaryPanel({ analysis, stats, sails, onSeek }) {
  const rounded = analysis.legs.filter((leg) => leg.passage).length
  const status =
    analysis.legs.length === 0
      ? 'Aucun parcours défini : du départ à la fin de la trace.'
      : analysis.completed
        ? 'Parcours complet : du départ à la dernière bouée.'
        : `${rounded}/${analysis.legs.length} passage(s) détecté(s) : bilan jusqu'à la fin de la trace.`

  return (
    <>
      <section>
        <h2>Résumé de performance</h2>
        <p className="muted">{status}</p>
        <div className="stats">
          <Stat label={analysis.completed ? 'Temps de course' : 'Durée analysée'} value={formatDuration(stats.duration)} />
          <Stat label="Distance parcourue" value={formatDistance(stats.distance)} />
          <Stat label="Vitesse moyenne" value={formatSpeed(stats.averageSpeed)} />
          <Stat label="Vitesse max" value={formatSpeed(stats.maxSpeed)} />
        </div>
      </section>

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
            Calculs avec un vent constant et le déplacement sur le fond (courant non corrigé). Au
            portant, une VMG positive signifie une progression sous le vent.
          </p>
        )}
      </section>

      {analysis.legs.length > 0 && (
        <section>
          <h2>Bords du parcours</h2>
          {analysis.legs.map((leg, i) => (
            <article key={`${leg.mark.id}-${i}`} className="block">
              <h3>
                {i + 1}. Vers {leg.mark.name}
              </h3>
              {!leg.passage ? (
                <p className="muted">Passage non détecté.</p>
              ) : (
                <>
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
                    <Stat label="Passage au plus près" value={formatDistance(leg.passage.distance)} />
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
