import { KNOTS_PER_MS } from './geo.js'

// Coloration de la trace selon la vitesse : pure logique (échelle, palette, classement des segments).
// Le dessin lui-même est fait par components/map/speedLayer.js ; ici rien ne touche aux données GPS.

// Du plus lent au plus rapide : bleu foncé, bleu clair, turquoise, vert, jaune.
export const SPEED_STOPS = [
  [0, [27, 63, 160]],
  [0.25, [78, 165, 224]],
  [0.5, [63, 224, 210]],
  [0.75, [123, 227, 90]],
  [1, [255, 225, 77]],
]

export const LUT_SIZE = 48
const GAP = 255

const mixStops = (ratio) => {
  const r = Math.min(1, Math.max(0, ratio))
  for (let i = 1; i < SPEED_STOPS.length; i += 1) {
    const [b, to] = SPEED_STOPS[i]
    if (r <= b) {
      const [a, from] = SPEED_STOPS[i - 1]
      const k = (r - a) / (b - a)
      return from.map((value, c) => Math.round(value + (to[c] - value) * k))
    }
  }
  return SPEED_STOPS.at(-1)[1]
}

export const colorAt = (ratio) => {
  const [r, g, b] = mixStops(ratio)
  return `rgb(${r},${g},${b})`
}

export const PALETTE = Array.from({ length: LUT_SIZE }, (_, i) => colorAt(i / (LUT_SIZE - 1)))

const KNOT = 1 / KNOTS_PER_MS // un nœud en m/s
const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))]

// Échelle automatique : percentiles 5 et 95 des vitesses de navigation réelles (hors arrêts), arrondis au demi-nœud.
// Les valeurs aberrantes isolées ne compressent donc pas la palette. Résultat en m/s.
export function autoScale(samples) {
  const speeds = []
  for (const sample of samples) if (Number.isFinite(sample.speed) && sample.speed >= 0.5) speeds.push(sample.speed)
  if (speeds.length < 10) return null
  speeds.sort((a, b) => a - b)
  const half = KNOT / 2
  let min = Math.floor(percentile(speeds, 0.05) / half) * half
  let max = Math.ceil(percentile(speeds, 0.95) / half) * half
  if (max - min < KNOT * 2) {
    max = min + KNOT * 2
  }
  return { min, max }
}

// Échelle saisie par l'utilisateur en nœuds ; renvoie des m/s, ou null si elle est inutilisable.
export function customScale(minKnots, maxKnots) {
  const min = Number(minKnots)
  const max = Number(maxKnots)
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max - min < 1 || max > 80) return null
  return { min: min * KNOT, max: max * KNOT }
}

export const bucketFor = (speed, scale) => {
  if (!Number.isFinite(speed)) return 0
  const ratio = (speed - scale.min) / (scale.max - scale.min)
  return Math.min(LUT_SIZE - 1, Math.max(0, Math.round(ratio * (LUT_SIZE - 1))))
}

export const GAP_BUCKET = GAP

// Une classe de couleur par segment [i, i+1] (vitesse moyenne des deux extrémités) ; GAP_BUCKET si le segment
// relie deux parties distinctes de la trace (trou de signal) : il n'est alors pas dessiné.
export function segmentBuckets(samples, scale) {
  const buckets = new Uint8Array(Math.max(0, samples.length - 1))
  for (let i = 0; i < buckets.length; i += 1) {
    const a = samples[i]
    const b = samples[i + 1]
    buckets[i] = a.part !== b.part ? GAP : bucketFor((a.speed + b.speed) / 2, scale)
  }
  return buckets
}

// Repères de la légende (en nœuds), du plus lent au plus rapide.
export function legendStops(scale, count = 5) {
  return Array.from({ length: count }, (_, i) => {
    const ratio = i / (count - 1)
    return { ratio, knots: (scale.min + (scale.max - scale.min) * ratio) * KNOTS_PER_MS, color: colorAt(ratio) }
  })
}
