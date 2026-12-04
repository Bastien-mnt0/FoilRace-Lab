import { parseGpx, parseGpxFast } from './gpx.js'
import { buildTrack } from './track.js'
import { summarize } from './stats.js'
import { DEFAULT_UNCERTAINTY } from './quality.js'
import { cleanLabel } from './text.js'
import { MAX_FILE_SIZE, assertTextual, checkImportFile, decodeText, readFileText } from './fileRead.js'

export { MAX_FILE_SIZE }
export const DEFAULT_RADIUS = 30

export function preview(samples, size = 120) {
  const step = Math.max(1, Math.ceil(samples.length / size))
  return samples
    .filter((_, i) => i % step === 0 || i === samples.length - 1)
    .map(({ lat, lon, part }) => [lat, lon, part])
}

export function createRace(text, fileName, Parser) {
  return raceFromParsed(parseGpx(text, Parser), fileName)
}

// Même résultat que createRace, sans DOM (donc utilisable dans un Web Worker). `onProgress(0..1)` suit la lecture.
export function createRaceFast(text, fileName, onProgress) {
  return raceFromParsed(parseGpxFast(text, onProgress && ((ratio) => onProgress(ratio * 0.85))), fileName, onProgress)
}

function raceFromParsed(parsed, fileName, onProgress) {
  onProgress?.(0.85)
  const samples = buildTrack(parsed.points)
  if (samples.length < 2) throw new Error('Pas assez de points exploitables après nettoyage.')
  const stats = summarize(samples)
  if (!stats.recorded) {
    throw new Error('Trace inexploitable : les points sont espacés de plus de 60 secondes.')
  }
  const safeFileName = cleanLabel(fileName, 200)
  return upgradeRace({
    id: crypto.randomUUID(),
    // Nom borné à 80 caractères : les règles Firestore refusent plus de 200, et un nom géant casserait l'interface.
    name: cleanLabel(parsed.name) || cleanLabel(safeFileName.replace(/\.gpx$/i, '')) || 'Régate importée',
    fileName: safeFileName,
    date: samples[0].t,
    points: parsed.points,
    ignored: parsed.ignored + parsed.points.length - samples.length,
    overview: { distance: stats.distance, duration: stats.duration, maxSpeed: stats.maxSpeed },
    preview: preview(samples),
    wind: null,
    marks: [],
    course: [],
    radius: DEFAULT_RADIUS,
    startTime: null,
  })
}

export const upgradeRace = (race) => ({
  windShifts: [],
  current: [],
  startLine: null,
  finishLine: null,
  weather: null,
  windSource: 'manual',
  gpsUncertainty: DEFAULT_UNCERTAINTY,
  notes: '',
  ...race,
  course: race.course.map((step) =>
    typeof step === 'string' ? { markId: step, side: null } : step,
  ),
})

// Validation avant lecture : taille, fichier vide, format manifestement étranger. Ni l'extension « .gpx » ni le type MIME
// ne sont exigés (iOS les renseigne mal) : le contenu est vérifié par l'analyseur XML.
export const checkGpxFile = checkImportFile

// Renvoie aussi le texte du GPX : il est conservé tel quel (fichier d'origine) pour une analyse ultérieure.
export async function readGpxFile(file) {
  checkGpxFile(file)
  const text = await readFileText(file)
  return { race: createRace(text, file.name), text }
}

// Même chose à partir d'octets déjà lus (fil principal, repli quand le Web Worker est indisponible).
export function readGpxBuffer(buffer, fileName) {
  assertTextual(buffer)
  const text = decodeText(buffer)
  return { race: createRace(text, fileName), text }
}

export async function importFile(file) {
  return (await readGpxFile(file)).race
}

// Copie indépendante d'une régate : nouvel identifiant, même contenu. Les données ne sont pas modifiées.
export const duplicateRace = (race, name = `${race.name} (copie)`) => ({
  ...structuredClone(race),
  id: crypto.randomUUID(),
  name: name.slice(0, 80),
})
