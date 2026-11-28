import { closestOnSegment, distance } from './geo.js'
import { cleanPoints, MAX_GAP_MS, positionAt } from './track.js'
import { segmentsAfter } from './geometry.js'

export const DEFAULT_UNCERTAINTY = 10
const WINDOW_MS = 30000
const SPARSE_SECONDS = 3
const SPIKE_METERS = 15
const FROZEN_MS = 10000

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0
}

function frozenPeriods(points) {
  const periods = []
  let first = 0
  for (let i = 1; i <= points.length; i += 1) {
    const point = points[i]
    if (point && point.lat === points[first].lat && point.lon === points[first].lon) continue
    const duration = points[i - 1].t - points[first].t
    const before = points[first - 1]
    if (
      before &&
      duration >= FROZEN_MS &&
      distance(before, points[first]) / ((points[first].t - before.t) / 1000) > 4
    ) {
      periods.push({ from: points[first].t, to: points[i - 1].t, seconds: duration / 1000 })
    }
    first = i
  }
  return periods
}

export function analyzeQuality(points, ignored = 0) {
  const outOfOrder = points.filter((point, i) => i > 0 && point.t < points[i - 1].t).length
  const times = new Set(points.map((point) => point.t))
  const cleaned = cleanPoints(points)
  const keptTimes = new Set(cleaned.map((point) => point.t))
  const seen = new Set()
  const outliers = [...points]
    .sort((a, b) => a.t - b.t)
    .filter((point) => {
      if (seen.has(point.t)) return false
      seen.add(point.t)
      return !keptTimes.has(point.t)
    })

  const intervals = []
  const interruptions = []
  for (let i = 1; i < cleaned.length; i += 1) {
    const a = cleaned[i - 1]
    const b = cleaned[i]
    const span = b.t - a.t
    const reason =
      a.jump !== b.jump ? 'jump' : span > MAX_GAP_MS ? 'gap' : a.seg !== b.seg ? 'segment' : null
    if (reason) interruptions.push({ from: a.t, to: b.t, seconds: span / 1000, reason })
    else intervals.push({ a, b, seconds: span / 1000, speed: distance(a, b) / (span / 1000) })
  }

  const interval = median(intervals.map((item) => item.seconds))
  const holes = intervals
    .filter((item) => item.seconds > Math.max(5, interval * 3))
    .map(({ a, b, seconds }) => ({ from: a.t, to: b.t, seconds }))
  const spikes = []
  for (let i = 1; i < intervals.length; i += 1) {
    const previous = intervals[i - 1]
    const next = intervals[i]
    if (previous.b !== next.a || previous.seconds > SPARSE_SECONDS || next.seconds > SPARSE_SECONDS) {
      continue
    }
    const ratio = previous.seconds / (previous.seconds + next.seconds)
    const expected = {
      lat: previous.a.lat + (next.b.lat - previous.a.lat) * ratio,
      lon: previous.a.lon + (next.b.lon - previous.a.lon) * ratio,
    }
    const offset = distance(next.a, expected)
    if (offset > SPIKE_METERS) spikes.push({ t: next.a.t, offset })
  }
  const dilution = points.filter((point) => point.hdop !== undefined)
  const frozen = frozenPeriods(cleaned)

  return {
    total: points.length,
    ignoredAtImport: ignored,
    duplicates: points.length - times.size,
    outOfOrder,
    outliers,
    interruptions,
    holes,
    spikes,
    frozen,
    medianInterval: interval,
    sparse: interval > SPARSE_SECONDS,
    weakSignal: dilution.length ? dilution.filter((point) => point.hdop > 5).length : null,
  }
}

function closestApproach(samples, point, from, to) {
  let best = Infinity
  for (const [a, b] of segmentsAfter(samples, from)) {
    if (a.t > to) break
    best = Math.min(best, closestOnSegment(point, a, b).distance)
  }
  return best
}

function timingIssues(samples, quality, t) {
  const issues = []
  const near = ({ from, to }) => from <= t + WINDOW_MS && to >= t - WINDOW_MS
  if (quality.interruptions.some(near) || quality.holes.some(near) || quality.frozen.some(near)) {
    issues.push('interruption ou trou GPS à moins de 30 s')
  }
  if (quality.outliers.some((point) => Math.abs(point.t - t) <= WINDOW_MS)) {
    issues.push('point aberrant écarté à moins de 30 s')
  }
  if (quality.spikes.some((spike) => Math.abs(spike.t - t) <= WINDOW_MS)) {
    issues.push('position isolée suspecte à moins de 30 s')
  }
  const index = positionAt(samples, t).index
  const a = samples[index]
  const b = samples[index + 1]
  if (b && a.part === b.part && b.t - a.t > SPARSE_SECONDS * 1000) {
    issues.push(`points espacés de ${Math.round((b.t - a.t) / 1000)} s au passage`)
  }
  return issues
}

const endpointGap = (line, point) => Math.min(distance(line.a, point), distance(line.b, point))

export function precisionWarnings(samples, analysis, race, quality) {
  const uncertainty = race.gpsUncertainty
  const warnings = []
  const add = (subject, message, t) => warnings.push({ subject, message, t })
  const meters = (value) => `${Math.round(value)} m`
  const last = samples.at(-1).t

  const start = analysis.line
  if (start?.passage) {
    const { t } = start.passage
    const gap = endpointGap(race.startLine, start.passage)
    if (gap <= uncertainty) {
      add('Ligne de départ', `franchissement à ${meters(gap)} d'une extrémité`, t)
    }
    for (const issue of timingIssues(samples, quality, t)) add('Ligne de départ', issue, t)
  }
  if (race.startLine && analysis.signal !== null) {
    const position = positionAt(samples, analysis.signal)
    const { a, b } = race.startLine
    const offset = closestOnSegment(position, a, b).distance
    if (offset <= uncertainty) {
      add(
        'Signal de départ',
        `bateau à ${meters(offset)} de la ligne : départ anticipé impossible à trancher`,
        analysis.signal,
      )
    }
  }

  let searchFrom = start?.passage?.t ?? analysis.start
  for (const leg of analysis.legs) {
    if (leg.reason === 'blocked') continue
    const subject = leg.finish ? "Ligne d'arrivée" : leg.mark.name
    if (!leg.passage) {
      if (leg.finish) continue
      const closest = closestApproach(samples, leg.mark, searchFrom, last)
      if (leg.side && closest <= uncertainty) {
        add(subject, `trace à ${meters(closest)} de la bouée : côté non fiable`, leg.wrong?.t ?? null)
      } else if (!leg.side && closest <= race.radius + uncertainty) {
        add(subject, `échec proche de la limite du rayon (${meters(closest)})`, null)
      }
      continue
    }
    const { t } = leg.passage
    if (leg.finish) {
      const gap = endpointGap(race.finishLine, leg.passage)
      if (gap <= uncertainty) add(subject, `franchissement à ${meters(gap)} d'une extrémité`, t)
    } else {
      const closest = closestApproach(samples, leg.mark, Math.max(searchFrom, t - WINDOW_MS), t + WINDOW_MS)
      if (leg.side && closest <= uncertainty) {
        add(subject, `trace à ${meters(closest)} de la bouée : côté de contournement incertain`, t)
      }
      if (!leg.side && race.radius - leg.passage.distance <= uncertainty) {
        add(subject, `validation proche de la limite du rayon (${meters(leg.passage.distance)})`, t)
      }
    }
    for (const issue of timingIssues(samples, quality, t)) add(subject, issue, t)
    searchFrom = t
  }

  return warnings
}

export function qualityLevel(quality) {
  const serious =
    quality.interruptions.length + quality.frozen.length > 3 ||
    quality.outliers.length > quality.total * 0.01 ||
    quality.sparse
  if (serious) return 'À prendre avec prudence'
  const issues =
    quality.interruptions.length +
    quality.holes.length +
    quality.frozen.length +
    quality.outliers.length +
    quality.spikes.length
  return issues ? 'Anomalies à vérifier' : 'Aucune anomalie détectée'
}
