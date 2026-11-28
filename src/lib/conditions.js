import { normalizeDegrees, signedAngle } from './geo.js'

const toRad = (deg) => (deg * Math.PI) / 180

function bracket(readings, t) {
  const ordered = [...readings].sort((a, b) => a.t - b.t)
  const index = ordered.findIndex((reading) => reading.t > t)
  if (index === -1) return [ordered.at(-1), ordered.at(-1), 0]
  if (index === 0) return [ordered[0], ordered[0], 0]
  const a = ordered[index - 1]
  const b = ordered[index]
  return [a, b, (t - a.t) / (b.t - a.t)]
}

export const hasWind = ({ wind, windShifts }) => wind !== null || windShifts.length > 0

export function windAt({ wind, windShifts }, t) {
  if (!windShifts.length) return wind
  const [a, b, ratio] = bracket(windShifts, t)
  return normalizeDegrees(a.direction + signedAngle(a.direction, b.direction) * ratio)
}

const toVector = (speed, course) => ({
  east: speed * Math.sin(toRad(course)),
  north: speed * Math.cos(toRad(course)),
})

const toPolar = ({ east, north }) => {
  const speed = Math.hypot(east, north)
  return {
    speed,
    course: speed < 1e-6 ? null : normalizeDegrees((Math.atan2(east, north) * 180) / Math.PI),
  }
}

export function currentAt(readings, t) {
  if (!readings.length) return null
  const [a, b, ratio] = bracket(readings, t)
  const from = toVector(a.speed, a.direction)
  const to = toVector(b.speed, b.direction)
  return toPolar({
    east: from.east + (to.east - from.east) * ratio,
    north: from.north + (to.north - from.north) * ratio,
  })
}

export function throughWater(speed, course, current) {
  if (!current) return { speed, course }
  const ground = toVector(course === null ? 0 : speed, course ?? 0)
  const drift = toVector(current.speed, current.course ?? 0)
  return toPolar({ east: ground.east - drift.east, north: ground.north - drift.north })
}

export function addReading(readings, reading) {
  return [...readings.filter((known) => Math.abs(known.t - reading.t) >= 1000), reading].sort(
    (a, b) => a.t - b.t,
  )
}
