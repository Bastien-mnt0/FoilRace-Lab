import {
  Bytes, collection, doc, getDoc, getDocs, getDocsFromServer, onSnapshot, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch,
} from 'firebase/firestore'
import { getFirebase } from './firebase.js'
import { joinBytes, packText, splitBytes, unpackText } from './blobs.js'
import { SyncError } from './sync.js'
import { SCHEMA_VERSION, sha256 } from './codec.js'

/*
  Adaptateur Firebase du moteur de synchronisation.

  Organisation des données (tout sous l'identifiant du compte, isolé par les règles de sécurité) :
    Firestore  users/{uid}                          profil
               users/{uid}/races/{id}               métadonnées de la régate (légères : listées en continu)
               users/{uid}/races/{id}/parts/body    paramètres, parcours, météo, notes
               users/{uid}/private/{settings|records}

*/

const NETWORK = ['unavailable', 'deadline-exceeded']
const AUTH = ['unauthenticated']
const QUOTA = ['resource-exhausted']
const DENIED = ['permission-denied']

export function classify(error) {
  if (error instanceof SyncError) return error
  const code = error?.code ?? ''
  const message = error?.message ?? String(error)
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return new SyncError('network', 'Hors connexion.', error)
  if (NETWORK.includes(code) || code.includes('network') || /network|offline|Failed to fetch/i.test(message)) {
    return new SyncError('network', 'Réseau indisponible.', error)
  }
  if (AUTH.includes(code)) return new SyncError('auth', 'Session expirée.', error)
  if (QUOTA.includes(code)) return new SyncError('quota', 'Quota de stockage cloud atteint.', error)
  if (DENIED.includes(code)) return new SyncError('permission', 'Accès refusé par les règles de sécurité.', error)
  return new SyncError('other', message, error)
}

const guard = (fn) => async (...args) => {
  try {
    return await fn(...args)
  } catch (error) {
    throw classify(error)
  }
}

const millis = (value) => (typeof value?.toMillis === 'function' ? value.toMillis() : (value ?? null))

function metaOf(snapshot) {
  const data = snapshot.data()
  const { updatedAt, deletedAt, analysisUpdatedAt, ...rest } = data
  return { ...rest, id: snapshot.id, updatedAt: millis(updatedAt) }
}

export function createRemote(uid) {
  const { db } = getFirebase()
  const racesCol = collection(db, 'users', uid, 'races')
  const raceRef = (id) => doc(db, 'users', uid, 'races', id)
  const bodyRef = (id) => doc(db, 'users', uid, 'races', id, 'parts', 'body')
  const privateRef = (name) => doc(db, 'users', uid, 'private', name)

  // ----- Fichiers : gzip + morceaux de 800 Ko dans la sous-collection « files » (aucun service payant) -----
  const filesCol = (id) => collection(db, 'users', uid, 'races', id, 'files')
  const fileDoc = (id, name) => doc(db, 'users', uid, 'races', id, 'files', name)
  const chunkDoc = (id, name, index) => doc(db, 'users', uid, 'races', id, 'files', `${name}~${index}`)

  async function upload(id, name, text, digest) {
    const { bytes, enc, size } = await packText(text)
    const chunks = splitBytes(bytes)
    const previous = await getDoc(fileDoc(id, name))
    const batch = writeBatch(db) // atomique : jamais de fichier à moitié écrit
    chunks.forEach((chunk, index) => batch.set(chunkDoc(id, name, index), { b: Bytes.fromUint8Array(chunk) }))
    for (let index = chunks.length; index < (previous.data()?.chunks ?? 0); index += 1) batch.delete(chunkDoc(id, name, index))
    batch.set(fileDoc(id, name), { name, size, stored: bytes.length, chunks: chunks.length, enc, sha256: digest ?? null, updatedAt: serverTimestamp() })
    await batch.commit()
  }

  async function download(id, name) {
    const meta = await getDoc(fileDoc(id, name))
    if (!meta.exists()) throw new SyncError('other', 'Fichier cloud introuvable.')
    const { chunks, enc, sha256: digest } = meta.data()
    const parts = await Promise.all(Array.from({ length: chunks }, (_, index) => getDoc(chunkDoc(id, name, index))))
    if (parts.some((part) => !part.exists())) throw new SyncError('integrity', 'Fichier cloud incomplet.')
    const text = await unpackText(joinBytes(parts.map((part) => part.data().b.toUint8Array())), enc)
    if (digest && (await sha256(text)) !== digest) throw new SyncError('integrity', 'Fichier cloud corrompu (empreinte invalide).')
    return text
  }

  async function removeAll(refs) {
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db)
      refs.slice(i, i + 400).forEach((reference) => batch.delete(reference))
      await batch.commit()
    }
  }

  return {
    uid,

    listMetas: guard(async () => (await getDocs(racesCol)).docs.map(metaOf)),

    // Lecture obligatoirement auprès du serveur (jamais depuis un cache) : sert à confirmer qu'une sauvegarde est
    // bien dans le cloud avant de supprimer les données de l'appareil. Hors connexion, elle échoue.
    listMetasFromServer: guard(async () => (await getDocsFromServer(racesCol)).docs.map(metaOf)),

    // Flux temps réel : un changement fait sur un autre appareil arrive ici en quelques secondes.
    subscribe(onMetas, onError) {
      return onSnapshot(
        racesCol,
        (snapshot) => onMetas(snapshot.docs.map(metaOf)),
        (error) => onError(classify(error)),
      )
    },

    readRace: guard(async (id) => {
      const [meta, body, trackJson] = await Promise.all([getDoc(raceRef(id)), getDoc(bodyRef(id)), download(id, 'track.json')])
      if (!meta.exists() || !body.exists()) throw new SyncError('other', 'Régate incomplète dans le cloud.')
      return { doc: metaOf(meta), bodyJson: body.data().json, trackJson }
    }),

    putTrack: guard((id, json, digest) => upload(id, 'track.json', json, digest)),
    putGpx: guard((id, text, sha) => upload(id, 'original.gpx', text, sha)),

    // Écriture protégée par la révision attendue : si un autre appareil est passé avant, on lève « conflict ».
    writeRace: guard((id, data, bodyJson, { expectedRev }) =>
      runTransaction(db, async (tx) => {
        const snapshot = await tx.get(raceRef(id))
        const current = snapshot.exists() ? snapshot.data() : null
        const actual = current?.rev ?? 0
        if (actual !== expectedRev) throw new SyncError('conflict', 'Révision périmée.')
        const rev = actual + 1
        tx.set(raceRef(id), {
          ...data,
          rev,
          analysisKey: current?.analysisKey ?? null,
          analysisVersion: current?.analysisVersion ?? null,
          summary: current?.summary ?? null,
          updatedAt: serverTimestamp(),
        })
        tx.set(bodyRef(id), { json: bodyJson, hash: data.bodyHash, rev })
        return { rev }
      }),
    ),

    // Suppression : le contenu disparaît, une pierre tombale reste pour informer les autres appareils.
    deleteRace: guard(async (id) => {
      await runTransaction(db, async (tx) => {
        const snapshot = await tx.get(raceRef(id))
        const rev = (snapshot.exists() ? snapshot.data().rev ?? 0 : 0) + 1
        tx.set(raceRef(id), { schema: SCHEMA_VERSION, id, deleted: true, rev, modifiedAt: Date.now(), updatedAt: serverTimestamp() })
        tx.delete(bodyRef(id))
      })
      await removeAll((await getDocs(filesCol(id))).docs.map((snapshot) => snapshot.ref))
    }),

    readGpx: guard((id) => download(id, 'original.gpx')),

    // Relit les fichiers depuis le cloud et compare les empreintes SHA-256.
    verify: guard(async (id, expected) => {
      if ((await sha256(await download(id, 'original.gpx'))) !== expected.gpxSha256) throw new SyncError('integrity', 'Le fichier GPX reçu par le cloud diffère de l’original.')
      if ((await sha256(await download(id, 'track.json'))) !== expected.trackHash) throw new SyncError('integrity', 'La trace reçue par le cloud diffère de l’original.')
    }),

    putAnalysis: guard(async (id, json, { key, version, summary }) => {
      await upload(id, 'analysis.json', json)
      await updateDoc(raceRef(id), { analysisKey: key, analysisVersion: version, summary, analysisUpdatedAt: serverTimestamp() })
    }),
    readAnalysis: guard((id) => download(id, 'analysis.json')),

    // ----- Compte -----

    // Crée le profil à la première connexion, le met à jour ensuite. Renvoie true à la création.
    ensureProfile: guard(async (user) => {
      const reference = doc(db, 'users', uid)
      const profile = { displayName: user.name, email: user.email, photoURL: user.photo, lastLoginAt: serverTimestamp() }
      if ((await getDoc(reference)).exists()) {
        await updateDoc(reference, profile)
        return false
      }
      await setDoc(reference, { ...profile, schema: SCHEMA_VERSION, createdAt: serverTimestamp() })
      return true
    }),

    getPrivate: guard(async (name) => {
      const snapshot = await getDoc(privateRef(name))
      return snapshot.exists() ? snapshot.data() : null
    }),
    setPrivate: guard((name, data) => setDoc(privateRef(name), data)),

    // Suppression complète : fichiers, régates, préférences et profil.
    purgeAll: guard(async () => {
      const races = await getDocs(racesCol)
      for (let i = 0; i < races.docs.length; i += 200) {
        const refs = []
        for (const snapshot of races.docs.slice(i, i + 200)) {
          refs.push(...(await getDocs(filesCol(snapshot.id))).docs.map((file) => file.ref), bodyRef(snapshot.id), snapshot.ref)
        }
        await removeAll(refs)
      }
      const batch = writeBatch(db)
      for (const name of ['settings', 'records']) batch.delete(privateRef(name))
      batch.delete(doc(db, 'users', uid))
      await batch.commit()
    }),
  }
}
