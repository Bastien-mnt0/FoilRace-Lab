import { BACKUP_FORMAT, BACKUP_VERSION } from './exporters.js'
import { upgradeRace, preview, DEFAULT_RADIUS } from './race.js'
import { buildTrack } from './track.js'
import { summarize } from './stats.js'
import { analyzeRace } from './raceAnalysis.js'
import { SOURCES } from './weather.js'
import { DEFAULT_UNCERTAINTY } from './quality.js'
import { cleanLabel, cleanNotes, isTime } from './text.js'

export const MAX_BACKUP_SIZE = 60 * 1024 * 1024
const MAX_POINTS = 2_000_000

const fail = (message) => {
  throw new Error(message)
}
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const isInstant = isTime
const RESERVED_IDS = new Set(['__proto__', 'constructor', 'prototype'])
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isLat = (value) => isNumber(value) && Math.abs(value) <= 90
const isLon = (value) => isNumber(value) && Math.abs(value) <= 180
const isCoordinate = (value) => isObject(value) && isLat(value.lat) && isLon(value.lon)

// Migrations : chaque entrée fait passer un enregistrement de la version n à n + 1.
// v1 : régate brute (avant l'enveloppe) ; v2 : enveloppe + notes. Les valeurs par défaut manquantes
// (vent variable, courant, lignes, météo…) sont complétées par upgradeRace.
const MIGRATIONS = {
  1: (record) => ({ notes: '', ...record }),
}

function readEnvelope(data) {
  if (!isObject(data)) fail("Ce fichier n'est pas une sauvegarde FoilRace Lab.")
  if (data.format === BACKUP_FORMAT) {
    if (!Number.isInteger(data.version) || data.version < 1) fail('Version de sauvegarde invalide.')
    if (data.version > BACKUP_VERSION) {
      fail(`Sauvegarde créée par une version plus récente de FoilRace Lab (format ${data.version}). Mettez l’application à jour.`)
    }
    if (!isObject(data.race)) fail('Sauvegarde incomplète : la régate est absente.')
    return { version: data.version, record: data.race }
  }
  // Ancien export sans enveloppe : un enregistrement de régate nu.
  if (Array.isArray(data.points) && typeof data.id === 'string') return { version: 1, record: data }
  return fail("Ce fichier n'est pas une sauvegarde FoilRace Lab.")
}

function cleanPoints(points) {
  if (!Array.isArray(points) || points.length < 2) fail('La trace doit contenir au moins deux points.')
  if (points.length > MAX_POINTS) fail('Trace trop volumineuse.')
  return points.map((point, i) => {
    if (!isObject(point) || !isLat(point.lat) || !isLon(point.lon) || !isInstant(point.t)) {
      fail(`Point de trace invalide (n° ${i + 1}).`)
    }
    const seg = Number.isInteger(point.seg) && point.seg >= 0 ? point.seg : 0
    return {
      lat: point.lat,
      lon: point.lon,
      t: point.t,
      seg,
      ...(isNumber(point.hdop) && point.hdop >= 0 && { hdop: point.hdop }),
    }
  })
}

function cleanMarks(marks) {
  if (!Array.isArray(marks)) fail('Liste de bouées invalide.')
  const seen = new Set()
  return marks.map((mark, i) => {
    if (!isCoordinate(mark) || typeof mark.id !== 'string' || !mark.id || seen.has(mark.id)) {
      fail(`Bouée invalide (n° ${i + 1}).`)
    }
    seen.add(mark.id)
    return { id: mark.id, name: cleanLabel(mark.name ?? `Bouée ${i + 1}`), lat: mark.lat, lon: mark.lon }
  })
}

function cleanCourse(course, marks) {
  if (!Array.isArray(course)) fail('Parcours invalide.')
  const ids = new Set(marks.map((mark) => mark.id))
  return course.map((step) => {
    const markId = typeof step === 'string' ? step : step?.markId
    if (!ids.has(markId)) fail('Le parcours référence une bouée inexistante.')
    const side = typeof step === 'object' && typeof step.side === 'string' ? step.side : null
    return { markId, side }
  })
}

// Seuls les champs connus sont conservés : un fichier ne peut pas faire entrer de données arbitraires
// (volumineuses ou inattendues) dans la base locale puis dans le cloud.
const WEATHER_KEYS = ['direction', 'speed', 'gusts', 'temperature', 'precipitation']

function cleanReadings(list, keys, label, optional = []) {
  if (list === undefined) return []
  if (!Array.isArray(list)) fail(`${label} invalides.`)
  return list.map((entry) => {
    if (!isObject(entry) || !isInstant(entry.t) || keys.some((key) => !isNumber(entry[key]))) {
      fail(`${label} invalides.`)
    }
    const clean = { t: entry.t }
    for (const key of keys) clean[key] = entry[key]
    for (const key of optional) {
      if (entry[key] === null || isNumber(entry[key])) clean[key] = entry[key]
    }
    return clean
  })
}

function cleanLine(line, label) {
  if (line === null || line === undefined) return null
  if (!isObject(line) || !isCoordinate(line.a) || !isCoordinate(line.b)) fail(`${label} invalide.`)
  return { a: { lat: line.a.lat, lon: line.a.lon }, b: { lat: line.b.lat, lon: line.b.lon } }
}

function cleanWeather(weather) {
  if (weather === null || weather === undefined) return null
  if (!isObject(weather) || !SOURCES[weather.source]) fail('Météo invalide.')
  return {
    source: weather.source,
    ...(isNumber(weather.fetchedAt) && { fetchedAt: weather.fetchedAt }),
    ...(isCoordinate(weather.requested) && { requested: { lat: weather.requested.lat, lon: weather.requested.lon } }),
    grid: isCoordinate(weather.grid) ? { lat: weather.grid.lat, lon: weather.grid.lon } : null,
    readings: cleanReadings(weather.readings, [], 'Relevés météo', WEATHER_KEYS),
    edits: cleanReadings(weather.edits, [], 'Corrections météo', WEATHER_KEYS),
  }
}

// Valide une sauvegarde et renvoie une régate prête à enregistrer. Lance une Error en français si le
// fichier est invalide. Les champs inconnus sont ignorés ; résumé et aperçu sont recalculés depuis la trace.
export function parseBackup(text) {
  if (typeof text !== 'string' || text.length > MAX_BACKUP_SIZE) fail('Fichier trop volumineux.')
  let data
  try {
    data = JSON.parse(text)
  } catch {
    fail('Fichier illisible : le JSON est invalide.')
  }

  let { version, record } = readEnvelope(data)
  while (version < BACKUP_VERSION) {
    record = MIGRATIONS[version](record)
    version += 1
  }

  const points = cleanPoints(record.points)
  const samples = buildTrack(points)
  if (samples.length < 2) fail('Pas assez de points exploitables dans la trace.')
  const stats = summarize(samples)
  const marks = cleanMarks(record.marks ?? [])
  const wind = record.wind ?? null
  if (wind !== null && !isNumber(wind)) fail('Direction du vent invalide.')
  if (record.startTime != null && !isInstant(record.startTime)) fail('Heure de départ invalide.')
  const windSource = record.windSource === 'weather' ? 'weather' : 'manual'
  const weather = cleanWeather(record.weather)
  if (windSource === 'weather' && !weather) fail('Vent météo sélectionné sans données météo.')

  const fileName = typeof record.fileName === 'string' ? cleanLabel(record.fileName, 200) : ''
  const race = upgradeRace({
    id:
      typeof record.id === 'string' && record.id.length <= 100 && /^[\w-]+$/.test(record.id) && !RESERVED_IDS.has(record.id)
        ? record.id
        : crypto.randomUUID(),
    name: cleanLabel(typeof record.name === 'string' ? record.name : '') || cleanLabel(fileName) || 'Régate importée',
    fileName,
    date: isInstant(record.date) ? record.date : samples[0].t,
    points,
    ignored: Number.isInteger(record.ignored) && record.ignored >= 0 ? record.ignored : 0,
    overview: { distance: stats.distance, duration: stats.duration, maxSpeed: stats.maxSpeed },
    preview: preview(samples),
    wind,
    windShifts: cleanReadings(record.windShifts, ['direction'], 'Relevés de vent'),
    current: cleanReadings(record.current, ['direction', 'speed'], 'Relevés de courant'),
    marks,
    course: cleanCourse(record.course ?? [], marks),
    startLine: cleanLine(record.startLine, 'Ligne de départ'),
    finishLine: cleanLine(record.finishLine, 'Ligne d’arrivée'),
    weather,
    windSource,
    gpsUncertainty: isNumber(record.gpsUncertainty) && record.gpsUncertainty > 0 ? record.gpsUncertainty : DEFAULT_UNCERTAINTY,
    radius: isNumber(record.radius) && record.radius > 0 ? record.radius : DEFAULT_RADIUS,
    startTime: record.startTime ?? null,
    notes: typeof record.notes === 'string' ? cleanNotes(record.notes) : '',
  })

  try {
    analyzeRace(race, samples)
  } catch {
    fail('Les données de la sauvegarde sont incohérentes : analyse impossible.')
  }
  return race
}
