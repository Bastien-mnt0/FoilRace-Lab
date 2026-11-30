import { signOut } from './manager.js'
import { askConfirm } from '../dialog.js'
import { notify } from '../notify.js'

const REASONS = {
  offline: 'La connexion au cloud est impossible : la sauvegarde de vos régates n’a pas pu être confirmée.',
  unsynced: (count) => `${count} régate${count > 1 ? 's ne sont' : ' n’est'} pas encore enregistrée${count > 1 ? 's' : ''} dans le cloud.`,
  error: 'La sauvegarde de vos régates dans le cloud n’a pas pu être confirmée.',
  'not-ready': 'La synchronisation n’a pas encore démarré : la sauvegarde de vos régates n’a pas pu être confirmée.',
}

// Déconnexion depuis l'interface. Les données de l'appareil ne sont supprimées qu'après confirmation de la sauvegarde
// cloud ; sinon l'utilisateur choisit explicitement de rester connecté (rien n'est supprimé) ou de tout supprimer.
export async function logout() {
  const result = await signOut()
  if (result.ok) {
    notify('Déconnecté. Les données de ce compte ont été supprimées de cet appareil ; elles restent disponibles dans le cloud.', 'success', 7000)
    return
  }
  if (result.reason === 'busy') return
  if (result.reason === 'signout-failed') {
    notify('La déconnexion a échoué. Vous restez connecté et aucune donnée n’a été supprimée.', 'error', 8000)
    return
  }
  const why = typeof REASONS[result.reason] === 'function' ? REASONS[result.reason](result.count) : (REASONS[result.reason] ?? REASONS.error)
  const force = await askConfirm({
    title: 'Déconnexion impossible pour l’instant',
    message: `${why} Pour ne rien perdre, vous restez connecté : rien n’a été supprimé. Réessayez une fois la connexion rétablie. Vous pouvez aussi vous déconnecter quand même : les régates non sauvegardées seront alors supprimées de cet appareil, définitivement.`,
    confirm: 'Me déconnecter et supprimer',
    cancel: 'Rester connecté',
    danger: true,
  })
  if (force) {
    const forced = await signOut({ force: true })
    if (forced.ok) notify('Déconnecté. Les données de cet appareil ont été supprimées.', 'success', 7000)
    else notify('La déconnexion a échoué. Vous restez connecté.', 'error', 8000)
  }
}
