import { buildTrack } from './track.js'
import { KNOTS_PER_MS } from './geo.js'
import { stripInvalidXml } from './text.js'

// Exports de régate : fonctions pures (texte en sortie), sans accès au navigateur.
// Seules les données réellement présentes dans la régate sont écrites : rien n'est estimé ni inventé.

export const BACKUP_FORMAT = 'foilrace-lab'
export const BACKUP_VERSION = 2
export const APP_NAME = 'FoilRace Lab'

// Les caractères de contrôle interdits par XML 1.0 sont retirés : sinon le GPX exporté serait illisible
// (y compris par FoilRace Lab).
const escapeXml = (value) =>
  stripInvalidXml(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')

const iso = (t) => new Date(t).toISOString()

// GPX : trace originale importée (coordonnées, horodatage, HDOP s'il existait), segments conservés.
export function toGpx(race) {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<gpx version="1.1" creator="${APP_NAME}" xmlns="http://www.topografix.com/GPX/1/1">`,
    `  <metadata><name>${escapeXml(race.name)}</name><time>${iso(race.points[0].t)}</time></metadata>`,
    '  <trk>',
    `    <name>${escapeXml(race.name)}</name>`,
  ]
  let segment
  for (const point of race.points) {
    if (point.seg !== segment) {
      if (segment !== undefined) lines.push('    </trkseg>')
      lines.push('    <trkseg>')
      segment = point.seg
    }
    const hdop = Number.isFinite(point.hdop) ? `<hdop>${point.hdop}</hdop>` : ''
    lines.push(`      <trkpt lat="${point.lat}" lon="${point.lon}"><time>${iso(point.t)}</time>${hdop}</trkpt>`)
  }
  lines.push('    </trkseg>', '  </trk>', '</gpx>', '')
  return lines.join('\n')
}

export const CSV_COLUMNS = [
  'segment',
  'heure_utc',
  'latitude',
  'longitude',
  'hdop',
  'vitesse_nd_calculee',
  'cap_deg_calcule',
  'distance_cumulee_m',
]

const cell = (value, digits) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return ''
  return digits === undefined ? String(value) : value.toFixed(digits)
}

// CSV : séparateur « ; », décimale « . », UTF-8. Position, heure et HDOP viennent du fichier ;
// vitesse, cap et distance sont calculés par l'application sur la trace nettoyée (points aberrants écartés).
export function toCsv(race, samples = buildTrack(race.points)) {
  const hdopByTime = new Map(race.points.filter((p) => Number.isFinite(p.hdop)).map((p) => [p.t, p.hdop]))
  const rows = samples.map((sample) =>
    [
      sample.part,
      iso(sample.t),
      cell(sample.lat),
      cell(sample.lon),
      cell(hdopByTime.get(sample.t)),
      cell(sample.speed * KNOTS_PER_MS, 2),
      cell(sample.course, 1),
      cell(sample.dist, 1),
    ].join(';'),
  )
  return `\uFEFF${[CSV_COLUMNS.join(';'), ...rows].join('\r\n')}\r\n`
}

// JSON : sauvegarde complète. `race` permet la restauration intégrale ; `statistics` est un instantané
// informatif (recalculé à la restauration).
export function toBackup(race, { result = null, now = Date.now(), appVersion = '' } = {}) {
  const statistics = result
    ? { overview: race.overview, total: result.total, analysedWindow: result.stats }
    : { overview: race.overview }
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      app: APP_NAME,
      ...(appVersion && { appVersion }),
      exportedAt: iso(now),
      race,
      statistics,
    },
    null,
    2,
  )
}

export const fileSlug = (name, fallback = 'course') =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || fallback
