import Icon from './Icon.jsx'

// Zoom et recentrage : un seul îlot flottant au-dessus de la carte.
export default function MapTools({ onZoom, onRecenter }) {
  return (
    <div className="map-tools" role="group" aria-label="Outils de la carte">
      <button aria-label="Zoomer" title="Zoomer" onClick={() => onZoom(1)}>
        <Icon name="plus" size={18} />
      </button>
      <button aria-label="Dézoomer" title="Dézoomer" onClick={() => onZoom(-1)}>
        <Icon name="minus" size={18} />
      </button>
      <button aria-label="Recentrer la carte" title="Recentrer" onClick={onRecenter}>
        <Icon name="locate" size={18} />
      </button>
    </div>
  )
}
