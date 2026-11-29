import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore'
import { firebaseConfig } from './config.js'

let instance

// Initialisation unique. Firestore garde un cache persistant (IndexedDB, partagé entre onglets) :
// les listes se lisent hors connexion, et la session Firebase survit à la fermeture du navigateur.
export function getFirebase() {
  if (instance) return instance
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig)
  let db
  try {
    db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
  } catch {
    db = getFirestore(app) // déjà initialisé (rechargement à chaud) ou cache persistant indisponible
  }
  instance = { app, auth: getAuth(app), db }
  return instance
}
