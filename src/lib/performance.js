import { waterSeries } from './maneuvers.js'
import { hasWind } from './conditions.js'
import { pointOfSail } from './stats.js'
import { windowMeter } from './track.js'
import { weatherAt } from './weather.js'
import { KNOTS_PER_MS } from './geo.js'

// Toutes les analyses de ce module sont calculées à partir de la trace GPS et du vent
// configuré (manuel ou météo). Aucune valeur n'est inventée : sans vent, les analyses
// dépendantes du vent renvoient null.

export const BEST_DURATIONS = [2, 5, 10, 30, 60, 120, 300, 600]
export const BEST_DISTANCES = [100, 250, 500, 1000, 1852]
export const POLAR_MIN_SPEED = 2
export const POLAR_RELIABLE_SECONDS = 10
export const VMG_RELIABLE_SECONDS = 15
const MAX_STEP = 3 // s : au-delà, l'intervalle n'est pas compté (trou de signal)
const rad = (deg) => (deg * Math.PI) / 180

// ---------- Meilleures vitesses ----------

export function bestWindow(samples, from, to, windowMs) {
  let best = null
  const consider = (start, measure) => {
    const end = start + windowMs
    if (start < from || end > to) return
    const covered = measure(start, end)
    if (covered === null) return
    const speed = covered / (windowMs / 1000)
    if (best === null || speed > best.speed) best = { speed, start }
  }
  // Un compteur par suite d'instants croissants : chaque point n'est parcouru qu'une fois.
  consider(from, windowMeter(samples))
  consider(to - windowMs, windowMeter(samples))
  const forward = windowMeter(samples)
  const backward = windowMeter(samples)
  for (const sample of samples) {
    consider(sample.t, forward)
    consider(sample.t - windowMs, backward)
  }
  return best
}

export const bestByDuration = (samples, from, to) =>
  BEST_DURATIONS.map((seconds) => {
    const found = to - from >= seconds * 1000 ? bestWindow(samples, from, to, seconds * 1000) : null
    return { seconds, speed: found?.speed ?? null, start: found?.start ?? null }
  })

// Meilleur temps pour couvrir une distance continue (deux pointeurs, O(n)).
export function bestOverDistance(samples, from, to, meters) {
  let best = null
  let j = 0
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i]
    if (a.t < from) continue
    if (a.t > to) break
    if (j <= i) j = i + 1
    while (
      j < samples.length &&
      samples[j].part === a.part &&
      samples[j].t <= to &&
      samples[j].dist - a.dist < meters
    ) {
      j += 1
    }
    const b = samples[j]
    if (!b || b.part !== a.part || b.t > to) continue
    const previous = samples[j - 1]
    const span = b.dist - previous.dist
    const ratio = span > 0 ? (meters - (previous.dist - a.dist)) / span : 1
    const end = previous.t + (b.t - previous.t) * ratio
    const seconds = (end - a.t) / 1000
    if (seconds > 0 && (best === null || seconds < best.seconds)) {
      best = { meters, seconds, speed: meters / seconds, start: a.t }
    }
  }
  return best
}

export const bestByDistance = (samples, from, to) =>
  BEST_DISTANCES.map((meters) => ({
    meters,
    ...(bestOverDistance(samples, from, to, meters) ?? { seconds: null, speed: null, start: null }),
  }))

// ---------- Série point par point (vitesse, angle au vent, VMG) ----------

export function buildSeries(samples, conditions, race, from, to) {
  if (!hasWind(conditions)) return null
  const raw = waterSeries(samples, conditions)
  const weather = race.windSource === 'weather' ? race.weather : null
  const windCache = new Map()
  const windSpeed = (t) => {
    if (!weather) return null
    const key = Math.floor(t / 60000)
    if (!windCache.has(key)) windCache.set(key, weatherAt(weather, key * 60000).speed)
    return windCache.get(key)
  }
  const points = []
  for (let i = 0; i < raw.length; i += 1) {
    const p = raw[i]
    if (p.t < from || p.t > to || p.angle === null || p.speed < 0.5) continue
    const next = raw[i + 1]
    const step = next && next.part === p.part ? (next.t - p.t) / 1000 : 0
    const dt = step <= MAX_STEP ? step : 0
    const abs = Math.abs(p.angle)
    const kind = pointOfSail(p.angle)
    const cos = Math.cos(rad(p.angle))
    points.push({
      t: p.t,
      part: p.part,
      speed: p.speed,
      angle: p.angle,
      abs,
      tack: p.angle > 0 ? 'port' : 'starboard',
      kind,
      vmg: kind === 'upwind' ? p.speed * cos : kind === 'downwind' ? -p.speed * cos : null,
      dt,
      wind: windSpeed(p.t),
    })
  }
  return points
}

// Décimation pour les graphiques : moyenne par paquet, trous de signal préservés.
export function decimate(points, maxPoints = 600) {
  if (points.length <= maxPoints) {
    return points.map((p) => ({ t: p.t, part: p.part, speed: p.speed, vmg: p.vmg, angle: p.abs, tack: p.tack }))
  }
  const size = Math.ceil(points.length / maxPoints)
  const out = []
  for (let i = 0; i < points.length; i += size) {
    const chunk = points.slice(i, i + size)
    const mean = (key) => {
      const values = chunk.map((p) => p[key]).filter(Number.isFinite)
      return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
    }
    out.push({
      t: chunk[Math.floor(chunk.length / 2)].t,
      part: chunk[0].part,
      speed: mean('speed'),
      vmg: mean('vmg'),
      angle: mean('abs'),
      tack: chunk[0].tack,
    })
  }
  return out
}

// ---------- Polaires ----------

const percentile = (sorted, ratio) => sorted[Math.floor(ratio * (sorted.length - 1))]

export function buildPolar(points, filter = () => true) {
  const bins = new Map()
  for (const p of points) {
    if (p.speed < POLAR_MIN_SPEED || !filter(p)) continue
    const index = Math.min(17, Math.floor(p.abs / 10))
    const key = `${p.tack}:${index}`
    const bin = bins.get(key) ?? { tack: p.tack, index, seconds: 0, speeds: [] }
    bin.seconds += p.dt
    bin.speeds.push(p.speed)
    bins.set(key, bin)
  }
  return [...bins.values()]
    .map(({ tack, index, seconds, speeds }) => {
      const sorted = speeds.sort((a, b) => a - b)
      return {
        tack,
        from: index * 10,
        to: index * 10 + 10,
        mid: index * 10 + 5,
        seconds,
        count: sorted.length,
        avg: sorted.reduce((a, b) => a + b, 0) / sorted.length,
        p90: percentile(sorted, 0.9),
        max: sorted.at(-1),
        reliable: seconds >= POLAR_RELIABLE_SECONDS && sorted.length >= 8,
      }
    })
    .sort((a, b) => a.tack.localeCompare(b.tack) || a.from - b.from)
}

export const WIND_CLASSES = [
  { key: 'w0', label: 'Moins de 10 nd', min: 0, max: 10 },
  { key: 'w1', label: '10 à 15 nd', min: 10, max: 15 },
  { key: 'w2', label: '15 à 20 nd', min: 15, max: 20 },
  { key: 'w3', label: '20 nd et plus', min: 20, max: Infinity },
]

export function windClasses(points) {
  const seconds = new Map()
  for (const p of points) {
    if (!Number.isFinite(p.wind)) continue
    const found = WIND_CLASSES.find((c) => p.wind >= c.min && p.wind < c.max)
    if (found) seconds.set(found.key, (seconds.get(found.key) ?? 0) + p.dt)
  }
  return WIND_CLASSES.filter((c) => (seconds.get(c.key) ?? 0) >= 60).map((c) => ({
    ...c,
    seconds: seconds.get(c.key),
  }))
}

// ---------- VMG et angle optimal observé ----------

export function vmgProfile(points, kind) {
  const bins = new Map()
  let seconds = 0
  let vmg = 0
  let angle = 0
  for (const p of points) {
    if (p.kind !== kind || p.speed < POLAR_MIN_SPEED || p.dt === 0) continue
    const index = Math.floor(p.abs / 5)
    const bin = bins.get(index) ?? { seconds: 0, vmg: 0, speed: 0 }
    bin.seconds += p.dt
    bin.vmg += p.vmg * p.dt
    bin.speed += p.speed * p.dt
    bins.set(index, bin)
    seconds += p.dt
    vmg += p.vmg * p.dt
    angle += p.abs * p.dt
  }
  const list = [...bins.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, bin]) => ({
      angle: index * 5 + 2.5,
      seconds: bin.seconds,
      vmg: bin.vmg / bin.seconds,
      speed: bin.speed / bin.seconds,
    }))
  const reliable = list.filter((bin) => bin.seconds >= VMG_RELIABLE_SECONDS)
  const best = reliable.length
    ? reliable.reduce((top, bin) => (bin.vmg > top.vmg ? bin : top))
    : null
  const actual = seconds >= 30 ? { seconds, vmg: vmg / seconds, angle: angle / seconds } : null
  return {
    kind,
    bins: list,
    best,
    actual,
    gain: best && actual && actual.vmg > 0.3 ? best.vmg / actual.vmg - 1 : null,
    angleGap: best && actual ? actual.angle - best.angle : null,
  }
}

// ---------- Bâbord / tribord ----------

export function compareTacks(points) {
  const empty = () => ({ seconds: 0, speed: 0, angle: 0, vmg: 0 })
  const out = {
    upwind: { port: empty(), starboard: empty() },
    downwind: { port: empty(), starboard: empty() },
  }
  for (const p of points) {
    if (p.speed < POLAR_MIN_SPEED || p.dt === 0 || p.kind === 'reach') continue
    const group = out[p.kind][p.tack]
    group.seconds += p.dt
    group.speed += p.speed * p.dt
    group.angle += p.abs * p.dt
    group.vmg += p.vmg * p.dt
  }
  for (const kind of Object.values(out)) {
    for (const group of Object.values(kind)) {
      const { seconds } = group
      group.speed = seconds ? group.speed / seconds : null
      group.angle = seconds ? group.angle / seconds : null
      group.vmg = seconds ? group.vmg / seconds : null
    }
  }
  return out
}

// ---------- Bords et runs ----------

export function buildBoards(points, maneuvers, from, to) {
  if (!maneuvers) return null
  const cuts = [from, ...maneuvers.map((m) => m.t).filter((t) => t > from && t < to), to]
  const boards = []
  for (let k = 0; k < cuts.length - 1; k += 1) {
    const a = cuts[k]
    const b = cuts[k + 1]
    let seconds = 0
    let length = 0
    let angle = 0
    let port = 0
    const inside = points.filter((p) => p.t >= a && p.t < b && p.speed >= POLAR_MIN_SPEED)
    for (const p of inside) {
      seconds += p.dt
      length += p.speed * p.dt
      angle += p.abs * p.dt
      if (p.tack === 'port') port += p.dt
    }
    if (seconds < 8) continue
    const meanAngle = angle / seconds
    const kind = pointOfSail(meanAngle)
    const goal = kind === 'upwind' ? 1 : -1
    let made = 0
    if (kind !== 'reach') {
      for (const p of inside) made += goal * p.speed * Math.cos(rad(p.angle)) * p.dt
    }
    boards.push({
      from: a,
      to: b,
      seconds,
      distance: length,
      speed: length / seconds,
      angle: meanAngle,
      tack: port >= seconds / 2 ? 'port' : 'starboard',
      kind,
      vmg: kind === 'reach' ? null : made / seconds,
      efficiency: kind === 'reach' || length === 0 ? null : made / length,
      afterManeuver: k === 0 ? null : (maneuvers.find((m) => m.t === a)?.type ?? null),
    })
  }
  return boards
}

const spread = (values) => {
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  if (!mean) return null
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length
  return Math.sqrt(variance) / Math.abs(mean)
}

// Régularité d'une régate : dispersion des vitesses et des VMG d'un bord à l'autre.
export function boardRegularity(boards, kind) {
  const list = (boards ?? []).filter((board) => board.kind === kind && board.seconds >= 20)
  if (list.length < 3) return null
  const vmgs = list.map((board) => board.vmg).filter(Number.isFinite)
  return {
    kind,
    count: list.length,
    speedCv: spread(list.map((board) => board.speed)),
    vmgCv: vmgs.length >= 3 ? spread(vmgs) : null,
  }
}

// ---------- Assemblage ----------

export function windSummary(points) {
  const values = points.map((p) => p.wind).filter(Number.isFinite)
  if (!values.length) return null
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    average: values.reduce((a, b) => a + b, 0) / values.length,
  }
}

// Plus forte VMG lissée (3 s) ; reduce plutôt que Math.max(...) pour les traces volumineuses.
const peak = (points, kind) => {
  let best = null
  for (const p of points) {
    if (p.kind === kind && p.speed >= POLAR_MIN_SPEED && (best === null || p.vmg > best)) best = p.vmg
  }
  return best !== null && best > 0 ? best : null
}

export function analyzePerformance(result, race) {
  const { samples, conditions, analysis, maneuvers } = result
  const { start, end } = analysis
  const points = buildSeries(samples, conditions, race, start, end)
  const base = {
    bestDurations: bestByDuration(samples, start, end),
    bestDistances: bestByDistance(samples, start, end),
    hasWind: points !== null,
  }
  if (!points) return base

  const classes = windClasses(points)
  const polars = { all: buildPolar(points) }
  for (const c of classes) polars[c.key] = buildPolar(points, (p) => p.wind >= c.min && p.wind < c.max)
  const boards = buildBoards(points, maneuvers, start, end)
  return {
    ...base,
    chart: decimate(points),
    classes,
    polars,
    wind: windSummary(points),
    vmg: { upwind: vmgProfile(points, 'upwind'), downwind: vmgProfile(points, 'downwind') },
    tacks: compareTacks(points),
    boards,
    regularity: { upwind: boardRegularity(boards, 'upwind'), downwind: boardRegularity(boards, 'downwind') },
    peakVmg: {
      upwind: peak(points, 'upwind'),
      downwind: peak(points, 'downwind'),
    },
  }
}

export const toKnots = (ms) => ms * KNOTS_PER_MS
