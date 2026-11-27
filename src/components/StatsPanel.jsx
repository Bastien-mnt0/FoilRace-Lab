import Stat from './Stat.jsx'
import { formatDistance, formatDuration, formatSpeed } from '../lib/format.js'

export default function StatsPanel({ stats, ignored }) {
  return (
    <section>
      <h2>Trace complète</h2>
      <div className="stats">
        <Stat label="Distance" value={formatDistance(stats.distance)} />
        <Stat label="Durée totale" value={formatDuration(stats.duration)} />
        <Stat label="Temps enregistré" value={formatDuration(stats.recorded)} />
        <Stat label="Temps en mouvement" hint="Au-dessus de 1 m/s" value={formatDuration(stats.moving)} />
        <Stat label="Vitesse moyenne" value={formatSpeed(stats.averageSpeed)} />
        <Stat label="Moyenne en mouvement" value={formatSpeed(stats.movingSpeed)} />
        <Stat label="Max (lissée 3 s)" value={formatSpeed(stats.maxSpeed)} />
        <Stat label="Meilleure moyenne 10 s" value={formatSpeed(stats.best10)} />
      </div>
      {ignored > 0 && (
        <p className="muted">
          {ignored} point(s) écarté(s) : incomplets, en doublon ou aberrants.
        </p>
      )}
    </section>
  )
}
