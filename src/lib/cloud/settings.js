import { local } from './local.js'

/*
  Préférences personnelles (synchronisées avec le compte quand il est connecté).
  Stockage local immédiat ; envoi vers le cloud en différé. En cas de désaccord, la plus récente gagne.
*/

export const DEFAULT_SETTINGS = { librarySort: 'date-desc', libraryFilter: 'all' }

let settings = { ...DEFAULT_SETTINGS, updatedAt: 0 }
let remote = null
let timer = 0
const listeners = new Set()
const emit = () => listeners.forEach((listener) => listener())

export const getSettings = () => settings
export const subscribeSettings = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export async function loadSettings() {
  // Préférences de l'espace actif (sans compte, ou compte connecté) : jamais celles de l'espace précédent.
  clearTimeout(timer)
  const stored = await local.kvGet('settings').catch(() => null)
  settings = stored ? { ...DEFAULT_SETTINGS, ...stored } : { ...DEFAULT_SETTINGS, updatedAt: 0 }
  emit()
}

export function updateSettings(patch) {
  settings = { ...settings, ...patch, updatedAt: Date.now() }
  emit()
  local.kvSet('settings', settings).catch(() => {})
  clearTimeout(timer)
  timer = setTimeout(() => remote?.setPrivate('settings', settings).catch(() => {}), 1200)
}

// Appelé à la connexion : fusionne avec les préférences du compte.
export async function attachSettings(cloud) {
  remote = cloud
  if (!cloud) return
  try {
    const stored = await cloud.getPrivate('settings')
    if (stored && (stored.updatedAt ?? 0) > settings.updatedAt) {
      settings = { ...DEFAULT_SETTINGS, ...stored }
      await local.kvSet('settings', settings)
      emit()
    } else if (settings.updatedAt) {
      await cloud.setPrivate('settings', settings)
    }
  } catch {
    // hors ligne : la fusion se refera à la prochaine connexion
  }
}
