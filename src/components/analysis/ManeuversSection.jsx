import { useMemo } from 'react'
import Stat from '../Stat.jsx'
import ManeuversPanel from '../ManeuversPanel.jsx'
import { Confidence, Empty, NEEDS_WIND } from './shared.jsx'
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

export default function ManeuversSection({ result, onShow }) {
  const { maneuvers, samples, conditions, analysis } = result
  const series = useMemo(() => (maneuvers ? waterSeries(samples, conditions) : null), [maneuvers, samples, conditions])
  if (!maneuvers) {
    return (
      <div className="view">
        <section className="card pad">
          <Empty>{NEEDS_WIND}</Empty>
        </section>
      </div>
    )
  }
  return (
    <div className="view">
      <BySide maneuvers={maneuvers} />
      <section className="card pad panel-flat">
        <ManeuversPanel maneuvers={maneuvers} start={analysis.start} onSeek={onShow} series={series} />
      </section>
    </div>
  )
}
