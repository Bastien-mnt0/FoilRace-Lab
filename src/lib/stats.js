import { bearing, distance, signedAngle, velocityToward } from './geo.js'
import { indexAt, positionAt } from './track.js'

export const MOVING_SPEED = 1
export const UPWIND_LIMIT = 70
export const DOWNWIND_LIMIT = 110

function forEachInterval(samples, from, to, visit) {
  for (let i = indexAt(samples, from); i < samples.length - 1; i += 1) {
    const a = samples[i]
    const b = samples[i + 1]
    if (a.t >= to) break
    if (a.part !== b.part) continue
    const overlap = Math.min(b.t, to) - Math.max(a.t, from)
    if (overlap <= 0) continue
    const seconds = overlap / 1000
    const speed = (b.dist - a.dist) / ((b.t - a.t) / 1000)
    visit({ a, b, seconds, speed, length: speed * seconds })
  }
}

export function bestAverageSpeed(samples, from, to, windowMs) {
  let best = null
  const consider = (start) => {
    const end = start + windowMs
    if (start < from || end > to) return
    const a = positionAt(samples, start)
    const b = positionAt(samples, end)
    if (a.part !== b.part || a.gap || b.gap) return
    const speed = (b.dist - a.dist) / (windowMs / 1000)
    if (best === null || speed > best) best = speed
  }
  consider(from)
  consider(to - windowMs)
  for (const sample of samples) {
    consider(sample.t)
    consider(sample.t - windowMs)
  }
  return best
}

export function summarize(samples, from = samples[0].t, to = samples[samples.length - 1].t) {
  let length = 0
  let recorded = 0
  let movingLength = 0
  let moving = 0
  forEachInterval(samples, from, to, (interval) => {
    length += interval.length
    recorded += interval.seconds
    if (interval.speed >= MOVING_SPEED) {
      movingLength += interval.length
      moving += interval.seconds
    }
  })
  let maxSpeed = 0
  for (const sample of samples) {
    if (sample.t >= from && sample.t <= to && sample.speed > maxSpeed) maxSpeed = sample.speed
  }
  return {
    duration: Math.max(0, (to - from) / 1000),
    recorded,
    moving,
    distance: length,
    averageSpeed: recorded ? length / recorded : 0,
    movingSpeed: moving ? movingLength / moving : 0,
    maxSpeed,
    best10: bestAverageSpeed(samples, from, to, 10000),
  }
}

export const pointOfSail = (angle) => {
  const absolute = Math.abs(angle)
  if (absolute < UPWIND_LIMIT) return 'upwind'
  if (absolute > DOWNWIND_LIMIT) return 'downwind'
  return 'reach'
}

export function windAnalysis(samples, from, to, wind) {
  if (wind === null) return null
  const empty = () => ({ seconds: 0, length: 0, vmg: 0, angle: 0, port: 0, bestVmg: null })
  const groups = { upwind: empty(), reach: empty(), downwind: empty() }

  forEachInterval(samples, from, to, ({ a, b, seconds, speed, length }) => {
    if (speed < MOVING_SPEED || distance(a, b) === 0) return
    const course = bearing(a, b)
    const angle = signedAngle(wind, course)
    const kind = pointOfSail(angle)
    const group = groups[kind]
    const upwindVmg = velocityToward(speed, course, wind)
    group.seconds += seconds
    group.length += length
    group.vmg += (kind === 'downwind' ? -upwindVmg : upwindVmg) * seconds
    group.angle += Math.abs(angle) * seconds
    if (angle > 0) group.port += seconds
  })

  for (const sample of samples) {
    if (sample.t < from || sample.t > to || sample.course === null) continue
    if (sample.speed < MOVING_SPEED) continue
    const kind = pointOfSail(signedAngle(wind, sample.course))
    if (kind === 'reach') continue
    const upwindVmg = velocityToward(sample.groundSpeed, sample.course, wind)
    const value = kind === 'downwind' ? -upwindVmg : upwindVmg
    const group = groups[kind]
    if (group.bestVmg === null || value > group.bestVmg) group.bestVmg = value
  }

  return Object.fromEntries(
    Object.entries(groups).map(([kind, g]) => [
      kind,
      {
        seconds: g.seconds,
        distance: g.length,
        speed: g.seconds ? g.length / g.seconds : null,
        vmg: g.seconds && kind !== 'reach' ? g.vmg / g.seconds : null,
        angle: g.seconds ? g.angle / g.seconds : null,
        portShare: g.seconds ? g.port / g.seconds : null,
        bestVmg: g.bestVmg,
      },
    ]),
  )
}
