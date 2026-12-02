import { ANALYSIS_VERSION, analysisKey, decodeRace, encodeRace, hashString, sha256 } from './codec.js'
import { deserialize, serialize } from './serialize.js'

/*
  Moteur de synchronisation : réconcilie le cache local (IndexedDB) avec l'espace cloud d'un compte.

  Modèle
  - chaque régate locale porte une « méta » de synchronisation : compte propriétaire, révision cloud
    connue (rev), indicateur de modification en attente (dirty) ou de suppression en attente (tombstone) ;
  - chaque document cloud porte une révision qui augmente à chaque écriture ; l'écriture n'est acceptée
    que si la révision attendue est encore la bonne (contrôle de concurrence) ;
  - une suppression laisse une « pierre tombale » dans le cloud, pour que les autres appareils la répercutent ;
  - en cas de conflit (modifiée ici ET ailleurs), la version la plus récente gagne et l'autre est conservée
    comme copie : rien n'est jamais perdu en silence.

  Le moteur ne connaît ni Firebase ni IndexedDB : `local` et `remote` lui sont injectés (voir tests/cloudFakes.js).
*/

export class SyncError extends Error {
  // kind : network | auth | conflict | permission | quota | integrity | other
  constructor(kind, message, cause) {
    super(message)
    this.name = 'SyncError'
    this.kind = kind
    this.cause = cause
  }
}

const mapById = (list) => new Map(list.map((doc) => [doc.id, doc]))

// ---------- Marquage des modifications (appelé à chaque enregistrement local) ----------

export async function markDirty(local, uid, id, now = Date.now) {
  const meta = await local.getMeta(id)
  if (uid && meta && meta.uid !== uid) return false // régate d'un autre compte : on n'y touche pas
  const owner = meta?.uid ?? uid
  if (!owner) return false // hors connexion, régate jamais synchronisée : elle attend la migration
  await local.putMeta({
    rev: 0,
    ...meta,
    id,
    uid: owner,
    dirty: true,
    tombstone: false,
    localVersion: (meta?.localVersion ?? 0) + 1,
    dirtyAt: now(),
  })
  return true
}

export async function markDeleted(local, id) {
  const meta = await local.getMeta(id)
  if (!meta) return false
  if (!meta.rev) await local.delMeta(id) // jamais arrivée dans le cloud : rien à y supprimer
  else await local.putMeta({ ...meta, tombstone: true, dirty: true })
  return true
}

export async function markAnalysis(local, id) {
  const meta = await local.getMeta(id)
  if (!meta) return false
  await local.putMeta({ ...meta, analysisPending: true })
  return true
}

// ---------- Moteur ----------

export function createSyncEngine({
  local,
  remote,
  uid,
  deviceId,
  makeGpx,
  adoptLocal = false, // espace d'un compte : toute régate locale sans suivi de synchronisation est envoyée au compte
  now = Date.now,
  onChange = () => {},
  onEvent = () => {},
  onAuthError = async () => {},
  setTimer = setTimeout,
  clearTimer = clearTimeout,
}) {
  // ready : faux jusqu'à la fin du premier cycle de synchronisation (les états émis avant ne sont pas définitifs)
  let state = { status: 'synced', ready: false, pending: 0, lastSyncAt: null, error: null, progress: null, online: true, failures: [] }
  let metas = null
  let running = null
  let again = false
  let stopped = false
  let unsubscribe = null
  let debounce = null
  let retry = null
  let retryDelay = 0

  const setState = (patch) => {
    state = { ...state, ...patch }
    onChange(state)
  }

  const countPending = async () =>
    (await local.listMeta()).filter((meta) => meta.uid === uid && (meta.dirty || meta.tombstone)).length

  const ensureMetas = async () => {
    metas ??= mapById(await remote.listMetas())
    return metas
  }

  // ----- Opérations unitaires -----

  async function pull(id, previous, { force = false } = {}) {
    const { doc, bodyJson, trackJson } = await remote.readRace(id)
    if ((await sha256(trackJson)) !== doc.trackHash || hashString(bodyJson) !== doc.bodyHash) {
      throw new SyncError('integrity', 'Les données reçues sont corrompues (empreinte invalide).')
    }
    const current = await local.getMeta(id)
    if (!force && current?.dirty && !previous?.dirty) return // modifiée pendant le téléchargement : conflit au prochain tour
    await local.saveRaceSilent(decodeRace(doc, bodyJson, trackJson))
    await local.putMeta({
      id,
      uid,
      rev: doc.rev,
      dirty: false,
      tombstone: false,
      localVersion: current?.localVersion ?? 0,
      bodyHash: doc.bodyHash,
      trackHash: doc.trackHash,
      gpxSha: doc.gpxSha256,
      syncedAt: now(),
      error: null,
      analysisKey: null,
      analysisPending: false,
    })
  }

  async function push(id, meta, remoteDoc, { verify = false } = {}) {
    const race = await local.getRace(id)
    if (!race) return
    const version = meta.localVersion ?? 0
    const source = await local.getSource(id)
    const gpxText = source?.text ?? makeGpx(race)
    const { doc, bodyJson, trackJson } = await encodeRace(race, {
      gpxText,
      gpxOrigin: source ? 'original' : 'generated',
      deviceId,
    })
    const live = remoteDoc && !remoteDoc.deleted ? remoteDoc : null
    // Les fichiers d'abord, le document ensuite : un document ne pointe jamais vers un fichier absent.
    if (!live || live.trackHash !== doc.trackHash) await remote.putTrack(id, trackJson)
    if (!live || live.gpxSha256 !== doc.gpxSha256) await remote.putGpx(id, gpxText, doc.gpxSha256)
    const { rev } = await remote.writeRace(id, doc, bodyJson, { expectedRev: remoteDoc?.rev ?? 0 })
    if (verify) await remote.verify(id, doc)
    const current = (await local.getMeta(id)) ?? meta
    await local.putMeta({
      ...current,
      id,
      uid,
      rev,
      dirty: (current.localVersion ?? 0) !== version, // modifiée pendant l'envoi : repart au prochain tour
      migrating: false,
      bodyHash: doc.bodyHash,
      trackHash: doc.trackHash,
      gpxSha: doc.gpxSha256,
      syncedAt: now(),
      error: null,
    })
    metas?.set(id, { ...(live ?? {}), ...doc, rev, deleted: false })
  }

  async function resolveConflict(id, meta, remoteDoc) {
    const race = await local.getRace(id)
    const { doc: localDoc } = await encodeRace(race, {
      gpxText: (await local.getSource(id))?.text ?? makeGpx(race),
      gpxOrigin: 'original',
      deviceId,
    })
    if (localDoc.bodyHash === remoteDoc.bodyHash && localDoc.trackHash === remoteDoc.trackHash) {
      // Même contenu des deux côtés : on adopte simplement la révision du cloud.
      await local.putMeta({ ...meta, rev: remoteDoc.rev, dirty: false, syncedAt: now(), error: null })
      return
    }
    const remoteWins = (remoteDoc.modifiedAt ?? 0) > (race.modifiedAt ?? 0)
    const stamp = new Date(now()).toLocaleDateString('fr-FR')
    if (remoteWins) {
      // Notre version est plus ancienne : on la garde comme copie, puis on adopte celle du cloud.
      const copy = { ...structuredClone(race), id: crypto.randomUUID(), name: `${race.name} (version locale ${stamp})`.slice(0, 80) }
      await local.saveRaceSilent(copy)
      await local.putMeta({ id: copy.id, uid, rev: 0, dirty: true, tombstone: false, localVersion: 1 })
      await pull(id, meta, { force: true })
    } else {
      // Notre version est plus récente : la version du cloud est conservée comme copie avant d'être écrasée.
      const { doc, bodyJson, trackJson } = await remote.readRace(id)
      const copy = { ...decodeRace(doc, bodyJson, trackJson), id: crypto.randomUUID(), name: `${doc.name} (version cloud ${stamp})`.slice(0, 80) }
      await local.saveRaceSilent(copy)
      await local.putMeta({ id: copy.id, uid, rev: 0, dirty: true, tombstone: false, localVersion: 1 })
      await push(id, meta, remoteDoc)
    }
    again = true // la copie créée doit partir au prochain tour
    onEvent({ type: 'conflict', id, name: race.name, kept: remoteWins ? 'cloud' : 'local' })
  }

  async function syncAnalysis(id) {
    const meta = await local.getMeta(id)
    const doc = metas?.get(id)
    if (!meta || !doc || doc.deleted) return
    const race = await local.getRace(id)
    if (!race) return
    const key = analysisKey(race)
    const cached = await local.getAnalysis(id)
    if (cached?.key === key && cached.version === ANALYSIS_VERSION) {
      if (doc.analysisKey !== key) {
        let json
        try {
          json = serialize(cached.packed)
        } catch {
          json = null // résultat non sérialisable : il restera dans le cache local seulement
        }
        if (json) {
          const summary = (await local.getSummary(id))?.summary ?? null
          await remote.putAnalysis(id, json, { key, version: ANALYSIS_VERSION, summary })
          metas.set(id, { ...doc, analysisKey: key, analysisVersion: ANALYSIS_VERSION, summary })
        }
      }
    } else if (doc.analysisKey === key && doc.analysisVersion === ANALYSIS_VERSION) {
      const packed = deserialize(await remote.readAnalysis(id))
      await local.putAnalysis({ id, key, version: ANALYSIS_VERSION, packed })
      if (doc.summary) await local.putSummary({ id, key, summary: doc.summary })
      onEvent({ type: 'analysis', id })
    }
    await local.putMeta({ ...(await local.getMeta(id)), analysisKey: doc.analysisKey ?? null, analysisPending: false })
  }

  // ----- Réconciliation -----

  function plan(lm, doc, hasLocal) {
    if (lm?.tombstone) return doc && !doc.deleted ? 'remote-delete' : 'drop-meta'
    if (!hasLocal) {
      if (doc && !doc.deleted) return 'pull'
      return lm ? 'drop-meta' : 'noop'
    }
    if (!lm) return 'noop' // régate locale non réclamée : traitée par la migration
    if (!doc) return 'push'
    if (doc.deleted) return lm.dirty ? 'push' : 'local-delete'
    if (lm.dirty) return doc.rev === lm.rev ? 'push' : 'conflict'
    if (doc.rev > lm.rev) return 'pull'
    if (lm.analysisPending || (doc.analysisKey && doc.analysisKey !== lm.analysisKey)) return 'analysis'
    return 'noop'
  }

  async function reconcile() {
    await ensureMetas()
    if (adoptLocal) {
      // Dans l'espace d'un compte, tout appartient au compte : une régate sans suivi (fermeture du navigateur entre
      // l'enregistrement et le marquage) ne doit pas rester hors du cloud.
      const tracked = new Set((await local.listMeta()).map((meta) => meta.id))
      for (const id of await local.listRaceIds()) if (!tracked.has(id) && !metas.has(id)) await markDirty(local, uid, id, now)
    }
    const own = (await local.listMeta()).filter((meta) => meta.uid === uid)
    const byId = new Map(own.map((meta) => [meta.id, meta]))
    const present = new Set(await local.listRaceIds())
    const jobs = []
    for (const id of new Set([...byId.keys(), ...metas.keys()])) {
      const action = plan(byId.get(id), metas.get(id), present.has(id))
      if (action !== 'noop') jobs.push([id, action])
    }
    const failures = []
    let done = 0
    for (const [id, action] of jobs) {
      if (stopped) return failures
      if (jobs.length > 1) setState({ progress: { done, total: jobs.length } })
      try {
        const lm = byId.get(id)
        const doc = metas.get(id)
        if (action === 'pull') await pull(id, lm)
        else if (action === 'push') await push(id, lm, doc)
        else if (action === 'conflict') await resolveConflict(id, lm, doc)
        else if (action === 'remote-delete') {
          await remote.deleteRace(id)
          await local.delMeta(id)
          metas.set(id, { ...doc, deleted: true, rev: doc.rev + 1 })
        } else if (action === 'local-delete') {
          await local.deleteRaceSilent(id)
          await local.delMeta(id)
        } else if (action === 'drop-meta') await local.delMeta(id)
        if (action === 'pull' || action === 'push' || action === 'conflict' || action === 'analysis') await syncAnalysis(id)
      } catch (error) {
        if (error.kind === 'network' || error.kind === 'auth') throw error
        if (error.kind === 'conflict') {
          metas = null // révision périmée : on relit le cloud au prochain tour
          again = true
        } else {
          failures.push({ id, message: error.message })
          const meta = await local.getMeta(id)
          if (meta) await local.putMeta({ ...meta, error: error.message })
        }
      }
      done += 1
    }
    return failures
  }

  async function cycle() {
    setState({ status: 'syncing', error: null, progress: null })
    try {
      const failures = await reconcile()
      const pending = await countPending()
      const lastSyncAt = now()
      await local.kvSet(`lastSyncAt:${uid}`, lastSyncAt)
      retryDelay = 0
      setState({
        status: failures.length ? 'error' : pending ? 'pending' : 'synced',
        error: failures.length ? `${failures.length} régate(s) n’ont pas pu être synchronisées.` : null,
        failures,
        pending,
        lastSyncAt,
        progress: null,
        ready: true,
      })
      if (failures.length) scheduleRetry()
    } catch (error) {
      const pending = await countPending().catch(() => 0)
      if (error.kind === 'network') {
        setState({ status: state.online ? 'pending' : 'offline', pending, progress: null, error: null, ready: true })
        scheduleRetry()
      } else if (error.kind === 'auth') {
        setState({ status: 'error', pending, progress: null, error: 'Session expirée : reconnectez-vous pour reprendre la synchronisation.', ready: true })
        await onAuthError(error)
      } else {
        setState({ status: 'error', pending, progress: null, error: error.message || 'Erreur de synchronisation.', ready: true })
        scheduleRetry()
      }
    }
  }

  function syncNow() {
    if (stopped) return Promise.resolve()
    if (running) {
      again = true
      return running
    }
    running = (async () => {
      do {
        again = false
        await cycle()
      } while (again && !stopped)
    })().finally(() => {
      running = null
    })
    return running
  }

  function scheduleRetry() {
    if (stopped || retry) return
    retryDelay = Math.min(60_000, retryDelay ? retryDelay * 2 : 3000)
    retry = setTimer(() => {
      retry = null
      syncNow()
    }, retryDelay)
  }

  const trigger = (delay = 400) => {
    if (stopped || debounce) return
    debounce = setTimer(() => {
      debounce = null
      syncNow()
    }, delay)
  }

  return {
    getState: () => state,
    syncNow,
    trigger,
    setOnline(online) {
      setState({ online })
      if (online) {
        clearTimer(retry)
        retry = null
        trigger(100)
      } else if (state.status === 'pending') setState({ status: 'offline' })
    },
    start() {
      stopped = false
      countPending().then((pending) => setState({ pending, status: pending ? 'pending' : 'synced' }))
      local.kvGet(`lastSyncAt:${uid}`).then((lastSyncAt) => lastSyncAt && setState({ lastSyncAt }))
      unsubscribe = remote.subscribe(
        (list) => {
          metas = mapById(list)
          trigger(150)
        },
        (error) => {
          if (error.kind === 'auth') onAuthError(error)
          else if (error.kind !== 'network') setState({ status: 'error', error: error.message })
        },
      )
      trigger(0)
    },
    // Arrête le moteur et attend la fin de l'opération en cours (au plus `wait` ms) : plus aucune écriture ne part
    // ensuite vers le stockage local.
    async stop(wait = 8000) {
      stopped = true
      unsubscribe?.()
      clearTimer(debounce)
      clearTimer(retry)
      debounce = retry = null
      if (running) {
        let timer
        await Promise.race([running.catch(() => {}), new Promise((resolve) => (timer = setTimeout(resolve, wait)))])
        clearTimeout(timer)
      }
    },
    // Confirme, auprès du serveur, que chaque régate de l'appareil est bien enregistrée dans le cloud.
    // Renvoie { ok, unsaved } ; lève une SyncError « network » si le serveur est injoignable.
    async verifyCloud() {
      const remoteById = mapById(await (remote.listMetasFromServer ?? remote.listMetas)())
      const metaById = mapById(await local.listMeta())
      const unsaved = []
      for (const id of await local.listRaceIds()) {
        const meta = metaById.get(id)
        const doc = remoteById.get(id)
        let saved = Boolean(meta && meta.uid === uid && !meta.dirty && !meta.tombstone && !meta.error && doc)
        if (saved && !doc.deleted) {
          const same = meta.bodyHash === doc.bodyHash && meta.trackHash === doc.trackHash
          // Une révision plus récente venue d'un autre appareil n'est pas une perte : notre contenu y a déjà été envoyé.
          if (!same && !(doc.rev > meta.rev)) saved = false
        }
        if (!saved) unsaved.push(id)
      }
      for (const meta of metaById.values()) if (meta.uid === uid && meta.tombstone && !unsaved.includes(meta.id)) unsaved.push(meta.id)
      return { ok: unsaved.length === 0, unsaved }
    },
    // ----- Pour la migration -----
    async claim(id) {
      const meta = await local.getMeta(id)
      if (meta && meta.uid !== uid) return false
      await local.putMeta({ rev: 0, ...meta, id, uid, dirty: true, tombstone: false, migrating: true, localVersion: (meta?.localVersion ?? 0) + 1 })
      return true
    },
    async pushNow(id, options) {
      await ensureMetas()
      const meta = await local.getMeta(id)
      await push(id, meta, metas.get(id), options)
    },
    async findRemote(match) {
      await ensureMetas()
      return [...metas.values()].find((doc) => !doc.deleted && match(doc)) ?? null
    },
    async remoteIds() {
      await ensureMetas()
      return new Set(metas.keys())
    },
    async refreshRemote() {
      metas = null
      await ensureMetas()
    },
  }
}
