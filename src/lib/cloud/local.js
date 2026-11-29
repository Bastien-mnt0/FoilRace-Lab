import { dbAll, dbDelete, dbGet, dbKeys, dbPut } from '../db.js'
import { deleteRace, getRace, saveRace } from '../storage.js'

// Adaptateur « stockage local » du moteur de synchronisation (IndexedDB).
export const local = {
  listRaceIds: () => dbKeys('races'),
  getRace,
  saveRaceSilent: (race) => saveRace(race, { silent: true }),
  deleteRaceSilent: (id) => deleteRace(id, { silent: true }),
  listMeta: () => dbAll('syncmeta'),
  getMeta: (id) => dbGet('syncmeta', id),
  putMeta: (meta) => dbPut('syncmeta', meta),
  delMeta: (id) => dbDelete('syncmeta', id),
  getSource: (id) => dbGet('sources', id),
  putSource: (id, text) => dbPut('sources', { id, text }),
  getAnalysis: (id) => dbGet('analyses', id),
  putAnalysis: (entry) => dbPut('analyses', entry),
  getSummary: (id) => dbGet('summaries', id),
  putSummary: (entry) => dbPut('summaries', entry),
  listSummaries: () => dbAll('summaries'),
  kvGet: async (key) => (await dbGet('kv', key))?.value,
  kvSet: (key, value) => dbPut('kv', { key, value }),
  kvDelete: (key) => dbDelete('kv', key),
}
