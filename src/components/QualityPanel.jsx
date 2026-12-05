import Stat from './Stat.jsx'
import TrackLink from './TrackLink.jsx'
import { intervalEvent } from '../lib/events.js'
import RangeInput from './ui/RangeInput.jsx'
import { qualityLevel } from '../lib/quality.js'
import { INTERRUPTION_REASONS } from '../lib/labels.js'
import { formatNumber, formatSeconds, formatTime } from '../lib/format.js'

const LIMIT = 15
const LEVEL_CLASS = {
  'À prendre avec prudence': 'caution',
  'Anomalies à vérifier': 'check',
  'Aucune anomalie détectée': 'good',
}

function Events({ title, items, describe, time, span, onSeek }) {
  if (!items.length) return null
  return (
    <article className="block">
      <h3>
        {title} ({items.length})
      </h3>
      <ul className="list">
        {items.slice(0, LIMIT).map((item, i) => (
          <li key={i}>
            <button className="link" onClick={() => onSeek(time(item))}>
              {formatTime(time(item))}
            </button>
            <TrackLink className="link" onShow={onSeek} target={span ? span(item) : time(item)} />
            <span className="grow">{describe(item)}</span>
          </li>
        ))}
      </ul>
      {items.length > LIMIT && <p className="muted">{items.length - LIMIT} autre(s) non affiché(s).</p>}
    </article>
  )
}

export default function QualityPanel({ quality, warnings, uncertainty, update, onSeek }) {
  return (
    <>
      <section>
        <h2>Calculs potentiellement imprécis</h2>
        <label className="field">
          <span>Incertitude de position supposée : {uncertainty} m</span>
          <RangeInput
            aria-label="Incertitude de position"
            min="3"
            max="30"
            value={uncertainty}
            onChange={(event) => update({ gpsUncertainty: Number(event.target.value) })}
          />
        </label>
        <p className="muted">
          Cette marge est une hypothèse réglable couvrant le GPS et le placement des bouées et des
          lignes. Elle n'est pas mesurée et ne modifie aucun résultat.
        </p>
        {warnings.length === 0 ? (
          <p className="muted">Aucune alerte sur les passages avec cette marge.</p>
        ) : (
          <ul className="list warnings">
            {warnings.map((warning, i) => (
              <li key={i}>
                <span className="grow">
                  <b>{warning.subject}</b> : {warning.message}
                </span>
                {warning.t !== null && (
                  <TrackLink onShow={onSeek} target={intervalEvent('quality', warning.t - 5000, warning.t + 5000, warning.subject)} />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h2>Qualité de la trace</h2>
        <p className={`quality-level ${LEVEL_CLASS[qualityLevel(quality)]}`}>{qualityLevel(quality)}</p>
        <div className="stats">
          <Stat label="Points lus" value={quality.total} />
          <Stat label="Écartés à l'import" value={quality.ignoredAtImport} />
          <Stat label="Intervalle médian" value={formatSeconds(quality.medianInterval)} />
          <Stat label="Interruptions" value={quality.interruptions.length} />
          <Stat label="Points aberrants" value={quality.outliers.length} />
          <Stat label="Horodatages en double" value={quality.duplicates} />
          <Stat label="Retours en arrière" value={quality.outOfOrder} />
          <Stat label="HDOP supérieur à 5" value={quality.weakSignal ?? 'Non fourni'} />
        </div>
        {quality.sparse && (
          <p className="notice">Points espacés : manœuvres et passages sont peu précis.</p>
        )}
        <Events
          title="Interruptions"
          items={quality.interruptions}
          time={(item) => item.from}
          describe={(item) => `${formatSeconds(item.seconds)}, ${INTERRUPTION_REASONS[item.reason]}`}
          onSeek={onSeek}
        />
        <Events
          title="Trous de réception"
          items={quality.holes}
          time={(item) => item.from}
          describe={(item) => `${formatSeconds(item.seconds)} sans point`}
          onSeek={onSeek}
        />
        <Events
          title="Positions figées"
          items={quality.frozen}
          time={(item) => item.from}
          span={(item) => intervalEvent('quality', item.from, item.from + item.seconds * 1000, 'Position figée')}
          describe={(item) => `position identique pendant ${formatSeconds(item.seconds)}`}
          onSeek={onSeek}
        />
        <Events
          title="Points aberrants écartés"
          items={quality.outliers}
          time={(item) => item.t}
          describe={(item) => `${item.lat.toFixed(5)}, ${item.lon.toFixed(5)}`}
          onSeek={onSeek}
        />
        <Events
          title="Positions isolées suspectes (conservées)"
          items={quality.spikes}
          time={(item) => item.t}
          describe={(item) => `écart de ${formatNumber(item.offset, 0)} m par rapport aux points voisins`}
          onSeek={onSeek}
        />
      </section>
    </>
  )
}
