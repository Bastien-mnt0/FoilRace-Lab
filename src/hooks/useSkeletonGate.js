import { useEffect, useRef, useState } from 'react'
import { skeletonHidden, skeletonOnScreen, skeletonShown } from '../lib/skeletonGate.js'

// Chargement rapide : pas de squelette. Il n'apparaît qu'après DELAY ms de chargement, et une fois affiché
// il reste au moins MIN ms (sinon il clignoterait juste avant le contenu).
export const SKELETON_DELAY = 200
export const SKELETON_MIN = 400

// Renvoie null (contenu prêt), 'wait' (chargement en cours, squelette pas encore affiché : ne rien dessiner
// de trompeur) ou 'show' (afficher le squelette).
export function useSkeletonGate(loading, { delay = SKELETON_DELAY, min = SKELETON_MIN } = {}) {
  const [visible, setVisible] = useState(() => loading && skeletonOnScreen())
  // Squelette repris d'un autre déjà affiché (démarrage, chargement de page) : il a déjà été visible assez
  // longtemps, il part dès que les données sont prêtes au lieu de se prolonger.
  const since = useRef(visible ? -Infinity : 0)

  useEffect(() => {
    if (!visible) return undefined
    skeletonShown()
    return skeletonHidden
  }, [visible])

  useEffect(() => {
    if (loading && !visible) {
      const timer = setTimeout(() => {
        since.current = performance.now()
        setVisible(true)
      }, delay)
      return () => clearTimeout(timer)
    }
    if (!loading && visible) {
      const timer = setTimeout(() => setVisible(false), Math.max(0, min - (performance.now() - since.current)))
      return () => clearTimeout(timer)
    }
    return undefined
  }, [loading, visible, delay, min])

  if (visible) return 'show'
  return loading ? 'wait' : null
}
