import { cloudConfigured } from './config.js'
import { deleteAuthUser, getAuthState, initAuth, reauthenticate, refreshSession, signOutUser, subscribeAuth } from './auth.js'
import { createSyncEngine, markAnalysis, markDeleted, markDirty } from './sync.js'
import { declineMigration, findCandidates, getMigration, runMigration } from './migration.js'
import { computeRecords } from './summary.js'
import { hashString } from './codec.js'
import { loadLibrary } from './library.js'
import { attachSettings, loadSettings } from './settings.js'
import { createLocal, local } from './local.js'
import { GUEST, deleteScope, scopeExists } from '../db.js'
import { copyScope, enterAccount, forgetGuestChoice, leaveAccount, markPurge, purgeAccountData, unmarkPurge } from '../session.js'
import { subscribeChanges } from '../storage.js'
import { toGpx } from '../exporters.js'
import { notify } from '../notify.js'

/*
  Chef d'orchestre côté navigateur : relie l'authentification, le moteur de synchronisation et l'interface.
  Un seul état public (status, pending, lastSyncAt, migration…), observable par useSyncExternalStore.
*/

const INITIAL = {
  status: cloudConfigured ? 'signed-out' : 'disabled', // disabled | signed-out | starting | synced | syncing | pending | offline | error
  ready: false, // premier cycle de synchronisation terminé : les états transitoires du démarrage ne sont pas affichés avant
  pending: 0,
  lastSyncAt: null,
  error: null,
  progress: null,
  leaving: false, // déconnexion en cours (vérification de la sauvegarde, puis nettoyage de l'appareil)
  migration: { phase: 'idle', candidates: 0, progress: null, report: null },
}
let state = INITIAL
const listeners = new Set()
const setState = (patch) => {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}
export const getSyncState = () => state
export const subscribeSync = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const setMigration = (patch) => setState({ migration: { ...state.migration, ...patch } })

let engine = null
let remote = null
let activeUser = null
let accountLocal = null // stockage lié à l'espace du compte actif : le moteur n'écrit jamais ailleurs
const guestSource = createLocal(GUEST) // espace « sans compte » : source de la migration volontaire
let cleanup = []
let recordsTimer = 0
let migrationChecked = false

async function deviceId() {
  const store = accountLocal ?? local
  let id = await store.kvGet('deviceId')
  if (!id) {
    id = crypto.randomUUID()
    await store.kvSet('deviceId', id)
  }
  return id
}

const pendingCount = async (uid) =>
  (await local.listMeta()).filter((meta) => meta.uid === uid && (meta.dirty || meta.tombstone)).length

// ---------- Cycle de vie ----------

async function start(user) {
  activeUser = user
  migrationChecked = false
  accountLocal = createLocal(user.uid)
  setState({ ...INITIAL, status: 'starting' })
  const id = await deviceId()
  remote = (await import('./remote.js')).createRemote(user.uid)

  let instance
  engine = instance = createSyncEngine({
    local: accountLocal,
    remote,
    uid: user.uid,
    deviceId: id,
    makeGpx: toGpx,
    adoptLocal: true,
    onChange: (sync) => {
      if (engine !== instance) return // moteur arrêté : ses derniers événements sont ignorés
      const { status, ready, pending, lastSyncAt, error, progress } = sync
      setState({ status, ready, pending, lastSyncAt, error, progress })
      if (status === 'synced') {
        scheduleRecords()
        // La proposition de migration attend la première synchronisation réussie : on sait alors ce que le compte
        // contient déjà (pas de proposition pour des régates déjà dans le cloud).
        if (!migrationChecked) {
          migrationChecked = true
          refreshMigration().catch(() => {})
        }
      }
    },
    onEvent: (event) => {
      if (engine !== instance) return
      if (event.type === 'conflict') {
        notify(`« ${event.name} » a été modifiée sur deux appareils : les deux versions sont conservées.`, 'success', 9000)
      }
    },
    onAuthError: async () => {
      if (await refreshSession()) engine?.trigger(500)
    },
  })

  const onOnline = () => engine?.setOnline(true)
  const onOffline = () => engine?.setOnline(false)
  const onVisible = () => document.visibilityState === 'visible' && engine?.trigger(200)
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  document.addEventListener('visibilitychange', onVisible)
  cleanup = [
    () => window.removeEventListener('online', onOnline),
    () => window.removeEventListener('offline', onOffline),
    () => document.removeEventListener('visibilitychange', onVisible),
  ]
  engine.setOnline(navigator.onLine !== false)

  // Profil : créé automatiquement à la première connexion.
  remote.ensureProfile(user).catch(() => {})
  attachSettings(remote)
  engine.start()
}

async function stop() {
  const stopping = engine?.stop()
  cleanup.forEach((fn) => fn())
  cleanup = []
  clearTimeout(recordsTimer)
  attachSettings(null)
  engine = remote = activeUser = accountLocal = null
  setState({ ...INITIAL, leaving: state.leaving, status: cloudConfigured ? 'signed-out' : 'disabled' })
  await stopping
}

// ---------- Changements locaux ----------

async function onLocalChange(event) {
  if (event.type === 'remote') return
  if (!event.external) {
    // Même déconnecté, une régate déjà rattachée à un compte reste marquée « à envoyer »
    if (event.type === 'put') await markDirty(local, activeUser?.uid, event.id)
    else if (event.type === 'delete') await markDeleted(local, event.id)
  }
  if (!engine || !activeUser) return
  const pending = await pendingCount(activeUser.uid)
  if (pending && state.status !== 'syncing') setState({ pending, status: navigator.onLine === false ? 'offline' : 'pending' })
  engine.trigger(event.type === 'delete' ? 200 : 1200)
}

// Appelé quand une analyse vient d'être calculée et mise en cache : elle part vers le cloud.
export async function notifyAnalysisReady(id) {
  if (!engine) return
  await markAnalysis(local, id)
  engine.trigger(2500)
}

// ---------- Actions ----------

export const syncNow = () => engine?.syncNow()

// ---------- Migration volontaire (espace sans compte -> compte) ----------

async function countCandidates() {
  if (!activeUser || !engine || !(await scopeExists(GUEST))) return 0
  return (await findCandidates(guestSource, accountLocal, activeUser.uid, await engine.remoteIds())).length
}

export async function refreshMigration() {
  if (!activeUser) return
  const [candidates, saved] = await Promise.all([countCandidates(), getMigration(guestSource, activeUser.uid)])
  if (['running', 'finished', 'partial'].includes(state.migration.phase)) return
  const phase =
    candidates === 0 ? (saved.status === 'done' ? 'done' : 'idle')
    : saved.status === 'declined' ? 'declined'
    : saved.status === 'interrupted' || saved.status === 'running' ? 'interrupted'
    : 'proposed'
  setMigration({ phase, candidates })
}

export async function startMigration() {
  if (!engine || state.migration.phase === 'running' || state.leaving) return
  setMigration({ phase: 'running', progress: { done: 0, total: state.migration.candidates, name: '' }, report: null })
  try {
    const report = await runMigration({
      source: guestSource,
      local: accountLocal,
      engine,
      uid: activeUser.uid,
      deviceId: await deviceId(),
      makeGpx: toGpx,
      onProgress: (progress) => setMigration({ progress }),
    })
    setMigration({ phase: report.failed.length ? 'partial' : 'finished', report, progress: null })
  } catch (error) {
    setMigration({ phase: 'interrupted', progress: null })
    notify('Transfert interrompu (réseau ou session). Il reprendra là où il s’est arrêté.', 'error', 8000)
  }
  await refreshMigration()
}

export async function postponeMigration() {
  if (!activeUser) return
  await declineMigration(guestSource, activeUser.uid)
  setMigration({ phase: 'declined' })
}

export const dismissMigrationReport = () => setMigration({ phase: 'idle', report: null })

// ---------- Records personnels ----------

function scheduleRecords() {
  clearTimeout(recordsTimer)
  recordsTimer = setTimeout(async () => {
    if (!remote || !activeUser) return
    try {
      const items = await loadLibrary(activeUser.uid)
      const records = computeRecords(items)
      const digest = hashString(JSON.stringify(records))
      if (digest === (await local.kvGet(`recordsHash:${activeUser.uid}`))) return
      await remote.setPrivate('records', { ...JSON.parse(JSON.stringify(records)), updatedAt: Date.now() })
      await local.kvSet(`recordsHash:${activeUser.uid}`, digest)
    } catch {
      // non bloquant : recalculé à la prochaine synchronisation
    }
  }, 3000)
}

// ---------- Données du compte ----------

export async function downloadGpxOriginal(id) {
  const source = await local.getSource(id)
  if (source) return { text: source.text, origin: 'original' }
  if (remote) {
    try {
      return { text: await remote.readGpx(id), origin: 'original' }
    } catch {
      // repli : GPX reconstruit depuis la trace
    }
  }
  const race = await local.getRace(id)
  return { text: toGpx(race), origin: 'generated' }
}

export async function exportAccountData() {
  const { buildAccountExport } = await import('./account.js')
  return buildAccountExport({ local, remote, user: activeUser })
}

// Suppression définitive : données cloud, puis compte. Les copies déjà présentes sur l'appareil ne sont pas perdues :
// le compte n'existant plus, elles passent dans l'espace « sans compte » de cet appareil.
export async function deleteAccount() {
  if (!remote || !activeUser) throw new Error('Connectez-vous pour supprimer votre compte.')
  const uid = activeUser.uid
  await reauthenticate()
  await engine.stop()
  await remote.purgeAll()
  await deleteAuthUser()
  await copyScope(uid, GUEST)
  await deleteScope(uid)
  for (const key of [`migration:${uid}`, `imported:${uid}`]) await guestSource.kvDelete(key)
  unmarkPurge(uid)
}

// ---------- Déconnexion ----------

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('Délai dépassé.'), { kind: 'network' })), ms))])

// Vérifie que tout ce qui est sur l'appareil est bien dans le cloud : envoi des modifications en attente, puis relecture
// auprès du serveur. Aucune suppression locale n'est permise tant que cette vérification n'a pas réussi.
async function confirmSaved() {
  if (!engine) return { ok: false, reason: 'not-ready', count: 0 }
  try {
    await withTimeout(engine.syncNow(), 60_000)
    const check = await withTimeout(engine.verifyCloud(), 30_000)
    return check.ok ? { ok: true } : { ok: false, reason: 'unsynced', count: check.unsaved.length }
  } catch (error) {
    return { ok: false, reason: error.kind === 'network' ? 'offline' : 'error', count: 0 }
  }
}

/*
  Déconnexion. Renvoie { ok: true } une fois terminée, ou { ok: false, reason, count } si la sauvegarde cloud n'a pas
  pu être confirmée : rien n'a alors été supprimé et l'utilisateur reste connecté. `force: true` (choix explicite de
  l'utilisateur) déconnecte quand même et supprime aussi les modifications non sauvegardées.

  Étapes : 1. confirmer la sauvegarde cloud  2. marquer le nettoyage à faire (repris au démarrage suivant s'il est
  interrompu)  3. arrêter la synchronisation  4. fermer la session Google  5. supprimer les données du compte sur
  l'appareil (base locale, caches)  6. retour à la page de connexion. Les données cloud ne sont jamais touchées.
*/
export async function signOut({ force = false } = {}) {
  if (state.leaving) return { ok: false, reason: 'busy', count: 0 }
  const user = activeUser ?? getAuthState().user
  if (!user) return { ok: true }
  setState({ leaving: true })
  try {
    if (!force) {
      const check = await confirmSaved()
      if (!check.ok) return check
    }
    markPurge(user.uid)
    const restart = activeUser
    await stop()
    try {
      await signOutUser()
    } catch {
      unmarkPurge(user.uid)
      if (restart) await start(restart) // la session n'a pas pu être fermée : on reprend là où on était
      return { ok: false, reason: 'signout-failed', count: 0 }
    }
    forgetGuestChoice()
    await leaveAccount()
    await loadSettings()
    await purgeAccountData(user.uid)
    window.location.hash = '#/'
    return { ok: true }
  } finally {
    setState({ leaving: false })
  }
}

// ---------- Démarrage ----------

let booted = false
let queue = Promise.resolve()

// Applique l'état d'authentification : choix de l'espace local (sans compte ou compte), puis démarrage / arrêt de la
// synchronisation. Les changements sont traités l'un après l'autre : l'espace ne change jamais pendant un démarrage.
async function applyAuth() {
  const auth = getAuthState()
  if (auth.status === 'signed-in') {
    if (auth.user.uid === activeUser?.uid) return
    if (activeUser) await stop()
    await enterAccount(auth.user.uid)
    await loadSettings()
    await start(auth.user)
  } else if (auth.status === 'signed-out') {
    if (activeUser) await stop() // session expirée ou révoquée : les données du compte restent sur l'appareil
    await leaveAccount()
    await loadSettings()
  }
}

export function bootCloud() {
  if (booted || !cloudConfigured) return
  booted = true
  loadSettings()
  subscribeChanges(onLocalChange)
  subscribeAuth(() => {
    queue = queue.then(applyAuth).catch(() => {})
  })
  initAuth()
}
