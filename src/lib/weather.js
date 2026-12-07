import { normalizeDegrees, signedAngle } from './geo.js'

export const FIELDS = [
  { key: 'direction', label: 'Direction du vent', unit: '°', variable: 'wind_direction_10m', min: 0, max: 360 },
  { key: 'speed', label: 'Vent moyen', unit: 'nd', variable: 'wind_speed_10m', min: 0, max: 200 },
  { key: 'gusts', label: 'Rafales', unit: 'nd', variable: 'wind_gusts_10m', min: 0, max: 250 },
  { key: 'temperature', label: 'Température', unit: '°C', variable: 'temperature_2m', min: -60, max: 60 },
  { key: 'precipitation', label: 'Précipitations', unit: 'mm', variable: 'precipitation', min: 0, max: 500 },
]

const INSTANT = ['direction', 'speed', 'temperature']

// Relais facultatif (workers/weather-proxy) : il ajoute la clé de l'offre commerciale Open-Meteo côté serveur.
// Sans VITE_WEATHER_PROXY, l'application appelle directement l'API gratuite (usage non commercial uniquement).
const PROXY = String(import.meta.env?.VITE_WEATHER_PROXY ?? '').trim().replace(/\/+$/, '')
const endpoint = (direct, path) => (PROXY.startsWith('https://') ? `${PROXY}${path}` : direct)

export const SOURCES = {
  detailed: {
    label: 'Open-Meteo, prévisions archivées',
    endpoint: endpoint('https://historical-forecast-api.open-meteo.com/v1/forecast', '/detailed/v1/forecast'),
    block: 'minutely_15',
    stepMinutes: 15,
    precision:
      "Pas de 15 min. Selon Open-Meteo, il n'est natif qu'en Europe centrale et en Amérique du Nord (ailleurs : interpolé depuis des données horaires) ; en Europe centrale, les rafales ne sont pas natives. Données de modèle, couverture à partir de 2022 environ.",
  },
  archive: {
    label: 'Open-Meteo, archive historique',
    endpoint: endpoint('https://archive-api.open-meteo.com/v1/archive', '/archive/v1/archive'),
    block: 'hourly',
    stepMinutes: 60,
    precision:
      'Pas horaire. Réanalyses et analyses de modèles (maille d’environ 9 à 25 km). Les jeux ERA5 sont publiés avec environ 5 jours de délai.',
  },
}

const DETAILED_SINCE = Date.UTC(2022, 0, 1)

export const preferredSources = (t) => (t >= DETAILED_SINCE ? ['detailed', 'archive'] : ['archive'])

export function trackCentre(samples, from, to) {
  const inside = samples.filter((sample) => sample.t >= from && sample.t <= to)
  const list = inside.length ? inside : samples
  const mean = (key) => list.reduce((sum, sample) => sum + sample[key], 0) / list.length
  return { lat: Number(mean('lat').toFixed(2)), lon: Number(mean('lon').toFixed(2)) }
}

const day = (t) => new Date(t).toISOString().slice(0, 10)

export function buildRequest(sourceKey, centre, from, to) {
  const source = SOURCES[sourceKey]
  const margin = source.stepMinutes * 60000
  const query = new URLSearchParams({
    latitude: String(centre.lat),
    longitude: String(centre.lon),
    start_date: day(from - margin),
    end_date: day(to + margin),
    [source.block]: FIELDS.map((field) => field.variable).join(','),
    wind_speed_unit: 'ms',
    timeformat: 'unixtime',
    timezone: 'GMT',
    cell_selection: 'sea',
  })
  return `${source.endpoint}?${query}`
}

export function parseWeather(json, sourceKey, from, to) {
  const source = SOURCES[sourceKey]
  const block = json?.[source.block]
  if (!Array.isArray(block?.time)) throw new Error('Réponse météo inattendue.')
  const margin = source.stepMinutes * 60000
  const readings = block.time
    .map((time, i) => {
      const reading = { t: time * 1000 }
      for (const { key, variable } of FIELDS) {
        const value = block[variable]?.[i]
        reading[key] = Number.isFinite(value) ? value : null
      }
      return reading
    })
    .filter((reading) => reading.t > from - margin && reading.t < to + margin)
  const covers = (key) => {
    const valid = readings.filter((reading) => reading[key] !== null)
    return valid.length && valid[0].t <= from && valid.at(-1).t >= to
  }
  if (!covers('direction') || !covers('speed')) {
    throw new Error('Aucune donnée de vent complète pour cette période.')
  }
  return {
    readings,
    grid:
      Number.isFinite(json.latitude) && Number.isFinite(json.longitude)
        ? { lat: json.latitude, lon: json.longitude }
        : null,
  }
}

export async function fetchWeather(sourceKeys, centre, from, to, request = fetch) {
  const failures = []
  for (const key of sourceKeys) {
    try {
      const response = await request(buildRequest(key, centre, from, to), {
        signal: AbortSignal.timeout(20000),
      })
      const json = await response.json().catch(() => null)
      if (!response.ok) throw new Error(json?.reason || `Erreur du service (${response.status}).`)
      return {
        source: key,
        fetchedAt: Date.now(),
        requested: centre,
        ...parseWeather(json, key, from, to),
        edits: [],
      }
    } catch (error) {
      const reason =
        error?.name === 'TypeError' || error?.name === 'TimeoutError'
          ? 'Service météo injoignable. Vérifiez la connexion.'
          : error.message
      failures.push(`${SOURCES[key].label} : ${reason}`)
    }
  }
  throw new Error(failures.join(' '))
}

export function weatherRows(weather) {
  const rows = new Map(
    weather.readings.map((reading) => [reading.t, { ...reading, edited: [], observation: false }]),
  )
  for (const { t, ...values } of weather.edits) {
    const row = rows.get(t) ?? { t, edited: [], observation: true }
    rows.set(t, { ...row, ...values, edited: Object.keys(values) })
  }
  return [...rows.values()].sort((a, b) => a.t - b.t)
}

export function setCorrection(edits, t, key, value) {
  const existing = edits.find((edit) => edit.t === t) ?? { t }
  const next = { ...existing }
  if (value === null) delete next[key]
  else next[key] = value
  const others = edits.filter((edit) => edit.t !== t)
  return Object.keys(next).length > 1 ? [...others, next].sort((a, b) => a.t - b.t) : others
}

function interpolate(rows, key, t) {
  const valid = rows.filter((row) => Number.isFinite(row[key]))
  if (!valid.length) return null
  const index = valid.findIndex((row) => row.t > t)
  if (index === -1) return valid.at(-1)[key]
  if (index === 0) return valid[0][key]
  const a = valid[index - 1]
  const b = valid[index]
  const ratio = (t - a.t) / (b.t - a.t)
  return key === 'direction'
    ? normalizeDegrees(a[key] + signedAngle(a[key], b[key]) * ratio)
    : a[key] + (b[key] - a[key]) * ratio
}

export function weatherAt(weather, t) {
  const rows = weatherRows(weather)
  const values = Object.fromEntries(INSTANT.map((key) => [key, interpolate(rows, key, t)]))
  const covering = rows.find((row) => !row.observation && row.t >= t)
  return {
    ...values,
    gusts: covering?.gusts ?? null,
    precipitation: covering?.precipitation ?? null,
  }
}

export function weatherSummary(weather, from, to) {
  const rows = weatherRows(weather)
  const step = SOURCES[weather.source].stepMinutes * 60000
  const times = [from, ...rows.filter((row) => row.t > from && row.t < to).map((row) => row.t), to]
  const timeline = times.map((t) => ({ t, ...weatherAt(weather, t) }))
  const overlapping = rows.filter((row) => !row.observation && row.t > from && row.t - step < to)
  const values = (list, key) => list.map((item) => item[key]).filter(Number.isFinite)
  const range = (list, key) => {
    const found = values(list, key)
    return found.length ? [Math.min(...found), Math.max(...found)] : null
  }
  const rain = overlapping.filter((row) => Number.isFinite(row.precipitation))
  return {
    start: timeline[0],
    end: timeline.at(-1),
    timeline,
    speed: range(timeline, 'speed'),
    temperature: range(timeline, 'temperature'),
    maxGusts: range(overlapping, 'gusts')?.[1] ?? null,
    precipitation: rain.length
      ? rain.reduce(
          (sum, row) =>
            sum + row.precipitation * ((Math.min(to, row.t) - Math.max(from, row.t - step)) / step),
          0,
        )
      : null,
    veer: signedAngle(timeline[0].direction ?? 0, timeline.at(-1).direction ?? 0),
    corrected: weather.edits.length > 0,
  }
}

export function effectiveConditions(race) {
  const { wind, windShifts, current } = race
  if (race.windSource !== 'weather' || !race.weather) return { wind, windShifts, current }
  const readings = weatherRows(race.weather)
    .filter((row) => Number.isFinite(row.direction))
    .map(({ t, direction }) => ({ t, direction }))
  return { wind: null, windShifts: readings, current }
}

export const windOrigin = (race) => {
  if (race.windSource === 'weather' && race.weather) {
    const corrected = race.weather.edits.some((edit) => 'direction' in edit)
    return `météo ${SOURCES[race.weather.source].label}${corrected ? ', corrigée manuellement' : ''}`
  }
  if (race.windShifts.length) return 'relevés manuels'
  return race.wind === null ? 'non configuré' : 'valeur manuelle constante'
}
