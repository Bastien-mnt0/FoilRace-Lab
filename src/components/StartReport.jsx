import Stat from './Stat.jsx'
import { formatSpeed, formatTime } from '../lib/format.js'

export default function StartReport({ analysis, onSeek }) {
  const { line, signal } = analysis

  return (
    <section>
      <h2>Ligne de départ</h2>
      {signal === null && (
        <p className="notice">
          Signal de départ non réglé : le premier franchissement de la trace est retenu, ce qui
          peut correspondre à l'échauffement.
        </p>
      )}
      {line.early && (
        <p className="notice">Côté parcours au signal : départ anticipé probable.</p>
      )}
      {!line.directionChecked && (
        <p className="muted">
          Sens non vérifiable : ajoutez une première bouée située hors de l'axe de la ligne.
        </p>
      )}
      {!line.passage ? (
        <p className="muted">Aucun franchissement valable détecté.</p>
      ) : (
        <>
          <div className="stats">
            <Stat label="Franchissement" value={formatTime(line.passage.t)} />
            <Stat
              label="Délai après signal"
              value={line.delay === null ? '—' : `${line.delay.toFixed(1).replace('.', ',')} s`}
            />
            <Stat label="Vitesse sur la ligne" value={formatSpeed(line.speed)} />
          </div>
          <button className="wide" onClick={() => onSeek(line.passage.t)}>
            Voir le départ
          </button>
        </>
      )}
    </section>
  )
}
