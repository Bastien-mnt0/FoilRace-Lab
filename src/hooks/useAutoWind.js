import { useCallback, useEffect, useRef, useState } from 'react'
import { autoWindPatch, fetchAutoWind, needsAutoWind } from '../lib/autoWind.js'

// Échecs de la session, par régate : changer de mode ou de page ne relance pas une requête qui vient d'échouer.
// Le bouton « Réessayer » est le seul moyen de relancer.
const failures = new Map()

// Récupération automatique du vent (mode Basique). `enabled` : le mode Basique est actif.
// Le résultat est enregistré dans la régate comme la météo du mode Avancé (même format, même sauvegarde).
// Retourne { status: 'idle' | 'loading' | 'ready' | 'error', error, retry }.
export function useAutoWind(race, samples, update, enabled) {
  const needed = needsAutoWind(race)
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState(() => ({ status: 'idle', error: failures.get(race.id) ?? '' }))
  const mounted = useRef(true)
  const { id } = race

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (!enabled || !needed) return
    if (failures.has(id)) {
      setState({ status: 'error', error: failures.get(id) })
      return
    }
    setState({ status: 'loading', error: '' })
    fetchAutoWind(samples).then(
      (weather) => {
        // Si des relevés ont été chargés entre-temps (mode Avancé), ils sont conservés tels quels.
        update((current) => (current.weather ? {} : autoWindPatch(current, weather)))
        if (mounted.current) setState({ status: 'ready', error: '' })
      },
      (failure) => {
        failures.set(id, failure.message)
        if (mounted.current) setState({ status: 'error', error: failure.message })
      },
    )
  }, [enabled, needed, id, samples, update, attempt])

  const retry = useCallback(() => {
    failures.delete(id)
    setAttempt((value) => value + 1)
  }, [id])

  const status = !needed ? 'ready' : enabled && state.status === 'idle' ? 'loading' : state.status
  return { status, error: state.error, retry }
}
