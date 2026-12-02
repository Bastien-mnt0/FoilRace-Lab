import test from 'node:test'
import assert from 'node:assert/strict'
import { LOD_MIN_POINTS, createLod, metersPerPixel, simplifyIndices, simplifyLine } from '../src/lib/simplify.js'

const METERS = 111194.9

function walk(count, seed = 5) {
  let s = seed
  const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296
  const line = []
  let lat = 43
  let lon = 5
  let course = 0
  for (let i = 0; i < count; i += 1) {
    course += (rnd() - 0.5) * 0.3
    lat += (Math.cos(course) * 2) / METERS
    lon += (Math.sin(course) * 2) / (METERS * Math.cos((lat * Math.PI) / 180))
    line.push([lat, lon])
  }
  return line
}

// Distance (m) d'un point au segment [a, b], en plan local
function distanceToSegment(p, a, b) {
  const k = Math.cos((a[0] * Math.PI) / 180)
  const [px, py, ax, ay, bx, by] = [p[1] * k, p[0], a[1] * k, a[0], b[1] * k, b[0]].map((v) => v * METERS)
  const dx = bx - ax
  const dy = by - ay
  const length = dx * dx + dy * dy
  const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}

test('la simplification garde les extrémités et reste dans la tolérance', () => {
  const line = walk(1500)
  for (const tolerance of [0.5, 2, 10]) {
    const kept = simplifyIndices(line, tolerance)
    assert.equal(kept[0], 0)
    assert.equal(kept.at(-1), line.length - 1)
    assert.ok(kept.every((value, i) => i === 0 || value > kept[i - 1]))
    for (let k = 0; k < kept.length - 1; k += 1) {
      for (let i = kept[k] + 1; i < kept[k + 1]; i += 1) {
        const gap = distanceToSegment(line[i], line[kept[k]], line[kept[k + 1]])
        assert.ok(gap <= tolerance + 1e-6, `écart ${gap} > ${tolerance}`)
      }
    }
  }
})

test('plus la tolérance est grande, moins il reste de points ; les données d’origine ne changent pas', () => {
  const line = walk(2000)
  const snapshot = JSON.stringify(line)
  const counts = [0.5, 2, 8, 32].map((tolerance) => simplifyLine(line, tolerance).length)
  assert.ok(counts.every((value, i) => i === 0 || value <= counts[i - 1]))
  assert.ok(counts[3] < line.length / 4)
  assert.equal(JSON.stringify(line), snapshot)
})

test('niveaux de détail : trace complète en petit volume et au zoom maximal, simplifiée sinon', () => {
  const small = createLod([walk(LOD_MIN_POINTS - 10)])
  assert.equal(small.forZoom(12, 43).level, null)
  const big = [walk(LOD_MIN_POINTS * 4)]
  const lod = createLod(big)
  assert.equal(lod.forZoom(19, 43).parts, big)
  const far = lod.forZoom(13, 43)
  assert.ok(far.parts[0].length < big[0].length / 2)
  assert.equal(lod.forZoom(13, 43).parts, far.parts, 'niveau conservé en cache')
  assert.ok(metersPerPixel(13, 43) > metersPerPixel(15, 43))
})
