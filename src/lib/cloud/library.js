import { listRaceHeads } from '../storage.js'
import { local } from './local.js'

// Une régate est visible si elle n'appartient à aucun compte (créée hors connexion)
// ou au compte connecté. Hors connexion, tout le cache de l'appareil reste consultable.
export const isVisible = (meta, uid) => !meta || !uid || meta.uid === uid

export function syncStatus(meta) {
  if (!meta) return 'local' // jamais envoyée
  if (meta.error) return 'error'
  if (meta.dirty || meta.tombstone) return 'pending'
  return 'synced'
}

// Éléments légers de la bibliothèque : ni points ni analyses complètes (résumés lus dans l'index « heads »).
export async function loadLibrary(uid) {
  const [races, metas, summaries] = await Promise.all([listRaceHeads(), local.listMeta(), local.listSummaries()])
  const metaById = new Map(metas.map((meta) => [meta.id, meta]))
  const summaryById = new Map(summaries.map((entry) => [entry.id, entry.summary]))
  return races
    .filter((race) => isVisible(metaById.get(race.id), uid))
    .map((race) => {
      const meta = metaById.get(race.id)
      return {
        id: race.id,
        name: race.name,
        date: race.date,
        fileName: race.fileName,
        overview: race.overview,
        preview: race.preview,
        marks: race.marks,
        summary: summaryById.get(race.id) ?? null,
        sync: syncStatus(meta),
        syncError: meta?.error ?? null,
        syncedAt: meta?.syncedAt ?? null,
      }
    })
}
