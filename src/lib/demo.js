import { createRace, upgradeRace } from './race.js'
import { normalizeDegrees } from './geo.js'

// Régate d'exemple : un GPX réel déposé dans public/demo/ avec un manifeste demo.json.
// Rien n'est généré ici : sans fichier, loadDemo() renvoie null et l'accueil affiche un état vide.
// Format du manifeste : docs/exemple-reel.md

export const DEMO_ID = 'exemple-reel'

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const toTime = (value) => (isNumber(value) ? value : Date.parse(value))
const point = (value, label) => {
  const lat = Number(value?.lat)
  const lon = Number(value?.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new Error(`${label} : coordonnées invalides.`)
  }
  return { lat, lon }
}
const line = (value, label) =>
  value ? { a: point(value.a, `${label} (a)`), b: point(value.b, `${label} (b)`) } : null

// Applique les données réelles du manifeste (bouées, parcours, vent, lignes) à la régate importée.
export function applyManifest(race, manifest) {
  const marks = (manifest.marks ?? []).map((mark, i) => ({
    id: `${DEMO_ID}-mark-${i}`,
    name: String(mark.name ?? `Bouée ${i + 1}`),
    ...point(mark, `Bouée ${i + 1}`),
  }))
  const course = (manifest.course ?? []).map((step) => {
    const index = typeof step === 'number' ? step : step?.mark
    if (!marks[index]) throw new Error('Parcours : bouée inconnue.')
    return { markId: marks[index].id, side: (typeof step === 'object' && step.side) || null }
  })
  const windShifts = (manifest.windShifts ?? [])
    .map((shift) => ({ t: toTime(shift.t), direction: normalizeDegrees(Number(shift.direction)) }))
    .sort((a, b) => a.t - b.t)
  if (windShifts.some((shift) => !Number.isFinite(shift.t) || !Number.isFinite(shift.direction))) {
    throw new Error('Relevés de vent invalides.')
  }
  const startTime = manifest.startTime ? toTime(manifest.startTime) : null
  if (startTime !== null && !Number.isFinite(startTime)) throw new Error('Heure de départ invalide.')

  return upgradeRace({
    ...race,
    id: DEMO_ID,
    name: manifest.title ? String(manifest.title) : race.name,
    marks,
    course,
    wind: isNumber(manifest.wind) ? normalizeDegrees(manifest.wind) : null,
    windShifts,
    startLine: line(manifest.startLine, 'Ligne de départ'),
    finishLine: line(manifest.finishLine, 'Ligne d’arrivée'),
    startTime,
  })
}

const base = () => (import.meta.env?.BASE_URL ?? '/').replace(/\/?$/, '/')

async function fetchJson(url) {
  const response = await fetch(url)
  if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) return null
  return response.json()
}

// Renvoie { race, meta } ou null s'il n'y a pas d'exemple (ou s'il est invalide).
// Le résultat est conservé : l'exemple n'est téléchargé et analysé qu'une fois par session.
let pending
export function loadDemo() {
  pending ??= fetchDemo()
  return pending
}

async function fetchDemo() {
  try {
    const manifest = await fetchJson(`${base()}demo/demo.json`)
    if (!manifest || typeof manifest.gpx !== 'string' || /[\\/]/.test(manifest.gpx)) return null
    const response = await fetch(`${base()}demo/${manifest.gpx}`)
    if (!response.ok) return null
    const race = applyManifest(createRace(await response.text(), manifest.gpx), manifest)
    return {
      race,
      meta: {
        credit: manifest.credit ? String(manifest.credit) : '',
        license: manifest.license ? String(manifest.license) : '',
        sourceUrl: /^https:\/\//.test(manifest.sourceUrl ?? '') ? manifest.sourceUrl : '',
      },
    }
  } catch {
    return null
  }
}
