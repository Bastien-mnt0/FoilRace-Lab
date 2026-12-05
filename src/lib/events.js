import { indexAt, positionAt } from './track.js'

// Système commun d'événements GPS.
// Un événement est un instant (t) ou un intervalle (from → to) de la trace, avec un identifiant stable.
// Les manœuvres, les chutes, les bords, les contournements et les alertes de qualité produisent tous le même objet :
// la carte, le replay et les panneaux de statistiques n'ont ainsi qu'un seul chemin pour « aller à ce passage ».
//
//   { id, kind, t, from, to, core?, label, position? }
//
// - t        : instant où placer le curseur du replay
// - from, to : intervalle à mettre en évidence sur la carte (égaux à t pour un simple instant)
// - core     : sous-intervalle principal (par exemple la manœuvre elle-même, sans la marge autour)
// - position : { lat, lon } à marquer, quand elle est connue (sinon calculée depuis la trace)

export const EVENT_KINDS = {
  point: 'Instant',
  maneuver: 'Manœuvre',
  fall: 'Chute',
  leg: 'Bord',
  board: 'Bord',
  rounding: 'Contournement',
  start: 'Départ',
  quality: 'Alerte',
  insight: 'Observation',
}

const finite = (value) => typeof value === 'number' && Number.isFinite(value)

export function makeEvent({ id, kind = 'point', t, from, to, core = null, label = '', position = null, ...rest }) {
  const start = finite(from) ? from : t
  const end = finite(to) ? to : t
  return {
    ...rest,
    id: id ?? `${kind}:${Math.round(t)}`,
    kind,
    t,
    from: Math.min(start, end),
    to: Math.max(start, end),
    core,
    label,
    position,
  }
}

// Accepte un instant (nombre), un événement, ou un intervalle { from, to }.
export function asEvent(target) {
  if (finite(target)) return makeEvent({ kind: 'point', t: target })
  if (target && finite(target.t)) return target.id && target.kind ? target : makeEvent(target)
  if (target && finite(target.from)) return makeEvent({ ...target, t: target.from })
  return null
}

// Marge ajoutée autour d'une manœuvre pour que sa trajectoire reste lisible à l'écran.
const MANEUVER_MARGIN = 4000

export function maneuverEvent(maneuver, label = 'Manœuvre') {
  return makeEvent({
    id: `maneuver:${maneuver.t}`,
    kind: 'maneuver',
    t: maneuver.start,
    from: maneuver.start - MANEUVER_MARGIN,
    to: maneuver.end + MANEUVER_MARGIN,
    core: [maneuver.start, maneuver.end],
    label,
    maneuverType: maneuver.type,
  })
}

export const intervalEvent = (kind, from, to, label, id) =>
  makeEvent({ id: id ?? `${kind}:${Math.round(from)}`, kind, t: from, from, to, label })

// Convertit un intervalle de temps en tronçons de coordonnées (un par partie continue de la trace).
// Les points d'origine sont repris tels quels ; seules les extrémités sont interpolées pour couper exactement.
export function sliceParts(samples, from, to) {
  if (!samples.length) return []
  const first = samples[0].t
  const last = samples[samples.length - 1].t
  const a = Math.max(first, Math.min(from, last))
  const b = Math.max(first, Math.min(to, last))
  if (b <= a) return []
  const parts = []
  const add = (part, lat, lon) => {
    if (!parts.length || parts.at(-1).part !== part) parts.push({ part, line: [] })
    parts.at(-1).line.push([lat, lon])
  }
  const start = positionAt(samples, a)
  if (!start.gap) add(start.part, start.lat, start.lon)
  for (let i = indexAt(samples, a) + 1; i < samples.length && samples[i].t < b; i += 1) {
    add(samples[i].part, samples[i].lat, samples[i].lon)
  }
  const end = positionAt(samples, b)
  if (!end.gap) add(end.part, end.lat, end.lon)
  return parts.map((item) => item.line).filter((line) => line.length > 1)
}

// Résolution d'un événement dans la trace : instant ramené dans la trace, tronçons à tracer, cadre à afficher.
export function resolveEvent(samples, event) {
  if (!event || !samples.length) return null
  const first = samples[0].t
  const last = samples[samples.length - 1].t
  const t = Math.max(first, Math.min(event.t, last))
  const at = positionAt(samples, t)
  const point = event.position ?? { lat: at.lat, lon: at.lon }
  const span = sliceParts(samples, event.from, event.to)
  const core = event.core ? sliceParts(samples, event.core[0], event.core[1]) : []
  const coords = span.flat()
  let bounds = null
  if (coords.length) {
    let south = Infinity
    let west = Infinity
    let north = -Infinity
    let east = -Infinity
    for (const [lat, lon] of coords) {
      if (lat < south) south = lat
      if (lat > north) north = lat
      if (lon < west) west = lon
      if (lon > east) east = lon
    }
    bounds = [[south, west], [north, east]]
  }
  return { t, point, span, core, bounds }
}
