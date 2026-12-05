import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTrack } from '../src/lib/track.js'
import { asEvent, intervalEvent, makeEvent, maneuverEvent, resolveEvent, sliceParts } from '../src/lib/events.js'
import { autoScale, bucketFor, customScale, GAP_BUCKET, legendStops, LUT_SIZE, segmentBuckets } from '../src/lib/speedColor.js'
import { detectManeuvers } from '../src/lib/maneuvers.js'
import { highlights, maneuverRows } from '../src/lib/maneuverView.js'
import { synthetic, T0 } from './helpers.js'

const track = (legs, opts) => buildTrack(synthetic(legs, opts))

test('événement : un instant, un intervalle ou un événement existant', () => {
  const point = asEvent(T0 + 5000)
  assert.equal(point.kind, 'point')
  assert.equal(point.from, point.to)
  const interval = intervalEvent('leg', T0 + 9000, T0 + 2000, 'Bord')
  assert.ok(interval.from < interval.to, 'bornes remises dans l’ordre')
  assert.equal(asEvent(interval), interval)
  assert.equal(asEvent(null), null)
  assert.equal(asEvent('x'), null)
})

test('résolution : tronçon exact, hors de la trace ramené dedans, aucune donnée modifiée', () => {
  const samples = track([[90, 5, 60]])
  const before = JSON.stringify(samples)
  const resolved = resolveEvent(samples, intervalEvent('leg', T0 + 10_000, T0 + 20_000, 'x'))
  assert.equal(resolved.span.length, 1)
  assert.equal(resolved.span[0].length, 11)
  assert.ok(resolved.bounds[0][1] < resolved.bounds[1][1])
  const outside = resolveEvent(samples, makeEvent({ t: T0 + 999_999 }))
  assert.equal(outside.t, samples.at(-1).t)
  assert.equal(outside.bounds, null)
  assert.equal(JSON.stringify(samples), before)
})

test('tronçon : coupé aux trous de signal (une ligne par partie)', () => {
  const samples = buildTrack([...synthetic([[90, 5, 30]]), ...synthetic([[90, 5, 30]]).map((p) => ({ ...p, t: p.t + 200_000 }))])
  assert.equal(new Set(samples.map((s) => s.part)).size, 2)
  const parts = sliceParts(samples, T0 + 20_000, T0 + 215_000)
  assert.equal(parts.length, 2)
})

test('manœuvre : intervalle avec marge et cœur', () => {
  const samples = track([[45, 6, 60], [0, 3, 4], [315, 4, 4], [315, 6, 60]])
  const [m] = detectManeuvers(samples, { wind: 0, windShifts: [], current: [] }, samples[0].t, samples.at(-1).t)
  const event = maneuverEvent(m, 'Virement')
  assert.equal(event.id, `maneuver:${m.t}`)
  assert.ok(event.from < m.start && event.to > m.end)
  assert.deepEqual(event.core, [m.start, m.end])
  const resolved = resolveEvent(samples, event)
  assert.ok(resolved.core.length >= 1 && resolved.span.length >= 1)
})

test('échelle automatique : percentiles, demi-nœuds, jamais dégénérée', () => {
  const samples = track([[90, 4, 30], [90, 9, 60], [90, 11, 30]])
  const scale = autoScale(samples)
  assert.ok(scale.min >= 3 && scale.min <= 5)
  assert.ok(scale.max >= 10 && scale.max <= 12)
  assert.ok(autoScale(track([[90, 0.1, 5]])) === null)
  const flat = autoScale(track([[90, 7, 60]]))
  assert.ok(flat.max - flat.min >= 2 * (1852 / 3600))
})

test('couleurs : vitesse lente → première teinte, rapide → dernière, trous non dessinés', () => {
  const scale = { min: 4, max: 12 }
  assert.equal(bucketFor(0, scale), 0)
  assert.equal(bucketFor(8, scale), Math.round((LUT_SIZE - 1) / 2))
  assert.equal(bucketFor(99, scale), LUT_SIZE - 1)
  assert.ok(bucketFor(6, scale) < bucketFor(10, scale), 'monotone')
  const samples = buildTrack([...synthetic([[90, 5, 20]]), ...synthetic([[90, 9, 20]]).map((p) => ({ ...p, t: p.t + 300_000 }))])
  const buckets = segmentBuckets(samples, scale)
  assert.equal(buckets.length, samples.length - 1)
  assert.ok(buckets.includes(GAP_BUCKET))
  assert.equal([...buckets].filter((b) => b === GAP_BUCKET).length, 1)
})

test('échelle personnalisée et légende en nœuds', () => {
  assert.equal(customScale(10, 10.5), null)
  assert.equal(customScale(-1, 20), null)
  assert.equal(customScale('abc', 20), null)
  const scale = customScale(8, 24)
  assert.ok(Math.abs(scale.min * (3600 / 1852) - 8) < 1e-9)
  const stops = legendStops(scale)
  assert.equal(stops.length, 5)
  assert.ok(Math.abs(stops[0].knots - 8) < 1e-9 && Math.abs(stops[4].knots - 24) < 1e-9)
})

test('vue des manœuvres : numérotation par type, perte de vitesse, pas de qualité sans assez de mesures', () => {
  const legs = [[45, 8, 40], [0, 3, 3], [315, 4, 3], [315, 8, 40], [0, 3, 3], [45, 4, 3], [45, 8, 40]]
  const samples = track(legs)
  const list = detectManeuvers(samples, { wind: 0, windShifts: [], current: [] }, samples[0].t, samples.at(-1).t)
  const rows = maneuverRows(list, 'tack')
  assert.deepEqual(rows.map((r) => r.number), rows.map((_, i) => i + 1))
  for (const row of rows) {
    assert.ok(row.drop > 0 && row.dropRatio > 0 && row.dropRatio < 1)
    assert.equal(row.rating, null, 'moins de 4 mesures fiables : pas d’évaluation')
  }
  assert.equal(maneuverRows(null, 'tack').length, 0)
  assert.equal(maneuverRows(list, 'gybe').length, 0)
  assert.equal(highlights(rows).fastest === null || typeof highlights(rows).fastest.id === 'string', true)
})
