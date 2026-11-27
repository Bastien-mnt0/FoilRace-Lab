const EARTH_RADIUS = 6371008.8
const toRad = (deg) => (deg * Math.PI) / 180
const toDeg = (rad) => (rad * 180) / Math.PI

export const KNOTS_PER_MS = 3600 / 1852

export const normalizeDegrees = (deg) => ((deg % 360) + 360) % 360

export const signedAngle = (from, to) => normalizeDegrees(to - from + 180) - 180

export function distance(a, b) {
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function bearing(a, b) {
  const dLon = toRad(b.lon - a.lon)
  const y = Math.sin(dLon) * Math.cos(toRad(b.lat))
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(dLon)
  return normalizeDegrees(toDeg(Math.atan2(y, x)))
}

export const velocityToward = (speed, course, target) =>
  speed * Math.cos(toRad(signedAngle(target, course)))

export function closestOnSegment(point, a, b) {
  const scale = Math.cos(toRad(point.lat))
  const project = (p) => ({
    x: toRad(signedAngle(point.lon, p.lon)) * scale * EARTH_RADIUS,
    y: toRad(p.lat - point.lat) * EARTH_RADIUS,
  })
  const pa = project(a)
  const pb = project(b)
  const dx = pb.x - pa.x
  const dy = pb.y - pa.y
  const length = dx * dx + dy * dy
  const ratio = length ? Math.max(0, Math.min(1, -(pa.x * dx + pa.y * dy) / length)) : 0
  return { ratio, distance: Math.hypot(pa.x + ratio * dx, pa.y + ratio * dy) }
}
