import test from 'node:test'
import assert from 'node:assert/strict'
import { applyManifest, DEMO_ID } from '../src/lib/demo.js'

const race = { id: 'x', name: 'trace.gpx', points: [], marks: [], course: [], wind: null }

test('applyManifest relie parcours, bouées, vent et lignes', () => {
  const result = applyManifest(race, {
    title: 'Régate',
    wind: -135,
    windShifts: [
      { t: '2026-07-04T10:30:00Z', direction: 230 },
      { t: '2026-07-04T10:15:00Z', direction: 220 },
    ],
    marks: [
      { name: 'B1', lat: 47.5, lon: -3.1 },
      { lat: 47.51, lon: -3.09 },
    ],
    course: [0, { mark: 1, side: 'port' }],
    startLine: { a: { lat: 47.4, lon: -3.1 }, b: { lat: 47.4, lon: -3.09 } },
    startTime: '2026-07-04T10:20:00Z',
  })
  assert.equal(result.id, DEMO_ID)
  assert.equal(result.name, 'Régate')
  assert.equal(result.wind, 225)
  assert.deepEqual(result.windShifts.map((shift) => shift.direction), [220, 230])
  assert.equal(result.marks[1].name, 'Bouée 2')
  assert.deepEqual(result.course, [
    { markId: result.marks[0].id, side: null },
    { markId: result.marks[1].id, side: 'port' },
  ])
  assert.equal(result.startLine.b.lon, -3.09)
  assert.equal(result.finishLine, null)
  assert.equal(result.startTime, Date.parse('2026-07-04T10:20:00Z'))
})

test('applyManifest sans donnée optionnelle ne crée rien', () => {
  const result = applyManifest(race, {})
  assert.deepEqual(result.marks, [])
  assert.equal(result.wind, null)
  assert.equal(result.startLine, null)
})

test('applyManifest rejette les coordonnées ou le parcours invalides', () => {
  assert.throws(() => applyManifest(race, { marks: [{ lat: 200, lon: 0 }] }), /invalides/)
  assert.throws(() => applyManifest(race, { marks: [{ lat: 0, lon: 0 }], course: [3] }), /inconnue/)
  assert.throws(() => applyManifest(race, { windShifts: [{ t: 'nope', direction: 10 }] }), /invalides/)
})
