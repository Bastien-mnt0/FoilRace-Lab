import test from 'node:test'
import assert from 'node:assert/strict'
import { bearing, distance, KNOTS_PER_MS, signedAngle, velocityToward } from '../src/lib/geo.js'

const near = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`)

test('distance et cap', () => {
  const origin = { lat: 0, lon: 0 }
  near(distance(origin, { lat: 1, lon: 0 }), 111195.08, 0.1)
  near(distance({ lat: 60, lon: 0 }, { lat: 60, lon: 1 }), 55596.8, 2)
  near(bearing(origin, { lat: 1, lon: 0 }), 0, 1e-9)
  near(bearing(origin, { lat: 0, lon: 1 }), 90, 1e-9)
  near(bearing(origin, { lat: 0, lon: -1 }), 270, 1e-9)
  near(distance({ lat: 0, lon: 179.9995 }, { lat: 0, lon: -179.9995 }), 111.2, 0.1)
})

test('angles, nœuds et VMG', () => {
  assert.equal(signedAngle(350, 10), 20)
  assert.equal(signedAngle(10, 350), -20)
  near(10 * KNOTS_PER_MS, 19.4384, 1e-4)
  near(velocityToward(10, 45, 0), 7.0711, 1e-4)
  near(velocityToward(10, 180, 0), -10, 1e-9)
  near(velocityToward(10, 90, 0), 0, 1e-9)
})
