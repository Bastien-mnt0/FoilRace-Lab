import { maneuverEvent } from './events.js'
import { MANEUVER_NAMES } from './labels.js'

// Données dérivées pour l'espace « Manœuvres » : tout vient des mesures du détecteur (maneuvers.js), rien n'est recalculé
// sur la trace. Une valeur absente reste null et n'est jamais remplacée par une estimation.

const quantile = (sorted, p) => {
  const position = (sorted.length - 1) * p
  const low = Math.floor(position)
  const high = Math.ceil(position)
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low)
}

const MIN_FOR_RATING = 4

export const RATING_LABELS = { good: 'Efficace', average: 'Dans la moyenne', costly: 'Coûteuse' }

// Liste d'une catégorie, dans l'ordre chronologique, avec les mesures dérivées.
// La qualité (efficacité) n'est donnée que pour les mesures fiables, et seulement s'il y a au moins
// MIN_FOR_RATING mesures fiables de ce type : elle compare la distance perdue au reste de la séance.
export function maneuverRows(maneuvers, type) {
  const all = (maneuvers ?? []).filter((item) => item.type === type)
  const reliable = all
    .filter((item) => !item.uncertain && item.distanceLost !== null)
    .map((item) => item.distanceLost)
    .sort((a, b) => a - b)
  const low = reliable.length >= MIN_FOR_RATING ? quantile(reliable, 0.25) : null
  const high = reliable.length >= MIN_FOR_RATING ? quantile(reliable, 0.75) : null
  return all.map((item, index) => {
    const drop = item.speedBefore - item.minSpeed
    let rating = null
    if (low !== null && !item.uncertain && item.distanceLost !== null) {
      rating = item.distanceLost <= low ? 'good' : item.distanceLost >= high ? 'costly' : 'average'
    }
    return {
      ...item,
      id: `maneuver:${item.t}`,
      number: index + 1,
      drop: Number.isFinite(drop) ? Math.max(0, drop) : null,
      dropRatio: Number.isFinite(drop) && item.speedBefore > 0 ? Math.max(0, drop) / item.speedBefore : null,
      rating,
      event: maneuverEvent(item, `${MANEUVER_NAMES[type].one} n° ${index + 1}`),
    }
  })
}

// Meilleur et pire de chaque critère, sur les manœuvres mesurées de façon fiable.
export function highlights(rows) {
  const reliable = rows.filter((row) => !row.uncertain)
  const pick = (key, direction) => {
    const list = reliable.filter((row) => row[key] !== null && row[key] !== undefined && Number.isFinite(row[key]))
    if (list.length < 2) return null
    return list.reduce((best, row) => (direction * (row[key] - best[key]) < 0 ? row : best))
  }
  return {
    fastest: pick('duration', 1),
    longest: pick('duration', -1),
    biggestDrop: pick('drop', -1),
    slowestRecovery: pick('recovery', -1),
    mostLost: pick('distanceLost', -1),
    bestExit: pick('speedAfter', -1),
  }
}

export const SORTS = {
  time: (a, b) => a.t - b.t,
  duration: (a, b) => (a.duration ?? Infinity) - (b.duration ?? Infinity),
  drop: (a, b) => (b.drop ?? -1) - (a.drop ?? -1),
  recovery: (a, b) => (b.recovery ?? Infinity) - (a.recovery ?? Infinity),
  lost: (a, b) => (b.distanceLost ?? -Infinity) - (a.distanceLost ?? -Infinity),
  exit: (a, b) => (b.speedAfter ?? -1) - (a.speedAfter ?? -1),
}
