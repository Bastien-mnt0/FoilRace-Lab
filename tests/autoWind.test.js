import test from 'node:test'
import assert from 'node:assert/strict'
import {
  autoWindPatch, clearAutoWindMemory, compassName, dominantDirection, fetchAutoWind, hasManualWind, needsAutoWind, windOverview,
} from '../src/lib/autoWind.js'

const T0 = Date.UTC(2024, 5, 1, 12)
const MIN = 60000
const samples = [0, 10, 20, 30].map((m) => ({ t: T0 + m * MIN, lat: 43.1, lon: 5.9 }))
const payload = {
  latitude: 43.1, longitude: 5.9,
  minutely_15: {
    time: [-15, 0, 15, 30, 45].map((m) => (T0 + m * MIN) / 1000),
    wind_direction_10m: [350, 350, 10, 10, 10],
    wind_speed_10m: [5, 5, 7, 7, 7],
    wind_gusts_10m: [8, 8, 10, 12, 12],
    temperature_2m: [18, 18, 18, 18, 18],
    precipitation: [0, 0, 0, 0, 0],
  },
}
const ok = (calls) => async (url) => { calls.push(url); return { ok: true, json: async () => payload } }

test('direction dominante : moyenne vectorielle autour du nord', () => {
  const d = dominantDirection([{ direction: 350, speed: 5 }, { direction: 10, speed: 5 }])
  assert.ok(d < 1 || d > 359, String(d))
  assert.equal(dominantDirection([]), null)
  assert.equal(compassName(315), 'nord-ouest')
  assert.equal(compassName(359), 'nord')
})

test('récupération automatique : UTC, un seul appel pour la même sortie, aucune donnée inventée', async () => {
  clearAutoWindMemory()
  const calls = []
  const [a, b] = await Promise.all([fetchAutoWind(samples, ok(calls)), fetchAutoWind(samples, ok(calls))])
  assert.equal(calls.length, 1)
  assert.equal(a, b)
  assert.match(calls[0], /timezone=GMT/)
  assert.match(calls[0], /timeformat=unixtime/)
  clearAutoWindMemory()
  const failing = async () => ({ ok: false, status: 500, json: async () => ({ reason: 'panne' }) })
  await assert.rejects(fetchAutoWind(samples, failing), /panne/)
})

test('vue d’ensemble du vent : interpolation et rafales', async () => {
  clearAutoWindMemory()
  const weather = await fetchAutoWind(samples, ok([]))
  const o = windOverview(weather, samples[0].t, samples.at(-1).t)
  assert.ok(o.speed >= 5 && o.speed <= 7)
  assert.ok(o.direction < 20 || o.direction > 340)
  assert.ok(o.gusts >= 10)
})

test('vent manuel jamais remplacé ; météo seulement demandée si absente', () => {
  const base = { wind: null, windShifts: [], weather: null, windSource: 'manual' }
  assert.equal(needsAutoWind(base), true)
  assert.equal(needsAutoWind({ ...base, weather: {} }), false)
  assert.equal(autoWindPatch(base, { x: 1 }).windSource, 'weather')
  const manual = { ...base, wind: 270 }
  assert.equal(hasManualWind(manual), true)
  assert.equal('windSource' in autoWindPatch(manual, { x: 1 }), false)
})
