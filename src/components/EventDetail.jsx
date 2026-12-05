import Stat from './Stat.jsx'
import TrackLink from './TrackLink.jsx'
import { RATING_LABELS } from '../lib/maneuverView.js'
import { CATEGORY_LABELS, CONFIDENCE_LABELS } from '../lib/falls.js'
import { MANEUVER_NAMES, recoveryText } from '../lib/labels.js'
import { formatLoss, formatPercent, formatSeconds, formatSpeed, formatTime } from '../lib/format.js'

const coords = (point) => `${point.lat.toFixed(5).replace('.', ',')}, ${point.lon.toFixed(5).replace('.', ',')}`

export function ManeuverStats({ row }) {
  return (
    <div className="stats">
      <Stat label="Heure" value={formatTime(row.t)} />
      <Stat label="Durée" value={formatSeconds(row.duration)} />
      <Stat label="Vitesse avant" value={formatSpeed(row.speedBefore)} />
      <Stat label="Vitesse minimale" value={formatSpeed(row.minSpeed)} />
      <Stat label="Vitesse après" value={formatSpeed(row.speedAfter)} />
      <Stat label="Perte de vitesse" value={row.drop === null ? '—' : `${formatSpeed(row.drop)} · ${formatPercent(row.dropRatio)}`} />
      <Stat label="Retour à la vitesse" hint="Temps pour revenir à 95 % de la vitesse d'avant" value={recoveryText(row.recovery)} />
      <Stat label="Distance perdue" value={formatLoss(row.distanceLost)} />
      {row.rating && <Stat label="Efficacité" hint="Distance perdue comparée aux autres manœuvres du même type" value={RATING_LABELS[row.rating]} />}
    </div>
  )
}

export function FallStats({ event }) {
  return (
    <div className="stats">
      <Stat label="Heure" value={formatTime(event.t)} />
      <Stat label="Position GPS" value={coords(event.position)} />
      <Stat label="Vitesse avant" value={formatSpeed(event.reference)} />
      <Stat label="Vitesse minimale" value={formatSpeed(event.minimum)} />
      <Stat label="Perte" value={formatSpeed(event.loss)} />
      <Stat label="Perte en %" value={formatPercent(event.lossRatio)} />
      <Stat label="Durée de décélération" value={formatSeconds(event.decelSeconds)} />
      <Stat label="Temps à vitesse réduite" hint="Sous la moitié de la vitesse d'avant" value={formatSeconds(event.lowSeconds)} />
      <Stat label="Durée de récupération" hint="Du minimum au retour à 85 % de la vitesse d'avant" value={event.recovery === null ? 'Non retrouvée' : formatSeconds(event.recovery)} />
      <Stat label="Vitesse retrouvée" value={formatSpeed(event.speedAfter)} />
      <Stat label="Distance perdue" hint="Écart avec la vitesse d'avant, intégré sur la durée de la perte" value={`${Math.round(event.lostMeters)} m`} />
      <Stat label="Confiance" value={CONFIDENCE_LABELS[event.confidence]} />
    </div>
  )
}

// Fiche de l'élément sélectionné sur la carte (manœuvre ou chute), avec le lien vers l'élément lié.
export default function EventDetail({ item, rows, falls, onSelect, onClear }) {
  if (!item) return null
  const isFall = item.kind === 'fall'
  const linkedRow = isFall && item.context?.maneuverId ? rows.find((row) => row.id === item.context.maneuverId) : null
  const linkedFall = !isFall ? falls.find((event) => event.context?.maneuverId === item.id) : null
  return (
    <section className="card pad event-detail" aria-live="polite">
      <div className="event-detail-head">
        <h2>
          {isFall ? CATEGORY_LABELS[item.category] : item.event.label}
          <small> · {formatTime(item.t)}</small>
        </h2>
        <button className="link" onClick={onClear}>Vue générale</button>
      </div>
      {isFall && item.contextText && <p className="muted">Pendant un {item.contextText}.</p>}
      {isFall ? <FallStats event={item} /> : <ManeuverStats row={item} />}
      {item.uncertain && <p className="notice">Mesure incertaine (trace clairsemée ou cap instable).</p>}
      {linkedRow && (
        <p className="callout">
          Coïncide avec le {MANEUVER_NAMES[linkedRow.type].one.toLowerCase()} n° {linkedRow.number} ({formatSeconds(linkedRow.duration)}, minimum {formatSpeed(linkedRow.minSpeed)}).{' '}
          <TrackLink className="link" onShow={onSelect} target={linkedRow.event}>Voir la manœuvre</TrackLink>
        </p>
      )}
      {linkedFall && (
        <p className="callout">
          {CATEGORY_LABELS[linkedFall.category]} détectée pendant cette manœuvre (minimum {formatSpeed(linkedFall.minimum)}).{' '}
          <TrackLink className="link" onShow={onSelect} target={linkedFall}>Voir l'événement</TrackLink>
        </p>
      )}
    </section>
  )
}
