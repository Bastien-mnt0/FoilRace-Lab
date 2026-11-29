import test from 'node:test'
import assert from 'node:assert/strict'
import { synthetic, markAt } from './helpers.js'
import { createFakeCloud, createMemoryLocal } from './cloudFakes.js'
import { createSyncEngine, markDeleted, markDirty, SyncError } from '../src/lib/cloud/sync.js'
import { analysisKey, decodeRace, decodeTrack, encodeRace, encodeTrack, unflattenPreview, flattenPreview } from '../src/lib/cloud/codec.js'
import { deserialize, serialize } from '../src/lib/cloud/serialize.js'
import { findCandidates, runMigration } from '../src/lib/cloud/migration.js'
import { computeRecords } from '../src/lib/cloud/summary.js'
import { toGpx } from '../src/lib/exporters.js'
import { buildTrack } from '../src/lib/track.js'
import { preview, upgradeRace } from '../src/lib/race.js'

const UID = 'user-1'
const makeRace = (id, name = 'Session', extra = {}) => {
  const points = synthetic([[0, 8, 60], [90, 8, 60]])
  const samples = buildTrack(points)
  return upgradeRace({
    id, name, fileName: `${name}.gpx`, date: points[0].t, points, ignored: 0,
    overview: { distance: 1000, duration: 120, maxSpeed: 8 }, preview: preview(samples),
    wind: null, marks: [markAt('m1', 100, 0)], course: [], radius: 30, startTime: null,
    modifiedAt: 1000, ...extra,
  })
}

function device(cloud, name = 'A') {
  const local = createMemoryLocal()
  const events = []
  const engine = createSyncEngine({
    local, remote: cloud.remote(), uid: UID, deviceId: name, makeGpx: toGpx,
    onEvent: (event) => events.push(event), setTimer: () => 0, clearTimer: () => {},
  })
  const save = async (race, { silent = false } = {}) => {
    await local.saveRaceSilent({ ...race, modifiedAt: race.modifiedAt })
    if (!silent) await markDirty(local, UID, race.id)
  }
  return { local, engine, events, save, name }
}

test('serialize : NaN, Infinity, Map, Set et Date survivent', () => {
  const value = { a: NaN, b: [Infinity, -Infinity], m: new Map([[1, { x: 2 }]]), s: new Set([1, 2]), d: new Date(5), n: null }
  const back = deserialize(serialize(value))
  assert.ok(Number.isNaN(back.a))
  assert.deepEqual(back.b, [Infinity, -Infinity])
  assert.deepEqual([...back.m], [[1, { x: 2 }]])
  assert.deepEqual([...back.s], [1, 2])
  assert.equal(back.d.getTime(), 5)
  assert.throws(() => serialize({ f() {} }), /sérialisable/)
})

test('codec : la régate survit à l’aller-retour cloud', async () => {
  const race = makeRace('r1', 'Régate é')
  const { doc, bodyJson, trackJson } = await encodeRace(race, { gpxText: '<gpx/>', gpxOrigin: 'original', deviceId: 'A' })
  const back = decodeRace({ ...doc, rev: 1 }, bodyJson, trackJson)
  assert.deepEqual(back, race)
  assert.deepEqual(decodeTrack(encodeTrack(race.points)), race.points)
  assert.deepEqual(unflattenPreview(flattenPreview(race.preview)), race.preview)
  assert.ok(!doc.previewFlat.some(Array.isArray), 'pas de tableau imbriqué (interdit par Firestore)')
})

test('analysisKey : stable, insensible aux notes, sensible aux bouées', () => {
  const race = makeRace('r1')
  assert.equal(analysisKey(race), analysisKey({ ...race, notes: 'autre', name: 'autre' }))
  assert.notEqual(analysisKey(race), analysisKey({ ...race, marks: [markAt('m1', 200, 0)] }))
})

test('nouvelle régate : envoyée, puis récupérée sur un second appareil', async () => {
  const cloud = createFakeCloud()
  const a = device(cloud, 'A')
  const b = device(cloud, 'B')
  const race = makeRace('r1', 'Ma session')
  await a.local.putSource('r1', '<gpx>original</gpx>')
  await a.save(race)
  await a.engine.syncNow()
  assert.equal(cloud.docs.get('r1').rev, 1)
  assert.equal(cloud.docs.get('r1').gpxOrigin, 'original')
  assert.equal(cloud.files.get('r1/gpx'), '<gpx>original</gpx>')
  assert.equal(a.engine.getState().status, 'synced')

  await b.engine.syncNow()
  assert.deepEqual(await b.local.getRace('r1'), race)
  assert.equal((await b.local.getMeta('r1')).dirty, false)
})

test('modification : la révision augmente et l’autre appareil la reçoit', async () => {
  const cloud = createFakeCloud()
  const a = device(cloud, 'A')
  const b = device(cloud, 'B')
  await a.save(makeRace('r1'))
  await a.engine.syncNow()
  await b.engine.syncNow()
  await a.save({ ...makeRace('r1'), notes: 'bon vent', modifiedAt: 2000 })
  await a.engine.syncNow()
  assert.equal(cloud.docs.get('r1').rev, 2)
  await b.engine.refreshRemote()
  await b.engine.syncNow()
  assert.equal((await b.local.getRace('r1')).notes, 'bon vent')
})

test('suppression : pierre tombale cloud, répercutée ailleurs', async () => {
  const cloud = createFakeCloud()
  const a = device(cloud, 'A')
  const b = device(cloud, 'B')
  await a.save(makeRace('r1'))
  await a.engine.syncNow()
  await b.engine.syncNow()
  await a.local.deleteRaceSilent('r1')
  await markDeleted(a.local, 'r1')
  await a.engine.syncNow()
  assert.equal(cloud.docs.get('r1').deleted, true)
  assert.equal(cloud.files.has('r1/track'), false)
  assert.equal(await a.local.getMeta('r1'), undefined)
  await b.engine.refreshRemote()
  await b.engine.syncNow()
  assert.equal(await b.local.getRace('r1'), undefined)
})

test('hors ligne : les modifications restent en attente puis partent au retour du réseau', async () => {
  const cloud = createFakeCloud()
  const a = device(cloud)
  await a.save(makeRace('r1'))
  await a.engine.syncNow()
  cloud.offline = true
  await a.save({ ...makeRace('r1'), notes: 'hors ligne', modifiedAt: 3000 })
  await a.engine.syncNow()
  assert.equal(a.engine.getState().status, 'pending')
  assert.equal(a.engine.getState().pending, 1)
  assert.equal(cloud.docs.get('r1').rev, 1)
  cloud.offline = false
  await a.engine.syncNow()
  assert.equal(a.engine.getState().status, 'synced')
  assert.equal(cloud.docs.get('r1').rev, 2)
})

test('conflit : la version la plus récente gagne, l’autre est conservée en copie', async () => {
  const cloud = createFakeCloud()
  const a = device(cloud, 'A')
  const b = device(cloud, 'B')
  await a.save(makeRace('r1', 'Session'))
  await a.engine.syncNow()
  await b.engine.syncNow()
  await a.save({ ...makeRace('r1', 'Session'), notes: 'note A', modifiedAt: 5000 })
  await b.save({ ...makeRace('r1', 'Session'), notes: 'note B', modifiedAt: 6000 })
  await a.engine.syncNow()
  await b.engine.refreshRemote()
  await b.engine.syncNow()
  assert.equal((await b.local.getRace('r1')).notes, 'note B')
  assert.ok(b.events.some((e) => e.type === 'conflict' && e.kept === 'local'))
  const copies = [...b.local.stores.races.values()].filter((r) => r.id !== 'r1')
  assert.equal(copies.length, 1)
  assert.equal(copies[0].notes, 'note A')
  await b.engine.syncNow()
  assert.equal(cloud.docs.get('r1').rev, 3)
  assert.equal(cloud.docs.size, 2, 'la copie est aussi synchronisée')
})

test('conflit sur contenu identique : pas de copie', async () => {
  const cloud = createFakeCloud()
  const a = device(cloud, 'A')
  const b = device(cloud, 'B')
  await a.save(makeRace('r1'))
  await a.engine.syncNow()
  await b.engine.syncNow()
  await a.save({ ...makeRace('r1'), modifiedAt: 7000 })
  await b.save({ ...makeRace('r1'), modifiedAt: 8000 })
  await a.engine.syncNow()
  await b.engine.refreshRemote()
  await b.engine.syncNow()
  assert.equal(b.local.stores.races.size, 1)
  assert.equal((await b.local.getMeta('r1')).dirty, false)
})

test('une erreur réseau n’abîme rien ; une empreinte invalide est rejetée', async () => {
  const cloud = createFakeCloud()
  const a = device(cloud, 'A')
  const b = device(cloud, 'B')
  await a.save(makeRace('r1'))
  await a.engine.syncNow()
  cloud.files.set('r1/track', cloud.files.get('r1/track').replace('0', '1'))
  await b.engine.syncNow()
  assert.equal(b.local.stores.races.size, 0)
  assert.equal(b.engine.getState().status, 'error')
  assert.match(b.engine.getState().failures[0].message, /corrompues/)
})

test('analyse : envoyée avec son résumé, rapatriée sur l’autre appareil', async () => {
  const cloud = createFakeCloud()
  const a = device(cloud, 'A')
  const b = device(cloud, 'B')
  const race = makeRace('r1')
  await a.save(race)
  await a.engine.syncNow()
  const key = analysisKey(race)
  await a.local.putAnalysis({ id: 'r1', key, version: 1, packed: { result: { total: { distance: NaN } }, performance: { best: [1] }, tactics: { x: 1 } } })
  await a.local.putSummary({ id: 'r1', key, summary: { best10: 9.5 } })
  await a.local.putMeta({ ...(await a.local.getMeta('r1')), analysisPending: true })
  await a.engine.syncNow()
  assert.equal(cloud.docs.get('r1').analysisKey, key)
  await b.engine.syncNow()
  await b.engine.refreshRemote()
  await b.engine.syncNow()
  const cached = await b.local.getAnalysis('r1')
  assert.ok(Number.isNaN(cached.packed.result.total.distance))
  assert.equal((await b.local.getSummary('r1')).summary.best10, 9.5)
})

test('migration : envoi vérifié, doublons évités, reprise après interruption', async () => {
  const cloud = createFakeCloud()
  const a = device(cloud, 'A')
  const b = device(cloud, 'B')
  for (const id of ['r1', 'r2', 'r3']) await a.local.saveRaceSilent(makeRace(id, `Session ${id}`))
  assert.deepEqual((await findCandidates(a.local, UID)).sort(), ['r1', 'r2', 'r3'])

  // Le réseau tombe au milieu : la migration s'arrête proprement
  let calls = 0
  const original = cloud.remote
  const flaky = cloud.remote()
  const engine = createSyncEngine({
    local: a.local, uid: UID, deviceId: 'A', makeGpx: toGpx, setTimer: () => 0, clearTimer: () => {},
    remote: { ...flaky, putTrack: async (...args) => { calls += 1; if (calls === 2) throw new SyncError('network', 'coupure'); return flaky.putTrack(...args) } },
  })
  const ctx = { local: a.local, engine, uid: UID, deviceId: 'A', makeGpx: toGpx }
  await assert.rejects(() => runMigration(ctx), (e) => e.kind === 'network')
  assert.equal(cloud.docs.size, 1)
  assert.equal(a.local.stores.races.size, 3, 'aucune donnée locale supprimée')
  assert.equal((await a.local.kvGet(`migration:${UID}`)).status, 'interrupted')

  // Reprise : seules les régates restantes sont envoyées
  const report = await runMigration({ ...ctx, engine: a.engine })
  assert.equal(cloud.docs.size, 3)
  assert.equal(report.failed.length, 0)
  assert.equal((await a.local.kvGet(`migration:${UID}`)).status, 'done')
  assert.equal(a.local.stores.races.size, 3)

  // Un second appareil possède la même régate (mêmes données) : doublon écarté, rien de perdu
  await b.local.saveRaceSilent(makeRace('autre-id', 'Session r1'))
  await b.local.saveRaceSilent(makeRace('autre-2', 'Session différente', { notes: 'réglages différents' }))
  const second = await runMigration({ local: b.local, engine: b.engine, uid: UID, deviceId: 'B', makeGpx: toGpx })
  assert.equal(second.duplicates, 1)
  assert.equal(second.uploaded, 1)
  assert.equal(b.local.stores.races.has('autre-id'), false)
  assert.equal(b.local.stores.races.has('autre-2'), true)
  void original
})

test('records personnels', () => {
  const items = [
    { id: 'a', name: 'A', date: 1, overview: { distance: 5000, duration: 3000, maxSpeed: 20 }, summary: { best10: 18, vmgUp: 9 } },
    { id: 'b', name: 'B', date: 2, overview: { distance: 9000, duration: 2000, maxSpeed: 25 }, summary: null },
  ]
  const records = computeRecords(items)
  assert.equal(records.maxSpeed.raceId, 'b')
  assert.equal(records.best10.raceId, 'a')
  assert.equal(records.longestDistance.value, 9000)
  assert.equal(records.totalDistance, 14000)
})

test('fichiers Firestore : gzip, découpage et reconstitution sans perte', async () => {
  const { joinBytes, packText, splitBytes, unpackText } = await import('../src/lib/cloud/blobs.js')
  const text = '<gpx>' + 'é€𝄞 trkpt lat="43.1" lon="5.9" '.repeat(120_000) + '</gpx>'
  const packed = await packText(text)
  assert.equal(packed.enc, 'gzip')
  assert.ok(packed.bytes.length < packed.size / 5, 'bien compressé')
  const chunks = splitBytes(packed.bytes, 5000)
  assert.ok(chunks.length > 1 && chunks.every((chunk) => chunk.length <= 5000))
  assert.equal(await unpackText(joinBytes(chunks), packed.enc), text)
  assert.equal(splitBytes(new Uint8Array(0)).length, 1, 'fichier vide : un morceau vide')
})
