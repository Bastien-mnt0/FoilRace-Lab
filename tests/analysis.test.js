import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTrack } from '../src/lib/track.js'
import { detectManeuvers, rankManeuvers, summarizeManeuvers } from '../src/lib/maneuvers.js'
import { analyzeQuality, qualityLevel } from '../src/lib/quality.js'
import { compareSectors, copyCourse } from '../src/lib/sectors.js'
import { analyzeRace, boards } from '../src/lib/raceAnalysis.js'
import { buildInsights } from '../src/lib/insights.js'
import { upgradeRace } from '../src/lib/race.js'
import { markAt, synthetic, T0 } from './helpers.js'

const near = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`)
const wind = (direction) => ({ wind: direction, windShifts: [], current: [] })
const detect = (legs, conditions = wind(0)) => {
  const samples = buildTrack(synthetic(legs))
  return detectManeuvers(samples, conditions, samples[0].t, samples.at(-1).t)
}
const slowTack = [[45, 6, 60], [0, 3, 4], [315, 4, 4], [315, 6, 60]]
const race = (points, extra = {}) =>
  upgradeRace({
    id: 'r', name: 'TEST', points, ignored: 0, wind: 0, marks: [], course: [], radius: 30,
    startTime: null, ...extra,
  })

test('virement : détection et mesures', () => {
  const [tack, ...others] = detect(slowTack)
  assert.equal(others.length, 0)
  assert.equal(tack.type, 'tack')
  assert.equal(tack.entryTack, 'port')
  near((tack.t - T0) / 1000, 63, 3)
  near(tack.duration, 5, 3)
  near(tack.speedBefore, 6, 0.05)
  near(tack.speedAfter, 5, 1.05)
  near(tack.minSpeed, 3, 0.4)
  near(tack.recovery, 9, 3)
  const ideal = 6 * Math.SQRT1_2 * 10
  const made = 6 * Math.SQRT1_2 + 3 * 4 + 4 * Math.SQRT1_2 * 3 + 6 * Math.SQRT1_2 * 2
  near(tack.distanceLost, ideal - made, 2)
  assert.equal(tack.uncertain, false)
})

test('empannage, sens inverse et virage sans perte', () => {
  const gybes = detect([[135, 7, 40], [180, 7, 3], [225, 7, 40], [180, 7, 3], [135, 7, 40]])
  assert.deepEqual(gybes.map((item) => item.type), ['gybe', 'gybe'])
  assert.deepEqual(gybes.map((item) => item.entryTack), ['port', 'starboard'])
  for (const gybe of gybes) {
    assert.equal(gybe.recovery, 0)
    near(gybe.distanceLost, -7 * (1 - Math.SQRT1_2) * 3, 1.5)
  }
})

test('vitesse jamais retrouvée', () => {
  const [tack] = detect([[45, 6, 60], [315, 4, 90]])
  assert.equal(tack.recovery, null)
  assert.ok(tack.distanceLost > 20)
})

test('pas de fausse manœuvre', () => {
  assert.equal(detect([[45, 6, 60], [60, 6, 60], [30, 6, 60]]).length, 0)
  assert.equal(detect([[45, 6, 60], [315, 6, 3], [45, 6, 60]]).length, 0)
  assert.equal(detect([[45, 6, 60], [45, 0.2, 120], [315, 6, 60]]).length, 0)
  assert.equal(detect([[45, 6, 60], [315, 6, 60]], wind(null)), null)
})

test('le courant ne change pas la détection', () => {
  const found = detect(slowTack, { ...wind(0), current: [{ t: T0, direction: 90, speed: 0.4 }] })
  assert.deepEqual(found.map((item) => item.type), ['tack'])
})

test('classement des manœuvres sans doublon', () => {
  const make = (distanceLost, uncertain = false) => ({
    type: 'tack', distanceLost, uncertain, duration: 5, recovery: 3,
  })
  const list = [make(20), make(5), make(40), make(10), make(1, true)]
  const { best, worst } = rankManeuvers(list, 'tack')
  assert.deepEqual(best.map((item) => item.distanceLost), [5, 10])
  assert.deepEqual(worst.map((item) => item.distanceLost), [40, 20])
  assert.deepEqual(rankManeuvers([make(3)], 'tack'), { best: [], worst: [] })
  assert.equal(summarizeManeuvers(list, 'tack').count, 5)
})

test('qualité : trace propre puis anomalies', () => {
  const clean = analyzeQuality(synthetic([[0, 5, 100]]))
  assert.equal(qualityLevel(clean), 'Aucune anomalie détectée')
  const points = synthetic([[0, 5, 200]]).filter((_, i) => i < 50 || i > 60)
  points[100] = { ...points[100], lat: 1 }
  points.push(points[5])
  const dirty = analyzeQuality(points)
  assert.equal(dirty.duplicates, 1)
  assert.equal(dirty.outOfOrder, 1)
  assert.equal(dirty.outliers.length, 1)
  assert.equal(dirty.holes.length, 1)
  const gap = analyzeQuality(synthetic([[0, 5, 300]]).filter((_, i) => i < 50 || i > 150))
  assert.deepEqual(gap.interruptions.map((item) => item.reason), ['gap'])
  assert.equal(analyzeQuality(synthetic([[0, 5, 100]]).filter((_, i) => i % 5 === 0)).sparse, true)
})

test('qualité : le bruit GPS ordinaire n’est pas signalé, un point isolé l’est', () => {
  let seed = 1
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const noisy = synthetic([[0, 6, 600]]).map((point) => ({
    ...point,
    lat: point.lat + (random() - 0.5) * 4e-5,
    lon: point.lon + (random() - 0.5) * 4e-5,
  }))
  assert.equal(analyzeQuality(noisy).spikes.length, 0)
  const spiked = synthetic([[0, 6, 60]])
  spiked[30] = { ...spiked[30], lon: spiked[30].lon + 0.0002 }
  assert.equal(analyzeQuality(spiked).spikes.length, 1)
})

test('manœuvres : détection stable avec des positions bruitées', () => {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const points = synthetic([...slowTack, [315, 6, 1], ...slowTack.slice(0, 1)]).map((point) => ({
    ...point,
    lat: point.lat + (random() - 0.5) * 2e-5,
    lon: point.lon + (random() - 0.5) * 2e-5,
  }))
  const samples = buildTrack(points)
  const found = detectManeuvers(samples, wind(0), samples[0].t, samples.at(-1).t)
  assert.deepEqual(found.map((item) => item.type), ['tack', 'tack'])
})

test('qualité : position figée', () => {
  const points = synthetic([[0, 6, 60]])
  for (let i = 20; i < 35; i += 1) points[i] = { ...points[19], t: points[i].t }
  assert.equal(analyzeQuality(points).frozen.length, 1)
})

const marks = [markAt('haut', 300, 0)]
const course = [{ markId: 'haut', side: null }]

test('précision : passage proche de la limite du rayon et trou GPS', () => {
  const points = synthetic([[0, 5, 100]])
  const edge = analyzeRace(race(points, { marks: [markAt('limite', 300, 27)], course: [{ markId: 'limite', side: null }] }))
  assert.ok(edge.warnings.some((item) => item.message.includes('limite du rayon')))
  const centred = analyzeRace(race(points, { marks, course }))
  assert.deepEqual(centred.warnings, [])
  const holed = analyzeRace(race(points.filter((_, i) => i < 52 || i > 68), { marks, course }))
  assert.ok(holed.warnings.some((item) => item.message.includes('trou GPS')))
  assert.equal(holed.sectors[0].interrupted, true)
})

test('précision : ligne franchie près d’une extrémité', () => {
  const startLine = { a: markAt('a', 100, -3), b: markAt('b', 100, 80) }
  const result = analyzeRace(race(synthetic([[0, 5, 100]]), { marks, course, startLine }))
  assert.ok(result.warnings.some((item) => item.message.includes('extrémité')))
})

test('secteurs et écarts entre régates', () => {
  const two = [...marks, markAt('fin', 600, 0)]
  const steps = [...course, { markId: 'fin', side: null }]
  const fast = analyzeRace(race(synthetic([[0, 6, 110]]), { marks: two, course: steps }))
  const slow = analyzeRace(race(synthetic([[0, 5, 130]]), copyCourse({ marks: two, course: steps, radius: 30, startLine: null, finishLine: null })))
  assert.deepEqual(fast.sectors.map((item) => item.label), ['Départ → haut', 'haut → fin'])
  near(fast.sectors[0].time, 50, 0.5)
  near(fast.sectors[0].distance, 300, 1)
  near(fast.sectors[0].averageSpeed, 6, 0.05)
  near(fast.sectors[0].vmgWind, 6, 0.05)
  const deltas = compareSectors(fast.sectors, slow.sectors)
  assert.equal(deltas[0].status, 'ok')
  near(deltas[0].time, -10, 0.6)
  const elsewhere = analyzeRace(race(synthetic([[0, 5, 130]]), { marks: [markAt('x', 300, 200)], course: [{ markId: 'x', side: null }] }))
  assert.equal(compareSectors(fast.sectors, elsewhere.sectors)[0].status, 'incompatible')
  assert.equal(analyzeRace(race(synthetic([[0, 5, 30]]))).sectors.length, 1)
})

test('temps par bord entre manœuvres et points forts sans données suffisantes', () => {
  const result = analyzeRace(race(synthetic(slowTack)))
  assert.equal(boards(result).length, 2)
  near(boards(result).reduce((sum, item) => sum + item.seconds, 0), 128, 0.1)
  const short = buildInsights(analyzeRace(race(synthetic([[45, 6, 30]]))))
  assert.deepEqual(short.strengths, [])
  assert.deepEqual(short.improvements, [])
  assert.deepEqual(short.improvementEvents, [])
})

test('points faibles : asymétrie de VMG au près', () => {
  const result = analyzeRace(race(synthetic([[45, 6, 90], [315, 4.5, 90]])))
  const { strengths, improvements, improvementEvents } = buildInsights(result)
  assert.equal(improvementEvents.length, improvements.length)
  assert.ok(strengths.some((text) => text.includes('bâbord')))
  assert.ok(improvements.some((text) => text.includes('tribord') && text.includes('réglage du vent')))
})

test('une régate enregistrée garde ses calculs après migration', () => {
  const old = { id: 'o', points: synthetic([[45, 6, 60]]), ignored: 0, wind: 0, marks: [], course: [], radius: 30, startTime: null }
  const result = analyzeRace(upgradeRace(old))
  assert.equal(upgradeRace(old).windSource, 'manual')
  near(result.stats.distance, 360, 0.1)
  near(result.sails.upwind.vmg, 6 * Math.SQRT1_2, 0.01)
})
