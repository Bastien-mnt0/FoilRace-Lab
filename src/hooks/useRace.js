import { useCallback, useEffect, useRef, useState } from 'react'
import { getRace, saveRace } from '../lib/storage.js'
import { upgradeRace } from '../lib/race.js'

export function useRace(id) {
  const [race, setRace] = useState()
  const [error, setError] = useState('')
  const latest = useRef()

  useEffect(() => {
    let active = true
    getRace(id)
      .then((found) => {
        if (!active) return
        latest.current = found ? upgradeRace(found) : null
        setRace(latest.current)
      })
      .catch(() => active && setError('Impossible de lire le stockage du navigateur.'))
    return () => {
      active = false
    }
  }, [id])

  const update = useCallback((change) => {
    const next = {
      ...latest.current,
      ...(typeof change === 'function' ? change(latest.current) : change),
    }
    latest.current = next
    setRace(next)
    saveRace(next)
      .then(() => setError(''))
      .catch(() => setError('La sauvegarde a échoué : stockage plein ou bloqué.'))
  }, [])

  return { race, error, update }
}
