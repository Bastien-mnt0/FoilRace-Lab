import { bearing, distance, signedAngle, velocityToward } from './geo.js'
import { indexAt, windowMeter } from './track.js'
import { currentAt, hasWind, throughWater, windAt } from './conditions.js'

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
  const consider = (start, measure) => {
    const end = start + windowMs
    if (start < from || end > to) return
    const covered = measure(start, end)
    if (covered === null) return
    const speed = covered / (windowMs / 1000)
    if (best === null || speed > best) best = speed
  }
  // Un compteur par suite d'instants croissants : chaque point n'est parcouru qu'une fois.
  consider(from, windowMeter(samples))
  consider(to - windowMs, windowMeter(samples))
  const forward = windowMeter(samples)
  const backward = windowMeter(samples)
  for (const sample of samples) {
    consider(sample.t, forward)
    consider(sample.t - windowMs, backward)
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

function waterInterval({ a, b, seconds }, current) {
  const span = (b.t - a.t) / 1000
  const ground = distance(a, b)
  return throughWater(
    ground / span,
    ground === 0 ? null : bearing(a, b),
    currentAt(current, a.t + (b.t - a.t) / 2),
  )
}

export function waterSummary(samples, from, to, current) {
  if (!current.length) return null
  let length = 0
  let recorded = 0
  forEachInterval(samples, from, to, (interval) => {
    length += waterInterval(interval, current).speed * interval.seconds
    recorded += interval.seconds
  })
  return { distance: length, averageSpeed: recorded ? length / recorded : 0 }
}

export function windAnalysis(samples, from, to, conditions) {
  if (!hasWind(conditions)) return null
  const { current } = conditions
  const empty = () => ({
    seconds: 0, length: 0, vmg: 0, angle: 0, port: 0, portVmg: 0, bestVmg: null,
  })
  const groups = { upwind: empty(), reach: empty(), downwind: empty() }

  forEachInterval(samples, from, to, (interval) => {
    const { speed, course } = waterInterval(interval, current)
    if (speed < MOVING_SPEED || course === null) return
    const wind = windAt(conditions, interval.a.t + (interval.b.t - interval.a.t) / 2)
    const angle = signedAngle(wind, course)
    const kind = pointOfSail(angle)
    const group = groups[kind]
    const upwindVmg = velocityToward(speed, course, wind)
    group.seconds += interval.seconds
    group.length += speed * interval.seconds
    const made = (kind === 'downwind' ? -upwindVmg : upwindVmg) * interval.seconds
    group.vmg += made
    if (angle > 0) group.portVmg += made
    group.angle += Math.abs(angle) * interval.seconds
    if (angle > 0) group.port += interval.seconds
  })

  for (const sample of samples) {
    if (sample.t < from || sample.t > to) continue
    const { speed, course } = throughWater(
      sample.groundSpeed,
      sample.course,
      currentAt(current, sample.t),
    )
    if (speed < MOVING_SPEED || course === null) continue
    const wind = windAt(conditions, sample.t)
    const kind = pointOfSail(signedAngle(wind, course))
    if (kind === 'reach') continue
    const upwindVmg = velocityToward(speed, course, wind)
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
        tacks: {
          port: { seconds: g.port, vmg: g.port && kind !== 'reach' ? g.portVmg / g.port : null },
          starboard: {
            seconds: g.seconds - g.port,
            vmg:
              g.seconds - g.port && kind !== 'reach'
                ? (g.vmg - g.portVmg) / (g.seconds - g.port)
                : null,
          },
        },
      },
    ]),
  )
}
