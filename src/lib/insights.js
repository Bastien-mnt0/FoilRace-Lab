import { rankManeuvers, summarizeManeuvers } from './maneuvers.js'
import { formatDistance, formatSpeed, formatTime } from './format.js'
import { maneuverEvent } from './events.js'

const NAMES = { tack: ['virement', 'virements'], gybe: ['empannage', 'empannages'] }
const TACKS = { port: 'bâbord amures', starboard: 'tribord amures' }
const MIN_SECONDS = 60

const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length

// Chaque observation d'amélioration peut renvoyer vers les passages précis qui l'ont déclenchée :
// `improvementEvents[i]` est la liste d'événements GPS (éventuellement vide) de `improvements[i]`.
export function buildInsights(result) {
  const strengths = []
  const improvements = []
  const improvementEvents = []
  const improve = (text, events = []) => {
    improvements.push(text)
    improvementEvents.push(events)
  }
  const eventOf = (item, one) => maneuverEvent(item, `${one[0].toUpperCase()}${one.slice(1)} ${formatTime(item.t)}`)

  for (const [kind, title] of [['upwind', 'Au près'], ['downwind', 'Au portant']]) {
    const sides = result.sails?.[kind].tacks
    if (!sides || Math.min(sides.port.seconds, sides.starboard.seconds) < MIN_SECONDS) continue
    const better = sides.port.vmg >= sides.starboard.vmg ? 'port' : 'starboard'
    const worse = better === 'port' ? 'starboard' : 'port'
    const gap = (sides[better].vmg - sides[worse].vmg) / Math.abs(sides[better].vmg || 1)
    if (gap >= 0.08) {
      strengths.push(`${title}, meilleure VMG ${TACKS[better]} : ${formatSpeed(sides[better].vmg)}.`)
      improve(
        `${title}, VMG ${TACKS[worse]} inférieure de ${Math.round(gap * 100)} % (${formatSpeed(sides[worse].vmg)}). Vérifier aussi le réglage du vent : une erreur de direction crée le même écart.`,
      )
    } else if (gap <= 0.03) {
      strengths.push(`${title}, VMG équilibrée entre les deux amures (écart de 3 % au plus).`)
    }
  }

  for (const [type, [one, many]] of Object.entries(NAMES)) {
    const list = (result.maneuvers ?? []).filter((item) => item.type === type && !item.uncertain)
    if (list.length < 3) continue
    const summary = summarizeManeuvers(list, type)
    if (!summary.unrecovered) {
      strengths.push(`Vitesse retrouvée après les ${list.length} ${many} mesurés de façon fiable.`)
    } else {
      improve(
        `Vitesse non retrouvée après ${summary.unrecovered} ${one}(s) sur ${list.length}.`,
        list.filter((item) => item.recovery === null).map((item) => eventOf(item, one)),
      )
    }
    const { best, worst } = rankManeuvers(list, type)
    if (best.length) {
      strengths.push(
        `Meilleur ${one} à ${formatTime(best[0].t)} : ${formatDistance(best[0].distanceLost)} perdus.`,
      )
      if (worst[0].distanceLost - best[0].distanceLost >= 5) {
        improve(
          `${one[0].toUpperCase()}${one.slice(1)} le plus coûteux à ${formatTime(worst[0].t)} : ${formatDistance(worst[0].distanceLost)} perdus, à revoir au replay.`,
          [eventOf(worst[0], one)],
        )
      }
    }
    const losses = (side) =>
      list.filter((item) => item.entryTack === side && item.distanceLost !== null)
        .map((item) => item.distanceLost)
    const port = losses('port')
    const starboard = losses('starboard')
    if (port.length >= 2 && starboard.length >= 2) {
      const gap = average(port) - average(starboard)
      if (Math.abs(gap) >= 5) {
        const side = gap > 0 ? 'port' : 'starboard'
        improve(
          `${many[0].toUpperCase()}${many.slice(1)} engagés ${TACKS[side]} : ${formatDistance(Math.abs(gap))} de perte moyenne en plus.`,
          list.filter((item) => item.entryTack === side && item.distanceLost !== null).map((item) => eventOf(item, one)),
        )
      }
    }
  }

  const line = result.analysis.line
  if (line?.early) improve('Départ anticipé probable : à confirmer au replay.')
  else if (line?.delay !== null && line?.delay !== undefined) {
    const delay = `${line.delay.toFixed(1).replace('.', ',')} s après le signal`
    if (line.delay <= 3) strengths.push(`Ligne de départ franchie ${delay}.`)
    else if (line.delay >= 10) improve(`Ligne de départ franchie ${delay}.`)
  }

  return { strengths, improvements, improvementEvents }
}
