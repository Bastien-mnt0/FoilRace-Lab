import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore, initializeFirestore, memoryLocalCache } from 'firebase/firestore'
import { firebaseConfig } from './config.js'

let instance

// Initialisation unique. Le cache Firestore reste en MÉMOIRE : le cache hors connexion de l'application est la base
// locale du compte (voir db.js), qui est supprimée à la déconnexion. Un cache persistant de Firestore y laisserait
// des copies des régates. La session Firebase (jeton) survit, elle, à la fermeture du navigateur.
export function getFirebase() {
  if (instance) return instance
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig)
  let db
  try {
    db = initializeFirestore(app, { localCache: memoryLocalCache() })
  } catch {
    db = getFirestore(app) // déjà initialisé (rechargement à chaud)
  }
  instance = { app, auth: getAuth(app), db }
  return instance
}
