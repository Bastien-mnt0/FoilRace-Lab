import test from 'node:test'
import assert from 'node:assert/strict'
import { buildTrack, distanceBetween, positionAt } from '../src/lib/track.js'
import { bestAverageSpeed } from '../src/lib/stats.js'
import { bestWindow } from '../src/lib/performance.js'

// Implémentation de référence (celle d'avant l'optimisation) : mêmes résultats attendus, au bit près.
function referenceBest(samples, from, to, windowMs) {
  let best = null
  const consider = (start) => {
    const end = start + windowMs
    if (start < from || end > to) return
    const a = positionAt(samples, start)
    const b = positionAt(samples, end)
    if (a.part !== b.part || a.gap || b.gap) return
    const speed = (b.dist - a.dist) / (windowMs / 1000)
    if (best === null || speed > best.speed) best = { speed, start }
  }
  consider(from)
  consider(to - windowMs)
  for (const sample of samples) {
    consider(sample.t)
    consider(sample.t - windowMs)
  }
  return best
}

function randomTrack(seed, count) {
  let s = seed
  const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296
  const points = []
  let lat = 43
  let lon = 5
  let t = Date.UTC(2026, 5, 1)
  for (let i = 0; i < count; i += 1) {
    // trous de signal occasionnels (> 60 s) et pas irréguliers
    t += rnd() < 0.01 ? 90000 + rnd() * 30000 : 200 + rnd() * 1800
    lat += (rnd() - 0.45) * 2e-5
    lon += (rnd() - 0.45) * 2e-5
    points.push({ lat, lon, t: Math.round(t), seg: 0 })
  }
  return buildTrack(points)
}

test('distanceBetween reproduit positionAt (valeurs, trous, parties)', () => {
  const samples = randomTrack(7, 3000)
  const first = samples[0].t
  const last = samples.at(-1).t
  let s = 99
  const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296
  for (let i = 0; i < 2000; i += 1) {
    const a = first + rnd() * (last - first)
    const b = a + rnd() * 30000
    const pa = positionAt(samples, a)
    const pb = positionAt(samples, b)
    const expected = pa.part !== pb.part || pa.gap || pb.gap ? null : pb.dist - pa.dist
    assert.equal(distanceBetween(samples, a, b), expected)
  }
})

test('meilleures fenêtres : résultats identiques à l’implémentation de référence', () => {
  for (const seed of [1, 2, 3]) {
    const samples = randomTrack(seed, 2500)
    assert.ok(samples.at(-1).part > 0, 'la trace de test contient des trous')
    const from = samples[0].t
    const to = samples.at(-1).t
    for (const windowMs of [2000, 10000, 60000, 300000]) {
      const expected = referenceBest(samples, from, to, windowMs)
      assert.deepEqual(bestWindow(samples, from, to, windowMs), expected)
      assert.equal(bestAverageSpeed(samples, from, to, windowMs), expected?.speed ?? null)
    }
  }
})
