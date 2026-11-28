import { summarizeManeuvers } from './maneuvers.js'
import { weatherSummary } from './weather.js'
import { formatAngle, formatDistance, formatDuration, formatSeconds, formatSpeed } from './format.js'

// Indicateurs comparables d'une régate à l'autre. Une valeur absente reste null :
// elle n'est jamais remplacée par une estimation.
export function raceMetrics(result, race) {
  const { stats, sails, maneuvers, analysis } = result
  const reliable = (maneuvers ?? []).filter((m) => !m.uncertain)
  const tacks = summarizeManeuvers(reliable, 'tack')
  const gybes = summarizeManeuvers(reliable, 'gybe')
  const wind = race.weather
    ? weatherSummary(race.weather, analysis.start, analysis.end).speed
    : null
  return {
    duration: stats.duration,
    distance: stats.distance,
    averageSpeed: stats.averageSpeed,
    maxSpeed: stats.maxSpeed,
    best10: stats.best10,
    upwindVmg: sails?.upwind.vmg ?? null,
    downwindVmg: sails?.downwind.vmg ?? null,
    upwindAngle: sails?.upwind.angle ?? null,
    downwindAngle: sails?.downwind.angle ?? null,
    tacks: maneuvers ? tacks.count : null,
    gybes: maneuvers ? gybes.count : null,
    tackLoss: tacks.count ? tacks.distanceLost : null,
    gybeLoss: gybes.count ? gybes.distanceLost : null,
    startDelay: analysis.line?.delay ?? null,
    wind: wind ? (wind[0] + wind[1]) / 2 : null,
    completed: analysis.completed,
  }
}

// [clé, libellé, formateur, meilleur si « high » ou « low »]
export const METRICS = [
  ['duration', 'Durée analysée', formatDuration, 'low'],
  ['distance', 'Distance', formatDistance, null],
  ['averageSpeed', 'Vitesse moyenne', formatSpeed, 'high'],
  ['maxSpeed', 'Vitesse max', formatSpeed, 'high'],
  ['best10', 'Meilleure moyenne 10 s', formatSpeed, 'high'],
  ['upwindVmg', 'VMG au près', formatSpeed, 'high'],
  ['downwindVmg', 'VMG au portant', formatSpeed, 'high'],
  ['upwindAngle', 'Angle au près', formatAngle, null],
  ['downwindAngle', 'Angle au portant', formatAngle, null],
  ['tackLoss', 'Perte moyenne par virement', (v) => formatDistance(v), 'low'],
  ['gybeLoss', 'Perte moyenne par empannage', (v) => formatDistance(v), 'low'],
  ['startDelay', 'Délai départ → ligne', formatSeconds, 'low'],
]

// Régression linéaire sur l'ordre chronologique : tendance seulement à partir de 3 régates.
export function trend(values) {
  const points = values
    .map((value, x) => [x, value])
    .filter(([, value]) => Number.isFinite(value))
  if (points.length < 3) return null
  const n = points.length
  const mx = points.reduce((s, [x]) => s + x, 0) / n
  const my = points.reduce((s, [, y]) => s + y, 0) / n
  const denominator = points.reduce((s, [x]) => s + (x - mx) ** 2, 0)
  if (!denominator) return null
  const slope = points.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / denominator
  const first = my + slope * (points[0][0] - mx)
  const last = my + slope * (points.at(-1)[0] - mx)
  return { slope, first, last, change: first ? (last - first) / Math.abs(first) : null, n }
}

// Régularité d'une série : dispersion relative (écart-type / moyenne).
export function dispersion(values) {
  const list = values.filter(Number.isFinite)
  if (list.length < 3) return null
  const mean = list.reduce((a, b) => a + b, 0) / list.length
  if (!mean) return null
  const variance = list.reduce((s, v) => s + (v - mean) ** 2, 0) / list.length
  return Math.sqrt(variance) / Math.abs(mean)
}
