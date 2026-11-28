import { buildTrack } from './track.js'
import { summarize, waterSummary, windAnalysis } from './stats.js'
import { analyzeCourse } from './course.js'
import { effectiveConditions } from './weather.js'
import { detectManeuvers } from './maneuvers.js'
import { analyzeQuality, precisionWarnings } from './quality.js'
import { buildSectors } from './sectors.js'
import { hasWind } from './conditions.js'

export function analyzeRace(race, samples = buildTrack(race.points)) {
  const conditions = effectiveConditions(race)
  const analysis = analyzeCourse(samples, race)
  const { start, end } = analysis
  const quality = analyzeQuality(race.points, race.ignored)
  const maneuvers = detectManeuvers(samples, conditions, start, end)
  return {
    samples,
    conditions,
    analysis,
    quality,
    maneuvers,
    total: summarize(samples),
    stats: summarize(samples, start, end),
    sails: hasWind(conditions) ? windAnalysis(samples, start, end, conditions) : null,
    water: waterSummary(samples, start, end, conditions.current),
    sectors: buildSectors(samples, analysis, race, conditions, maneuvers, quality),
    warnings: precisionWarnings(samples, analysis, race, quality),
  }
}

export function boards(result) {
  if (!result.maneuvers) return null
  const { start, end } = result.analysis
  const cuts = [start, ...result.maneuvers.map((maneuver) => maneuver.t), end]
  return cuts.slice(1).map((to, i) => ({ from: cuts[i], to, seconds: (to - cuts[i]) / 1000 }))
}
