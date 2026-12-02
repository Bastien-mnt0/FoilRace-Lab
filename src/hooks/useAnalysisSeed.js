import { useEffect, useRef, useState } from 'react'
import { ANALYSIS_VERSION, analysisKey } from '../lib/cloud/codec.js'

// En dessous de ce nombre de points, le calcul sur le fil principal est plus rapide que le démarrage d'un worker.
export const WORKER_MIN_POINTS = 8000

// Prépare l'analyse d'une régate AVANT l'affichage de la page :
//  - résultat déjà sauvegardé pour ces données exactes : réutilisé (aucun calcul) ;
//  - grosse trace : calculé dans un Web Worker, pendant que la page affiche son squelette ;
//  - petite trace (ou worker indisponible) : calculé sur le fil principal à l'affichage, comme avant.
// Renvoie { ready, computing, seed } ; `seed` se passe à useAnalysisBundle. Ne s'exécute qu'une fois, au chargement
// de la régate : les modifications ultérieures passent par le calcul habituel de useAnalysisBundle.
export function useAnalysisSeed(race, cached) {
  const [state, setState] = useState({ ready: false, computing: false, seed: null })
  const latest = useRef({ race, cached })
  latest.current = { race, cached }
  const loaded = race !== undefined && cached !== undefined

  useEffect(() => {
    if (!loaded) return undefined
    const { race: current, cached: saved } = latest.current
    if (!current) {
      setState({ ready: true, computing: false, seed: null })
      return undefined
    }
    const key = analysisKey(current)
    if (saved && saved.key === key && saved.version === ANALYSIS_VERSION) {
      setState({ ready: true, computing: false, seed: saved })
      return undefined
    }
    if (current.points.length < WORKER_MIN_POINTS || typeof Worker === 'undefined') {
      setState({ ready: true, computing: false, seed: null })
      return undefined
    }

    let worker
    let cancelled = false
    const finish = (seed) => {
      worker?.terminate()
      if (!cancelled) setState({ ready: true, computing: false, seed })
    }
    setState({ ready: false, computing: true, seed: null })
    try {
      worker = new Worker(new URL('../workers/analysis.worker.js', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) =>
        finish(data.type === 'done' ? { id: current.id, key, version: ANALYSIS_VERSION, packed: data.packed, fresh: true } : null)
      worker.onerror = (event) => {
        event.preventDefault?.()
        finish(null) // repli : calcul sur le fil principal
      }
      worker.postMessage({ race: current })
    } catch {
      finish(null)
    }
    return () => {
      cancelled = true
      worker?.terminate()
    }
  }, [loaded])

  return state
}
