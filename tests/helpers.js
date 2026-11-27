export const METERS_PER_DEGREE = (6371008.8 * Math.PI) / 180
export const T0 = Date.UTC(2000, 0, 1)

export function synthetic(legs, { seg = 0 } = {}) {
  let north = 0
  let east = 0
  let second = 0
  const toPoint = () => ({
    lat: north / METERS_PER_DEGREE,
    lon: east / METERS_PER_DEGREE,
    t: T0 + second * 1000,
    seg,
  })
  const points = [toPoint()]
  for (const [course, speed, seconds] of legs) {
    for (let i = 0; i < seconds; i += 1) {
      north += speed * Math.cos((course * Math.PI) / 180)
      east += speed * Math.sin((course * Math.PI) / 180)
      second += 1
      points.push(toPoint())
    }
  }
  return points
}

export const markAt = (id, north, east) => ({
  id,
  name: id,
  lat: north / METERS_PER_DEGREE,
  lon: east / METERS_PER_DEGREE,
})
