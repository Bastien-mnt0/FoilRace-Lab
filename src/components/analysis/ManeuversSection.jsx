import { useMemo, useState } from 'react'
import Stat from '../Stat.jsx'
import ManeuversPanel from '../ManeuversPanel.jsx'
import { Confidence, Empty, NEEDS_WIND } from './shared.jsx'
import EventMap from '../EventMap.jsx'
import EventDetail from '../EventDetail.jsx'
import Pills from '../ui/Pills.jsx'
import Collapsible from '../ui/Collapsible.jsx'
import Icon from '../ui/Icon.jsx'
import ManeuverProfile from '../charts/ManeuverProfile.jsx'
import { RATING_LABELS, SORTS, highlights } from '../../lib/maneuverView.js'
import { CATEGORY_LABELS } from '../../lib/falls.js'
import { fallsByManeuver } from '../../lib/falls.js'
import { formatPercent, formatTime } from '../../lib/format.js'
import { recoveryText } from '../../lib/labels.js'
import { waterSeries } from '../../lib/maneuvers.js'
import { MANEUVER_NAMES } from '../../lib/labels.js'
import { formatDistance, formatLoss, formatSeconds, formatSpeed } from '../../lib/format.js'

const avg = (values) => {
  const list = values.filter(Number.isFinite)
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null
}

function BySide({ maneuvers }) {
  return (
    <>
      {Object.entries(MANEUVER_NAMES).map(([type, name]) => {
        const list = maneuvers.filter((m) => m.type === type && !m.uncertain)
        if (!list.length) return null
        const sides = [['port', 'Entrée bâbord'], ['starboard', 'Entrée tribord']].map(([key, label]) => {
          const group = list.filter((m) => m.entryTack === key)
          return {
            key,
            label,
            count: group.length,
            loss: avg(group.map((m) => m.distanceLost)),
            minSpeed: avg(group.map((m) => m.minSpeed)),
            duration: avg(group.map((m) => m.duration)),
            entry: avg(group.map((m) => m.speedBefore)),
            exit: avg(group.map((m) => m.speedAfter)),
          }
        })
        const [a, b] = sides
        return (
          <section key={type} className="card pad">
            <h2>{name.many} par amure</h2>
            <div className="versus">
              {sides.map((side) => (
                <div key={side.key} className={`versus-col ${side.key}`}>
                  <h3>
                    {side.label} <small>({side.count})</small>
                  </h3>
                  <Stat label="Vitesse d'entrée" value={side.count ? formatSpeed(side.entry) : '—'} />
                  <Stat label="Vitesse minimale" value={side.count ? formatSpeed(side.minSpeed) : '—'} />
                  <Stat label="Vitesse de sortie" value={side.count ? formatSpeed(side.exit) : '—'} />
                  <Stat label="Durée" value={side.count ? formatSeconds(side.duration) : '—'} />
                  <Stat label="Perte moyenne" value={side.count ? formatLoss(side.loss) : '—'} />
                </div>
              ))}
            </div>
            {a.count >= 2 && b.count >= 2 && a.loss !== null && b.loss !== null ? (
              <p className="callout">
                <Confidence level="probable" />
                Écart de perte moyenne : {formatDistance(Math.abs(a.loss - b.loss))} en défaveur de
                l'entrée {a.loss > b.loss ? 'bâbord' : 'tribord'}.
              </p>
            ) : (
              <Empty>Au moins 2 mesures fiables par amure sont nécessaires pour comparer.</Empty>
            )}
          </section>
        )
      })}
    </>
  )
}

const COLUMNS = [
  ['time', 'Heure'],
  ['duration', 'Durée'],
  [null, 'Entrée'],
  [null, 'Minimale'],
  ['exit', 'Sortie'],
  ['drop', 'Perte'],
  ['recovery', 'Relance'],
  ['lost', 'Distance perdue'],
]

// Comparaison des manœuvres d'une même catégorie : colonnes triables, meilleure et pire valeur repérées.
function Comparison({ rows, selectedId, onSelect }) {
  const [sort, setSort] = useState('time')
  const best = useMemo(() => highlights(rows), [rows])
  const sorted = useMemo(() => [...rows].sort(SORTS[sort]), [rows, sort])
  const maxDrop = Math.max(0.1, ...rows.map((row) => row.drop ?? 0))
  const mark = (row) => {
    const tags = []
    if (best.fastest?.id === row.id) tags.push('plus rapide')
    if (best.biggestDrop?.id === row.id) tags.push('plus forte perte de vitesse')
    if (best.slowestRecovery?.id === row.id) tags.push('relance la plus longue')
    if (best.mostLost?.id === row.id) tags.push('plus de distance perdue')
    return tags
  }
  if (rows.length < 2) return <Empty>Au moins 2 manœuvres sont nécessaires pour comparer.</Empty>
  return (
    <>
      <div className="scroll">
        <table className="compare-table">
          <thead>
            <tr>
              <th>N°</th>
              {COLUMNS.map(([key, label]) => (
                <th key={label}>
                  {key ? (
                    <button className="link" aria-pressed={sort === key} onClick={() => setSort(key)} title="Trier par cette colonne">
                      {label}
                      {sort === key ? ' ▾' : ''}
                    </button>
                  ) : (
                    label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <tr key={row.id} className={row.id === selectedId ? 'selected' : ''} onClick={() => onSelect(row)}>
                <th scope="row">
                  <button className="link" onClick={() => onSelect(row)}>{row.number}</button>
                </th>
                <td>{formatTime(row.t)}</td>
                <td className={best.fastest?.id === row.id ? 'best' : best.longest?.id === row.id ? 'worst' : ''}>{formatSeconds(row.duration)}</td>
                <td>{formatSpeed(row.speedBefore)}</td>
                <td>{formatSpeed(row.minSpeed)}</td>
                <td className={best.bestExit?.id === row.id ? 'best' : ''}>{formatSpeed(row.speedAfter)}</td>
                <td className={best.biggestDrop?.id === row.id ? 'worst' : ''}>
                  <span className="bar" style={{ width: `${Math.round(((row.drop ?? 0) / maxDrop) * 100)}%` }} aria-hidden="true" />
                  {row.drop === null ? '—' : formatSpeed(row.drop)}
                </td>
                <td className={best.slowestRecovery?.id === row.id ? 'worst' : ''}>{recoveryText(row.recovery)}</td>
                <td className={best.mostLost?.id === row.id ? 'worst' : ''}>{formatLoss(row.distanceLost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="muted compare-notes">
        {sorted.filter((row) => mark(row).length).map((row) => (
          <li key={row.id}>n° {row.number} ({formatTime(row.t)}) : {mark(row).join(', ')}.</li>
        ))}
      </ul>
      <p className="muted">
        Vert : meilleure valeur, rouge : plus défavorable, parmi les mesures fiables. Perte = vitesse avant moins vitesse minimale.
        Les mesures incertaines ne sont pas mises en avant.
      </p>
    </>
  )
}

export default function ManeuversSection({ result, rows, falls, mapCtx, onSelect, selectedId }) {
  const { maneuvers, samples, conditions, analysis } = result
  const [type, setType] = useState('tack')
  const series = useMemo(() => (maneuvers ? waterSeries(samples, conditions) : null), [maneuvers, samples, conditions])
  const fallsAt = useMemo(() => fallsByManeuver(falls), [falls])
  if (!maneuvers) {
    return (
      <div className="view">
        <section className="card pad">
          <Empty>{NEEDS_WIND}</Empty>
        </section>
      </div>
    )
  }
  const list = rows[type]
  const all = [...rows.tack, ...rows.gybe]
  const index = list.findIndex((row) => row.id === selectedId)
  const selected = index === -1 ? null : list[index]
  const go = (step) => onSelect(list[(index + step + list.length) % list.length])
  const names = MANEUVER_NAMES[type]
  return (
    <div className="view maneuvers-view">
      <Pills
        label="Catégorie de manœuvre"
        value={type}
        onChange={setType}
        items={[
          ['tack', `Virements de bord (${rows.tack.length})`],
          ['gybe', `Empannages (${rows.gybe.length})`],
        ]}
      />
      <div className="event-layout">
        <div className="event-list">
          {selected && (
            <div className="step-bar" role="group" aria-label="Parcourir les manœuvres">
              <button onClick={() => go(-1)} aria-label="Manœuvre précédente" disabled={list.length < 2}>
                <Icon name="chevron-left" size={18} /> Précédente
              </button>
              <span>{selected.number} / {list.length}</span>
              <button onClick={() => go(1)} aria-label="Manœuvre suivante" disabled={list.length < 2}>
                Suivante <Icon name="chevron-right" size={18} />
              </button>
            </div>
          )}
          {list.length === 0 && (
            <section className="card pad">
              <Empty>Aucun {names.one.toLowerCase()} détecté sur cette trace.</Empty>
            </section>
          )}
          <ul className="maneuver-cards">
            {list.map((row) => {
              const fall = fallsAt.get(row.id)
              const open = row.id === selectedId
              return (
                <li key={row.id} className={`maneuver-card${open ? ' open' : ''}${row.uncertain ? ' uncertain' : ''}`}>
                  <button className="maneuver-head" aria-expanded={open} onClick={() => onSelect(row)}>
                    <strong>{names.one} n° {row.number}</strong>
                    <span className="muted">{formatTime(row.t)}</span>
                    <span className="tack-tag">{row.entryTack === 'port' ? 'Bâbord' : 'Tribord'}</span>
                    {row.rating && <span className={`rating ${row.rating}`}>{RATING_LABELS[row.rating]}</span>}
                    {row.uncertain && <span className="rating unsure">Incertaine</span>}
                    {fall && <span className="rating costly">{CATEGORY_LABELS[fall.category]}</span>}
                  </button>
                  <div className="maneuver-mini">
                    <span>Durée <b>{formatSeconds(row.duration)}</b></span>
                    <span>Avant <b>{formatSpeed(row.speedBefore)}</b></span>
                    <span>Min <b>{formatSpeed(row.minSpeed)}</b></span>
                    <span>Après <b>{formatSpeed(row.speedAfter)}</b></span>
                    <span>Perte <b>{row.drop === null ? '—' : `${formatSpeed(row.drop)} (${formatPercent(row.dropRatio)})`}</b></span>
                    <span>Relance <b>{recoveryText(row.recovery)}</b></span>
                  </div>
                  {open && series && <ManeuverProfile series={series} maneuver={row} defaultOpen />}
                </li>
              )
            })}
          </ul>
        </div>
        <div className="event-side">
          <EventMap ctx={mapCtx} />
          <EventDetail item={selected} rows={all} falls={falls} onSelect={onSelect} onClear={mapCtx.trackView.onClear} />
        </div>
      </div>
      <section className="card pad">
        <h2>Comparer les {names.many.toLowerCase()}</h2>
        <Comparison rows={list} selectedId={selectedId} onSelect={onSelect} />
      </section>
      <BySide maneuvers={maneuvers} />
      <Collapsible title="Récapitulatif, classement et méthode" hint="Moyennes, meilleurs et pires">
        <ManeuversPanel maneuvers={maneuvers} start={analysis.start} onSeek={(target) => onSelect(target)} series={series} detail={false} />
      </Collapsible>
    </div>
  )
}
