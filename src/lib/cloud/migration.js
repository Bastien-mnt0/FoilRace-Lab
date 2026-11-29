import { encodeRace } from './codec.js'

/*
  Migration des régates locales (créées avant la connexion) vers le compte cloud.

  - Rien n'est supprimé localement : le cache local reste la copie de travail. Seule exception, un doublon
    strictement identique (même trace, mêmes réglages) déjà présent dans le cloud, dont l'existence est vérifiée.
  - Chaque régate est envoyée puis relue depuis le cloud pour comparer les empreintes SHA-256 du GPX et de la trace.
  - L'état est conservé à chaque étape : une migration interrompue (fermeture, coupure réseau) reprend où elle
    s'était arrêtée, sans renvoyer ce qui a déjà été vérifié.
*/

export const migrationKey = (uid) => `migration:${uid}`

// Régates locales sans compte propriétaire, ou dont l'envoi de migration a été interrompu.
export async function findCandidates(local, uid) {
  const [ids, metas] = await Promise.all([local.listRaceIds(), local.listMeta()])
  const byId = new Map(metas.map((meta) => [meta.id, meta]))
  return ids.filter((id) => {
    const meta = byId.get(id)
    return !meta || (meta.uid === uid && meta.migrating)
  })
}

export async function getMigration(local, uid) {
  return (await local.kvGet(migrationKey(uid))) ?? { status: 'new' }
}

export const declineMigration = (local, uid) => local.kvSet(migrationKey(uid), { status: 'declined', at: Date.now() })

export async function runMigration({ local, engine, uid, deviceId, makeGpx, onProgress = () => {}, shouldStop = () => false }) {
  const candidates = await findCandidates(local, uid)
  const report = { total: candidates.length, uploaded: 0, duplicates: 0, failed: [] }
  await local.kvSet(migrationKey(uid), { status: 'running', startedAt: Date.now(), total: candidates.length })
  await engine.refreshRemote()

  for (let index = 0; index < candidates.length; index += 1) {
    if (shouldStop()) break
    const id = candidates[index]
    const race = await local.getRace(id)
    onProgress({ done: index, total: candidates.length, name: race?.name ?? '' })
    if (!race) continue
    try {
      const source = await local.getSource(id)
      const { doc } = await encodeRace(race, {
        gpxText: source?.text ?? makeGpx(race),
        gpxOrigin: source ? 'original' : 'generated',
        deviceId,
      })
      // Doublon : même trace et mêmes réglages déjà dans le cloud (autre appareil, import répété).
      const twin = await engine.findRemote((remote) => remote.trackHash === doc.trackHash && remote.bodyHash === doc.bodyHash)
      if (twin && twin.id !== id) {
        await local.deleteRaceSilent(id)
        report.duplicates += 1
        continue
      }
      await engine.claim(id)
      await engine.pushNow(id, { verify: true })
      report.uploaded += 1
    } catch (error) {
      if (error.kind === 'network' || error.kind === 'auth') {
        // Pause : la migration reprendra à cette régate.
        await local.kvSet(migrationKey(uid), { status: 'interrupted', at: Date.now(), reason: error.message })
        throw error
      }
      report.failed.push({ id, name: race.name, message: error.message })
    }
  }
  onProgress({ done: candidates.length, total: candidates.length, name: '' })
  const complete = !shouldStop() && report.failed.length === 0
  await local.kvSet(migrationKey(uid), { status: complete ? 'done' : 'partial', at: Date.now(), report })
  engine.trigger(0)
  return report
}
