/*
  Niveau d'affichage de l'analyse : « basic » (essentiel, vent automatique) ou « advanced » (toutes les analyses).

  C'est uniquement une préférence d'affichage : elle est mémorisée sur l'appareil (localStorage) et ne touche ni les
  régates, ni les analyses calculées, ni la sauvegarde locale, ni la synchronisation Google.
*/

export const LEVELS = ['basic', 'advanced']
export const DEFAULT_LEVEL = 'basic'
export const LEVEL_LABELS = { basic: 'Basique', advanced: 'Avancé' }

const KEY = 'foilrace:view-level'

const valid = (value) => (LEVELS.includes(value) ? value : null)

const read = () => {
  try {
    return valid(localStorage.getItem(KEY))
  } catch {
    return null // stockage indisponible (navigation privée stricte) : le choix vaut pour cette session
  }
}

let level = read() ?? DEFAULT_LEVEL
const listeners = new Set()
const emit = () => listeners.forEach((listener) => listener())

export const getViewLevel = () => level

export const subscribeViewLevel = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setViewLevel(next) {
  if (!valid(next) || next === level) return
  level = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // préférence non mémorisée : le changement reste appliqué pour la session
  }
  emit()
}

export const otherLevel = (current) => (current === 'basic' ? 'advanced' : 'basic')

// Même préférence dans un autre onglet : l'affichage suit.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY) return
    const next = valid(event.newValue) ?? DEFAULT_LEVEL
    if (next === level) return
    level = next
    emit()
  })
}
