import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTrack } from '../src/lib/track.js'
import { analyzeCourse } from '../src/lib/course.js'
import { roundingRay } from '../src/lib/geometry.js'
import { waterSummary, windAnalysis } from '../src/lib/stats.js'
import { addReading, currentAt, throughWater, windAt } from '../src/lib/conditions.js'
import { upgradeRace } from '../src/lib/race.js'
import { markAt, METERS_PER_DEGREE, synthetic, T0 } from './helpers.js'

const near = (actual, expected, tolerance = 0.05) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`)

const point = (north, east) => ({ lat: north / METERS_PER_DEGREE, lon: east / METERS_PER_DEGREE })
const line = (north, west = -50, east = 50) => ({ a: point(north, west), b: point(north, east) })

const trackThrough = (...waypoints) => {
  let t = 0
  return buildTrack(
    waypoints.flatMap(([north, east], i) => {
      if (i === 0) return [{ ...point(north, east), t: T0, seg: 0 }]
      const [fromNorth, fromEast] = waypoints[i - 1]
      const steps = Math.max(1, Math.ceil(Math.hypot(north - fromNorth, east - fromEast) / 5))
      return Array.from({ length: steps }, (_, step) => {
        const ratio = (step + 1) / steps
        t += 1000
        return {
          ...point(fromNorth + (north - fromNorth) * ratio, fromEast + (east - fromEast) * ratio),
          t: T0 + t,
          seg: 0,
        }
      })
    }),
  )
}

const marks = [markAt('haut', 500, 0), markAt('bas', 0, 0)]
const race = (course, extra = {}) => ({
  marks,
  course,
  radius: 30,
  startTime: null,
  startLine: null,
  finishLine: null,
  ...extra,
})
const upwindThenBottom = (side) => [{ markId: 'haut', side }, { markId: 'bas', side: null }]
const passingEast = trackThrough([0, 22], [541, 22], [541, -22], [-3, -22], [-3, 3], [-100, 3])
const passingWest = trackThrough([0, -22], [541, -22], [541, 22], [-3, 22], [-3, -3], [-100, -3])

test('contournement : bâbord et tribord validés du bon côté seulement', () => {
  for (const [track, good, bad] of [
    [passingEast, 'port', 'starboard'],
    [passingWest, 'starboard', 'port'],
  ]) {
    const valid = analyzeCourse(track, race(upwindThenBottom(good)))
    assert.equal(valid.completed, true)
    assert.equal(valid.legs[0].sideChecked, true)
    near(valid.legs[0].passage.distance, 41, 0.2)
    const invalid = analyzeCourse(track, race(upwindThenBottom(bad)))
    assert.equal(invalid.legs[0].reason, 'wrong-side')
    assert.equal(invalid.legs[1].reason, 'blocked')
  }
})

test('contournement : passer à côté sans tourner autour ne valide pas', () => {
  const track = trackThrough([0, 15], [495, 15], [0, 15])
  const result = analyzeCourse(track, race(upwindThenBottom('port')))
  assert.equal(result.legs[0].reason, 'not-detected')
  assert.equal(analyzeCourse(track, race(upwindThenBottom(null))).legs[0].reason, undefined)
})

test('contournement : un tour défait ne compte pas, la correction si', () => {
  const undone = trackThrough([0, 20], [540, 20], [540, -20], [540, 20], [0, 20])
  assert.equal(analyzeCourse(undone, race(upwindThenBottom('port'))).legs[0].passage, null)
  assert.equal(analyzeCourse(undone, race(upwindThenBottom('starboard'))).legs[0].passage, null)
  const corrected = trackThrough(
    [0, -20], [540, -20], [540, 20], [540, -20], [540, -40], [480, -40],
    [480, 30], [540, 30], [540, -20], [0, -20],
  )
  const result = analyzeCourse(corrected, race(upwindThenBottom('port')))
  assert.ok(result.legs[0].passage, 'la correction doit valider')
  assert.ok((result.legs[0].passage.t - T0) / 1000 > 140, 'après la correction, pas avant')
})

test('rayon de contrôle vers l’extérieur du virage', () => {
  const mark = point(0, 0)
  near(roundingRay(mark, 'port', point(-100, 0), point(-100, 0)), 0)
  near(roundingRay(mark, 'port', point(-100, 0), point(0, -100)), 45)
  near(roundingRay(mark, 'starboard', point(-100, 0), point(0, 100)), 315)
  near(roundingRay(mark, 'port', point(-100, 0), point(100, 0)), 90)
  near(roundingRay(mark, 'starboard', point(-100, 0), point(100, 0)), 270)
  near(roundingRay(mark, 'port', point(-100, 0), null), 90)
  assert.equal(roundingRay(mark, 'port', mark, null), null)
})

const course = [{ markId: 'haut', side: null }]

test('ligne de départ : sens, délai et vitesse', () => {
  const track = trackThrough([-100, 0], [500, 0], [600, 0])
  const result = analyzeCourse(
    track,
    race(course, { startLine: line(0), startTime: T0 + 10000 }),
  )
  near((result.line.passage.t - T0) / 1000, 20)
  near(result.line.delay, 10)
  near(result.line.speed, 5)
  assert.equal(result.line.early, false)
  assert.equal(result.start, T0 + 10000)
  assert.equal(result.completed, true)
})

test('ligne de départ : franchissement hors des extrémités ou à contresens refusé', () => {
  const outside = trackThrough([-100, 80], [100, 80], [500, 0])
  const missed = analyzeCourse(outside, race(course, { startLine: line(0) }))
  assert.equal(missed.line.passage, null)
  assert.equal(missed.legs[0].reason, 'blocked')
  assert.equal(missed.completed, false)
  const backwards = trackThrough([100, 0], [-100, 0])
  const refused = analyzeCourse(backwards, race(course, { startLine: line(0) }))
  assert.equal(refused.line.passage, null)
  assert.ok(refused.line.wrongWay)
})

test('départ anticipé : signalé, puis validé après retour', () => {
  const track = trackThrough([-50, 0], [40, 0], [-50, 0], [500, 0])
  const result = analyzeCourse(
    track,
    race(course, { startLine: line(0), startTime: T0 + 20000 }),
  )
  assert.equal(result.line.early, true)
  assert.ok((result.line.passage.t - T0) / 1000 > 40)
})

test('arrivée : franchie après la dernière bouée et dans le bon sens', () => {
  const finishLine = line(250)
  const good = trackThrough([0, 20], [540, 20], [540, -20], [100, -20])
  const result = analyzeCourse(
    good,
    race([{ markId: 'haut', side: 'port' }], { finishLine }),
  )
  assert.equal(result.completed, true)
  assert.equal(result.legs.at(-1).finish, true)
  assert.equal(result.legs.at(-1).directionChecked, true)
  assert.equal(result.end, result.legs.at(-1).passage.t)
  assert.ok(result.end > result.legs[0].passage.t)
  const short = trackThrough([0, 20], [540, 20], [540, -20], [300, -20])
  const unfinished = analyzeCourse(short, race([{ markId: 'haut', side: 'port' }], { finishLine }))
  assert.equal(unfinished.completed, false)
  assert.equal(unfinished.legs.at(-1).reason, 'not-detected')
})

test('ligne unique de départ et d’arrivée sans bouée : deux franchissements distincts', () => {
  const track = trackThrough([-50, 0], [50, 0], [50, 20], [-50, 20])
  const result = analyzeCourse(track, race([], { startLine: line(0), finishLine: line(0) }))
  assert.equal(result.completed, true)
  assert.ok(result.legs[0].passage.t > result.line.passage.t)
})

test('vent variable : interpolation circulaire et maintien aux extrémités', () => {
  let windShifts = addReading([], { t: 20000, direction: 20 })
  windShifts = addReading(windShifts, { t: 10000, direction: 340 })
  const conditions = { wind: 180, windShifts }
  near(windAt(conditions, 15000), 0)
  near(windAt(conditions, 0), 340)
  near(windAt(conditions, 99000), 20)
  assert.equal(windAt({ wind: 90, windShifts: [] }, 0), 90)
  assert.equal(addReading(windShifts, { t: 20000, direction: 30 }).length, 2)
})

test('vent variable : la VMG suit la rotation', () => {
  const samples = buildTrack(synthetic([[45, 6, 60], [135, 6, 60]]))
  const windShifts = [
    { t: T0 + 59999, direction: 0 },
    { t: T0 + 60000, direction: 90 },
  ]
  const sails = windAnalysis(samples, T0, T0 + 120000, { wind: null, windShifts, current: [] })
  near(sails.upwind.seconds, 120)
  near(sails.upwind.vmg, 6 * Math.SQRT1_2, 0.01)
})

test('courant : vitesse surface = vitesse fond − courant', () => {
  const along = throughWater(5, 0, { speed: 1, course: 0 })
  near(along.speed, 4)
  near(along.course, 0)
  near(throughWater(5, 0, { speed: 1, course: 180 }).speed, 6)
  const cross = throughWater(4, 0, { speed: 3, course: 90 })
  near(cross.speed, 5)
  near(cross.course, 323.13)
  const drifting = throughWater(0, null, { speed: 1, course: 90 })
  near(drifting.speed, 1)
  near(drifting.course, 270)
  assert.deepEqual(throughWater(5, 12, null), { speed: 5, course: 12 })
})

test('courant : effet sur le résumé, constant ou variable', () => {
  const samples = buildTrack(synthetic([[0, 5, 100]]))
  const current = [{ t: T0, direction: 0, speed: 1 }]
  const summary = waterSummary(samples, T0, T0 + 100000, current)
  near(summary.distance, 400)
  near(summary.averageSpeed, 4)
  const sails = windAnalysis(samples, T0, T0 + 100000, { wind: 0, windShifts: [], current })
  near(sails.upwind.vmg, 4, 0.01)
  near(sails.upwind.bestVmg, 4, 0.01)
  const tide = [
    { t: T0, direction: 90, speed: 1 },
    { t: T0 + 100000, direction: 270, speed: 1 },
  ]
  near(currentAt(tide, T0 + 50000).speed, 0)
  assert.equal(currentAt([], T0), null)
  assert.equal(waterSummary(samples, T0, T0 + 100000, []), null)
})

test('les régates de la version précédente sont migrées sans perte', () => {
  const old = { id: 'x', wind: 45, marks, course: ['haut', 'bas'] }
  const upgraded = upgradeRace(old)
  assert.deepEqual(upgraded.course, [
    { markId: 'haut', side: null },
    { markId: 'bas', side: null },
  ])
  assert.equal(upgraded.wind, 45)
  assert.deepEqual([upgraded.windShifts, upgraded.current], [[], []])
  assert.deepEqual(upgradeRace(upgraded), upgraded)
})

test('contournement : deux tours successifs de la même bouée', () => {
  const lap = [[541, 22], [541, -22], [-3, -22], [-3, 22]]
  const track = trackThrough([0, 22], ...lap, ...lap, [100, 22])
  const steps = ['haut', 'bas', 'haut', 'bas'].map((markId) => ({ markId, side: 'port' }))
  const result = analyzeCourse(track, race(steps))
  assert.equal(result.completed, true)
  const times = result.legs.map((leg) => leg.passage.t)
  assert.deepEqual(times, [...times].sort((a, b) => a - b))
  assert.equal(new Set(times).size, 4)
})
