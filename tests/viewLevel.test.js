import test from 'node:test'
import assert from 'node:assert/strict'

const store = new Map()
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) }

test('niveau d’affichage : défaut basique, bascule et mémorisation', async () => {
  const m = await import('../src/lib/viewLevel.js')
  assert.equal(m.getViewLevel(), 'basic')
  let calls = 0
  const off = m.subscribeViewLevel(() => { calls += 1 })
  m.setViewLevel('advanced')
  assert.equal(m.getViewLevel(), 'advanced')
  assert.equal(store.get('foilrace:view-level'), 'advanced')
  m.setViewLevel('nimporte-quoi')
  assert.equal(m.getViewLevel(), 'advanced')
  assert.equal(calls, 1)
  assert.equal(m.otherLevel('advanced'), 'basic')
  off()
})
