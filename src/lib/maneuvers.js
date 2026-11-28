import { normalizeDegrees, signedAngle } from './geo.js'
import { currentAt, hasWind, throughWater, windAt } from './conditions.js'
import { indexAt } from './track.js'

export const RULES = {
  minSpeed: 2,
  minAngle: 10,
  maxAngle: 170,
  stableSeconds: 5,
  maxTransitionSeconds: 45,
  alignedDegrees: 10,
  recoveryRatio: 0.95,
  recoveryHoldSeconds: 2,
  recoveryLimitSeconds: 60,
  unrecoveredWindowSeconds: 30,
}

const average = (values) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null

export function waterSeries(samples, conditions) {
  const { current } = conditions
  return samples.map((sample) => {
    const water = current.length
      ? throughWater(sample.groundSpeed, sample.course, currentAt(current, sample.t))
      : { speed: sample.speed, course: sample.course }
    const wind = windAt(conditions, sample.t)
    return {
      t: sample.t,
      part: sample.part,
      speed: water.speed,
      course: water.course,
      angle: water.course === null ? null : signedAngle(wind, water.course),
      made: current.length ? water.speed : sample.groundSpeed,
    }
  })
}

function stableRuns(series) {
  const runs = []
  let run = null
  series.forEach((point, i) => {
    const absolute = point.angle === null ? null : Math.abs(point.angle)
    const sign =
      point.speed >= RULES.minSpeed &&
      absolute !== null &&
      absolute >= RULES.minAngle &&
      absolute <= RULES.maxAngle
        ? Math.sign(point.angle)
        : 0
    if (run && sign === run.sign && point.part === run.part) {
      run.last = i
      return
    }
    if (run) runs.push(run)
    run = sign ? { sign, part: point.part, first: i, last: i } : null
  })
  if (run) runs.push(run)
  return runs.filter(
    ({ first, last }) => series[last].t - series[first].t >= RULES.stableSeconds * 1000,
  )
}

function turnType(series, from, to) {
  let angle = series[from].angle
  let previous = angle
  for (let i = from + 1; i <= to; i += 1) {
    const point = series[i]
    if (point.angle === null || point.speed < 0.5) continue
    angle += signedAngle(previous, point.angle)
    previous = point.angle
  }
  if (Math.sign(angle) === Math.sign(series[from].angle) && Math.abs(angle) < 180) return null
  return Math.abs(angle) < 180 ? 'tack' : 'gybe'
}

function meanCourse(points) {
  let x = 0
  let y = 0
  for (const { course } of points) {
    if (course === null) continue
    x += Math.cos((course * Math.PI) / 180)
    y += Math.sin((course * Math.PI) / 180)
  }
  return x || y ? normalizeDegrees((Math.atan2(y, x) * 180) / Math.PI) : null
}

function between(series, from, to, part) {
  const found = []
  for (let i = indexAt(series, from); i < series.length && series[i].t <= to; i += 1) {
    if (series[i].part === part && series[i].t >= from) found.push(series[i])
  }
  return found
}

function alignedWith(point, course) {
  return (
    course !== null &&
    point.course !== null &&
    Math.abs(signedAngle(course, point.course)) <= RULES.alignedDegrees
  )
}

function turnBounds(series, entry, exit, crossing) {
  const tc = series[crossing].t
  const reference = (run, from, to, fallbackFrom, fallbackTo) => {
    const inside = (a, b) =>
      between(series, Math.max(a, series[run.first].t), Math.min(b, series[run.last].t), run.part)
    const preferred = inside(from, to)
    return meanCourse(preferred.length ? preferred : inside(fallbackFrom, fallbackTo))
  }
  const before = reference(entry, tc - 20000, tc - 8000, tc - 8000, tc - 3000)
  const after = reference(exit, tc + 8000, tc + 20000, tc + 3000, tc + 8000)
  const start = between(series, tc - 20000, tc - 1, entry.part)
    .filter((point) => alignedWith(point, before))
    .at(-1)
  const end = between(series, tc, tc + 20000, exit.part).find((point) => alignedWith(point, after))
  return {
    start: start?.t ?? Math.max(series[entry.first].t, tc - 8000),
    end: end?.t ?? Math.min(series[exit.last].t, tc + 8000),
    approximate: !start || !end,
  }
}

function madeGood(series, from, to, part, goal) {
  const points = between(series, from, to, part)
  let total = 0
  for (let i = 1; i < points.length; i += 1) {
    const value = (point) =>
      point.course === null ? 0 : goal * point.made * Math.cos((point.angle * Math.PI) / 180)
    total += ((value(points[i - 1]) + value(points[i])) / 2) * ((points[i].t - points[i - 1].t) / 1000)
  }
  return { distance: total, to: points.at(-1)?.t ?? from }
}

function recoveryTime(series, start, minimumAt, target, limit, part) {
  const candidates = between(series, minimumAt, limit, part)
  for (let i = 0; i < candidates.length; i += 1) {
    if (candidates[i].speed < target) continue
    const holdUntil = candidates[i].t + RULES.recoveryHoldSeconds * 1000
    const held = candidates.slice(i).filter((point) => point.t <= holdUntil)
    if (held.at(-1).t >= holdUntil - 500 && held.every((point) => point.speed >= target)) {
      return candidates[i].t - start
    }
  }
  return null
}

function measure(series, turn, next) {
  const { start, end, part, type, approximate } = turn
  const before = between(series, start - 5000, start, part)
  const speedBefore = average(before.map((point) => point.speed))
  const speedAfter = average(between(series, end, end + 5000, part).map((point) => point.speed))
  const limit = Math.max(
    turn.t,
    Math.min(start + RULES.recoveryLimitSeconds * 1000, next ?? Infinity),
  )
  const lowWindow = between(series, start, Math.min(end + 10000, limit), part)
  const slowest = lowWindow.reduce((low, point) => (point.speed < low.speed ? point : low))
  const target = speedBefore * RULES.recoveryRatio
  const recovery =
    slowest.speed >= target
      ? 0
      : recoveryTime(series, start, slowest.t, target, limit, part)
  const lossEnd =
    recovery === null
      ? Math.min(start + RULES.unrecoveredWindowSeconds * 1000, limit)
      : Math.max(end, start + recovery)
  const goal = type === 'tack' ? 1 : -1
  const reference = average(
    between(series, start - 10000, start, part)
      .filter((point) => point.course !== null)
      .map((point) => goal * point.made * Math.cos((point.angle * Math.PI) / 180)),
  )
  const achieved = madeGood(series, start, lossEnd, part, goal)
  const complete = achieved.to >= lossEnd - 1500
  return {
    ...turn,
    duration: (end - start) / 1000,
    speedBefore,
    speedAfter,
    minSpeed: slowest.speed,
    recovery: recovery === null ? null : recovery / 1000,
    distanceLost:
      reference !== null && reference > 0.5
        ? (reference * (achieved.to - start)) / 1000 - achieved.distance
        : null,
    uncertain: approximate || !complete || before.length < 3,
  }
}

export function detectManeuvers(samples, conditions, from, to) {
  if (!hasWind(conditions)) return null
  const series = waterSeries(samples, conditions)
  const runs = stableRuns(series)
  const turns = []

  for (let i = 1; i < runs.length; i += 1) {
    const entry = runs[i - 1]
    const exit = runs[i]
    if (entry.part !== exit.part || entry.sign === exit.sign) continue
    const gap = series[exit.first].t - series[entry.last].t
    if (gap > RULES.maxTransitionSeconds * 1000) continue
    const type = turnType(series, entry.last, exit.first)
    if (!type) continue
    let crossing = entry.last + 1
    while (
      crossing < exit.first &&
      (series[crossing].angle === null || Math.sign(series[crossing].angle) !== exit.sign)
    ) {
      crossing += 1
    }
    const t = series[crossing].t
    if (t < from || t > to) continue
    turns.push({
      type,
      t,
      part: entry.part,
      entryTack: entry.sign > 0 ? 'port' : 'starboard',
      ...turnBounds(series, entry, exit, crossing),
    })
  }

  return turns.map((turn, i) => measure(series, turn, turns[i + 1]?.start))
}

export function summarizeManeuvers(maneuvers, type) {
  const list = maneuvers.filter((maneuver) => maneuver.type === type)
  const values = (key) => list.map((item) => item[key]).filter((value) => value !== null)
  return {
    count: list.length,
    duration: average(values('duration')),
    distanceLost: average(values('distanceLost')),
    recovery: average(values('recovery')),
    unrecovered: list.filter((item) => item.recovery === null).length,
  }
}

export function rankManeuvers(maneuvers, type) {
  const ordered = maneuvers
    .filter((item) => item.type === type && item.distanceLost !== null && !item.uncertain)
    .sort((a, b) => a.distanceLost - b.distanceLost)
  const size = Math.min(3, Math.floor(ordered.length / 2))
  return { best: ordered.slice(0, size), worst: ordered.slice(ordered.length - size).reverse() }
}

