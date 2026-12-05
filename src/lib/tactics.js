import { bearing, distance, normalizeDegrees, signedAngle } from './geo.js'
import { courseSteps } from './course.js'
import { lineSide, midpoint, projector } from './geometry.js'
import { indexAt, positionAt } from './track.js'
import { hasWind, windAt } from './conditions.js'
import { pointOfSail } from './stats.js'
import { buildInsights } from './insights.js'
import { formatDistance, formatSeconds, formatSpeed } from './format.js'
import { intervalEvent } from './events.js'

// Chaque résultat porte un niveau de confiance :
//  - 'measured'  : lu directement dans la trace GPS (vitesses, temps, distances) ;
//  - 'probable'  : dépend du vent saisi, de la ligne ou des bouées posées ;
//  - 'estimate'  : issu d'un modèle (trajectoire théorique, potentiel de gain).
export const CONFIDENCE = {
  measured: 'Mesuré',
  probable: 'Probable',
  estimate: 'Estimation',
}

const rad = (deg) => (deg * Math.PI) / 180

// ---------- Départ ----------

function aheadOffset(line, courseSide, point) {
  const project = projector(line.a)
  const end = project(line.b)
  const p = project(point)
  const offset = (end.x * p.y - end.y * p.x) / (Math.hypot(end.x, end.y) || 1)
  return courseSide ? courseSide * offset : null
}

function favouredEnd(line, wind, firstMark) {
  if (wind === null || !firstMark) return null
  const toMark = bearing(midpoint(line), firstMark)
  if (Math.abs(signedAngle(wind, toMark)) >= 90) return null
  const project = projector(line.a)
  const end = project(line.b)
  const unit = { x: Math.sin(rad(wind)), y: Math.cos(rad(wind)) }
  const advantage = end.x * unit.x + end.y * unit.y
  if (Math.abs(advantage) < 3) return { end: null, advantage: 0 }
  return { end: advantage > 0 ? 'b' : 'a', advantage: Math.abs(advantage) }
}

export function analyzeStart(result, race) {
  const { analysis, samples, conditions } = result
  const line = race.startLine
  const info = analysis.line
  if (!line || !info) return null
  const first = courseSteps(race.marks, race.course)[0]?.mark ?? null
  const courseSide = first ? lineSide(line, first) : 0
  const signal = analysis.signal
  const margin = race.gpsUncertainty ?? 10

  let atSignal = null
  const approach = []
  if (signal !== null) {
    const position = positionAt(samples, signal)
    atSignal = { speed: position.speed, ahead: aheadOffset(line, courseSide, position) }
    for (const offset of [-30, -20, -10, 0, 10]) {
      const t = signal + offset * 1000
      if (t < samples[0].t || t > samples.at(-1).t) continue
      const p = positionAt(samples, t)
      approach.push({ offset, speed: p.speed, ahead: aheadOffset(line, courseSide, p) })
    }
  }

  let ratio = null
  if (info.passage) {
    const project = projector(line.a)
    const end = project(line.b)
    const p = project(info.passage)
    const length = end.x * end.x + end.y * end.y
    ratio = length ? Math.min(1, Math.max(0, (p.x * end.x + p.y * end.y) / length)) : null
  }

  const windStart = hasWind(conditions) ? windAt(conditions, signal ?? analysis.start) : null
  const bias = favouredEnd(line, windStart, first)

  let early = null
  if (info.early && atSignal?.ahead !== null && atSignal) {
    early = {
      confidence: Math.abs(atSignal.ahead) <= margin ? 'uncertain' : 'probable',
      over: atSignal.ahead,
      margin,
    }
  }
  const close =
    !early && atSignal?.ahead !== null && atSignal && atSignal.ahead <= 0 && atSignal.ahead > -margin
      ? atSignal.ahead
      : null

  return {
    signal,
    passage: info.passage,
    wrongWay: info.wrongWay,
    delay: info.delay,
    speedAtLine: info.speed,
    directionChecked: info.directionChecked,
    atSignal,
    approach,
    early,
    close,
    margin,
    lineRatio: ratio,
    bias,
  }
}

// ---------- Contournements ----------

function windowSpeeds(samples, from, to) {
  const values = []
  for (let i = indexAt(samples, from); i < samples.length && samples[i].t <= to; i += 1) {
    if (samples[i].t >= from) values.push(samples[i].speed)
  }
  return values
}
const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

export function analyzeRoundings(result) {
  const { analysis, samples } = result
  return analysis.legs
    .filter((leg) => leg.passage && !leg.finish)
    .map((leg) => {
      const t = leg.passage.t
      const before = windowSpeeds(samples, t - 8000, t - 3000)
      const around = windowSpeeds(samples, t - 10000, t + 15000)
      const after = windowSpeeds(samples, t + 5000, t + 12000)
      const entry = mean(before)
      const exit = mean(after)
      const minimum = around.length ? Math.min(...around) : null
      return {
        mark: leg.mark,
        side: leg.side,
        verified: Boolean(leg.sideChecked),
        t,
        distance: leg.passage.distance,
        entry,
        minimum,
        exit,
        dip: entry > 0.5 && minimum !== null ? 1 - minimum / entry : null,
        exitRatio: entry > 0.5 && exit !== null ? exit / entry : null,
        uncertain: before.length < 3 || after.length < 3,
      }
    })
}

// ---------- Modèle théorique issu de la polaire du pilote ----------

// La polaire est celle de la régate elle-même (90e centile de vitesse par angle au vent).
// Elle ne représente pas un optimum absolu et ignore les pertes aux manœuvres.
export function buildPolarModel(bins) {
  const reliable = bins.filter((bin) => bin.reliable)
  if (reliable.length < 3) return null
  const interpolated = (tack) => {
    const known = reliable.filter((bin) => bin.tack === tack).map((bin) => [bin.mid, bin.p90])
    if (known.length < 2) return []
    const out = []
    for (let a = known[0][0]; a <= known.at(-1)[0] + 1e-9; a += 2.5) {
      const k = known.findIndex(([mid]) => mid >= a)
      if (k <= 0) {
        out.push([a, known[0][1]])
      } else {
        const [a0, s0] = known[k - 1]
        const [a1, s1] = known[k]
        out.push([a, s0 + ((s1 - s0) * (a - a0)) / (a1 - a0)])
      }
    }
    return out
  }
  let port = interpolated('port')
  let starboard = interpolated('starboard')
  let mirrored = false
  if (!port.length && starboard.length) {
    port = starboard
    mirrored = true
  } else if (!starboard.length && port.length) {
    starboard = port
    mirrored = true
  }
  if (!port.length) return null
  return {
    mirrored,
    candidates: [
      ...port.map(([a, speed]) => ({ theta: a, speed })),
      ...starboard.map(([a, speed]) => ({ theta: -a, speed })),
    ],
  }
}

export function theoreticalLeg(model, wind, toMark, direct) {
  const options = model.candidates.map(({ theta, speed }) => {
    const delta = rad(signedAngle(toMark, normalizeDegrees(wind + theta)))
    return { speed, along: speed * Math.cos(delta), cross: speed * Math.sin(delta) }
  })
  let best = null
  const keep = (progress, sailed) => {
    if (progress > 0 && (best === null || progress > best.progress)) best = { progress, sailed }
  }
  for (let i = 0; i < options.length; i += 1) {
    const a = options[i]
    if (Math.abs(a.cross) < 0.02 * a.speed) keep(a.along, a.speed)
    for (let j = i + 1; j < options.length; j += 1) {
      const b = options[j]
      if (a.cross * b.cross >= 0) continue
      const share = -b.cross / (a.cross - b.cross)
      keep(share * a.along + (1 - share) * b.along, share * a.speed + (1 - share) * b.speed)
    }
  }
  if (!best || best.progress < 0.5) return null
  const time = direct / best.progress
  return { time, distance: time * best.sailed }
}

// ---------- Bords entre les bouées ----------

function routeOffset(samples, from, to, origin, target) {
  const project = projector(origin)
  const end = project(target)
  const length = Math.hypot(end.x, end.y)
  if (length < 1) return null
  let widest = 0
  for (let i = indexAt(samples, from); i < samples.length && samples[i].t <= to; i += 1) {
    if (samples[i].t < from) continue
    const p = project(samples[i])
    const offset = (end.x * p.y - end.y * p.x) / length
    if (Math.abs(offset) > Math.abs(widest)) widest = offset
  }
  return { meters: Math.abs(widest), side: widest > 0 ? 'left' : 'right', ratio: Math.abs(widest) / length }
}

export function analyzeLegs(result, race, model) {
  const { analysis, samples, conditions, maneuvers } = result
  return analysis.legs
    .filter((leg) => leg.passage)
    .map((leg, index) => {
      const origin = positionAt(samples, leg.from)
      const arrival = positionAt(samples, leg.to)
      const target = leg.finish ? arrival : leg.mark
      const direct = distance(origin, target)
      const progress = direct - distance(arrival, target)
      const mid = leg.from + (leg.to - leg.from) / 2
      const wind = hasWind(conditions) ? windAt(conditions, mid) : null
      const toMark = direct >= 1 ? bearing(origin, target) : null
      const kind = wind !== null && toMark !== null ? pointOfSail(signedAngle(wind, toMark)) : null
      const theory =
        model && wind !== null && toMark !== null && direct > 30 && progress > 1
          ? theoreticalLeg(model, wind, toMark, direct)
          : null
      const turns = maneuvers?.filter((m) => m.t > leg.from && m.t <= leg.to) ?? null
      return {
        index,
        name: leg.finish ? 'Arrivée' : leg.mark.name,
        finish: Boolean(leg.finish),
        from: leg.from,
        to: leg.to,
        time: leg.stats.duration,
        distance: leg.stats.distance,
        speed: leg.stats.averageSpeed,
        direct,
        progress: progress > 1 ? progress : null,
        extra: progress > 1 ? leg.stats.distance - progress : null,
        extraRatio: leg.extraRatio,
        vmc: leg.vmc,
        kind,
        tacks: turns?.filter((m) => m.type === 'tack').length ?? null,
        gybes: turns?.filter((m) => m.type === 'gybe').length ?? null,
        route: toMark === null ? null : routeOffset(samples, leg.from, leg.to, origin, target),
        theory: theory && {
          ...theory,
          delta: leg.stats.duration - theory.time,
          extraRatio: theory.distance / direct,
        },
      }
    })
}

// ---------- Bilan tactique ----------

const MIN_LOSS_SECONDS = 10
const MIN_LOSS_RATIO = 0.08

export function buildDebrief({ result, performance, tactics, race }) {
  const strengths = []
  const errors = []
  const limits = []
  const push = (list, text, confidence, extra = {}) => list.push({ text, confidence, ...extra })

  const insights = buildInsights(result)
  insights.strengths.forEach((text) => push(strengths, text, 'probable'))
  insights.improvements.forEach((text, i) =>
    push(errors, text, 'probable', {
      axis: 'Reprendre les manœuvres au replay.',
      events: insights.improvementEvents[i] ?? [],
    }),
  )

  const { start } = tactics
  if (start?.early) {
    push(
      errors,
      start.early.confidence === 'probable'
        ? `Départ anticipé probable : environ ${formatDistance(start.early.over)} au-delà de la ligne au signal.`
        : `Départ anticipé possible, mais à ${formatDistance(Math.abs(start.early.over))} de la ligne au signal, dans la marge GPS de ${formatDistance(start.margin)} : non confirmé.`,
      start.early.confidence === 'probable' ? 'probable' : 'estimate',
      { t: start.signal, events: [intervalEvent('start', start.signal - 10000, start.signal + 10000, 'Départ, autour du signal')], axis: 'Gérer la distance à la ligne dans les 10 dernières secondes.' },
    )
  } else if (start?.close !== null && start?.close !== undefined) {
    push(
      errors,
      `Au signal, ${formatDistance(Math.abs(start.close))} de la ligne : dans la marge GPS, impossible de distinguer un départ propre d'un départ juste.`,
      'estimate',
      { t: start.signal, events: [intervalEvent('start', start.signal - 10000, start.signal + 10000, 'Départ, autour du signal')] },
    )
  }
  if (start?.wrongWay && !start.passage) {
    push(errors, 'Ligne de départ franchie seulement dans le mauvais sens.', 'probable', {
      t: start.wrongWay.t,
      events: [intervalEvent('start', start.wrongWay.t - 8000, start.wrongWay.t + 8000, 'Franchissement de la ligne')],
      axis: 'Vérifier le franchissement de la ligne de départ.',
    })
  }
  if (start?.delay !== null && start?.delay !== undefined && !start.early && start.delay >= 15) {
    push(
      errors,
      `Ligne franchie ${formatSeconds(start.delay)} après le signal${start.speedAtLine ? `, à ${formatSpeed(start.speedAtLine)}` : ''}.`,
      'measured',
      { t: start.passage.t, events: [intervalEvent('start', start.passage.t - 8000, start.passage.t + 8000, 'Franchissement de la ligne')], axis: 'Raccourcir le délai entre le signal et la ligne.' },
    )
  }
  if (start?.speedAtLine && performance?.bestDurations) {
    const top = performance.bestDurations.find((item) => item.seconds === 10)?.speed
    if (top && start.speedAtLine >= 0.85 * top && start.delay !== null && start.delay <= 5) {
      push(strengths, `Départ lancé : ${formatSpeed(start.speedAtLine)} sur la ligne, ${formatSeconds(start.delay)} après le signal.`, 'measured')
    }
  }

  for (const [kind, title] of [['upwind', 'Près'], ['downwind', 'Portant']]) {
    const v = performance?.vmg?.[kind]
    if (!v?.best || !v.actual) continue
    if (Math.abs(v.angleGap) <= 3) {
      push(strengths, `${title} : angle moyen ${Math.round(v.actual.angle)}°, proche de l'angle le plus efficace observé (${Math.round(v.best.angle)}°).`, 'estimate')
    } else if (Math.abs(v.angleGap) >= 6 && v.gain !== null && v.gain >= 0.05) {
      push(
        errors,
        `${title} : angle moyen ${Math.round(v.actual.angle)}° contre ${Math.round(v.best.angle)}° pour la meilleure VMG observée, soit un potentiel d'environ ${Math.round(v.gain * 100)} % de VMG (la tranche de référence peut venir d'un instant favorable).`,
        'estimate',
        { axis: `Travailler l'angle au ${kind === 'upwind' ? 'près' : 'portant'} (cible ~${Math.round(v.best.angle)}°).` },
      )
    }
  }

  for (const kind of ['upwind', 'downwind']) {
    const reg = performance?.regularity?.[kind]
    if (reg?.speedCv !== null && reg?.speedCv !== undefined) {
      const label = kind === 'upwind' ? 'au près' : 'au portant'
      if (reg.speedCv <= 0.06) {
        push(strengths, `Vitesse régulière d'un bord à l'autre ${label} (dispersion ${Math.round(reg.speedCv * 100)} %, ${reg.count} bords).`, 'measured')
      } else if (reg.speedCv >= 0.12) {
        push(errors, `Vitesse irrégulière d'un bord à l'autre ${label} (dispersion ${Math.round(reg.speedCv * 100)} %) : conditions, trajectoire ou réglages à comparer.`, 'measured', { axis: 'Stabiliser la vitesse d’un bord à l’autre.' })
      }
    }
  }

  for (const leg of tactics.legs) {
    const where = leg.finish ? "vers l'arrivée" : `vers ${leg.name}`
    if (leg.theory) {
      const limit = Math.max(MIN_LOSS_SECONDS, MIN_LOSS_RATIO * leg.time)
      if (leg.theory.delta >= limit) {
        push(errors, `Bord ${where} : ${formatSeconds(leg.time)} contre environ ${formatSeconds(leg.theory.time)} avec votre propre polaire (écart ~${formatSeconds(leg.theory.delta)}, borne basse sans pertes de manœuvre).`, 'estimate', { t: leg.from, events: [intervalEvent('leg', leg.from, leg.to, `Bord ${where}`)], axis: 'Réduire les écarts de trajectoire sur les bords les plus longs.' })
      } else if (leg.theory.delta <= Math.min(MIN_LOSS_SECONDS, 0.04 * leg.time)) {
        push(strengths, `Bord ${where} : proche de la trajectoire théorique de votre polaire (${formatSeconds(leg.time)}).`, 'estimate', { t: leg.from, events: [intervalEvent('leg', leg.from, leg.to, `Bord ${where}`)] })
      }
    }
    if (leg.route && leg.route.ratio >= 0.15 && leg.route.meters >= 40) {
      push(errors, `Bord ${where} : écart maximal de ${formatDistance(leg.route.meters)} ${leg.route.side === 'left' ? 'à gauche' : 'à droite'} de la route directe (${Math.round(leg.route.ratio * 100)} % de la longueur). Un choix de route peut l'expliquer : à vérifier avec le vent réel.`, 'measured', { t: leg.from, events: [intervalEvent('leg', leg.from, leg.to, `Bord ${where}`)], axis: 'Justifier chaque choix de route par le vent observé.' })
    }
  }

  const roundings = tactics.roundings.filter((r) => !r.uncertain && r.dip !== null)
  const deep = roundings.filter((r) => r.dip >= 0.4)
  deep.forEach((r) =>
    push(errors, `Contournement de ${r.mark.name} : vitesse tombée à ${formatSpeed(r.minimum)} (${Math.round(r.dip * 100)} % sous la vitesse d'entrée de ${formatSpeed(r.entry)}).`, 'measured', { t: r.t, events: [intervalEvent('rounding', r.t - 8000, r.t + 12000, `Contournement de ${r.mark.name}`)], axis: 'Soigner la vitesse dans les contournements.' }),
  )
  const clean = roundings.filter((r) => r.dip <= 0.2 && (r.exitRatio ?? 0) >= 0.95)
  if (roundings.length >= 2 && clean.length >= Math.ceil(roundings.length * 0.6)) {
    push(strengths, `${clean.length} contournement(s) sur ${roundings.length} sans perte de vitesse marquée.`, 'measured')
  }

  // Limites : ce que l'analyse ne peut pas dire
  if (!performance?.hasWind) limits.push("Direction du vent non configurée : VMG, angles, polaires, manœuvres et trajectoire théorique sont indisponibles.")
  if (!result.analysis.legs.length) limits.push('Aucun parcours défini : l’analyse bord par bord est indisponible.')
  if (!race.startLine) limits.push('Pas de ligne de départ : le départ ne peut pas être analysé.')
  else if (result.analysis.signal === null) limits.push('Heure du signal de départ non renseignée : départ anticipé et délai non évaluables.')
  if (performance?.hasWind && !tactics.model) limits.push('Polaire insuffisante (trop peu de secondes à chaque angle) : pas de trajectoire théorique.')
  if (tactics.model?.mirrored) limits.push('Une seule amure est assez représentée : la polaire de l’autre amure est supposée symétrique.')
  if (result.conditions.current.length === 0 && performance?.hasWind) limits.push('Aucun courant saisi : vitesses et angles calculés sur le fond.')
  if (result.warnings?.length) limits.push(`${result.warnings.length} alerte(s) de précision GPS (voir l’onglet Qualité) peuvent affecter les mesures fines.`)
  const uncertain = result.maneuvers?.filter((m) => m.uncertain).length ?? 0
  if (uncertain) limits.push(`${uncertain} manœuvre(s) à mesure incertaine, exclues des classements.`)

  const axes = [...new Set(errors.map((item) => item.axis).filter(Boolean))].slice(0, 4)
  return { strengths, errors, axes, limits }
}

export function analyzeTactics(result, race, performance) {
  const model = performance?.polars ? buildPolarModel(performance.polars.all) : null
  const tactics = {
    model,
    start: analyzeStart(result, race),
    roundings: analyzeRoundings(result),
    legs: analyzeLegs(result, race, model),
  }
  tactics.debrief = buildDebrief({ result, performance, tactics, race })
  return tactics
}
