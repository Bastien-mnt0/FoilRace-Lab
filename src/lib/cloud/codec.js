import { deserialize, serialize } from './serialize.js'
import { isTime } from '../text.js'

// Format des données cloud (à incrémenter si la structure des documents change).
export const SCHEMA_VERSION = 1
// À incrémenter dès qu'un algorithme d'analyse change : les analyses sauvegardées sont alors recalculées.
export const ANALYSIS_VERSION = 1

// ---------- Empreintes ----------

// Empreinte rapide non cryptographique (cyrb53) : détecte un changement de contenu.
export function hashString(text) {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16)
}

// Empreinte cryptographique : intégrité des fichiers transférés.
export async function sha256(text) {
  const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : text
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export const byteLength = (text) => new TextEncoder().encode(text).length

// ---------- Clé d'analyse ----------

// Tout ce dont dépend le résultat d'une analyse. Les notes, le nom ou la date n'y figurent pas :
// les modifier ne déclenche aucun recalcul.
export function analysisKey(race) {
  const points = race.points
  const last = points.length - 1
  const inputs = [
    race.marks, race.course, race.radius, race.startTime, race.startLine, race.finishLine,
    race.current, race.wind, race.windShifts, race.weather, race.windSource, race.gpsUncertainty,
    race.ignored, points.length, points[0]?.t, points[last]?.t, points[Math.floor(last / 2)]?.lat,
  ]
  return `${ANALYSIS_VERSION}:${hashString(serialize(inputs))}`
}

// ---------- Trace ----------

// Format en colonnes : environ trois fois plus compact qu'un tableau d'objets.
export function encodeTrack(points) {
  return JSON.stringify({
    v: 1,
    lat: points.map((p) => p.lat),
    lon: points.map((p) => p.lon),
    t: points.map((p) => p.t),
    seg: points.map((p) => p.seg ?? 0),
    hdop: points.map((p) => (Number.isFinite(p.hdop) ? p.hdop : null)),
  })
}

// Les données relues du cloud sont validées comme un import : un document altéré, tronqué ou écrit par une
// version défectueuse ne doit pas planter l'application à chaque synchronisation.
const MAX_CLOUD_POINTS = 2_000_000
const finite = (value) => typeof value === 'number' && Number.isFinite(value)

export function decodeTrack(text) {
  const track = JSON.parse(text)
  const corrupted = () => new Error('Trace cloud illisible.')
  if (track?.v !== 1 || !Array.isArray(track.lat) || track.lat.length < 2 || track.lat.length > MAX_CLOUD_POINTS) throw corrupted()
  const count = track.lat.length
  for (const column of ['lon', 't', 'seg', 'hdop']) if (!Array.isArray(track[column]) || track[column].length !== count) throw corrupted()
  return track.lat.map((lat, i) => {
    const lon = track.lon[i]
    const t = track.t[i]
    const seg = track.seg[i]
    const hdop = track.hdop[i]
    if (!finite(lat) || Math.abs(lat) > 90 || !finite(lon) || Math.abs(lon) > 180 || !isTime(t)) throw corrupted()
    return {
      lat,
      lon,
      t,
      seg: Number.isInteger(seg) && seg >= 0 ? seg : 0,
      ...(finite(hdop) && hdop >= 0 && { hdop }),
    }
  })
}

// Firestore refuse les tableaux imbriqués : l'aperçu [[lat, lon, part], …] est aplati.
export const flattenPreview = (preview) => preview.flatMap(([lat, lon, part]) => [lat, lon, part ?? 0])
export function unflattenPreview(flat) {
  const preview = []
  for (let i = 0; i + 2 < flat.length; i += 3) preview.push([flat[i], flat[i + 1], flat[i + 2]])
  return preview
}

// ---------- Régate ⇄ documents cloud ----------

const LIMIT_BODY = 700_000

// Découpe une régate en : document de métadonnées (léger, listé en permanence),
// corps (paramètres, parcours, météo, notes), trace et fichier GPX (documents « files », compressés).
export async function encodeRace(race, { gpxText, gpxOrigin, deviceId }) {
  const { points, preview, overview, id, modifiedAt, ...rest } = race
  const bodyJson = serialize(rest)
  if (bodyJson.length > LIMIT_BODY) throw new Error('Paramètres de la régate trop volumineux pour le cloud.')
  const trackJson = encodeTrack(points)
  const [trackHash, gpxSha256] = await Promise.all([sha256(trackJson), sha256(gpxText)])
  const doc = {
    schema: SCHEMA_VERSION,
    id,
    name: race.name,
    nameLower: race.name.toLowerCase(),
    fileName: race.fileName ?? null,
    date: race.date,
    overview,
    previewFlat: flattenPreview(preview ?? []),
    pointCount: points.length,
    trackHash,
    trackSize: byteLength(trackJson),
    gpxOrigin,
    gpxSha256,
    gpxSize: byteLength(gpxText),
    bodyHash: hashString(bodyJson),
    modifiedAt: modifiedAt ?? Date.now(),
    deviceId,
    deleted: false,
  }
  return { doc, bodyJson, trackJson }
}

export function decodeRace(doc, bodyJson, trackJson) {
  const body = deserialize(bodyJson)
  return {
    ...body,
    id: doc.id,
    modifiedAt: doc.modifiedAt,
    points: decodeTrack(trackJson),
    overview: doc.overview,
    preview: unflattenPreview(doc.previewFlat ?? []),
  }
}

// ---------- Analyses ----------

// Instantané d'analyse sans les échantillons (recalculables en un instant depuis la trace).
export function packAnalysis({ result, performance, tactics }) {
  const { samples, ...rest } = result
  return { result: rest, performance, tactics }
}
export const unpackAnalysis = (packed, samples) => ({
  result: { ...packed.result, samples },
  performance: packed.performance,
  tactics: packed.tactics,
})
