// Bases IndexedDB de l'application (cache local, source des données hors ligne).
//
// Une base par « espace » : les données ne sont jamais mélangées, par construction.
//   - espace « guest » (utilisation sans compte) : base historique « foilrace-lab » ;
//   - espace d'un compte Google : base « foilrace-lab-u-<uid> », supprimée à la déconnexion
//     (après confirmation que tout est sauvegardé dans le cloud).
// Un seul espace est actif à la fois (setScope). Les fonctions db* travaillent sur l'espace actif ;
// inScope(espace) donne accès à un autre espace (migration, nettoyage).
//
// Magasins (identiques dans chaque base). v1 : « races ». v2 : synchronisation cloud. v3 : « heads ».
//   races      régates
//   sources    fichier GPX d'origine, tel qu'importé
//   syncmeta   état de synchronisation de chaque régate (compte propriétaire, révision, modifications en attente)
//   analyses   dernier résultat d'analyse calculé (évite de tout recalculer à l'ouverture)
//   summaries  indicateurs résumés d'une analyse (bibliothèque, records)
//   heads      résumé léger de chaque régate (nom, date, indicateurs, aperçu) : listes sans relire les traces GPS
//   kv         petites valeurs : identifiant d'appareil, dernière synchro, état de migration, préférences
const BASE = 'foilrace-lab'
const VERSION = 3

export const GUEST = 'guest'

export const STORES = {
  races: 'id',
  sources: 'id',
  syncmeta: 'id',
  analyses: 'id',
  summaries: 'id',
  heads: 'id',
  kv: 'key',
}

let scope = GUEST
const connections = new Map() // espace -> Promise<IDBDatabase>
const sealed = new Set() // espaces supprimés : toute écriture tardive est refusée (pas de base fantôme)

export const databaseName = (name) => (name === GUEST ? BASE : `${BASE}-u-${name}`)
export const getScope = () => scope

// Change l'espace actif. Les connexions des autres espaces sont fermées.
export function setScope(next) {
  if (next === scope) return
  sealed.delete(next)
  closeScope(scope)
  scope = next
}

export function closeScope(name) {
  const connection = connections.get(name)
  connections.delete(name)
  connection?.then((database) => database.close()).catch(() => {})
}

export function openScope(name) {
  if (sealed.has(name)) return Promise.reject(new Error('Espace supprimé.'))
  if (!connections.has(name)) {
    const connection = new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName(name), VERSION)
      request.onupgradeneeded = () => {
        const database = request.result
        for (const [store, keyPath] of Object.entries(STORES)) {
          if (!database.objectStoreNames.contains(store)) database.createObjectStore(store, { keyPath })
        }
      }
      request.onsuccess = () => {
        const database = request.result
        // Une autre fenêtre met la base à niveau ou la supprime : on libère la connexion pour ne pas la bloquer.
        database.onversionchange = () => {
          database.close()
          if (connections.get(name) === connection) connections.delete(name)
        }
        resolve(database)
      }
      request.onerror = () => reject(request.error)
      request.onblocked = () => reject(new Error('Base de données bloquée par une autre fenêtre.'))
    }).catch((error) => {
      if (connections.get(name) === connection) connections.delete(name)
      throw error
    })
    connections.set(name, connection)
  }
  return connections.get(name)
}

export const open = () => openScope(scope)

async function runOn(name, store, mode, action) {
  const database = await openScope(name)
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(store, mode)
    const request = action(transaction.objectStore(store))
    transaction.oncomplete = () => resolve(request?.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

// Transaction sur plusieurs magasins : toutes les écritures réussissent ou échouent ensemble.
async function runMany(name, stores, mode, action) {
  const database = await openScope(name)
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(stores, mode)
    action(Object.fromEntries(stores.map((store) => [store, transaction.objectStore(store)])))
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}

// Accès aux magasins d'un espace précis (par défaut : l'espace actif au moment de l'appel).
export const inScope = (name) => ({
  get: (store, key) => runOn(name, store, 'readonly', (s) => s.get(key)),
  all: (store) => runOn(name, store, 'readonly', (s) => s.getAll()),
  put: (store, value) => runOn(name, store, 'readwrite', (s) => s.put(value)),
  delete: (store, key) => runOn(name, store, 'readwrite', (s) => s.delete(key)),
  clear: (store) => runOn(name, store, 'readwrite', (s) => s.clear()),
  keys: (store) => runOn(name, store, 'readonly', (s) => s.getAllKeys()),
  transact: (stores, mode, action) => runMany(name, stores, mode, action),
})

export const run = (store, mode, action) => runOn(scope, store, mode, action)
export const dbTransact = (stores, mode, action) => runMany(scope, stores, mode, action)
export const dbGet = (store, key) => run(store, 'readonly', (s) => s.get(key))
export const dbAll = (store) => run(store, 'readonly', (s) => s.getAll())
export const dbPut = (store, value) => run(store, 'readwrite', (s) => s.put(value))
export const dbDelete = (store, key) => run(store, 'readwrite', (s) => s.delete(key))
export const dbClear = (store) => run(store, 'readwrite', (s) => s.clear())
export const dbKeys = (store) => run(store, 'readonly', (s) => s.getAllKeys())

// Existe-t-il une base pour cet espace ? (sans la créer)
export async function scopeExists(name) {
  if (typeof indexedDB.databases !== 'function') return name === GUEST
  const list = await indexedDB.databases()
  return list.some((entry) => entry.name === databaseName(name))
}

// Espaces de comptes présents sur l'appareil.
export async function listAccountScopes() {
  if (typeof indexedDB.databases !== 'function') return []
  const prefix = `${BASE}-u-`
  return (await indexedDB.databases()).map((entry) => entry.name).filter((name) => name?.startsWith(prefix)).map((name) => name.slice(prefix.length))
}

// Supprime définitivement la base d'un espace. Les écritures tardives sont refusées jusqu'à la prochaine ouverture voulue.
export async function deleteScope(name) {
  sealed.add(name)
  closeScope(name)
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(databaseName(name))
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    // Un autre onglet garde la base ouverte : il la libère (onversionchange) puis la suppression se termine.
    request.onblocked = () => {}
  })
}

// Autorise de nouveau l'ouverture d'un espace (nouvelle connexion du même compte).
export const unsealScope = (name) => sealed.delete(name)
