// Consentement publicitaire : choix conservé 6 mois dans le navigateur, retirable à tout moment.
// Sans consentement « granted », aucun script publicitaire n'est chargé.

export const CONSENT_KEY = 'foilrace:ads-consent'
export const CONSENT_VERSION = 1
export const CONSENT_MAX_AGE = 1000 * 60 * 60 * 24 * 182

export function parseConsent(raw, now = Date.now()) {
  try {
    const data = JSON.parse(raw)
    if (data?.v !== CONSENT_VERSION) return null
    if (data.choice !== 'granted' && data.choice !== 'denied') return null
    if (!Number.isFinite(data.at) || now - data.at > CONSENT_MAX_AGE || data.at > now + 60000) return null
    return data.choice
  } catch {
    return null
  }
}

const storage = () => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

let choice = parseConsent(storage()?.getItem(CONSENT_KEY) ?? null)
let panelOpen = false
const listeners = new Set()
let snapshot = { choice, panelOpen }
const emit = () => {
  snapshot = { choice, panelOpen }
  listeners.forEach((listener) => listener())
}

export const getConsentSnapshot = () => snapshot
export function subscribeConsent(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function setConsent(next) {
  if (next !== 'granted' && next !== 'denied') return
  const previous = choice
  choice = next
  panelOpen = false
  try {
    storage()?.setItem(CONSENT_KEY, JSON.stringify({ v: CONSENT_VERSION, choice: next, at: Date.now() }))
  } catch {
    /* stockage indisponible : le choix vaut pour cette session seulement */
  }
  emit()
  // Un script publicitaire déjà chargé ne se décharge pas : le retrait du consentement recharge la page.
  if (previous === 'granted' && next === 'denied' && typeof location !== 'undefined') location.reload()
}

export function openConsentPanel() {
  panelOpen = true
  emit()
}
