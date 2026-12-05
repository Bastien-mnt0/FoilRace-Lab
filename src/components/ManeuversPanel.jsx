import Stat from './Stat.jsx'
import TrackLink from './TrackLink.jsx'
import { maneuverEvent } from '../lib/events.js'
import RankingTable from './RankingTable.jsx'
import ManeuverProfile from './charts/ManeuverProfile.jsx'
import { rankManeuvers, RULES, summarizeManeuvers } from '../lib/maneuvers.js'
import {
  formatDuration,
  formatLoss,
  formatSeconds,
  formatSpeed,
  formatTime,
} from '../lib/format.js'
import { MANEUVER_NAMES, recoveryText } from '../lib/labels.js'

export default function ManeuversPanel({ maneuvers, start, onSeek, series, detail = true }) {
  if (!maneuvers) {
    return (
      <p className="muted">
        Configurez la direction du vent (manuelle ou météo) pour détecter les manœuvres.
      </p>
    )
  }

  return (
    <>
      <section>
        <h2>Récapitulatif</h2>
        {Object.entries(MANEUVER_NAMES).map(([type, name]) => {
          const summary = summarizeManeuvers(maneuvers, type)
          return (
            <article key={type} className="block">
              <h3>
                {name.many} : {summary.count}
              </h3>
              {summary.count > 0 && (
                <>
                  <div className="stats">
                    <Stat label="Durée moyenne" value={formatSeconds(summary.duration)} />
                    <Stat label="Perte moyenne" value={formatLoss(summary.distanceLost)} />
                    <Stat label="Relance moyenne" value={formatSeconds(summary.recovery)} />
                    <Stat label="Vitesse non retrouvée" value={summary.unrecovered} />
                  </div>
                  <RankingTable {...rankManeuvers(maneuvers, type)} onSeek={onSeek} />
                </>
              )}
            </article>
          )
        })}
        <p className="muted">
          Efficacité classée par distance perdue, séparément pour chaque type. Les mesures
          signalées comme incertaines sont exclues du classement.
        </p>
      </section>

      <section>
        <h2>{detail ? 'Détail des manœuvres' : 'Méthode de mesure'}</h2>
        {detail && maneuvers.length === 0 && <p className="muted">Aucune manœuvre détectée.</p>}
        {(detail ? maneuvers : []).map((item) => (
          <article key={item.t} className="block maneuver">
            <h3>
              {MANEUVER_NAMES[item.type].one} à {formatDuration((item.t - start) / 1000)}
              <small> ({formatTime(item.t)})</small>
            </h3>
            {item.uncertain && (
              <p className="notice">
                Mesure incertaine : à vérifier au replay.{' '}
                <TrackLink className="link" onShow={onSeek} target={maneuverEvent(item)} />
              </p>
            )}
            <div className="stats">
              <Stat label="Durée" value={formatSeconds(item.duration)} />
              <Stat label="Distance perdue" value={formatLoss(item.distanceLost)} />
              <Stat label="Vitesse avant" value={formatSpeed(item.speedBefore)} />
              <Stat label="Vitesse après" value={formatSpeed(item.speedAfter)} />
              <Stat label="Vitesse minimale" value={formatSpeed(item.minSpeed)} />
              <Stat label="Vitesse retrouvée" value={recoveryText(item.recovery)} />
            </div>
            {series && <ManeuverProfile series={series} maneuver={item} />}
            <TrackLink className="wide" onShow={onSeek} target={maneuverEvent(item, MANEUVER_NAMES[item.type].one)}>
              Voir sur le parcours
            </TrackLink>
          </article>
        ))}
        <details className="muted">
          <summary>Méthode</summary>
          <p>
            Changement d'amure entre deux phases stables d'au moins {RULES.stableSeconds} s
            au-dessus de {formatSpeed(RULES.minSpeed)} : virement si le bateau passe face au vent,
            empannage s'il passe vent arrière. Début et fin : écart de {RULES.alignedDegrees}° au
            cap stable. Vitesse avant et après : moyennes sur 5 s. Relance : temps depuis le début
            pour revenir à {RULES.recoveryRatio * 100} % de la vitesse avant, pendant{' '}
            {RULES.recoveryHoldSeconds} s ; 0 s si la vitesse n'est pas descendue sous ce seuil.
            Distance perdue : progression attendue au vent (virement) ou sous le vent (empannage)
            avec la VMG des 10 s précédentes, moins la progression réelle jusqu'à la relance, ou
            sur {RULES.unrecoveredWindowSeconds} s au plus sans relance. Un gain est possible.
            Vitesses sur la surface si un courant est saisi.
          </p>
        </details>
      </section>
    </>
  )
}
