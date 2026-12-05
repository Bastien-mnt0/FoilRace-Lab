import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTrack } from '../src/lib/track.js'
import { detectManeuvers } from '../src/lib/maneuvers.js'
import { detectFalls, summarizeFalls, fallsByManeuver, FALL_PRESETS } from '../src/lib/falls.js'
import { METERS_PER_DEGREE, synthetic, T0 } from './helpers.js'

const wind0 = { wind: 0, windShifts: [], current: [] }

// Générateur pseudo-aléatoire déterministe (mulberry32) : les tests de bruit sont reproductibles
const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const gauss = (rand) => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand())
const noisy = (points, meters, seed) => {
  const rand = random(seed)
  return points.map((p) => ({
    ...p,
    lat: p.lat + (gauss(rand) * meters) / METERS_PER_DEGREE,
    lon: p.lon + (gauss(rand) * meters) / METERS_PER_DEGREE,
  }))
}
const analyse = (points, { wind = false, rules } = {}) => {
  const samples = buildTrack(points)
  const maneuvers = wind ? detectManeuvers(samples, wind0, samples[0].t, samples.at(-1).t) : null
  return { samples, maneuvers, events: detectFalls(samples, { maneuvers, rules }) }
}
const ramp = (course, from, to, seconds, steps = seconds) =>
  Array.from({ length: steps }, (_, i) => [course, from + ((to - from) * (i + 0.5)) / steps, seconds / steps])

test('chute franche : arrêt brutal puis relance', () => {
  const { events } = analyse(synthetic([[90, 9, 60], [90, 0.4, 15], [90, 9, 60]]))
  assert.equal(events.length, 1)
  const [fall] = events
  assert.equal(fall.category, 'fall')
  assert.equal(fall.kind, 'fall')
  assert.ok(Math.abs(fall.reference - 9) < 0.8)
  assert.ok(fall.minimum < 1.5)
  assert.ok(fall.lossRatio > 0.8)
  assert.ok(fall.lowSeconds >= 10 && fall.lowSeconds <= 20)
  assert.ok(fall.recovery !== null && fall.recovery < 25)
  assert.ok(fall.speedAfter > 7)
  assert.ok(fall.lostMeters > 80)
  assert.ok(fall.t > T0 + 55_000 && fall.t < T0 + 65_000)
  assert.ok(fall.from < fall.t && fall.to > fall.t)
  assert.equal(fall.context, null)
  assert.ok(['medium', 'high'].includes(fall.confidence))
})

test('décélération normale : aucun événement', () => {
  const { events } = analyse(synthetic([[90, 9, 60], [90, 6.5, 60]]))
  assert.equal(events.length, 0)
})

test('perte progressive : jamais une chute', () => {
  const { events } = analyse(synthetic([[90, 9, 40], ...ramp(90, 9, 1.5, 40), [90, 1.5, 15], [90, 9, 60]]))
  assert.equal(events.length, 1)
  assert.equal(events[0].category, 'loss')
})

test('perte brève sous le seuil de durée : simple perte, pas une chute', () => {
  const { events } = analyse(synthetic([[90, 9, 60], [90, 1, 3], [90, 9, 60]]))
  assert.ok(events.every((event) => event.category !== 'fall'))
})

test('virement normal : perte en manœuvre, pas une chute', () => {
  const { maneuvers, events } = analyse(synthetic([[45, 8, 60], [0, 3, 4], [315, 4, 4], [315, 8, 60]]), { wind: true })
  assert.equal(maneuvers.length, 1)
  assert.ok(events.every((event) => event.category !== 'fall'))
  for (const event of events) assert.equal(event.context.kind, 'tack')
})

test('chute pendant un virement : conservée et rattachée à la manœuvre', () => {
  const { maneuvers, events } = analyse(synthetic([[45, 8, 60], [0, 3, 3], [315, 0.3, 16], [315, 8, 60]]), { wind: true })
  assert.equal(maneuvers.length, 1)
  assert.equal(events.length, 1)
  assert.equal(events[0].category, 'fall')
  assert.equal(events[0].context.kind, 'tack')
  assert.equal(events[0].context.maneuverId, `maneuver:${maneuvers[0].t}`)
  assert.equal(fallsByManeuver(events).get(`maneuver:${maneuvers[0].t}`), events[0])
})

test('sans vent : un virement lent n’est pas pris pour une chute (changement de cap)', () => {
  const { events } = analyse(synthetic([[45, 8, 60], [0, 3, 4], [315, 4, 4], [315, 8, 60]]))
  assert.ok(events.every((event) => event.category !== 'fall'))
})

test('trace bruitée (±2,5 m) : aucun faux positif sur une navigation régulière', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const { events } = analyse(noisy(synthetic([[90, 9, 120], [100, 10, 120], [80, 8, 120]]), 2.5, seed))
    assert.equal(events.length, 0, `graine ${seed}`)
  }
})

test('trace bruitée : une vraie chute reste détectée', () => {
  const { events } = analyse(noisy(synthetic([[90, 9, 60], [90, 0.4, 15], [90, 9, 60]]), 2, 7))
  assert.equal(events.filter((event) => event.category === 'fall').length, 1)
})

test('point isolé aberrant conservé dans la trace : ignoré', () => {
  const points = synthetic([[90, 9, 120]])
  points[60] = { ...points[60], lat: points[60].lat + 25 / METERS_PER_DEGREE }
  const { events } = analyse(points)
  assert.equal(events.length, 0)
})

test('arrêt en fin de trace : fin de session, pas une chute', () => {
  const { events } = analyse(synthetic([[90, 9, 90], [90, 0.3, 30]]))
  assert.equal(events.length, 0)
})

test('trou de signal autour de la perte : événement non retenu', () => {
  const points = synthetic([[90, 9, 60], [90, 0.4, 15], [90, 9, 60]])
  const cut = points.filter((_, i) => i < 62 || i > 70)
  const { events } = analyse(cut)
  assert.equal(events.length, 0)
})

test('points espacés de 5 s : détection impossible, rien d’inventé', () => {
  const sparse = synthetic([[90, 9, 100], [90, 0.4, 20], [90, 9, 100]]).filter((_, i) => i % 5 === 0)
  const { events } = analyse(sparse)
  assert.equal(events.length, 0)
})

test('vitesse de croisière trop faible : pas d’analyse', () => {
  const { events } = analyse(synthetic([[90, 2.5, 60], [90, 0.2, 15], [90, 2.5, 60]]))
  assert.equal(events.length, 0)
})

test('deux chutes distinctes', () => {
  const { events } = analyse(synthetic([[90, 9, 60], [90, 0.4, 14], [90, 9, 80], [90, 0.4, 14], [90, 9, 60]]))
  assert.equal(events.filter((event) => event.category === 'fall').length, 2)
  const summary = summarizeFalls(events)
  assert.equal(summary.falls, 2)
  assert.ok(summary.lostMeters > 150)
})

test('sensibilité : le niveau strict écarte une perte moyenne que le niveau sensible garde', () => {
  const points = synthetic([[90, 9, 60], [90, 4.2, 12], [90, 9, 60]])
  const strict = analyse(points, { rules: FALL_PRESETS.strict.rules }).events
  const sensitive = analyse(points, { rules: FALL_PRESETS.sensitive.rules }).events
  assert.equal(strict.length, 0)
  assert.equal(sensitive.length, 1)
})

test('les données d’origine ne sont pas modifiées', () => {
  const samples = buildTrack(synthetic([[90, 9, 60], [90, 0.4, 15], [90, 9, 60]]))
  const before = JSON.stringify(samples)
  detectFalls(samples)
  assert.equal(JSON.stringify(samples), before)
})
