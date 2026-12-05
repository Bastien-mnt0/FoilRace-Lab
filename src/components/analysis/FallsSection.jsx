import { useEffect, useMemo, useState } from 'react'
import EventMap from '../EventMap.jsx'
import EventDetail from '../EventDetail.jsx'
import Pills from '../ui/Pills.jsx'
import Collapsible from '../ui/Collapsible.jsx'
import Icon from '../ui/Icon.jsx'
import Stat from '../Stat.jsx'
import { Empty } from './shared.jsx'
import { CATEGORY_LABELS, CONFIDENCE_LABELS, FALL_PRESETS, FALL_RULES, summarizeFalls } from '../../lib/falls.js'
import { formatPercent, formatSeconds, formatSpeed, formatTime } from '../../lib/format.js'

const FILTERS = [
  ['all', 'Tous'],
  ['fall', 'Chutes probables'],
  ['loss', 'Pertes de vitesse'],
  ['maneuver', 'En manœuvre'],
]
const SORTS = {
  time: ['Chronologique', (a, b) => a.t - b.t],
  cost: ['Plus pénalisants', (a, b) => b.lostMeters - a.lostMeters],
  loss: ['Plus forte perte', (a, b) => b.loss - a.loss],
  low: ['Plus longs à vitesse réduite', (a, b) => b.lowSeconds - a.lowSeconds],
}

export default function FallsSection({ falls, rows, mapCtx, onSelect, selectedId, sensitivity, onSensitivity, hasWind }) {
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState('time')
  const { layers, onToggleLayer } = mapCtx.trackView
  // La carte de cette section montre les événements dès l'ouverture (l'utilisateur peut les masquer ensuite)
  useEffect(() => {
    if (!layers.falls) onToggleLayer('falls')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const summary = useMemo(() => summarizeFalls(falls), [falls])
  const shown = useMemo(
    () => falls.filter((event) => filter === 'all' || event.category === filter).sort(SORTS[sort][1]),
    [falls, filter, sort],
  )
  const selected = falls.find((event) => event.id === selectedId) ?? null
  const worst = Math.max(1, ...shown.map((event) => event.lostMeters))
  const R = FALL_RULES

  return (
    <div className="view falls-view">
      <section className="card pad">
        <h2>Chutes et pertes de vitesse</h2>
        <div className="stats">
          <Stat label="Chutes probables" value={summary.falls} />
          <Stat label="Pertes de vitesse" value={summary.losses} />
          <Stat label="Pertes en manœuvre" value={summary.maneuvers} />
          <Stat label="Distance perdue (total)" hint="Cumul des écarts avec la vitesse d'avant chaque perte" value={`${Math.round(summary.lostMeters)} m`} />
        </div>
        <label className="field">
          <span>Sensibilité de la détection</span>
          <Pills
            label="Sensibilité"
            value={sensitivity}
            onChange={onSensitivity}
            items={Object.entries(FALL_PRESETS).map(([key, preset]) => [key, preset.label])}
          />
        </label>
        {!hasWind && (
          <p className="notice">
            Vent non configuré : les virements et empannages ne sont pas connus, le contexte « manœuvre » est estimé d'après le
            changement de cap seulement.
          </p>
        )}
      </section>

      <div className="event-layout">
        <div className="event-list">
          <Pills label="Type d'événement" value={filter} onChange={setFilter} items={FILTERS} />
          <label className="field sort-field">
            <span>Trier</span>
            <select value={sort} onChange={(event) => setSort(event.target.value)}>
              {Object.entries(SORTS).map(([key, [label]]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>
          {shown.length === 0 && (
            <section className="card pad">
              <Empty>
                {falls.length === 0
                  ? 'Aucune chute ni perte de vitesse importante détectée avec ces réglages. Aucun événement n’est inventé : essayez la sensibilité « Sensible » si vous pensez en avoir manqué.'
                  : 'Aucun événement dans cette catégorie.'}
              </Empty>
            </section>
          )}
          <ul className="maneuver-cards">
            {shown.map((event) => (
              <li key={event.id} className={`maneuver-card fall-card ${event.category}${event.id === selectedId ? ' open' : ''}`}>
                <button className="maneuver-head" aria-pressed={event.id === selectedId} onClick={() => onSelect(event)}>
                  <Icon name="fall" size={18} />
                  <strong>{CATEGORY_LABELS[event.category]}</strong>
                  <span className="muted">{formatTime(event.t)}</span>
                  {event.contextText && <span className="tack-tag">{event.contextText}</span>}
                </button>
                <div className="maneuver-mini">
                  <span>Avant <b>{formatSpeed(event.reference)}</b></span>
                  <span>Min <b>{formatSpeed(event.minimum)}</b></span>
                  <span>Perte <b>{formatSpeed(event.loss)} ({formatPercent(event.lossRatio)})</b></span>
                  <span>Réduite <b>{formatSeconds(event.lowSeconds)}</b></span>
                  <span>Récup. <b>{event.recovery === null ? 'non retrouvée' : formatSeconds(event.recovery)}</b></span>
                  <span>Confiance <b>{CONFIDENCE_LABELS[event.confidence]}</b></span>
                </div>
                <div className="cost-bar" title="Distance perdue" aria-label={`Distance perdue : ${Math.round(event.lostMeters)} m`}>
                  <i style={{ width: `${Math.round((event.lostMeters / worst) * 100)}%` }} />
                  <em>{Math.round(event.lostMeters)} m</em>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="event-side">
          <EventMap ctx={mapCtx} />
          <EventDetail item={selected} rows={rows} falls={falls} onSelect={onSelect} onClear={mapCtx.trackView.onClear} />
        </div>
      </div>

      <Collapsible title="Comment les événements sont détectés" hint="Méthode, seuils et limites">
        <p className="muted">
          La vitesse brute n'est jamais utilisée : une vitesse filtrée est calculée à part (médiane glissante de 3 s), les
          données GPS d'origine ne sont pas modifiées. Pour chaque creux de vitesse, la vitesse « d'avant » est la médiane sur{' '}
          {R.referenceSeconds} s autour du dernier pic des {R.lookBackSeconds} s précédentes (au moins {formatSpeed(R.minCruise)} :
          en dessous, aucun événement). Une décélération qui reste sous {formatPercent(1 - R.lossRatio)} de perte n'est pas signalée.
        </p>
        <ul className="muted">
          <li><b>Chute probable</b> : vitesse minimale ≤ {formatPercent(R.fallRatio)} de la vitesse d'avant (ou ≤ {formatSpeed(R.fallAbsolute)}, ou quasi immobile sur la durée), perte en {R.abruptSeconds} s au plus, au moins {R.fallLowSeconds} s à vitesse réduite, et plusieurs indices concordants (score ≥ 4).</li>
          <li><b>Perte de vitesse</b> : perte importante qui ne remplit pas ces critères (progressive, brève, minimum pas assez bas, fiabilité insuffisante).</li>
          <li><b>Perte en manœuvre</b> : coïncide avec un virement, un empannage, un contournement de bouée ou un changement de cap marqué. Elle ne devient une chute probable que si la vitesse reste très basse au moins {R.maneuverLowSeconds} s.</li>
        </ul>
        <p className="muted">
          Limites : le GPS ne voit qu'une vitesse, une chute n'est donc jamais « confirmée ». Un bruit de position de plusieurs mètres
          fait manquer des chutes (jamais l'inverse en priorité). Les événements autour d'un trou de signal de plus de {R.maxGapSeconds} s,
          ou suivis d'un arrêt de fin de session, sont ignorés plutôt qu'inventés.
        </p>
      </Collapsible>
    </div>
  )
}
