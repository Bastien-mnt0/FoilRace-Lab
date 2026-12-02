// Simplification VISUELLE d'une trace pour la carte. Les données GPS d'origine ne sont jamais modifiées :
// seuls des tableaux de coordonnées d'affichage, dérivés de la trace, sont produits (et mis en cache par niveau de zoom).

const METERS_PER_DEGREE = 111194.9

// Douglas-Peucker itératif sur des coordonnées locales en mètres. Renvoie les indices conservés (toujours le premier
// et le dernier). Tout point supprimé reste à moins de `tolerance` mètres du tracé simplifié.
export function simplifyIndices(line, tolerance) {
  const count = line.length
  if (count <= 2 || !(tolerance > 0)) return Array.from({ length: count }, (_, i) => i)
  const scale = Math.cos((line[0][0] * Math.PI) / 180)
  const xs = new Float64Array(count)
  const ys = new Float64Array(count)
  for (let i = 0; i < count; i += 1) {
    xs[i] = line[i][1] * scale * METERS_PER_DEGREE
    ys[i] = line[i][0] * METERS_PER_DEGREE
  }
  const keep = new Uint8Array(count)
  keep[0] = 1
  keep[count - 1] = 1
  const limit = tolerance * tolerance
  const stack = [0, count - 1]
  while (stack.length) {
    const last = stack.pop()
    const first = stack.pop()
    const dx = xs[last] - xs[first]
    const dy = ys[last] - ys[first]
    const length = dx * dx + dy * dy
    let worst = 0
    let index = -1
    for (let i = first + 1; i < last; i += 1) {
      const px = xs[i] - xs[first]
      const py = ys[i] - ys[first]
      let distance
      if (length === 0) distance = px * px + py * py
      else {
        const along = Math.max(0, Math.min(1, (px * dx + py * dy) / length))
        const ex = px - along * dx
        const ey = py - along * dy
        distance = ex * ex + ey * ey
      }
      if (distance > worst) {
        worst = distance
        index = i
      }
    }
    if (index !== -1 && worst > limit) {
      keep[index] = 1
      stack.push(first, index, index, last)
    }
  }
  const kept = []
  for (let i = 0; i < count; i += 1) if (keep[i]) kept.push(i)
  return kept
}

export const simplifyLine = (line, tolerance) => simplifyIndices(line, tolerance).map((i) => line[i])

// En dessous de ce nombre de points au total, la simplification ne ferait gagner que quelques millisecondes.
export const LOD_MIN_POINTS = 2500
// Écart visuel toléré : une fraction de pixel d'écran, donc invisible.
const PIXEL_FRACTION = 0.6

export const metersPerPixel = (zoom, latitude) => (156543.03392 * Math.cos((latitude * Math.PI) / 180)) / 2 ** zoom

// Niveaux de détail d'une trace découpée en parties : forZoom(zoom, latitude) renvoie les parties à tracer.
// Tolérances en puissances de deux, calculées à la première demande puis conservées.
export function createLod(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const cache = new Map()
  return {
    total,
    forZoom(zoom, latitude) {
      if (total < LOD_MIN_POINTS) return { level: null, parts }
      const tolerance = metersPerPixel(zoom, latitude) * PIXEL_FRACTION
      if (tolerance < 0.4) return { level: null, parts } // zoom maximal : trace complète
      const level = Math.floor(Math.log2(tolerance))
      if (!cache.has(level)) cache.set(level, parts.map((part) => simplifyLine(part, 2 ** level)))
      return { level, parts: cache.get(level) }
    },
  }
}
