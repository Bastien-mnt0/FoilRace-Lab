import Icon from './Icon.jsx'

// Zoom, vue d'ensemble du parcours et recentrage sur le bateau : un seul îlot flottant au-dessus de la carte.
export default function MapTools({ onZoom, onRecenter, onCenterBoat }) {
  return (
    <div className="map-tools" role="group" aria-label="Outils de la carte">
      <button aria-label="Zoomer" title="Zoomer" onClick={() => onZoom(1)}>
        <Icon name="plus" size={18} />
      </button>
      <button aria-label="Dézoomer" title="Dézoomer" onClick={() => onZoom(-1)}>
        <Icon name="minus" size={18} />
      </button>
      <button aria-label="Voir tout le parcours" title="Voir tout le parcours" onClick={onRecenter}>
        <Icon name="locate" size={18} />
      </button>
      {onCenterBoat && (
        <button aria-label="Recentrer sur le bateau" title="Recentrer sur le bateau" onClick={onCenterBoat}>
          <Icon name="boat" size={18} />
        </button>
      )}
    </div>
  )
}
