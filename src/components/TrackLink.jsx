import Icon from './ui/Icon.jsx'

// Bouton commun « Voir sur le parcours » : envoie un événement GPS (instant ou intervalle) au gestionnaire de l'analyse,
// qui centre la carte, positionne le replay et met le passage en évidence.
export default function TrackLink({ target, onShow, children = 'Voir sur le parcours', className = '', title }) {
  if (!target || !onShow) return null
  return (
    <button
      type="button"
      className={`track-link${className ? ` ${className}` : ''}`}
      title={title ?? 'Centrer la carte sur ce passage et placer le replay'}
      onClick={() => onShow(target)}
    >
      <Icon name="locate" size={15} />
      {children}
    </button>
  )
}
