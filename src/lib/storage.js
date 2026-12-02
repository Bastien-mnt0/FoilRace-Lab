import { dbAll, dbDelete, dbGet, dbKeys, dbPut, dbTransact, getScope } from './db.js'

const STORE = 'races'
const HEADS = 'heads'

// Résumé léger d'une régate : tout ce qu'il faut pour les listes, sans les milliers de points GPS.
export const raceHead = (race) => ({
  id: race.id,
  name: race.name,
  fileName: race.fileName ?? null,
  date: race.date,
  modifiedAt: race.modifiedAt ?? null,
  overview: race.overview,
  preview: race.preview,
  marks: race.marks?.length ?? 0,
  hasCourse: Boolean(race.marks?.length || race.startLine || race.finishLine),
  pointCount: race.points?.length ?? 0,
})

// Changements locaux : l'interface se rafraîchit, la synchronisation cloud se déclenche.
// type : « put » et « delete » viennent d'une action de l'utilisateur ; « remote » d'une synchronisation.
// `external` : l'événement vient d'un autre onglet (de même espace : un onglet sans compte et un onglet connecté
// n'échangent rien).
const listeners = new Set()
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('foilrace-changes')

const emit = (event) => listeners.forEach((listener) => listener(event))
if (channel) {
  channel.onmessage = ({ data }) => {
    if (data?.scope === getScope()) emit({ type: data.type, id: data.id, external: true })
  }
}

export const subscribeChanges = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function announce(event) {
  emit(event)
  channel?.postMessage({ ...event, scope: getScope() })
}

// Régates complètes (avec toutes leurs traces) : à réserver aux traitements qui en ont vraiment besoin.
export async function listRaces() {
  const races = await dbAll(STORE)
  return races.sort((a, b) => b.date - a.date)
}

// Liste légère, du plus récent au plus ancien. Les résumés manquants (données écrites avant leur introduction, ou
// copiées d'un autre espace) sont reconstruits une seule fois à partir de la régate ; ceux dont la régate n'existe plus
// sont retirés.
export async function listRaceHeads() {
  const [ids, heads] = await Promise.all([dbKeys(STORE), dbAll(HEADS)])
  const byId = new Map(heads.map((head) => [head.id, head]))
  const known = new Set(ids)
  for (const id of ids) {
    if (byId.has(id)) continue
    const race = await dbGet(STORE, id)
    if (!race) continue
    const head = raceHead(race)
    byId.set(id, head)
    await dbPut(HEADS, head)
  }
  for (const head of heads) if (!known.has(head.id)) dbDelete(HEADS, head.id).catch(() => {})
  return ids
    .map((id) => byId.get(id))
    .filter(Boolean)
    .sort((a, b) => b.date - a.date)
}

export const getRace = (id) => dbGet(STORE, id)

// `silent` : écriture issue d'une synchronisation (ne marque pas la régate comme modifiée).
export async function saveRace(race, { silent = false } = {}) {
  const record = silent ? race : { ...race, modifiedAt: Date.now() }
  await dbTransact([STORE, HEADS], 'readwrite', (stores) => {
    stores[STORE].put(record)
    stores[HEADS].put(raceHead(record))
  })
  announce({ type: silent ? 'remote' : 'put', id: record.id })
  return record
}

export async function deleteRace(id, { silent = false } = {}) {
  await dbDelete(STORE, id)
  await Promise.all([HEADS, 'sources', 'analyses', 'summaries'].map((store) => dbDelete(store, id)))
  announce({ type: silent ? 'remote' : 'delete', id })
}
