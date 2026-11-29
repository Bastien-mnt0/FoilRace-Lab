// Configuration Firebase : valeurs publiques (identifiants de projet), lues depuis .env.
// Ce ne sont pas des secrets : la protection des données repose sur les règles Firestore.
const env = import.meta.env ?? {}

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
}

// Sans configuration, l'application fonctionne comme avant, en local uniquement.
export const cloudConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId,
)
