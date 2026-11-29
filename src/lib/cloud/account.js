import { deserialize } from './serialize.js'
import { decodeRace } from './codec.js'
import { computeRecords } from './summary.js'
import { toGpx } from '../exporters.js'
import { getSettings } from './settings.js'

export const EXPORT_FORMAT = 'foilrace-lab-account-export'

// Export complet des données personnelles : profil, préférences, records, régates (paramètres, trace, GPX original,
// analyse sauvegardée). Lit le cloud (source de référence) ; hors connexion, se rabat sur le cache de l'appareil.
export async function buildAccountExport({ local, remote, user }) {
  const races = []
  let source = 'appareil'
  let records = null
  let settings = getSettings()

  if (remote) {
    try {
      const metas = (await remote.listMetas()).filter((meta) => !meta.deleted)
      for (const meta of metas) {
        const { doc, bodyJson, trackJson } = await remote.readRace(meta.id)
        const race = decodeRace(doc, bodyJson, trackJson)
        const gpx = await remote.readGpx(meta.id).catch(() => toGpx(race))
        const analysis = meta.analysisKey ? await remote.readAnalysis(meta.id).then(deserialize).catch(() => null) : null
        races.push({ race, gpxOrigin: doc.gpxOrigin, gpx, analysis: analysis ? { key: meta.analysisKey, version: meta.analysisVersion, ...analysis } : null, summary: meta.summary ?? null })
      }
      records = await remote.getPrivate('records')
      settings = (await remote.getPrivate('settings')) ?? settings
      source = 'cloud'
    } catch {
      races.length = 0
    }
  }
  if (source === 'appareil') {
    for (const id of await local.listRaceIds()) {
      const race = await local.getRace(id)
      const meta = await local.getMeta(id)
      if (meta && user && meta.uid !== user.uid) continue
      const stored = await local.getSource(id)
      races.push({ race, gpxOrigin: stored ? 'original' : 'generated', gpx: stored?.text ?? toGpx(race), analysis: null, summary: (await local.getSummary(id))?.summary ?? null })
    }
    records = computeRecords(races.map(({ race, summary }) => ({ id: race.id, name: race.name, date: race.date, overview: race.overview, summary })))
  }

  return JSON.stringify(
    {
      format: EXPORT_FORMAT,
      version: 1,
      exportedAt: new Date().toISOString(),
      source,
      profile: user ? { uid: user.uid, name: user.name, email: user.email } : null,
      settings,
      records,
      races,
    },
    (key, value) => (typeof value === 'number' && !Number.isFinite(value) ? null : value),
    2,
  )
}
