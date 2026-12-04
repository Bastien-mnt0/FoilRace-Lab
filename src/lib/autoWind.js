import { fetchWeather, preferredSources, trackCentre, weatherAt, weatherSummary } from './weather.js'
import { normalizeDegrees } from './geo.js'

/*
  Vent automatique (mode Basique) : mêmes données et même moteur que la météo du mode Avancé (Open-Meteo, relevés
  stockés dans `race.weather`). Rien n'est inventé : sans réponse du service, aucune valeur n'est produite.
*/

// Le vent n'est demandé que si la régate n'a pas déjà de relevés météo (ils servent de cache, sauvegardés avec la régate).
export const needsAutoWind = (race) => !race.weather

// Un vent saisi à la main n'est jamais remplacé : la météo n'est alors qu'enregistrée, pour affichage.
export const hasManualWind = (race) => race.wind !== null || (race.windShifts?.length ?? 0) > 0

// Modification de la régate à enregistrer après une récupération réussie.
export const autoWindPatch = (race, weather) => ({
  weather,
  ...(hasManualWind(race) ? {} : { windSource: 'weather' }),
})

// Requêtes en cours / réussies pendant la session : deux ouvertures de la même sortie ne font qu'un appel.
const pending = new Map()
const recent = new Map()
const REMEMBER_MS = 10 * 60 * 1000

const keyOf = (centre, from, to) => `${centre.lat},${centre.lon},${from},${to}`

export function fetchAutoWind(samples, request = fetch) {
  const from = samples[0].t
  const to = samples.at(-1).t
  const centre = trackCentre(samples, from, to)
  const key = keyOf(centre, from, to)
  const known = recent.get(key)
  if (known && Date.now() - known.at < REMEMBER_MS) return Promise.resolve(known.weather)
  if (pending.has(key)) return pending.get(key)
  const promise = fetchWeather(preferredSources(from), centre, from, to, request)
    .then((weather) => {
      recent.set(key, { at: Date.now(), weather })
      return weather
    })
    .finally(() => pending.delete(key))
  pending.set(key, promise)
  return promise
}

export const clearAutoWindMemory = () => {
  recent.clear()
  pending.clear()
}

const mean = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null)

// Direction dominante : moyenne vectorielle (la moyenne arithmétique de 350° et 10° serait fausse), pondérée par la force du vent.
export function dominantDirection(points) {
  const valid = points.filter((point) => Number.isFinite(point.direction))
  if (!valid.length) return null
  let east = 0
  let north = 0
  for (const { direction, speed } of valid) {
    const weight = Number.isFinite(speed) && speed > 0 ? speed : 1
    east += weight * Math.sin((direction * Math.PI) / 180)
    north += weight * Math.cos((direction * Math.PI) / 180)
  }
  if (Math.hypot(east, north) < 1e-9) return null
  return normalizeDegrees((Math.atan2(east, north) * 180) / Math.PI)
}

// Vue d'ensemble du vent pendant la session (valeurs en m/s, comme le reste de l'application).
// Interpolation dans le temps entre les relevés de modèle (les corrections manuelles du mode Avancé sont prises en compte).
export function windOverview(weather, from, to, steps = 48) {
  const times = Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps)
  const points = times.map((t) => ({ t, ...weatherAt(weather, t) }))
  const summary = weatherSummary(weather, from, to)
  return {
    speed: mean(points.map((point) => point.speed).filter(Number.isFinite)),
    direction: dominantDirection(points),
    gusts: summary.maxGusts,
    timeline: summary.timeline,
    corrected: summary.corrected,
    veer: summary.veer,
  }
}

const POINTS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest']
export const compassName = (degrees) =>
  Number.isFinite(degrees) ? POINTS[Math.round(normalizeDegrees(degrees) / 45) % 8] : null
