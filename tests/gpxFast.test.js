import test from 'node:test'
import assert from 'node:assert/strict'
import { GpxFallback, parseGpxFast } from '../src/lib/gpx.js'
import { createRaceFast } from '../src/lib/race.js'

const gpx = (body, attrs = 'xmlns="http://www.topografix.com/GPX/1/1"') =>
  `<?xml version="1.0"?>\n<gpx version="1.1" ${attrs}>${body}</gpx>`
const pt = (lat, lon, time, extra = '') =>
  `<trkpt lat="${lat}" lon="${lon}"><ele>1</ele>${time ? `<time>${time}</time>` : ''}${extra}</trkpt>`

test('lecture rapide : points, segments, nom et hdop', () => {
  const text = gpx(
    `<metadata><name>ignoré</name></metadata>
     <trk><name>Régate A</name><trkseg>${pt(43.1, 5.2, '2026-06-01T10:00:00Z', '<hdop>1.5</hdop>')}${pt(43.2, 5.3, '2026-06-01T10:00:01Z')}</trkseg>
     <trkseg>${pt(43.3, 5.4, '2026-06-01T10:00:02.500Z')}</trkseg></trk>
     <trk><name>Deuxième</name><trkseg>${pt(43.4, 5.5, '2026-06-01T10:00:03Z')}</trkseg></trk>`,
  )
  const parsed = parseGpxFast(text)
  assert.equal(parsed.name, 'Régate A')
  assert.equal(parsed.ignored, 0)
  assert.deepEqual(parsed.points, [
    { lat: 43.1, lon: 5.2, t: Date.parse('2026-06-01T10:00:00Z'), seg: 0, hdop: 1.5 },
    { lat: 43.2, lon: 5.3, t: Date.parse('2026-06-01T10:00:01Z'), seg: 0 },
    { lat: 43.3, lon: 5.4, t: Date.parse('2026-06-01T10:00:02.500Z'), seg: 1 },
    { lat: 43.4, lon: 5.5, t: Date.parse('2026-06-01T10:00:03Z'), seg: 2 },
  ])
})

test('lecture rapide : préfixes d’espace de noms, commentaires, extensions, guillemets simples', () => {
  const text = `<?xml version="1.0"?><!-- ex --><g:gpx xmlns:g="http://www.topografix.com/GPX/1/1"><g:trk><g:trkseg>
    <g:trkpt lat='43.1' lon='5.2'><g:time>2026-06-01T10:00:00Z</g:time><g:extensions><x:speed>3</x:speed></g:extensions></g:trkpt>
    <g:trkpt lat="43.2" lon="5.3"><!-- c --><g:time> 2026-06-01T10:00:01Z </g:time></g:trkpt></g:trkseg></g:trk></g:gpx>`
  const { points } = parseGpxFast(text)
  assert.equal(points.length, 2)
  assert.equal(points[0].lat, 43.1)
  assert.equal(points[1].t, Date.parse('2026-06-01T10:00:01Z'))
})

test('lecture rapide : coordonnées invalides ignorées, points sans heure comptés', () => {
  const text = gpx(`<trk><trkseg>${pt(43.1, 5.2, '2026-06-01T10:00:00Z')}${pt('abc', 5.2, '2026-06-01T10:00:01Z')}${pt(95, 5.2, '2026-06-01T10:00:02Z')}${pt(43.2, 5.3, '2026-06-01T10:00:03Z')}${pt(43.3, 5.3, '')}</trkseg></trk>`)
  const parsed = parseGpxFast(text)
  assert.equal(parsed.points.length, 2)
  assert.equal(parsed.ignored, 3)
})

test('lecture rapide : mêmes erreurs que l’analyseur XML', () => {
  assert.throws(() => parseGpxFast(gpx('<trk><trkseg></trkseg></trk>')), /Aucun point de trace/)
  assert.throws(() => parseGpxFast(gpx(`<trk><trkseg>${pt(1, 1, '2026-06-01T10:00:00Z')}</trkseg></trk>`)), /au moins deux points/)
  assert.throws(() => parseGpxFast(gpx(`<trk><trkseg>${pt(1, 1, '')}${pt(1, 2, '')}</trkseg></trk>`)), /pas horodatés/)
  assert.throws(() => parseGpxFast('<!DOCTYPE x [<!ENTITY a "b">]><gpx/>'), /entité XML/)
  assert.throws(() => parseGpxFast(gpx('<trk><trkseg></trk></trkseg>')), /XML est invalide/)
  assert.throws(() => parseGpxFast('pas du xml'), /XML est invalide/)
  assert.throws(() => parseGpxFast('<gpx><trk>'), /XML est invalide/)
})

test('lecture rapide : cas inhabituels renvoyés à l’analyseur complet', () => {
  assert.throws(() => parseGpxFast('<kml><x/></kml>'), GpxFallback)
  assert.throws(() => parseGpxFast(gpx(`<trk><name>A &amp; B</name><trkseg></trkseg></trk>`)), GpxFallback)
  assert.throws(() => parseGpxFast(gpx('<trk><![CDATA[x]]></trk>')), GpxFallback)
})

test('lecture rapide : au-delà de la limite de points, la trace est refusée', async () => {
  const { MAX_POINTS } = await import('../src/lib/gpx.js')
  const body = pt(1, 1, '2026-06-01T10:00:00Z').repeat(MAX_POINTS + 1)
  assert.throws(() => parseGpxFast(gpx(`<trk><trkseg>${body}</trkseg></trk>`)), /2 millions/)
})

test('createRaceFast : régate complète et progression', () => {
  let points = ''
  for (let i = 0; i < 120; i += 1) {
    points += pt(43 + i * 1e-5, 5 + i * 1e-5, new Date(Date.UTC(2026, 5, 1, 10, 0, i)).toISOString())
  }
  const seen = []
  const race = createRaceFast(gpx(`<trk><name>Test</name><trkseg>${points}</trkseg></trk>`), 'test.gpx', (v) => seen.push(v))
  assert.equal(race.name, 'Test')
  assert.equal(race.points.length, 120)
  assert.ok(race.overview.distance > 0)
  assert.ok(seen.at(-1) >= 0.85 && seen.every((v, i) => i === 0 || v >= seen[i - 1]))
})
