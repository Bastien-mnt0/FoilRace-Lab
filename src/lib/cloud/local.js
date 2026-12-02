import { dbAll, dbClear, dbDelete, dbGet, dbKeys, dbPut, getScope, inScope } from '../db.js'
import { deleteRace, raceHead, saveRace } from '../storage.js'

// Adaptateur « stockage local » du moteur de synchronisation (IndexedDB).
// createLocal(espace) : adaptateur lié à un espace précis (le moteur d'un compte ne peut jamais écrire ailleurs,
// même si l'espace actif change pendant une opération en cours). `local` suit l'espace actif.
export function createLocal(name = null) {
  const db = name
    ? inScope(name)
    : { get: dbGet, all: dbAll, put: dbPut, delete: dbDelete, keys: dbKeys, clear: dbClear }
  // Les écritures de l'espace actif préviennent l'interface (BroadcastChannel, abonnés) ; les autres sont silencieuses.
  const active = () => !name || name === getScope()
  return {
    listRaceIds: () => db.keys('races'),
    getRace: (id) => db.get('races', id),
    saveRaceSilent: (race) => (active()
      ? saveRace(race, { silent: true })
      : db.transact(['races', 'heads'], 'readwrite', (stores) => {
          stores.races.put(race)
          stores.heads.put(raceHead(race))
        })),
    deleteRaceSilent: async (id) => {
      if (active()) return deleteRace(id, { silent: true })
      await Promise.all(['races', 'heads', 'sources', 'analyses', 'summaries'].map((store) => db.delete(store, id)))
    },
    listMeta: () => db.all('syncmeta'),
    getMeta: (id) => db.get('syncmeta', id),
    putMeta: (meta) => db.put('syncmeta', meta),
    delMeta: (id) => db.delete('syncmeta', id),
    getSource: (id) => db.get('sources', id),
    putSource: (id, text) => db.put('sources', { id, text }),
    getAnalysis: (id) => db.get('analyses', id),
    putAnalysis: (entry) => db.put('analyses', entry),
    getSummary: (id) => db.get('summaries', id),
    putSummary: (entry) => db.put('summaries', entry),
    listSummaries: () => db.all('summaries'),
    kvGet: async (key) => (await db.get('kv', key))?.value,
    kvSet: (key, value) => db.put('kv', { key, value }),
    kvDelete: (key) => db.delete('kv', key),
  }
}

export const local = createLocal()
