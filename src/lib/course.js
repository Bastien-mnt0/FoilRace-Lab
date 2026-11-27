import { bearing, closestOnSegment, distance, velocityToward } from './geo.js'
import { indexAt, positionAt } from './track.js'
import { summarize } from './stats.js'

export function findPassage(samples, mark, after, radius) {
  let best = null
  for (let i = indexAt(samples, after); i < samples.length - 1; i += 1) {
    const a = samples[i]
    const b = samples[i + 1]
    if (a.part !== b.part) {
      if (best) break
      continue
    }
    const start = a.t >= after ? a : positionAt(samples, after)
    if (b.t <= start.t) continue
    const closest = closestOnSegment(mark, start, b)
    if (closest.distance <= radius) {
      if (!best || closest.distance < best.distance) {
        best = {
          t: Math.round(start.t + (b.t - start.t) * closest.ratio),
          distance: closest.distance,
        }
      }
      if (distance(mark, b) > radius) break
    } else if (best) {
      break
    }
  }
  return best
}

export const courseMarks = (marks, course) =>
  course.map((id) => marks.find((mark) => mark.id === id)).filter(Boolean)

export function analyzeCourse(samples, { marks, course, radius, startTime }) {
  const first = samples[0].t
  const last = samples[samples.length - 1].t
  const start = Math.min(Math.max(startTime ?? first, first), last)
  const sequence = courseMarks(marks, course)
  const legs = []
  let from = start
  let blocked = false

  for (const mark of sequence) {
    const passage = blocked ? null : findPassage(samples, mark, from, radius)
    if (!passage) {
      blocked = true
      legs.push({ mark, passage: null })
      continue
    }
    const origin = positionAt(samples, from)
    const arrival = positionAt(samples, passage.t)
    const stats = summarize(samples, from, passage.t)
    const direct = distance(origin, mark)
    const progress = direct - distance(arrival, mark)
    legs.push({
      mark,
      passage,
      from,
      to: passage.t,
      stats,
      direct,
      extraRatio: direct > radius ? stats.distance / progress : null,
      vmc: stats.duration ? progress / stats.duration : null,
    })
    from = passage.t
  }

  const completed = sequence.length > 0 && !blocked
  return { start, end: completed ? from : last, completed, legs }
}

export function nextMark(analysis, marks, course, t) {
  const sequence = courseMarks(marks, course)
  const index = analysis.legs.findIndex((leg) => !leg.passage || leg.passage.t > t)
  return index === -1 ? null : sequence[index]
}

export const vmgToMark = (position, mark) =>
  position.course === null
    ? null
    : velocityToward(position.groundSpeed, position.course, bearing(position, mark))
