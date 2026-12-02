import { useEffect, useRef, useState } from 'react'
import { getRace } from '../lib/storage.js'
import { upgradeRace } from '../lib/race.js'

// Charge les régates complètes (avec leurs traces) d'une sélection, à la demande et une seule fois chacune.
// Les listes affichent des résumés légers ; seules les régates cochées sont relues.
// Renvoie { loaded: Map(id → régate), pending: nombre en cours de lecture, failed: lecture impossible }.
export function useLoadedRaces(ids) {
  const cache = useRef(new Map())
  const requested = useRef(new Set())
  const [, refresh] = useState(0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    for (const id of ids) {
      if (requested.current.has(id)) continue
      requested.current.add(id)
      getRace(id).then(
        (race) => {
          if (race) cache.current.set(id, upgradeRace(race))
          if (active) refresh((n) => n + 1)
        },
        () => {
          requested.current.delete(id)
          if (active) setFailed(true)
        },
      )
    }
    return () => {
      active = false
    }
  }, [ids])

  const loaded = new Map(ids.filter((id) => cache.current.has(id)).map((id) => [id, cache.current.get(id)]))
  return { loaded, pending: ids.filter((id) => requested.current.has(id) && !cache.current.has(id)).length, failed }
}
