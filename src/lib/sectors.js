import { bearing, distance, velocityToward } from './geo.js'
import { positionAt } from './track.js'
import { currentAt, hasWind, throughWater, windAt } from './conditions.js'
import { summarize } from './stats.js'
import { segmentsAfter, midpoint } from './geometry.js'

export const MATCH_TOLERANCE = 75

function windMadeGood(samples, from, to, conditions) {
  if (!hasWind(conditions)) return null
  let made = 0
  let seconds = 0
  for (const [a, b] of segmentsAfter(samples, from)) {
    if (a.t >= to) break
    const end = b.t > to ? positionAt(samples, to) : b
    const span = (end.t - a.t) / 1000
    const moved = distance(a, end)
    const middle = a.t + (end.t - a.t) / 2
    const water = throughWater(
      moved / span,
      moved ? bearing(a, end) : null,
      currentAt(conditions.current, middle),
    )
    if (water.course !== null) {
      made += velocityToward(water.speed, water.course, windAt(conditions, middle)) * span
    }
    seconds += span
  }
  return seconds ? made / seconds : null
}

const place = ({ lat, lon }) => ({ lat, lon })

export function buildSectors(samples, analysis, race, conditions, maneuvers, quality) {
  const describe = (from, to) => {
    const stats = summarize(samples, from, to)
    const overlaps = (item) => item.from < to && item.to > from
    return {
      from,
      to,
      time: stats.duration,
      distance: stats.distance,
      averageSpeed: stats.averageSpeed,
      vmgWind: windMadeGood(samples, from, to, conditions),
      maneuvers: maneuvers?.filter((item) => item.t > from && item.t <= to).length ?? null,
      interrupted:
        quality.interruptions.some(overlaps) ||
        quality.holes.some(overlaps) ||
        quality.frozen.some(overlaps),
    }
  }

  if (!analysis.legs.length) {
    return [
      {
        label: 'Trace analysée (aucun parcours)',
        valid: true,
        origin: null,
        target: null,
        vmgMark: null,
        ...describe(analysis.start, analysis.end),
      },
    ]
  }

  let origin = race.startLine
    ? midpoint(race.startLine)
    : place(positionAt(samples, analysis.start))
  let name = 'Départ'
  return analysis.legs.map((leg) => {
    const sector = {
      label: `${name} → ${leg.mark.name}`,
      origin,
      target: place(leg.mark),
      valid: Boolean(leg.passage),
      ...(leg.passage && { ...describe(leg.from, leg.to), vmgMark: leg.vmc }),
    }
    origin = place(leg.mark)
    name = leg.mark.name
    return sector
  })
}

export const sameSector = (a, b) =>
  Boolean(a?.target && b?.target) &&
  distance(a.target, b.target) <= MATCH_TOLERANCE &&
  distance(a.origin, b.origin) <= MATCH_TOLERANCE

export function compareSectors(reference, other) {
  return reference.map((sector, i) => {
    const candidate = other[i]
    if (!sameSector(sector, candidate)) return { status: 'incompatible' }
    if (!sector.valid || !candidate.valid) return { status: 'incomplete' }
    return {
      status: 'ok',
      time: sector.time - candidate.time,
      distance: sector.distance - candidate.distance,
      averageSpeed: sector.averageSpeed - candidate.averageSpeed,
    }
  })
}

export const copyCourse = (source) =>
  structuredClone({
    marks: source.marks,
    course: source.course,
    radius: source.radius,
    startLine: source.startLine,
    finishLine: source.finishLine,
  })
