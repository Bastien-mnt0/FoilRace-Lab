import { bearing, distance, normalizeDegrees, signedAngle } from './geo.js'
import { indexAt, positionAt } from './track.js'

export const MAX_ROUNDING_DISTANCE = 250
const METERS_PER_DEGREE = (6371008.8 * Math.PI) / 180

export const projector = (origin) => {
  const scale = Math.cos((origin.lat * Math.PI) / 180)
  return (point) => ({
    x: signedAngle(origin.lon, point.lon) * scale * METERS_PER_DEGREE,
    y: (point.lat - origin.lat) * METERS_PER_DEGREE,
  })
}

export function* segmentsAfter(samples, after) {
  for (let i = indexAt(samples, after); i < samples.length - 1; i += 1) {
    const a = samples[i]
    const b = samples[i + 1]
    if (a.part !== b.part || b.t <= after) continue
    yield [a.t >= after ? a : positionAt(samples, after), b]
  }
}

export const midpoint = ({ a, b }) => ({
  lat: (a.lat + b.lat) / 2,
  lon: normalizeDegrees(a.lon + signedAngle(a.lon, b.lon) / 2 + 180) - 180,
})

export function lineSide({ a, b }, point) {
  const project = projector(a)
  const end = project(b)
  const p = project(point)
  const offset = (end.x * p.y - end.y * p.x) / (Math.hypot(end.x, end.y) || 1)
  return Math.abs(offset) < 1 ? 0 : Math.sign(offset)
}

function lineCrossings(samples, line, after) {
  const project = projector(line.a)
  const end = project(line.b)
  const length = end.x * end.x + end.y * end.y
  const crossings = []
  if (!length) return crossings
  for (const [a, b] of segmentsAfter(samples, after)) {
    const pa = project(a)
    const pb = project(b)
    const sa = end.x * pa.y - end.y * pa.x
    const sb = end.x * pb.y - end.y * pb.x
    if (!((sa < 0 && sb >= 0) || (sa > 0 && sb <= 0))) continue
    const ratio = sa / (sa - sb)
    const x = pa.x + (pb.x - pa.x) * ratio
    const y = pa.y + (pb.y - pa.y) * ratio
    const along = (x * end.x + y * end.y) / length
    if (along < 0 || along > 1) continue
    crossings.push({
      t: Math.round(a.t + (b.t - a.t) * ratio),
      lat: a.lat + (b.lat - a.lat) * ratio,
      lon: a.lon + (b.lon - a.lon) * ratio,
      toward: sa < 0 ? 1 : -1,
    })
  }
  return crossings
}

export function findLineCrossing(samples, line, after, toward) {
  let wrongWay = null
  for (const crossing of lineCrossings(samples, line, after)) {
    if (crossing.t < after) continue
    if (!toward || crossing.toward === toward) return { passage: crossing, wrongWay }
    wrongWay ??= crossing
  }
  return { passage: null, wrongWay }
}

export function isOverEarly(samples, line, signal, courseSide) {
  if (!courseSide) return false
  const last = lineCrossings(samples, line, samples[0].t)
    .filter((crossing) => crossing.t < signal)
    .at(-1)
  return last?.toward === courseSide && lineSide(line, positionAt(samples, signal)) === courseSide
}

export function roundingRay(mark, side, previous, next) {
  const sign = side === 'port' ? 1 : -1
  const back = distance(mark, previous) >= 1 ? bearing(mark, previous) : null
  const ahead = next && distance(mark, next) >= 1 ? bearing(mark, next) : null
  if (back === null && ahead === null) return null
  if (back === null) return normalizeDegrees(ahead - sign * 90)
  const heading = normalizeDegrees(back + 180)
  if (ahead === null) return normalizeDegrees(heading + sign * 90)
  const spread = signedAngle(back, ahead)
  if (Math.abs(spread) > 170) return normalizeDegrees(heading + sign * 90)
  const inner = normalizeDegrees(back + spread / 2)
  const turn = signedAngle(heading, ahead)
  const against = turn * sign > 0 && Math.abs(turn) < 150
  return against ? inner : normalizeDegrees(inner + 180)
}

function hasLeft(point, mark, next) {
  const leg = next ? distance(mark, next) : 0
  return leg >= 1
    ? distance(point, next) <= leg / 2
    : distance(point, mark) > MAX_ROUNDING_DISTANCE
}

export function findRounding(samples, mark, side, ray, next, after) {
  const project = projector(mark)
  const angle = (ray * Math.PI) / 180
  const axis = { x: Math.sin(angle), y: Math.cos(angle) }
  const rotate = (p) => ({
    along: p.x * axis.x + p.y * axis.y,
    across: axis.x * p.y - axis.y * p.x,
  })
  const expected = side === 'port' ? -1 : 1
  let winding = 0
  let wrongSide = null
  let candidate = null

  for (const [a, b] of segmentsAfter(samples, after)) {
    const pa = rotate(project(a))
    const pb = rotate(project(b))
    const clockwise = pa.across > 0 && pb.across <= 0
    const anticlockwise = pa.across < 0 && pb.across >= 0
    if (clockwise || anticlockwise) {
      const ratio = pa.across / (pa.across - pb.across)
      const reach = pa.along + (pb.along - pa.along) * ratio
      const t = Math.round(a.t + (b.t - a.t) * ratio)
      if (reach > 0 && reach <= MAX_ROUNDING_DISTANCE && t > after) {
        winding += (clockwise ? 1 : -1) === expected ? 1 : -1
        if (winding === 1) candidate ??= { t, distance: reach }
        if (winding <= 0) candidate = null
        if (winding === -1) wrongSide ??= { t, distance: reach }
      }
    }
    if (candidate && hasLeft(b, mark, next)) break
  }

  return { passage: candidate, wrongSide }
}
