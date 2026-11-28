import test from 'node:test'
import assert from 'node:assert/strict'
import { synthetic, markAt } from './helpers.js'
import { upgradeRace, duplicateRace, preview } from '../src/lib/race.js'
import { buildTrack } from '../src/lib/track.js'
import { toBackup, toGpx, toCsv, CSV_COLUMNS, BACKUP_VERSION } from '../src/lib/exporters.js'
import { parseBackup } from '../src/lib/backup.js'
import { parseGpx } from '../src/lib/gpx.js'
import { analyzeRace } from '../src/lib/raceAnalysis.js'

function sampleRace() {
  const points = synthetic([[0, 8, 120], [90, 8, 60], [180, 8, 60]]).map((p, i) => (i % 7 === 0 ? { ...p, hdop: 1.5 } : p))
  const marks = [markAt('m1', 900, 0), markAt('m2', 900, 400)]
  const samples = buildTrack(points)
  return upgradeRace({
    id: 'race-1',
    name: 'Régate <test> & "co"',
    fileName: 'x.gpx',
    date: points[0].t,
    points,
    ignored: 2,
    overview: { distance: 1, duration: 1, maxSpeed: 1 },
    preview: preview(samples),
    wind: 270,
    marks,
    course: [{ markId: 'm1', side: 'port' }, { markId: 'm2', side: null }],
    radius: 30,
    startTime: points[10].t,
    current: [{ t: points[0].t, direction: 90, speed: 0.3 }],
    notes: 'Bon départ.\nVent instable.',
  })
}

test('JSON : aller-retour complet sans perte des données saisies', () => {
  const race = sampleRace()
  const restored = parseBackup(toBackup(race, { result: analyzeRace(race) }))
  for (const key of ['id', 'name', 'points', 'marks', 'course', 'wind', 'windShifts', 'current', 'startLine', 'finishLine', 'weather', 'windSource', 'gpsUncertainty', 'radius', 'startTime', 'notes', 'date', 'ignored']) {
    assert.deepEqual(restored[key], race[key], key)
  }
  assert.ok(restored.overview.distance > 500)
})

test('JSON : enveloppe versionnée et statistiques incluses', () => {
  const data = JSON.parse(toBackup(sampleRace(), { result: analyzeRace(sampleRace()) }))
  assert.equal(data.format, 'foilrace-lab')
  assert.equal(data.version, BACKUP_VERSION)
  assert.ok(data.statistics.total)
})

test('ancien format : régate nue sans notes ni météo restaurée', () => {
  const { notes, weather, current, windShifts, ...legacy } = sampleRace()
  legacy.course = ['m1', 'm2']
  const restored = parseBackup(JSON.stringify(legacy))
  assert.equal(restored.notes, '')
  assert.equal(restored.weather, null)
  assert.deepEqual(restored.course, [{ markId: 'm1', side: null }, { markId: 'm2', side: null }])
})

test('version plus récente refusée', () => {
  const data = JSON.parse(toBackup(sampleRace()))
  data.version = BACKUP_VERSION + 1
  assert.throws(() => parseBackup(JSON.stringify(data)), /plus récente/)
})

test('fichiers invalides rejetés avec un message clair', () => {
  assert.throws(() => parseBackup('pas du json'), /JSON est invalide/)
  assert.throws(() => parseBackup('{"a":1}'), /pas une sauvegarde/)
  assert.throws(() => parseBackup('[]'), /pas une sauvegarde/)
  const bad = (change) => {
    const data = JSON.parse(toBackup(sampleRace()))
    change(data.race)
    return JSON.stringify(data)
  }
  assert.throws(() => parseBackup(bad((r) => { r.points = [r.points[0]] })), /au moins deux points/)
  assert.throws(() => parseBackup(bad((r) => { r.points[3].lat = 123 })), /Point de trace invalide/)
  assert.throws(() => parseBackup(bad((r) => { r.course[0].markId = 'inconnue' })), /inexistante/)
  assert.throws(() => parseBackup(bad((r) => { r.weather = { source: 'x' } })), /Météo invalide/)
  assert.throws(() => parseBackup(bad((r) => { r.wind = 'nord' })), /vent invalide/)
})

test('identifiant non sûr remplacé, champs inconnus ignorés', () => {
  const data = JSON.parse(toBackup(sampleRace()))
  data.race.id = '../evil'
  data.race.__proto__x = 1
  const restored = parseBackup(JSON.stringify(data))
  assert.match(restored.id, /^[\w-]+$/)
  assert.equal('__proto__x' in restored, false)
})

test('duplication : nouvel id, données identiques et indépendantes', () => {
  const race = sampleRace()
  const copy = duplicateRace(race)
  assert.notEqual(copy.id, race.id)
  assert.equal(copy.name, `${race.name} (copie)`.slice(0, 80))
  assert.deepEqual(copy.points, race.points)
  copy.marks[0].name = 'autre'
  assert.notEqual(race.marks[0].name, 'autre')
})

test('GPX : coordonnées et horodatages identiques à la trace, XML échappé', () => {
  const race = sampleRace()
  const gpx = toGpx(race)
  assert.ok(gpx.includes('Régate &lt;test&gt; &amp; &quot;co&quot;'))
  const read = [...gpx.matchAll(/<trkpt lat="([^"]+)" lon="([^"]+)"><time>([^<]+)<\/time>(?:<hdop>([^<]+)<\/hdop>)?<\/trkpt>/g)]
  assert.equal(read.length, race.points.length)
  read.forEach(([, lat, lon, time, hdop], i) => {
    const point = race.points[i]
    assert.equal(Number(lat), point.lat)
    assert.equal(Number(lon), point.lon)
    assert.equal(Date.parse(time), point.t)
    assert.equal(hdop === undefined ? undefined : Number(hdop), point.hdop)
  })
})

test('GPX : un nouveau trkseg par segment d’origine', () => {
  const race = sampleRace()
  race.points = race.points.map((p, i) => ({ ...p, seg: i < 100 ? 0 : 1 }))
  assert.equal((toGpx(race).match(/<trkseg>/g) ?? []).length, 2)
})

test('CSV : en-tête, une ligne par point utile, valeurs calculées explicites', () => {
  const race = sampleRace()
  const csv = toCsv(race)
  const lines = csv.replace('\uFEFF', '').trim().split('\r\n')
  assert.equal(lines[0], CSV_COLUMNS.join(';'))
  assert.equal(lines.length - 1, buildTrack(race.points).length)
  const first = lines[1].split(';')
  assert.equal(first.length, CSV_COLUMNS.length)
  assert.equal(first[1], new Date(race.points[0].t).toISOString())
  assert.equal(first[4], '1.5')
  assert.equal(lines[2].split(';')[4], '')
})
