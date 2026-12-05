import { bearing, distance, signedAngle } from './geo.js'
import { makeEvent } from './events.js'

// Détection des chutes et des pertes de vitesse importantes.
//
// Principe : on ne regarde jamais la vitesse brute. Les données GPS d'origine restent intactes ; on calcule à part
// une vitesse filtrée (différence centrée entre points voisins, puis médiane glissante de ±1,5 s) qui supprime les
// pics isolés d'un seul point. Sur cette série on cherche des minima locaux, puis on mesure chaque épisode :
//
//   vitesse de référence  = médiane sur 6 s autour du dernier pic de vitesse avant le minimum (≥ minCruise)
//   début de la perte     = dernier instant où la vitesse était encore ≥ 90 % de la référence
//   décélération          = du début de la perte jusqu'au minimum ; brutale si la vitesse passe sous le seuil en peu de temps
//   temps à vitesse réduite = durée passée sous le seuil de perte importante
//   récupération          = retour à 85 % de la référence, tenu 2 s
//
// Classement (catégories) :
//   fall      « Chute probable » : vitesse quasi nulle, perte brutale, tenue plusieurs secondes, hors manœuvre
//             (ou, pendant une manœuvre, seulement si la vitesse reste très basse nettement plus longtemps qu'un virement).
//   loss      « Perte de vitesse » : perte importante qui ne remplit pas les critères d'une chute (progressive, courte,
//             minimum pas assez bas, fiabilité insuffisante).
//   maneuver  « Perte en manœuvre » : perte importante qui coïncide avec un virement, un empannage, un contournement
//             de bouée ou un changement de cap marqué : normale tant qu'elle reste brève.
// Les décélérations normales (moins de 50 % de perte) ne produisent aucun événement.
// Une chute n'est jamais « confirmée » : le GPS ne voit qu'une vitesse, d'où le terme « probable ».

export const FALL_RULES = {
  minCruise: 3.5, // m/s (≈ 6,8 nd) : en dessous, pas de régime établi, une perte ne dit rien
  lossRatio: 0.5, // part de la vitesse de référence perdue pour parler de perte importante
  fallRatio: 0.3, // chute : vitesse minimale ≤ 30 % de la référence (le bruit GPS gonfle une vitesse à l'arrêt à 2-3 m/s)…
  fallAbsolute: 2, // …ou ≤ 2 m/s (≈ 4 nd)
  fallLowSeconds: 4, // chute : au moins 4 s à vitesse réduite
  maneuverLowSeconds: 8, // pendant une manœuvre : au moins 8 s à vitesse réduite
  abruptSeconds: 10, // chute : perte (de 90 % à 50 % de la référence) en 10 s au plus
  minLowSeconds: 2.5, // en dessous, simple à-coup
  recoverRatio: 0.85,
  recoverHoldSeconds: 2,
  recoverLimitSeconds: 120,
  maxGapSeconds: 4, // un trou de signal plus long autour de l'événement le rend invérifiable
  lookBackSeconds: 20,
  referenceSeconds: 6,
  turnDegrees: 35, // changement de cap sur la corde (virage marqué) pendant la perte
  contextMargin: 4, // s autour d'une manœuvre ou d'un contournement
  endGuardSeconds: 45, // pas de récupération et fin de trace proche : arrêt de session, pas une chute
}

// Sensibilité proposée à l'utilisateur ; chaque niveau ne change que des seuils, jamais la méthode.
export const FALL_PRESETS = {
  strict: { label: 'Stricte', rules: { lossRatio: 0.6, fallRatio: 0.2, fallAbsolute: 1.5, fallLowSeconds: 5 } },
  normal: { label: 'Normale', rules: {} },
  sensitive: { label: 'Sensible', rules: { lossRatio: 0.4, fallRatio: 0.35, fallAbsolute: 2.5, fallLowSeconds: 3, minLowSeconds: 2 } },
}

export const CATEGORY_LABELS = {
  fall: 'Chute probable',
  loss: 'Perte de vitesse',
  maneuver: 'Perte en manœuvre',
}
export const CONFIDENCE_LABELS = { high: 'Élevée', medium: 'Moyenne', low: 'Faible' }
const TURN_NAMES = { tack: 'virement', gybe: 'empannage', rounding: 'contournement de bouée', turn: 'changement de cap' }

const median = (values) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

// Vitesse filtrée : série de même longueur que `samples`, en m/s.
export function filteredSpeed(samples, halfWindowMs = 1500) {
  const n = samples.length
  const instant = new Float64Array(n)
  for (let i = 0; i < n; i += 1) {
    const j = i > 0 && samples[i - 1].part === samples[i].part ? i - 1 : i
    const k = i < n - 1 && samples[i + 1].part === samples[i].part ? i + 1 : i
    instant[i] = k > j ? (samples[k].dist - samples[j].dist) / ((samples[k].t - samples[j].t) / 1000) : samples[i].speed
  }
  const out = new Float64Array(n)
  let low = 0
  let high = 0
  for (let i = 0; i < n; i += 1) {
    const { t, part } = samples[i]
    while (low < i && (samples[low].t < t - halfWindowMs || samples[low].part !== part)) low += 1
    if (high < i) high = i
    while (high < n - 1 && samples[high + 1].t <= t + halfWindowMs && samples[high + 1].part === part) high += 1
    out[i] = median(Array.from(instant.subarray(low, high + 1)))
  }
  return out
}

function partRanges(samples) {
  const ranges = []
  let first = 0
  for (let i = 1; i <= samples.length; i += 1) {
    if (i === samples.length || samples[i].part !== samples[first].part) {
      ranges.push([first, i - 1])
      first = i
    }
  }
  return ranges
}

export function detectFalls(samples, options = {}) {
  const { maneuvers = null, roundings = [], from = -Infinity, to = Infinity } = options
  const rules = { ...FALL_RULES, ...options.rules }
  if (samples.length < 10) return []
  const speed = filteredSpeed(samples)
  const events = []
  const sec = (ms) => ms / 1000

  for (const [a, b] of partRanges(samples)) {
    if (b - a < 8) continue
    let blockedUntil = -1
    for (let m = a + 1; m < b; m += 1) {
      const tm = samples[m].t
      if (m <= blockedUntil || tm < from || tm > to) continue

      // Minimum local sur ±3 s
      let isMinimum = true
      for (let k = m - 1; k >= a && tm - samples[k].t <= 3000; k -= 1) if (speed[k] < speed[m]) isMinimum = false
      for (let k = m + 1; k <= b && samples[k].t - tm <= 3000; k += 1) if (speed[k] < speed[m]) isMinimum = false
      if (!isMinimum) continue

      // Dernier pic de vitesse sur les secondes précédentes, puis vitesse de référence autour de ce pic
      let peak = m
      for (let k = m - 1; k >= a && tm - samples[k].t <= rules.lookBackSeconds * 1000; k -= 1) {
        if (speed[k] >= speed[peak]) peak = k
      }
      const around = []
      for (let k = peak; k >= a && samples[peak].t - samples[k].t <= rules.referenceSeconds * 1000; k -= 1) around.push(speed[k])
      const reference = median(around)
      if (reference === null || reference < rules.minCruise) continue
      const lowThreshold = (1 - rules.lossRatio) * reference
      if (speed[m] > lowThreshold) continue

      // Début de la perte : dernier instant encore proche de la référence
      let high = m
      while (high > a && speed[high] < 0.9 * reference) high -= 1
      if (speed[high] < 0.9 * reference) continue
      let low = high
      while (low < m && speed[low] > lowThreshold) low += 1

      // Récupération
      const limit = tm + rules.recoverLimitSeconds * 1000
      let recovered = -1
      for (let k = m + 1; k <= b && samples[k].t <= limit; k += 1) {
        if (speed[k] < rules.recoverRatio * reference) continue
        const until = samples[k].t + rules.recoverHoldSeconds * 1000
        let held = true
        let reached = false
        for (let l = k; l <= b && samples[l].t <= until + 500; l += 1) {
          if (speed[l] < rules.recoverRatio * reference) {
            held = false
            break
          }
          if (samples[l].t >= until - 500) reached = true
        }
        if (held && reached) {
          recovered = k
          break
        }
      }
      if (recovered === -1 && samples[b].t - tm < rules.endGuardSeconds * 1000) continue

      // Intégrité des données autour de l'événement : pas de trou de signal
      const end = recovered === -1 ? Math.min(b, m + 10) : recovered
      let hole = false
      for (let k = Math.max(a + 1, high - 2); k <= end && k <= b; k += 1) {
        if (samples[k].t - samples[k - 1].t > rules.maxGapSeconds * 1000) hole = true
      }
      if (hole) continue

      // Durées et distance perdue
      const stop = recovered === -1 ? Math.min(b, m + 60) : recovered
      let lowMs = 0
      let lostMeters = 0
      for (let k = high; k < stop; k += 1) {
        const dt = samples[k + 1].t - samples[k].t
        if (speed[k] <= lowThreshold) lowMs += dt
        lostMeters += (Math.max(0, reference - speed[k]) * dt) / 1000
      }
      const lowSeconds = sec(lowMs)
      if (lowSeconds < rules.minLowSeconds) continue

      const decel = sec(tm - samples[high].t)
      const descent = sec(samples[low].t - samples[high].t)
      const minimum = speed[m]
      const minRatio = minimum / reference
      const recovery = recovered === -1 ? null : sec(samples[recovered].t - tm)
      let speedAfter = null
      if (recovered !== -1) {
        const after = []
        for (let k = recovered; k <= b && samples[k].t - samples[recovered].t <= 5000; k += 1) after.push(speed[k])
        speedAfter = median(after)
      }

      // Contexte : manœuvre détectée, contournement, ou changement de cap marqué pendant la perte
      const windowStart = samples[high].t
      const margin = rules.contextMargin * 1000
      let context = null
      const turn = maneuvers?.find((item) => windowStart <= item.end + margin && tm >= item.start - margin)
      if (turn) context = { kind: turn.type, maneuverId: `maneuver:${turn.t}`, t: turn.t }
      if (!context) {
        const rounding = roundings.find((item) => Math.abs(item.t - tm) <= 2 * margin)
        if (rounding) context = { kind: 'rounding', t: rounding.t }
      }
      if (!context) {
        // Changement de cap mesuré sur la corde entre points distants (le cap instantané n'est que du bruit à faible
        // vitesse) : cap avant la perte contre cap pendant la perte. Un arrêt en ligne droite ne tourne pas.
        let before = high
        while (before > a && samples[high].t - samples[before].t < 4000) before -= 1
        let during = low
        if (during <= high || distance(samples[high], samples[during]) < 10) during = m
        if (distance(samples[before], samples[high]) >= 15 && distance(samples[high], samples[during]) >= 10) {
          const angle = Math.abs(signedAngle(bearing(samples[before], samples[high]), bearing(samples[high], samples[during])))
          if (angle >= rules.turnDegrees) context = { kind: 'turn', angle }
        }
      }

      // Densité des points : médiane des intervalles dans la fenêtre
      const gaps = []
      for (let k = Math.max(a + 1, high); k <= Math.min(b, m + 5); k += 1) gaps.push(samples[k].t - samples[k - 1].t)
      const interval = sec(median(gaps) ?? 1000)

      // Classement
      // Vitesse de dérive : déplacement net pendant la phase lente. Le bruit GPS gonfle la vitesse d'un bateau arrêté
      // (2 à 3 m/s à ±1,5 m), mais pas son déplacement net.
      let lastLow = -1
      for (let k = stop; k >= low; k -= 1) {
        if (speed[k] <= lowThreshold) {
          lastLow = k
          break
        }
      }
      const driftSpan = lastLow > low ? sec(samples[lastLow].t - samples[low].t) : 0
      const drift = driftSpan >= 2 ? distance(samples[low], samples[lastLow]) / driftSpan : null
      const stalled = drift !== null && drift <= 0.75 * rules.fallAbsolute
      const extreme = minRatio <= rules.fallRatio || minimum <= rules.fallAbsolute || stalled
      const abrupt = descent <= rules.abruptSeconds
      const needed = context ? rules.maneuverLowSeconds : rules.fallLowSeconds
      let category = context ? 'maneuver' : 'loss'
      let score = 0
      if (extreme && abrupt && lowSeconds >= needed) {
        score += 1 // critères de base remplis
        if (descent <= rules.abruptSeconds / 2) score += 1
        if (minRatio <= rules.fallRatio / 2 || minimum <= rules.fallAbsolute / 2 || (drift !== null && drift <= rules.fallAbsolute / 3)) score += 1
        if (lowSeconds >= 2 * needed) score += 1
        if (recovery !== null) score += 1
        if (interval <= 2) score += 1
        if (!context) score += 1
        // Fiabilité insuffisante : on reste sur « perte de vitesse » plutôt que de déclarer une chute
        if (score >= 4) category = 'fall'
      }
      let confidence = 'medium'
      if (category === 'fall') confidence = score >= 6 ? 'high' : 'medium'
      else if (interval > 3 || recovery === null) confidence = 'low'

      const start = samples[high].t
      const lastTime = recovered === -1 ? Math.min(samples[b].t, tm + 15000) : samples[recovered].t
      events.push(
        makeEvent({
          id: `fall:${start}`,
          kind: 'fall',
          t: start,
          from: start - 3000,
          to: lastTime,
          core: [start, tm],
          label: CATEGORY_LABELS[category],
          position: { lat: samples[m].lat, lon: samples[m].lon },
          category,
          confidence,
          score,
          minAt: tm,
          reference,
          minimum,
          loss: reference - minimum,
          lossRatio: 1 - minRatio,
          decelSeconds: decel,
          descentSeconds: descent,
          lowSeconds,
          recovery,
          speedAfter,
          lostMeters,
          drift,
          context,
          contextText: context ? TURN_NAMES[context.kind] : null,
        }),
      )
      blockedUntil = recovered === -1 ? m + rules.recoverLimitSeconds : recovered
    }
  }
  return events
}

export function summarizeFalls(events) {
  const count = (category) => events.filter((event) => event.category === category).length
  return {
    total: events.length,
    falls: count('fall'),
    losses: count('loss'),
    maneuvers: count('maneuver'),
    lostMeters: events.reduce((sum, event) => sum + event.lostMeters, 0),
  }
}

// Chutes rattachées à chaque manœuvre : { 'maneuver:<t>': événement }
export function fallsByManeuver(events) {
  const map = new Map()
  for (const event of events) if (event.context?.maneuverId) map.set(event.context.maneuverId, event)
  return map
}
