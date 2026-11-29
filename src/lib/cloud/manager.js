import { cloudConfigured } from './config.js'
import { deleteAuthUser, getAuthState, initAuth, reauthenticate, refreshSession, signOutUser, subscribeAuth } from './auth.js'
import { createSyncEngine, markAnalysis, markDeleted, markDirty } from './sync.js'
import { declineMigration, findCandidates, getMigration, runMigration } from './migration.js'
import { computeRecords } from './summary.js'
import { hashString } from './codec.js'
import { loadLibrary } from './library.js'
import { attachSettings, loadSettings } from './settings.js'
import { local } from './local.js'
import { subscribeChanges } from '../storage.js'
import { toGpx } from '../exporters.js'
import { notify } from '../notify.js'

/*
  Chef d'orchestre côté navigateur : relie l'authentification, le moteur de synchronisation et l'interface.
  Un seul état public (status, pending, lastSyncAt, migration…), observable par useSyncExternalStore.
*/

const INITIAL = {
  status: cloudConfigured ? 'signed-out' : 'disabled', // disabled | signed-out | starting | synced | syncing | pending | offline | error
  pending: 0,
  lastSyncAt: null,
  error: null,
  progress: null,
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
let cleanup = []
let recordsTimer = 0

async function deviceId() {
  let id = await local.kvGet('deviceId')
  if (!id) {
    id = crypto.randomUUID()
    await local.kvSet('deviceId', id)
  }
  return id
}

const pendingCount = async (uid) =>
  (await local.listMeta()).filter((meta) => meta.uid === uid && (meta.dirty || meta.tombstone)).length

// ---------- Cycle de vie ----------

async function start(user) {
  activeUser = user
  setState({ ...INITIAL, status: 'starting' })
  const id = await deviceId()
  remote = (await import('./remote.js')).createRemote(user.uid)

  engine = createSyncEngine({
    local,
    remote,
    uid: user.uid,
    deviceId: id,
    makeGpx: toGpx,
    onChange: (sync) => {
      const { status, pending, lastSyncAt, error, progress } = sync
      setState({ status, pending, lastSyncAt, error, progress })
      if (status === 'synced') scheduleRecords()
    },
    onEvent: (event) => {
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
  await refreshMigration()
}

async function stop() {
  engine?.stop()
  cleanup.forEach((fn) => fn())
  cleanup = []
  clearTimeout(recordsTimer)
  attachSettings(null)
  engine = remote = activeUser = null
  setState({ ...INITIAL, status: cloudConfigured ? 'signed-out' : 'disabled' })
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

// ---------- Migration ----------

export async function refreshMigration() {
  if (!activeUser) return
  const [candidates, saved] = await Promise.all([findCandidates(local, activeUser.uid), getMigration(local, activeUser.uid)])
  if (['running', 'finished', 'partial'].includes(state.migration.phase)) return
  const phase =
    candidates.length === 0 ? (saved.status === 'done' ? 'done' : 'idle')
    : saved.status === 'declined' ? 'declined'
    : saved.status === 'interrupted' || saved.status === 'running' ? 'interrupted'
    : 'proposed'
  setMigration({ phase, candidates: candidates.length })
}

export async function startMigration() {
  if (!engine || state.migration.phase === 'running') return
  setMigration({ phase: 'running', progress: { done: 0, total: state.migration.candidates, name: '' }, report: null })
  try {
    const report = await runMigration({
      local,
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
  await declineMigration(local, activeUser.uid)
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

// Suppression définitive : données cloud, puis compte. Les copies locales restent sur l'appareil.
export async function deleteAccount() {
  if (!remote || !activeUser) throw new Error('Connectez-vous pour supprimer votre compte.')
  const uid = activeUser.uid
  await reauthenticate()
  engine.stop()
  await remote.purgeAll()
  await deleteAuthUser()
  for (const meta of await local.listMeta()) if (meta.uid === uid) await local.delMeta(meta.id)
  for (const key of [`lastSyncAt:${uid}`, `migration:${uid}`, `recordsHash:${uid}`]) await local.kvDelete(key)
}

export const signOut = () => signOutUser()

// ---------- Démarrage ----------

let booted = false
export function bootCloud() {
  if (booted || !cloudConfigured) return
  booted = true
  loadSettings()
  subscribeChanges(onLocalChange)
  subscribeAuth(async () => {
    const auth = getAuthState()
    if (auth.status === 'signed-in' && auth.user.uid !== activeUser?.uid) {
      if (activeUser) await stop()
      await start(auth.user)
    } else if (auth.status === 'signed-out' && activeUser) {
      await stop()
    }
  })
  initAuth()
}
