import { CONFIDENCE } from '../../lib/tactics.js'

export const durationLabel = (seconds) => (seconds < 60 ? `${seconds} s` : `${seconds / 60} min`)

export const distanceLabel = (meters) =>
  meters === 1852 ? '1 mille nautique' : meters >= 1000 ? `${meters / 1000} km` : `${meters} m`

// Niveau de confiance d'un résultat : mesuré, probable ou estimation.
export function Confidence({ level }) {
  return (
    <span className={`confidence ${level}`} title={confidenceHint[level]}>
      {CONFIDENCE[level]}
    </span>
  )
}

const confidenceHint = {
  measured: 'Lu directement dans la trace GPS.',
  probable: 'Dépend du vent saisi, de la ligne ou des bouées posées.',
  estimate: "Issu d'un modèle : indicatif, à confirmer au replay.",
}

export function Empty({ children }) {
  return <p className="empty-note">{children}</p>
}

export const NEEDS_WIND =
  'Configurez la direction du vent (manuelle ou météo, dans Vue d’ensemble › Parcours et vent) pour obtenir cette analyse.'
