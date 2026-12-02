import { GUEST, deleteScope, inScope, scopeExists, setScope, unsealScope } from './db.js'
import { cloudConfigured } from './cloud/config.js'

/*
  Session : dans quel « espace » l'application fonctionne.

    booting   authentification en cours de vérification
    gate      page de connexion (ni compte, ni mode sans compte choisi)
    guest     utilisation sans compte : données uniquement locales, base « foilrace-lab »
    account   compte Google : données du compte (cache local isolé « foilrace-lab-u-<uid> » + cloud)

  Sans configuration Firebase, l'application est toujours en mode « guest » (comme avant l'ajout des comptes).
  Le choix « Utilisation sans compte » est mémorisé (localStorage) pour rouvrir l'application directement.
*/

const MODE_KEY = 'foilrace:mode'
const PURGE_KEY = 'foilrace:purge'
const RETURNING_KEY = 'foilrace:returning' // indice d'affichage seulement : cet appareil a déjà servi à se connecter

const read = (key) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const write = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // stockage indisponible (navigation privée stricte) : le choix vaut pour cette session seulement
  }
}

let guestChosen = read(MODE_KEY) === 'guest'
// Appareil en mode « sans compte » (indice d'affichage pour les squelettes)
export const isGuestDevice = () => read(MODE_KEY) === 'guest'
export const isReturningUser = () => read(RETURNING_KEY) === '1' || read(MODE_KEY) === 'guest'
let state = { phase: cloudConfigured ? 'booting' : 'guest', uid: null }
const listeners = new Set()
const setState = (patch) => {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}
export const getSession = () => state
export const subscribeSession = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// ---------- Migration de l'ancien stockage (une seule base, régates rattachées à un compte par « syncmeta ») ----------

// Les régates rattachées à un compte passent dans la base de ce compte ; la base « sans compte » ne garde que
// les régates sans compte. Copie vérifiée avant toute suppression ; rien n'est perdu.
export async function normalizeLegacy() {
  if (!cloudConfigured || !(await scopeExists(GUEST))) return
  const guest = inScope(GUEST)
  const metas = (await guest.all('syncmeta')).filter((meta) => meta.uid)
  if (!metas.length) return
  const keyed = await guest.all('kv')
  const uids = [...new Set(metas.map((meta) => meta.uid))]
  for (const uid of uids) {
    try {
      const target = inScope(uid)
      const own = metas.filter((meta) => meta.uid === uid)
      for (const meta of own) {
        for (const store of ['races', 'sources', 'analyses', 'summaries']) {
          const value = await guest.get(store, meta.id)
          if (value) await target.put(store, value)
        }
        await target.delete('heads', meta.id) // résumé reconstruit à la prochaine lecture
        await target.put('syncmeta', meta)
      }
      for (const entry of keyed.filter((item) => item.key.endsWith(`:${uid}`))) await target.put('kv', entry)
      // Copie terminée : on retire de l'espace sans compte.
      for (const meta of own) {
        for (const store of ['races', 'heads', 'sources', 'analyses', 'summaries', 'syncmeta']) await guest.delete(store, meta.id)
      }
      for (const entry of keyed.filter((item) => item.key.endsWith(`:${uid}`))) await guest.delete('kv', entry.key)
    } catch {
      // en cas d'échec, les données restent là où elles sont : on réessaiera au prochain démarrage
    }
  }
}
const legacyReady = normalizeLegacy().catch(() => {})

// Utilisateur qui a choisi le mode sans compte : ses régates s'affichent sans attendre le SDK Firebase
// (téléchargement + vérification de session). Si une session de compte est finalement trouvée, elle prend le relais.
if (cloudConfigured && guestChosen) {
  legacyReady.then(() => {
    if (state.phase === 'booting') setState({ phase: 'guest' })
  })
}

// ---------- Transitions (appelées par le gestionnaire cloud, jamais par l'interface directement) ----------

export async function enterAccount(uid) {
  await legacyReady
  guestChosen = false
  write(MODE_KEY, null)
  write(RETURNING_KEY, '1')
  unsealScope(uid)
  unmarkPurge(uid) // données déjà vérifiées dans le cloud : la synchronisation reprend, rien à supprimer
  setScope(uid)
  setState({ phase: 'account', uid })
  purgePending().catch(() => {})
}

export async function leaveAccount() {
  await legacyReady
  setScope(GUEST)
  setState({ phase: guestChosen ? 'guest' : 'gate', uid: null })
  purgePending().catch(() => {})
}

// « Utilisation sans compte » : aucune connexion demandée.
export async function chooseGuest() {
  await legacyReady
  guestChosen = true
  write(MODE_KEY, 'guest')
  setScope(GUEST)
  setState({ phase: 'guest', uid: null })
}

// Retour à la page de connexion (depuis le mode sans compte) ; les données locales restent intactes.
export function showGate() {
  guestChosen = false
  write(MODE_KEY, null)
  write(RETURNING_KEY, null)
  setState({ phase: 'gate', uid: null })
}

// Après une déconnexion : la page de connexion s'affiche.
export function forgetGuestChoice() {
  guestChosen = false
  write(MODE_KEY, null)
  write(RETURNING_KEY, null)
}

// ---------- Suppression des données d'un compte sur l'appareil ----------

const pendingList = () => {
  try {
    return JSON.parse(read(PURGE_KEY) ?? '[]').filter((uid) => typeof uid === 'string')
  } catch {
    return []
  }
}
// Marqué AVANT la déconnexion (une fois les données vérifiées dans le cloud) : si l'onglet se ferme avant la fin du
// nettoyage, il sera terminé au prochain démarrage.
export const markPurge = (uid) => write(PURGE_KEY, JSON.stringify([...new Set([...pendingList(), uid])]))
export const unmarkPurge = (uid) => {
  const rest = pendingList().filter((item) => item !== uid)
  write(PURGE_KEY, rest.length ? JSON.stringify(rest) : null)
}

export async function purgePending() {
  for (const uid of pendingList()) {
    if (uid !== state.uid) await purgeAccountData(uid)
  }
}

async function dropDatabase(name) {
  await new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(name)
    const done = () => resolve()
    request.onsuccess = request.onerror = done
    setTimeout(done, 3000) // base tenue ouverte ailleurs : ne bloque jamais la déconnexion
  })
}

// Caches et données temporaires du navigateur pouvant contenir des régates : cache persistant Firestore
// (anciennes versions), Cache Storage, stockage de session.
async function clearBrowserCaches() {
  try {
    sessionStorage.clear()
  } catch {
    // indisponible : rien à nettoyer
  }
  try {
    if (typeof caches !== 'undefined') for (const key of await caches.keys()) await caches.delete(key)
  } catch {
    // idem
  }
  try {
    if (typeof indexedDB.databases === 'function') {
      for (const entry of await indexedDB.databases()) if (entry.name?.startsWith('firestore/')) await dropDatabase(entry.name)
    }
  } catch {
    // idem
  }
}

// Copie les régates d'un espace vers un autre (sans écraser). Sert quand un compte est supprimé : ses copies locales
// ne sont pas perdues, elles passent dans l'espace sans compte.
export async function copyScope(from, to) {
  const source = inScope(from)
  const target = inScope(to)
  const have = new Set(await target.keys('races'))
  for (const race of await source.all('races')) {
    if (have.has(race.id)) continue
    for (const store of ['sources', 'analyses', 'summaries']) {
      const value = await source.get(store, race.id)
      if (value) await target.put(store, value)
    }
    await target.put('races', race)
  }
}

// Supprime de l'appareil toutes les données locales d'un compte (la copie cloud n'est jamais touchée).
export async function purgeAccountData(uid) {
  await deleteScope(uid)
  await clearBrowserCaches()
  unmarkPurge(uid)
}
