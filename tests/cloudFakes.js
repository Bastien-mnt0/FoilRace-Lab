import { SyncError } from '../src/lib/cloud/sync.js'
import { sha256 } from '../src/lib/cloud/codec.js'

// Cloud et stockage local en mémoire, pour tester le moteur de synchronisation sans Firebase.

export function createMemoryLocal() {
  const stores = { races: new Map(), sources: new Map(), meta: new Map(), analyses: new Map(), summaries: new Map(), kv: new Map() }
  return {
    stores,
    listRaceIds: async () => [...stores.races.keys()],
    getRace: async (id) => stores.races.get(id) && structuredClone(stores.races.get(id)),
    saveRaceSilent: async (race) => void stores.races.set(race.id, structuredClone(race)),
    deleteRaceSilent: async (id) => {
      stores.races.delete(id)
      stores.sources.delete(id)
    },
    listMeta: async () => [...stores.meta.values()].map((m) => structuredClone(m)),
    getMeta: async (id) => stores.meta.get(id) && structuredClone(stores.meta.get(id)),
    putMeta: async (meta) => void stores.meta.set(meta.id, structuredClone(meta)),
    delMeta: async (id) => void stores.meta.delete(id),
    getSource: async (id) => stores.sources.get(id),
    putSource: async (id, text) => void stores.sources.set(id, { id, text }),
    getAnalysis: async (id) => stores.analyses.get(id),
    putAnalysis: async (entry) => void stores.analyses.set(entry.id, entry),
    getSummary: async (id) => stores.summaries.get(id),
    putSummary: async (entry) => void stores.summaries.set(entry.id, entry),
    kvGet: async (key) => stores.kv.get(key),
    kvSet: async (key, value) => void stores.kv.set(key, value),
    kvDelete: async (key) => void stores.kv.delete(key),
  }
}

// Cloud partagé entre plusieurs « appareils » : une instance par compte.
export function createFakeCloud() {
  const docs = new Map()
  const bodies = new Map()
  const files = new Map()
  const analyses = new Map()
  const cloud = { docs, bodies, files, analyses, offline: false, failNext: null }
  const guard = () => {
    if (cloud.offline) throw new SyncError('network', 'hors ligne')
    if (cloud.failNext) {
      const error = cloud.failNext
      cloud.failNext = null
      throw error
    }
  }
  cloud.remote = () => ({
    listMetas: async () => {
      guard()
      return [...docs.values()].map((doc) => structuredClone(doc))
    },
    listMetasFromServer: async () => {
      guard()
      return [...docs.values()].map((doc) => structuredClone(doc))
    },
    subscribe: () => () => {},
    readRace: async (id) => {
      guard()
      return { doc: structuredClone(docs.get(id)), bodyJson: bodies.get(id), trackJson: files.get(`${id}/track`) }
    },
    putTrack: async (id, json) => {
      guard()
      files.set(`${id}/track`, json)
    },
    putGpx: async (id, text) => {
      guard()
      files.set(`${id}/gpx`, text)
    },
    writeRace: async (id, doc, bodyJson, { expectedRev }) => {
      guard()
      const actual = docs.get(id)?.rev ?? 0
      if (actual !== expectedRev) throw new SyncError('conflict', 'révision périmée')
      const kept = docs.get(id) ?? {}
      docs.set(id, { ...kept, ...doc, rev: actual + 1 })
      bodies.set(id, bodyJson)
      return { rev: actual + 1 }
    },
    deleteRace: async (id) => {
      guard()
      const doc = docs.get(id)
      docs.set(id, { id, deleted: true, rev: doc.rev + 1, modifiedAt: Date.now() })
      bodies.delete(id)
      files.delete(`${id}/track`)
      files.delete(`${id}/gpx`)
    },
    readGpx: async (id) => files.get(`${id}/gpx`),
    verify: async (id, doc) => {
      guard()
      if ((await sha256(files.get(`${id}/gpx`))) !== doc.gpxSha256) throw new SyncError('integrity', 'GPX altéré')
      if ((await sha256(files.get(`${id}/track`))) !== doc.trackHash) throw new SyncError('integrity', 'trace altérée')
    },
    putAnalysis: async (id, json, { key, version, summary }) => {
      guard()
      analyses.set(id, json)
      docs.set(id, { ...docs.get(id), analysisKey: key, analysisVersion: version, summary })
    },
    readAnalysis: async (id) => analyses.get(id),
  })
  return cloud
}
