import { encodeRace } from './codec.js'

/*
  Migration volontaire des régates du mode « sans compte » vers le compte cloud.

  - Jamais automatique : l'utilisateur la lance (ou la reporte). Les deux espaces restent séparés.
  - C'est une COPIE : les régates restent intactes dans l'espace sans compte. Rien n'est supprimé.
  - Chaque régate est copiée dans l'espace du compte, envoyée, puis relue depuis le cloud pour comparer les
    empreintes SHA-256 du GPX et de la trace.
  - Un doublon strictement identique (même trace, mêmes réglages) déjà présent dans le cloud n'est pas renvoyé.
  - L'état est conservé à chaque étape : une migration interrompue (fermeture, coupure réseau) reprend où elle
    s'était arrêtée, sans renvoyer ce qui a déjà été vérifié.
*/

export const migrationKey = (uid) => `migration:${uid}`
const importedKey = (uid) => `imported:${uid}`

// `source` : stockage de l'espace sans compte (lecture seule pour les régates ; l'état de la migration y est noté,
// car il concerne ses régates et survit à la déconnexion). `local` : stockage de l'espace du compte.
// `remoteIds` : identifiants déjà dans le cloud du compte (régate déjà transférée depuis cet appareil ou un autre).
// Candidates : régates sans compte pas encore dans le compte, ou dont l'envoi a été interrompu.
export async function findCandidates(source, local, uid, remoteIds = new Set()) {
  const [ids, present, imported, metas] = await Promise.all([
    source.listRaceIds(),
    local.listRaceIds(),
    source.kvGet(importedKey(uid)),
    local.listMeta(),
  ])
  const done = new Set(imported ?? [])
  const here = new Set(present)
  const migrating = new Set(metas.filter((meta) => meta.migrating).map((meta) => meta.id))
  return ids.filter((id) => !done.has(id) && !remoteIds.has(id) && (!here.has(id) || migrating.has(id)))
}

async function markImported(source, uid, id) {
  const done = new Set((await source.kvGet(importedKey(uid))) ?? [])
  done.add(id)
  await source.kvSet(importedKey(uid), [...done])
}

export async function getMigration(source, uid) {
  return (await source.kvGet(migrationKey(uid))) ?? { status: 'new' }
}

export const declineMigration = (source, uid) => source.kvSet(migrationKey(uid), { status: 'declined', at: Date.now() })

export async function runMigration({ source, local, engine, uid, deviceId, makeGpx, onProgress = () => {}, shouldStop = () => false }) {
  const candidates = await findCandidates(source, local, uid, await engine.remoteIds())
  const report = { total: candidates.length, uploaded: 0, duplicates: 0, failed: [] }
  await source.kvSet(migrationKey(uid), { status: 'running', startedAt: Date.now(), total: candidates.length })
  await engine.refreshRemote()

  for (let index = 0; index < candidates.length; index += 1) {
    if (shouldStop()) break
    const id = candidates[index]
    const race = await source.getRace(id)
    onProgress({ done: index, total: candidates.length, name: race?.name ?? '' })
    if (!race) continue
    try {
      const original = await source.getSource(id)
      const { doc } = await encodeRace(race, {
        gpxText: original?.text ?? makeGpx(race),
        gpxOrigin: original ? 'original' : 'generated',
        deviceId,
      })
      // Doublon : même trace et mêmes réglages déjà dans le cloud (autre appareil, import répété).
      const twin = await engine.findRemote((remote) => remote.trackHash === doc.trackHash && remote.bodyHash === doc.bodyHash)
      if (twin) {
        await markImported(source, uid, id)
        report.duplicates += 1
        continue
      }
      // Copie dans l'espace du compte (sans écraser une version déjà présente), puis envoi vérifié.
      if (!(await local.getRace(id))) {
        await local.saveRaceSilent(race)
        if (original) await local.putSource(id, original.text)
      }
      await engine.claim(id)
      await engine.pushNow(id, { verify: true })
      await markImported(source, uid, id)
      report.uploaded += 1
    } catch (error) {
      if (error.kind === 'network' || error.kind === 'auth') {
        // Pause : la migration reprendra à cette régate.
        await source.kvSet(migrationKey(uid), { status: 'interrupted', at: Date.now(), reason: error.message })
        throw error
      }
      report.failed.push({ id, name: race.name, message: error.message })
    }
  }
  onProgress({ done: candidates.length, total: candidates.length, name: '' })
  const complete = !shouldStop() && report.failed.length === 0
  await source.kvSet(migrationKey(uid), { status: complete ? 'done' : 'partial', at: Date.now(), report })
  engine.trigger(0)
  return report
}
