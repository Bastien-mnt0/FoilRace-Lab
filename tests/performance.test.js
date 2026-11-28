import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTrack } from '../src/lib/track.js'
import { analyzeRace } from '../src/lib/raceAnalysis.js'
import { upgradeRace } from '../src/lib/race.js'
import {
  analyzePerformance, bestByDuration, bestOverDistance, buildPolar, buildSeries, vmgProfile,
} from '../src/lib/performance.js'
import { analyzeTactics, buildPolarModel, theoreticalLeg } from '../src/lib/tactics.js'
import { dispersion, raceMetrics, trend } from '../src/lib/progress.js'
import { markAt, synthetic, T0 } from './helpers.js'

const near = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`)
const makeRace = (points, extra = {}) =>
  upgradeRace({
    id: 'r', name: 'T', points, ignored: 0, wind: 0, marks: [], course: [], radius: 30,
    startTime: null, ...extra,
  })

// Près bâbord 45° puis tribord 315°, 6 m/s, 4 bords de 60 s : vent du nord (0°).
const zigzag = () => synthetic([
  [45, 6, 60], [315, 6, 60], [45, 6, 60], [315, 6, 60],
])

test('meilleures vitesses : vitesse constante', () => {
  const samples = buildTrack(synthetic([[90, 8, 120]]))
  const best = bestByDuration(samples, samples[0].t, samples.at(-1).t)
  near(best.find((b) => b.seconds === 10).speed, 8, 0.05)
  near(best.find((b) => b.seconds === 60).speed, 8, 0.05)
  assert.equal(best.find((b) => b.seconds === 300).speed, null)
})

test('meilleur temps sur distance : accélération puis vitesse stable', () => {
  const samples = buildTrack(synthetic([[0, 4, 60], [0, 10, 60]]))
  const hundred = bestOverDistance(samples, samples[0].t, samples.at(-1).t, 100)
  near(hundred.seconds, 10, 0.2)
  near(hundred.speed, 10, 0.2)
  assert.equal(bestOverDistance(samples, samples[0].t, samples.at(-1).t, 5000), null)
})

test('la distance ne traverse pas un trou de signal', () => {
  const a = synthetic([[0, 5, 30]])
  const b = synthetic([[0, 5, 30]], { seg: 1 }).map((p) => ({ ...p, t: p.t + 200000 }))
  const samples = buildTrack([...a, ...b])
  assert.equal(bestOverDistance(samples, samples[0].t, samples.at(-1).t, 200), null)
})

test('série point par point : angle, VMG, amure', () => {
  const samples = buildTrack(zigzag())
  const race = makeRace(zigzag())
  const points = buildSeries(samples, { wind: 0, windShifts: [], current: [] }, race, samples[0].t, samples.at(-1).t)
  const mid = points.find((p) => p.t === T0 + 30000)
  near(mid.angle, 45, 1)
  assert.equal(mid.tack, 'port')
  near(mid.vmg, 6 * Math.SQRT1_2, 0.1)
  const other = points.find((p) => p.t === T0 + 90000)
  assert.equal(other.tack, 'starboard')
  assert.equal(buildSeries(samples, { wind: null, windShifts: [], current: [] }, race, 0, Infinity), null)
})

test('polaire et profil de VMG', () => {
  const samples = buildTrack(zigzag())
  const race = makeRace(zigzag())
  const points = buildSeries(samples, { wind: 0, windShifts: [], current: [] }, race, samples[0].t, samples.at(-1).t)
  const polar = buildPolar(points)
  const port = polar.find((b) => b.tack === 'port' && b.from === 40)
  assert.ok(port.reliable)
  near(port.p90, 6, 0.1)
  const profile = vmgProfile(points, 'upwind')
  near(profile.actual.angle, 45, 1)
  near(profile.best.angle, 45, 5)
})

test('analyse complète : bords, bâbord/tribord, aucun vent', () => {
  const race = makeRace(zigzag())
  const result = analyzeRace(race)
  const performance = analyzePerformance(result, race)
  assert.ok(performance.hasWind)
  assert.equal(performance.boards.length, 4)
  assert.ok(performance.boards.every((b) => b.kind === 'upwind'))
  near(performance.tacks.upwind.port.speed, 6, 0.1)
  near(performance.tacks.upwind.starboard.speed, 6, 0.1)
  assert.ok(performance.regularity.upwind.speedCv < 0.05)

  const noWind = makeRace(zigzag(), { wind: null })
  const bare = analyzePerformance(analyzeRace(noWind), noWind)
  assert.equal(bare.hasWind, false)
  assert.equal(bare.polars, undefined)
  assert.ok(bare.bestDurations.length > 0)
})

// Trace couvrant plusieurs angles sur les deux amures (près, travers, largue), vitesse constante.
const wide = () => synthetic([
  [45, 6, 40], [90, 6, 40], [135, 6, 40], [315, 6, 40], [270, 6, 40], [225, 6, 40],
])

test('trajectoire théorique : avec sa polaire, un bord au près se fait en zigzag', () => {
  const race = makeRace(wide())
  const result = analyzeRace(race)
  const performance = analyzePerformance(result, race)
  const model = buildPolarModel(performance.polars.all)
  assert.ok(model)
  // Marque exactement au vent à 500 m : progression = 6·cos45° = 4,24 m/s
  const theory = theoreticalLeg(model, 0, 0, 500)
  near(theory.time, 500 / (6 * Math.SQRT1_2), 6)
  near(theory.distance / 500, Math.SQRT2, 0.06)
})

test('polaire insuffisante : pas de modèle', () => {
  assert.equal(buildPolarModel([]), null)
})

test('bilan tactique : départ anticipé probable et marge GPS', () => {
  // Ligne est-ouest en y=0, bouée au nord. Le bateau remonte vers le nord et passe la ligne avant le signal.
  const points = synthetic([[0, 5, 60]]).map((p) => ({ ...p, lat: p.lat - 20 / 111194.9 }))
  const race = makeRace(points, {
    wind: 0,
    marks: [markAt('m1', 400, 0)],
    course: [{ markId: 'm1', side: null }],
    startLine: { a: { lat: 0, lon: -50 / 111194.9 }, b: { lat: 0, lon: 50 / 111194.9 } },
    startTime: T0 + 10000,
  })
  const result = analyzeRace(race)
  const performance = analyzePerformance(result, race)
  const tactics = analyzeTactics(result, race, performance)
  assert.ok(tactics.start.early)
  assert.ok(tactics.start.early.over > 10)
  assert.equal(tactics.start.early.confidence, 'probable')
  assert.ok(tactics.debrief.errors.some((e) => /anticipé/.test(e.text)))
  assert.ok(tactics.debrief.limits.length > 0)
})

test('progression : tendance seulement à partir de 3 valeurs', () => {
  assert.equal(trend([1, 2]), null)
  assert.equal(trend([1, null, 3]), null)
  near(trend([10, 11, 12, 13]).slope, 1, 1e-9)
  assert.equal(dispersion([1, 2]), null)
  near(dispersion([10, 10, 10]), 0, 1e-9)
})

test('indicateurs de régate : valeurs absentes restent null', () => {
  const race = makeRace(zigzag(), { wind: null })
  const metrics = raceMetrics(analyzeRace(race), race)
  assert.equal(metrics.upwindVmg, null)
  assert.equal(metrics.tacks, null)
  assert.ok(metrics.averageSpeed > 5)
})
