import { cloudConfigured } from './config.js'

/*
  Authentification Google (Firebase Authentication).
  Petit store observable, utilisable avec useSyncExternalStore. Le SDK Firebase est chargé à la demande :
  sans configuration, il n'est jamais téléchargé.

  Aucun mot de passe ni jeton n'est manipulé ici : Firebase gère la session (IndexedDB) et son renouvellement.
  Les accès aux données reposent sur l'identifiant `uid` vérifié par les règles de sécurité côté serveur,
  jamais sur l'adresse e-mail reçue par le client.
*/

let state = {
  status: cloudConfigured ? 'loading' : 'disabled', // disabled | loading | signed-out | signed-in
  user: null, // { uid, name, email, photo }
  busy: false,
  error: '',
  expired: false,
}
const listeners = new Set()
const setState = (patch) => {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}
export const getAuthState = () => state
export const subscribeAuth = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const MESSAGES = {
  'auth/popup-closed-by-user': '', // l'utilisateur a fermé la fenêtre : pas une erreur
  'auth/cancelled-popup-request': '',
  'auth/popup-blocked': 'La fenêtre de connexion a été bloquée par le navigateur. Autorisez les pop-ups puis réessayez.',
  'auth/network-request-failed': 'Connexion impossible : vérifiez votre accès à Internet.',
  'auth/too-many-requests': 'Trop de tentatives. Patientez quelques minutes avant de réessayer.',
  'auth/user-disabled': 'Ce compte a été désactivé.',
  'auth/unauthorized-domain': 'Ce site n’est pas autorisé pour la connexion Google (domaine absent des domaines autorisés Firebase).',
  'auth/operation-not-allowed': 'La connexion Google n’est pas activée dans la console Firebase.',
  'auth/account-exists-with-different-credential': 'Un compte existe déjà avec cette adresse, via un autre mode de connexion.',
  'auth/user-token-expired': 'Votre session a expiré. Reconnectez-vous.',
  'auth/requires-recent-login': 'Par sécurité, reconnectez-vous avant cette opération.',
  'auth/internal-error': 'Erreur interne du service de connexion. Réessayez dans un instant.',
}
export const describeAuthError = (error) =>
  error?.code in MESSAGES ? MESSAGES[error.code] : 'La connexion a échoué. Réessayez dans un instant.'

let ready
let wasSignedIn = false
let leaving = false
let sdk

async function load() {
  sdk ??= Promise.all([import('./firebase.js'), import('firebase/auth')]).then(([{ getFirebase }, auth]) => ({
    ...auth,
    auth: getFirebase().auth,
  }))
  return sdk
}

const toUser = (user) => ({
  uid: user.uid,
  name: user.displayName || user.email?.split('@')[0] || 'Compétiteur',
  email: user.email ?? '',
  photo: user.photoURL ?? '',
})

export function initAuth() {
  if (!cloudConfigured || ready) return ready
  ready = (async () => {
    const { auth, onAuthStateChanged, getRedirectResult } = await load()
    // Retour d'une connexion par redirection (navigateurs qui bloquent les pop-ups).
    getRedirectResult(auth).catch((error) => setState({ error: describeAuthError(error), busy: false }))
    onAuthStateChanged(
      auth,
      (user) => {
        if (user) {
          wasSignedIn = true
          setState({ status: 'signed-in', user: toUser(user), busy: false, expired: false, error: '' })
        } else {
          // Déconnexion non demandée alors qu'une session existait : jeton révoqué ou expiré.
          const expired = wasSignedIn && !leaving
          wasSignedIn = false
          leaving = false
          setState({
            status: 'signed-out',
            user: null,
            busy: false,
            expired,
            error: expired ? 'Votre session a expiré. Reconnectez-vous pour reprendre la synchronisation.' : state.error,
          })
        }
      },
      (error) => setState({ status: 'signed-out', error: describeAuthError(error) }),
    )
  })()
  return ready
}

export async function signInWithGoogle() {
  if (!cloudConfigured || state.busy) return
  setState({ busy: true, error: '', expired: false })
  try {
    const { auth, GoogleAuthProvider, signInWithPopup, signInWithRedirect } = await load()
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })
    try {
      await signInWithPopup(auth, provider)
    } catch (error) {
      const fallback = ['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported']
      if (!fallback.includes(error.code)) throw error
      await signInWithRedirect(auth, provider) // la page quitte l'application, puis revient connectée
      return
    }
  } catch (error) {
    setState({ busy: false, error: describeAuthError(error) })
  }
  setState({ busy: false })
}

export async function signOutUser() {
  const { auth, signOut } = await load()
  leaving = true
  await signOut(auth)
}

// Renouvelle le jeton de session ; si le compte n'est plus valide, déconnecte proprement.
export async function refreshSession() {
  const { auth } = await load()
  try {
    await auth.currentUser?.getIdToken(true)
    return true
  } catch (error) {
    if (error.code !== 'auth/network-request-failed') await signOutUser().catch(() => {})
    return false
  }
}

// Opérations sensibles (suppression du compte) : exigent une connexion récente.
export async function reauthenticate() {
  const { auth, GoogleAuthProvider, reauthenticateWithPopup } = await load()
  await reauthenticateWithPopup(auth.currentUser, new GoogleAuthProvider())
}

export async function deleteAuthUser() {
  const { auth, deleteUser } = await load()
  leaving = true
  await deleteUser(auth.currentUser)
}
