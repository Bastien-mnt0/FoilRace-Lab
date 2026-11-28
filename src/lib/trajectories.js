import { closestOnSegment, distance } from './geo.js'
import { positionAt } from './track.js'

export const MARK_ZONE = 100

export function trajectoriesAround(samples, from, to, point) {
  const runs = []
  let run = null
  for (const sample of samples) {
    const inside = sample.t >= from && sample.t <= to && distance(sample, point) <= MARK_ZONE
    if (!inside || (run && run.at(-1).part !== sample.part)) run = null
    if (!inside) continue
    if (!run) runs.push((run = []))
    run.push(sample)
  }

  return runs
    .filter((points) => points.length > 1)
    .map((points) => {
      let closest = { distance: Infinity }
      for (let i = 1; i < points.length; i += 1) {
        const a = points[i - 1]
        const b = points[i]
        const candidate = closestOnSegment(point, a, b)
        if (candidate.distance < closest.distance) {
          closest = { distance: candidate.distance, t: a.t + (b.t - a.t) * candidate.ratio }
        }
      }
      return {
        points,
        t: closest.t,
        closest: closest.distance,
        entrySpeed: points[0].speed,
        passageSpeed: positionAt(samples, closest.t).speed,
        minSpeed: Math.min(...points.map((sample) => sample.speed)),
        exitSpeed: points.at(-1).speed,
        length: points.at(-1).dist - points[0].dist,
        duration: (points.at(-1).t - points[0].t) / 1000,
      }
    })
}
