import { bearing, distance } from './geo.js'

export const MAX_PLAUSIBLE_SPEED = 31
export const MAX_GAP_MS = 60000
const SMOOTHING_HALF_WINDOW_MS = 1500

const isPlausible = (a, b) => distance(a, b) / ((b.t - a.t) / 1000) <= MAX_PLAUSIBLE_SPEED

export function cleanPoints(points) {
  const ordered = [...points]
    .sort((a, b) => a.t - b.t)
    .filter((point, i, all) => i === 0 || point.t > all[i - 1].t)
  const kept = []
  let jump = 0

  ordered.forEach((point, i) => {
    const previous = kept[kept.length - 1]
    const next = ordered[i + 1]
    if (!previous) {
      const badStart =
        next && ordered[i + 2] && !isPlausible(point, next) && isPlausible(next, ordered[i + 2])
      if (!badStart) kept.push({ ...point, jump })
      return
    }
    if (!isPlausible(previous, point)) {
      if (!next || !isPlausible(point, next) || isPlausible(previous, next)) return
      jump += 1
    }
    kept.push({ ...point, jump })
  })

  return kept
}

const connected = (a, b) => a.seg === b.seg && a.jump === b.jump && b.t - a.t <= MAX_GAP_MS

export function buildTrack(points) {
  const cleaned = cleanPoints(points)
  let part = 0
  let total = 0
  const samples = cleaned.map((point, i) => {
    if (i > 0) {
      if (connected(cleaned[i - 1], point)) total += distance(cleaned[i - 1], point)
      else part += 1
    }
    return { lat: point.lat, lon: point.lon, t: point.t, part, dist: total, speed: 0, groundSpeed: 0, course: null }
  })

  let low = 0
  let high = 0
  samples.forEach((sample, i) => {
    while (low < i && samples[low].t < sample.t - SMOOTHING_HALF_WINDOW_MS) low += 1
    while (high < samples.length - 1 && samples[high + 1].t <= sample.t + SMOOTHING_HALF_WINDOW_MS) {
      high += 1
    }
    let from = Math.min(low, i)
    let to = Math.max(high, i)
    if (from === i && samples[i - 1]?.part === sample.part) from = i - 1
    if (to === i && samples[i + 1]?.part === sample.part) to = i + 1
    while (samples[from].part !== sample.part) from += 1
    while (samples[to].part !== sample.part) to -= 1
    const a = samples[from]
    const b = samples[to]
    if (b.t > a.t) {
      sample.speed = (b.dist - a.dist) / ((b.t - a.t) / 1000)
      const displacement = distance(a, b)
      sample.groundSpeed = displacement / ((b.t - a.t) / 1000)
      if (displacement >= 1) sample.course = bearing(a, b)
    }
  })

  return samples
}

export function indexAt(samples, t) {
  let low = 0
  let high = samples.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (samples[middle].t <= t) low = middle
    else high = middle - 1
  }
  return low
}

export function positionAt(samples, t) {
  const index = indexAt(samples, t)
  const a = samples[index]
  const b = samples[index + 1]
  if (t <= a.t || !b) return { ...a, index, gap: false }
  if (a.part !== b.part) return { ...a, t, speed: 0, groundSpeed: 0, course: null, index, gap: true }
  const ratio = (t - a.t) / (b.t - a.t)
  const mix = (key) => a[key] + (b[key] - a[key]) * ratio
  return {
    lat: mix('lat'),
    lon: mix('lon'),
    dist: mix('dist'),
    speed: mix('speed'),
    groundSpeed: mix('groundSpeed'),
    course: (ratio < 0.5 ? a.course : b.course) ?? a.course ?? b.course,
    part: a.part,
    t,
    index,
    gap: false,
  }
}

// Distance parcourue entre deux instants, sans créer d'objet : mêmes valeurs que positionAt(...).dist.
// Renvoie null si l'un des deux instants tombe dans un trou du signal ou si les parties diffèrent.
const ends = { dist: 0, part: 0, gap: false }
function locate(samples, index, t) {
  const a = samples[index]
  const b = samples[index + 1]
  ends.part = a.part
  ends.gap = false
  if (t <= a.t || !b) ends.dist = a.dist
  else if (a.part !== b.part) {
    ends.dist = a.dist
    ends.gap = true
  } else ends.dist = a.dist + (b.dist - a.dist) * ((t - a.t) / (b.t - a.t))
  return ends
}

// Curseur d'indice : même résultat que indexAt, en temps constant tant que les instants demandés croissent.
function cursor(samples) {
  let index = 0
  return (t) => {
    if (samples[index].t > t) index = indexAt(samples, t)
    else while (index < samples.length - 1 && samples[index + 1].t <= t) index += 1
    return index
  }
}

// Mesure de fenêtres glissantes : à utiliser quand `start` (et donc `end`) croissent d'un appel à l'autre.
export function windowMeter(samples) {
  const atStart = cursor(samples)
  const atEnd = cursor(samples)
  return (start, end) => {
    const first = locate(samples, atStart(start), start)
    const { part, gap, dist } = first
    const second = locate(samples, atEnd(end), end)
    if (part !== second.part || gap || second.gap) return null
    return second.dist - dist
  }
}

export const distanceBetween = (samples, start, end) => windowMeter(samples)(start, end)

export function splitParts(samples) {
  const parts = []
  for (const sample of samples) {
    ;(parts[sample.part] ??= []).push([sample.lat, sample.lon])
  }
  return parts
}
