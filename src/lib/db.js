// Base IndexedDB unique de l'application (cache local, source des données hors ligne).
// v1 : « races ». v2 : ajoute les magasins utilisés par la synchronisation cloud.
//   races      régates (inchangé)
//   sources    fichier GPX d'origine, tel qu'importé
//   syncmeta   état de synchronisation de chaque régate (compte propriétaire, révision, modifications en attente)
//   analyses   dernier résultat d'analyse calculé (évite de tout recalculer à l'ouverture)
//   summaries  indicateurs résumés d'une analyse (bibliothèque, records)
//   kv         petites valeurs : identifiant d'appareil, dernière synchro, état de migration, préférences
const DATABASE = 'foilrace-lab'
const VERSION = 2

export const STORES = {
  races: 'id',
  sources: 'id',
  syncmeta: 'id',
  analyses: 'id',
  summaries: 'id',
  kv: 'key',
}

let connection

export function open() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (!database.objectStoreNames.contains(name)) database.createObjectStore(name, { keyPath })
      }
    }
    request.onsuccess = () => {
      const database = request.result
      // Une autre fenêtre met la base à niveau : on libère la connexion pour ne pas la bloquer.
      database.onversionchange = () => {
        database.close()
        connection = undefined
      }
      resolve(database)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Base de données bloquée par une autre fenêtre.'))
  }).catch((error) => {
    connection = undefined
    throw error
  })
  return connection
}

export async function run(store, mode, action) {
  const database = await open()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(store, mode)
    const request = action(transaction.objectStore(store))
    transaction.oncomplete = () => resolve(request?.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

export const dbGet = (store, key) => run(store, 'readonly', (s) => s.get(key))
export const dbAll = (store) => run(store, 'readonly', (s) => s.getAll())
export const dbPut = (store, value) => run(store, 'readwrite', (s) => s.put(value))
export const dbDelete = (store, key) => run(store, 'readwrite', (s) => s.delete(key))
export const dbClear = (store) => run(store, 'readwrite', (s) => s.clear())
export const dbKeys = (store) => run(store, 'readonly', (s) => s.getAllKeys())
