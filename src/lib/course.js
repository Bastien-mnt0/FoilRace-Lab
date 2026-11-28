import { bearing, closestOnSegment, distance, velocityToward } from './geo.js'
import { positionAt } from './track.js'
import { summarize } from './stats.js'
import {
  findLineCrossing,
  findRounding,
  isOverEarly,
  lineSide,
  midpoint,
  roundingRay,
  segmentsAfter,
} from './geometry.js'

export function findPassage(samples, mark, after, radius) {
  let best = null
  let part = null
  for (const [a, b] of segmentsAfter(samples, after)) {
    if (best && a.part !== part) break
    const closest = closestOnSegment(mark, a, b)
    if (closest.distance <= radius) {
      if (!best || closest.distance < best.distance) {
        best = { t: Math.round(a.t + (b.t - a.t) * closest.ratio), distance: closest.distance }
        part = a.part
      }
      if (distance(mark, b) > radius) break
    } else if (best) {
      break
    }
  }
  return best
}

export const courseSteps = (marks, course) =>
  course.flatMap(({ markId, side }) => {
    const mark = marks.find((candidate) => candidate.id === markId)
    return mark ? [{ mark, side }] : []
  })

function measureLeg(samples, from, passage, target) {
  const origin = positionAt(samples, from)
  const arrival = positionAt(samples, passage.t)
  const stats = summarize(samples, from, passage.t)
  const direct = distance(origin, target)
  const progress = direct - distance(arrival, target)
  return {
    from,
    to: passage.t,
    stats,
    extraRatio: progress > 1 ? stats.distance / progress : null,
    vmc: stats.duration ? progress / stats.duration : null,
  }
}

function analyzeStart(samples, line, signal, firstMark) {
  if (!line) return null
  const courseSide = firstMark ? lineSide(line, firstMark) : 0
  const { passage, wrongWay } = findLineCrossing(samples, line, signal ?? samples[0].t, courseSide)
  return {
    passage,
    wrongWay,
    directionChecked: courseSide !== 0,
    early: signal !== null && isOverEarly(samples, line, signal, courseSide),
    delay: passage && signal !== null ? (passage.t - signal) / 1000 : null,
    speed: passage ? positionAt(samples, passage.t).speed : null,
  }
}

export function analyzeCourse(
  samples,
  { marks, course, radius, startTime, startLine, finishLine },
) {
  const first = samples[0].t
  const last = samples.at(-1).t
  const signal = startTime === null ? null : Math.min(Math.max(startTime, first), last)
  const steps = courseSteps(marks, course)
  const start = analyzeStart(samples, startLine, signal, steps[0]?.mark)
  const begin = signal ?? start?.passage?.t ?? first
  const legs = []
  let legStart = begin
  let searchFrom = start?.passage?.t ?? begin
  let blocked = Boolean(start && !start.passage)

  steps.forEach(({ mark, side }, i) => {
    if (blocked) {
      legs.push({ mark, side, passage: null, reason: 'blocked' })
      return
    }
    const previous =
      steps[i - 1]?.mark ?? (startLine ? midpoint(startLine) : positionAt(samples, begin))
    const next = steps[i + 1]?.mark ?? (finishLine ? midpoint(finishLine) : null)
    const ray = side ? roundingRay(mark, side, previous, next) : null
    const rounding = ray === null ? null : findRounding(samples, mark, side, ray, next, searchFrom)
    const passage = rounding ? rounding.passage : findPassage(samples, mark, searchFrom, radius)
    if (!passage) {
      blocked = true
      const reason = rounding?.wrongSide ? 'wrong-side' : 'not-detected'
      legs.push({ mark, side, passage: null, reason, wrong: rounding?.wrongSide ?? null })
      return
    }
    legs.push({
      mark,
      side,
      sideChecked: ray !== null,
      passage,
      ...measureLeg(samples, legStart, passage, mark),
    })
    legStart = passage.t
    searchFrom = passage.t
  })

  if (finishLine) {
    const target = { id: 'finish', name: 'Arrivée', ...midpoint(finishLine) }
    const leg = { mark: target, finish: true, passage: null }
    if (blocked) {
      legs.push({ ...leg, reason: 'blocked' })
    } else {
      const lastMark = steps.at(-1)?.mark
      const toward = lastMark ? -lineSide(finishLine, lastMark) : 0
      const { passage, wrongWay } = findLineCrossing(samples, finishLine, searchFrom + 1, toward)
      if (passage) {
        legs.push({
          ...leg,
          passage,
          directionChecked: toward !== 0,
          ...measureLeg(samples, legStart, passage, passage),
        })
        legStart = passage.t
      } else {
        blocked = true
        const reason = wrongWay ? 'wrong-direction' : 'not-detected'
        legs.push({ ...leg, reason, wrong: wrongWay })
      }
    }
  }

  const completed = legs.length > 0 && !blocked
  return { start: begin, end: completed ? legStart : last, signal, line: start, completed, legs }
}

export const nextMark = (analysis, t) =>
  analysis.legs.find((leg) => !leg.passage || leg.passage.t > t)?.mark ?? null

export const vmgToMark = (position, mark) =>
  position.course === null
    ? null
    : velocityToward(position.groundSpeed, position.course, bearing(position, mark))
