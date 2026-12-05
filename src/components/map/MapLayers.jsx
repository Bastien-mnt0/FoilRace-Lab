import { useState } from 'react'
import Icon from '../ui/Icon.jsx'
import { customScale, legendStops } from '../../lib/speedColor.js'
import { KNOTS_PER_MS } from '../../lib/geo.js'

// Calques de la carte : coloration selon la vitesse, chutes, manœuvres. Un bouton = un calque (aria-pressed).
export function LayerButtons({ layers, onToggle, counts }) {
  const items = [
    ['speed', 'palette', 'Colorer la trace selon la vitesse', 'Vitesse', null],
    ['falls', 'fall', 'Afficher les chutes', 'Chutes', counts.falls],
    ['maneuvers', 'maneuver', 'Afficher les manœuvres', 'Manœuvres', counts.maneuvers],
  ]
  return (
    <div className="map-layers" role="group" aria-label="Calques de la carte">
      {items.map(([key, icon, label, short, count]) => (
        <button
          key={key}
          className={`layer-btn${layers[key] ? ' on' : ''}`}
          aria-pressed={Boolean(layers[key])}
          aria-label={label}
          title={label}
          onClick={() => onToggle(key)}
        >
          <Icon name={icon} size={19} />
          <span className="layer-text">{short}</span>
          {count ? <b className="layer-count">{count}</b> : null}
        </button>
      ))}
    </div>
  )
}

const toKnots = (ms) => Math.round(ms * KNOTS_PER_MS * 10) / 10

// Légende de l'échelle de vitesse (nœuds) avec réglage automatique ou personnalisé.
export function SpeedLegend({ scale, custom, onScale }) {
  // Trois états : complète (par défaut), compacte (barre de couleurs seule), réduite en pastille ; toujours fermable.
  const [mode, setMode] = useState('full')
  const [editing, setEditing] = useState(false)
  const [low, setLow] = useState('')
  const [high, setHigh] = useState('')
  const [error, setError] = useState('')
  if (mode === 'hidden') {
    return (
      <button className="legend-pill" onClick={() => setMode('compact')} aria-label="Afficher la légende des vitesses">
        <Icon name="palette" size={16} /> Vitesse (nd)
      </button>
    )
  }
  if (!scale) {
    return (
      <div className="speed-legend" role="note">
        <div className="legend-head">
          <strong>Vitesse (nd)</strong>
          <button className="legend-close" aria-label="Fermer la légende" onClick={() => setMode('hidden')}>
            <Icon name="x" size={16} />
          </button>
        </div>
        <span className="muted">Trace trop courte pour établir une échelle.</span>
      </div>
    )
  }
  const stops = legendStops(scale)
  const gradient = `linear-gradient(90deg, ${stops.map((s) => `${s.color} ${Math.round(s.ratio * 100)}%`).join(', ')})`
  const open = () => {
    setLow(String(toKnots(scale.min)))
    setHigh(String(toKnots(scale.max)))
    setError('')
    setEditing(true)
  }
  const apply = () => {
    const next = customScale(low.replace(',', '.'), high.replace(',', '.'))
    if (!next) {
      setError('Minimum ≥ 0 et écart d’au moins 1 nd.')
      return
    }
    onScale(next)
    setEditing(false)
  }
  return (
    <div className="speed-legend" role="group" aria-label="Légende de la coloration selon la vitesse">
      <div className="legend-head">
        <strong>Vitesse (nd)</strong>
        {mode === 'full' && <span className="legend-mode">{custom ? 'Échelle personnalisée' : 'Échelle automatique'}</span>}
        <span className="legend-buttons">
          <button
            className="legend-close"
            aria-label={mode === 'full' ? 'Réduire la légende' : 'Afficher le détail de la légende'}
            aria-expanded={mode === 'full'}
            onClick={() => setMode(mode === 'full' ? 'compact' : 'full')}
          >
            <Icon name="chevron-down" size={16} />
          </button>
          <button className="legend-close" aria-label="Fermer la légende" onClick={() => setMode('hidden')}>
            <Icon name="x" size={16} />
          </button>
        </span>
      </div>
      <div className="legend-bar" style={{ background: gradient }} aria-hidden="true" />
      <div className="legend-ticks" aria-hidden="true">
        {stops.map((s) => (
          <span key={s.ratio}>{Math.round(s.knots * 10) / 10 >= 10 ? Math.round(s.knots) : s.knots.toFixed(1).replace('.', ',')}</span>
        ))}
      </div>
      {mode === 'full' && (
      <>
      <p className="legend-text">
        De {toKnots(scale.min).toString().replace('.', ',')} nd (bleu foncé) à {toKnots(scale.max).toString().replace('.', ',')} nd
        (jaune), nœuds. {custom ? '' : 'Percentiles 5 à 95 % des vitesses de la régate.'}
      </p>
      {editing ? (
        <div className="legend-edit">
          <label>
            Min
            <input inputMode="decimal" value={low} onChange={(event) => setLow(event.target.value)} aria-label="Vitesse minimale de l'échelle, en nœuds" />
          </label>
          <label>
            Max
            <input inputMode="decimal" value={high} onChange={(event) => setHigh(event.target.value)} aria-label="Vitesse maximale de l'échelle, en nœuds" />
          </label>
          <button onClick={apply}>Appliquer</button>
          <button className="ghost" onClick={() => setEditing(false)}>Annuler</button>
          {error && <p className="notice">{error}</p>}
        </div>
      ) : (
        <div className="legend-actions">
          <button className="link" onClick={open}>Personnaliser</button>
          {custom && (
            <button className="link" onClick={() => onScale(null)}>
              Automatique
            </button>
          )}
        </div>
      )}
      </>
      )}
    </div>
  )
}
