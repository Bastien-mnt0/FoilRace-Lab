import { dbAll, dbDelete, dbGet, dbPut, getScope } from './db.js'

const STORE = 'races'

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

export async function listRaces() {
  const races = await dbAll(STORE)
  return races.sort((a, b) => b.date - a.date)
}

export const getRace = (id) => dbGet(STORE, id)

// `silent` : écriture issue d'une synchronisation (ne marque pas la régate comme modifiée).
export async function saveRace(race, { silent = false } = {}) {
  const record = silent ? race : { ...race, modifiedAt: Date.now() }
  await dbPut(STORE, record)
  announce({ type: silent ? 'remote' : 'put', id: record.id })
  return record
}

export async function deleteRace(id, { silent = false } = {}) {
  await dbDelete(STORE, id)
  await Promise.all(['sources', 'analyses', 'summaries'].map((store) => dbDelete(store, id)))
  announce({ type: silent ? 'remote' : 'delete', id })
}
