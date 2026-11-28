import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTrack, positionAt } from '../src/lib/track.js'
import { summarize, windAnalysis } from '../src/lib/stats.js'
import { analyzeCourse, nextMark, vmgToMark } from '../src/lib/course.js'
import { markAt, synthetic, T0 } from './helpers.js'

const steady = (wind) => ({ wind, windShifts: [], current: [] })
const plan = (overrides) => ({
  radius: 10,
  startTime: null,
  startLine: null,
  finishLine: null,
  ...overrides,
})
const free = (...ids) => ids.map((markId) => ({ markId, side: null }))

const near = (actual, expected, tolerance = 0.01) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`)

test('vitesse, distance et durée à vitesse constante', () => {
  const stats = summarize(buildTrack(synthetic([[0, 5, 100]])))
  near(stats.distance, 500)
  near(stats.duration, 100)
  near(stats.averageSpeed, 5)
  near(stats.maxSpeed, 5)
  near(stats.best10, 5)
  near(stats.moving, 100)
})

test('la meilleure moyenne 10 s trouve la portion rapide', () => {
  const samples = buildTrack(synthetic([[0, 4, 30], [0, 9, 10], [0, 4, 30]]))
  near(summarize(samples).best10, 9)
})

test('les interruptions ne comptent pas de distance', () => {
  const first = synthetic([[0, 5, 10]])
  const second = synthetic([[0, 5, 10]], { seg: 1 }).map((p) => ({
    ...p,
    lat: p.lat + 0.01,
    t: p.t + 200000,
  }))
  const samples = buildTrack([...first, ...second])
  const stats = summarize(samples)
  near(stats.distance, 100)
  near(stats.recorded, 20)
  near(stats.duration, 210)
  const held = positionAt(samples, T0 + 100000)
  assert.equal(held.gap, true)
  assert.equal(held.speed, 0)
  near(held.dist, 50)
})

test('les points aberrants et les doublons sont écartés', () => {
  for (const index of [0, 10, 20]) {
    const points = synthetic([[0, 5, 20]])
    points[index] = { ...points[index], lat: 1 }
    const samples = buildTrack(points)
    assert.equal(samples.length, 20)
    near(summarize(samples).maxSpeed, 5)
  }
  const points = synthetic([[0, 5, 20]])
  assert.equal(buildTrack([...points, points[4]]).length, 21)
})

test('un saut durable de position crée une interruption', () => {
  const points = synthetic([[0, 5, 20]]).map((p, i) => (i > 9 ? { ...p, lat: p.lat + 0.1 } : p))
  const samples = buildTrack(points)
  assert.equal(samples.length, 21)
  near(summarize(samples).distance, 95)
})

test('interpolation du replay et bornes', () => {
  const samples = buildTrack(synthetic([[90, 4, 10]]))
  const middle = positionAt(samples, T0 + 2500)
  near(middle.dist, 10)
  near(middle.speed, 4)
  near(middle.course, 90, 0.001)
  near(positionAt(samples, T0 - 5000).dist, 0)
  near(positionAt(samples, T0 + 999000).dist, 40)
})

test('VMG au près et au portant, amures', () => {
  const samples = buildTrack(synthetic([[45, 6, 60], [315, 6, 60], [180, 8, 60]]))
  const sails = windAnalysis(samples, samples[0].t, samples.at(-1).t, steady(0))
  near(sails.upwind.seconds, 120)
  near(sails.upwind.vmg, 6 * Math.SQRT1_2)
  near(sails.upwind.angle, 45)
  near(sails.upwind.portShare, 0.5)
  near(sails.downwind.vmg, 8)
  near(sails.downwind.bestVmg, 8)
  near(sails.upwind.bestVmg, 6 * Math.SQRT1_2)
  assert.equal(sails.reach.seconds, 0)
  assert.equal(windAnalysis(samples, samples[0].t, samples.at(-1).t, steady(null)), null)
})

test('passages de bouées entre deux points, dans l’ordre, avec laps', () => {
  const points = synthetic([[0, 5, 100], [180, 5, 100], [0, 5, 100]]).filter(
    (_, i) => i % 7 === 0 || i % 100 === 0,
  )
  const samples = buildTrack(points)
  const marks = [markAt('haut', 480, 3), markAt('bas', 20, 3)]
  const course = ['haut', 'bas', 'haut']
  const result = analyzeCourse(samples, plan({ marks, course: free(...course) }))
  assert.equal(result.completed, true)
  const expected = [96, 196, 296]
  result.legs.forEach((leg, i) => {
    near((leg.passage.t - T0) / 1000, expected[i], 0.05)
    near(leg.passage.distance, 3, 0.05)
  })
  assert.equal(nextMark(result, T0 + 150000).id, 'bas')
})

test('passage non détecté : les bords suivants ne sont pas inventés', () => {
  const samples = buildTrack(synthetic([[0, 5, 100]]))
  const marks = [markAt('loin', 200, 500), markAt('surTrace', 400, 0)]
  const result = analyzeCourse(samples, plan({ marks, course: free('loin', 'surTrace'), radius: 20 }))
  assert.equal(result.completed, false)
  assert.deepEqual(result.legs.map((leg) => leg.passage), [null, null])
  assert.equal(result.end, samples.at(-1).t)
})

test('heure de départ et VMG vers la bouée', () => {
  const samples = buildTrack(synthetic([[0, 5, 100]]))
  const marks = [markAt('m', 400, 0)]
  const result = analyzeCourse(samples, plan({ marks, course: free('m'), startTime: T0 + 20000 }))
  assert.equal(result.start, T0 + 20000)
  near(result.legs[0].passage.t - T0, 80000, 5)
  near(result.legs[0].vmc, 5)
  near(summarize(samples, result.start, result.end).distance, 300, 0.1)
  near(vmgToMark(positionAt(samples, T0 + 30000), marks[0]), 5)
})

test('un virement ne gonfle pas la VMG instantanée', () => {
  const samples = buildTrack(synthetic([[45, 6, 10], [315, 6, 10]]))
  const turn = positionAt(samples, T0 + 10000)
  near(turn.speed, 6)
  near(turn.groundSpeed, 6 * Math.SQRT1_2)
  near(Math.cos((turn.course * Math.PI) / 180) * turn.groundSpeed, 6 * Math.SQRT1_2)
})
