import { summarizeManeuvers } from '../maneuvers.js'

const finite = (value) => (Number.isFinite(value) ? value : null)

// Indicateurs d'une analyse pour la bibliothèque et les records (légers, stockés dans le document cloud).
export function summarizeAnalysis(result, performance) {
  const reliable = (result.maneuvers ?? []).filter((m) => !m.uncertain)
  const best10 = performance?.bestDurations?.find((item) => item.seconds === 10)
  return {
    distance: finite(result.stats?.distance),
    duration: finite(result.stats?.duration),
    avgSpeed: finite(result.stats?.averageSpeed),
    maxSpeed: finite(result.stats?.maxSpeed),
    best10: finite(best10?.speed),
    vmgUp: finite(result.sails?.upwind?.vmg),
    vmgDown: finite(result.sails?.downwind?.vmg),
    tacks: result.maneuvers ? summarizeManeuvers(reliable, 'tack').count : null,
    gybes: result.maneuvers ? summarizeManeuvers(reliable, 'gybe').count : null,
    completed: Boolean(result.analysis?.completed),
    legs: result.analysis?.legs?.length ?? 0,
  }
}

// Records personnels à partir des régates de la bibliothèque.
// `items` : [{ id, name, date, overview, summary? }]
export function computeRecords(items) {
  const best = (pick, label) => {
    let top = null
    for (const item of items) {
      const value = pick(item)
      if (Number.isFinite(value) && (top === null || value > top.value)) {
        top = { value, raceId: item.id, name: item.name, date: item.date }
      }
    }
    return top && { ...top, label }
  }
  return {
    count: items.length,
    totalDistance: items.reduce((sum, item) => sum + (item.overview?.distance ?? 0), 0),
    totalDuration: items.reduce((sum, item) => sum + (item.overview?.duration ?? 0), 0),
    maxSpeed: best((item) => item.overview?.maxSpeed, 'Vitesse max'),
    best10: best((item) => item.summary?.best10, 'Meilleure 10 s'),
    longestDistance: best((item) => item.overview?.distance, 'Plus longue distance'),
    longestSession: best((item) => item.overview?.duration, 'Plus longue session'),
    vmgUp: best((item) => item.summary?.vmgUp, 'VMG au près'),
    vmgDown: best((item) => item.summary?.vmgDown, 'VMG au portant'),
  }
}
