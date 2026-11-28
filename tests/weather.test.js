import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildRequest, effectiveConditions, fetchWeather, parseWeather, preferredSources,
  setCorrection, trackCentre, weatherAt, weatherRows, weatherSummary, windOrigin,
} from '../src/lib/weather.js'
import { windAt } from '../src/lib/conditions.js'

const near = (actual, expected, tolerance = 0.001) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`)
const T0 = Date.UTC(2024, 5, 1, 12)
const MINUTE = 60000
const payload = (block, step) => ({
  latitude: 43.01,
  longitude: 5.02,
  [block]: {
    time: [-1, 0, 1, 2, 3].map((i) => (T0 + i * step * MINUTE) / 1000),
    wind_direction_10m: [330, 340, 20, 40, 40],
    wind_speed_10m: [4, 5, 7, 7, 7],
    wind_gusts_10m: [6, 8, 12, 10, 9],
    temperature_2m: [18, 19, 21, 21, 21],
    precipitation: [0, 0, 1.5, 0.3, 0],
  },
})
const stored = () => ({
  source: 'detailed', fetchedAt: 0, edits: [],
  ...parseWeather(payload('minutely_15', 15), 'detailed', T0 + 5 * MINUTE, T0 + 25 * MINUTE),
})

test('requête : position arrondie, dates UTC, unités et pas', () => {
  const centre = trackCentre([{ t: 1, lat: 43.123456, lon: 5.987654 }], 0, 2)
  assert.deepEqual(centre, { lat: 43.12, lon: 5.99 })
  const url = new URL(buildRequest('detailed', centre, T0, T0 + 60 * MINUTE))
  assert.equal(url.hostname, 'historical-forecast-api.open-meteo.com')
  assert.equal(url.searchParams.get('latitude'), '43.12')
  assert.equal(url.searchParams.get('start_date'), '2024-06-01')
  assert.match(url.searchParams.get('minutely_15'), /wind_gusts_10m/)
  assert.equal(url.searchParams.get('wind_speed_unit'), 'ms')
  const midnight = Date.UTC(2024, 5, 2, 0, 10)
  const archive = new URL(buildRequest('archive', centre, midnight, midnight + MINUTE))
  assert.equal(archive.searchParams.get('start_date'), '2024-06-01')
  assert.ok(archive.searchParams.get('hourly'))
  assert.deepEqual(preferredSources(T0), ['detailed', 'archive'])
  assert.deepEqual(preferredSources(Date.UTC(2020, 0, 1)), ['archive'])
})

test('interpolation : direction par le nord, valeurs d’intervalle non interpolées', () => {
  const weather = stored()
  const middle = weatherAt(weather, T0 + 7.5 * MINUTE)
  near(middle.direction, 0)
  near(middle.speed, 6)
  near(middle.temperature, 20)
  assert.equal(middle.gusts, 12)
  assert.equal(middle.precipitation, 1.5)
})

test('résumé : évolution, rafales et cumul au prorata', () => {
  const summary = weatherSummary(stored(), T0 + 7.5 * MINUTE, T0 + 22.5 * MINUTE)
  assert.equal(summary.timeline.length, 3)
  assert.equal(summary.maxGusts, 12)
  near(summary.precipitation, 0.75 + 0.15)
  near(summary.veer, 30)
})

test('données manquantes : refus plutôt qu’invention', () => {
  const missing = payload('minutely_15', 15)
  missing.minutely_15.wind_speed_10m = [null, null, null, null, null]
  assert.throws(() => parseWeather(missing, 'detailed', T0, T0 + MINUTE), /Aucune donnée/)
  assert.throws(() => parseWeather({}, 'archive', T0, T0 + MINUTE), /inattendue/)
  assert.throws(() => parseWeather(payload('hourly', 60), 'archive', T0, T0 + 600 * MINUTE), /Aucune donnée/)
})

test('repli sur la seconde source et erreurs lisibles', async () => {
  const calls = []
  const request = async (url) => {
    calls.push(url)
    return calls.length === 1
      ? { ok: false, status: 400, json: async () => ({ error: true, reason: 'hors période' }) }
      : { ok: true, json: async () => payload('hourly', 60) }
  }
  const result = await fetchWeather(['detailed', 'archive'], { lat: 43, lon: 5 }, T0, T0 + 30 * MINUTE, request)
  assert.equal(result.source, 'archive')
  assert.equal(calls.length, 2)
  await assert.rejects(
    fetchWeather(['archive'], { lat: 43, lon: 5 }, T0, T0 + MINUTE, async () => { throw new TypeError('x') }),
    /injoignable/,
  )
})

test('corrections manuelles, observation ajoutée et retour à l’original', () => {
  const weather = stored()
  let edits = setCorrection([], T0, 'direction', 300)
  edits = setCorrection(edits, T0 + 5 * MINUTE, 'speed', 9)
  const corrected = { ...weather, edits }
  near(weatherAt(corrected, T0).direction, 300)
  near(weatherAt(corrected, T0 + 5 * MINUTE).speed, 9)
  assert.equal(weatherAt(corrected, T0 + 5 * MINUTE).gusts, 12)
  assert.equal(weatherRows(corrected).filter((row) => row.observation).length, 1)
  assert.equal(weather.readings.find((reading) => reading.t === T0).direction, 340)
  edits = setCorrection(edits, T0, 'direction', null)
  edits = setCorrection(edits, T0 + 5 * MINUTE, 'speed', null)
  assert.deepEqual(edits, [])
})

test('le vent des calculs reste manuel tant que la météo n’est pas choisie', () => {
  const race = { wind: 90, windShifts: [], current: [], windSource: 'manual', weather: stored() }
  assert.equal(windAt(effectiveConditions(race), T0), 90)
  const switched = { ...race, windSource: 'weather' }
  near(windAt(effectiveConditions(switched), T0 + 7.5 * MINUTE), 0)
  assert.match(windOrigin(switched), /météo/)
  assert.match(windOrigin(race), /manuelle/)
})
