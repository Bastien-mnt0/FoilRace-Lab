import GoogleButton from './GoogleButton.jsx'
import SyncBadge from './SyncBadge.jsx'
import Icon from '../ui/Icon.jsx'
import { useAuth, useSync } from '../../hooks/useCloud.js'
import { syncNow } from '../../lib/cloud/manager.js'

// Invitation à se connecter (déconnecté) ou état de synchronisation (connecté).
export default function CloudBanner({ compact = false }) {
  const auth = useAuth()
  const sync = useSync()
  if (auth.status === 'disabled' || auth.status === 'loading') return null

  if (auth.status === 'signed-out') {
    return (
      <aside className={`cloud-banner${compact ? ' compact' : ''}`}>
        <Icon name="cloud" size={compact ? 20 : 24} />
        <div>
          <strong>{auth.expired ? 'Session expirée' : 'Utilisation sans compte : données uniquement sur cet appareil'}</strong>
          <p className="muted">
            {auth.error ||
              'Vos régates sont enregistrées dans ce navigateur, sans synchronisation : elles ne sont pas disponibles sur vos autres appareils. Connectez-vous avec Google pour les sauvegarder dans le cloud ; rien n’est transféré sans votre accord.'}{' '}
            <a href="/confidentialite.html">Données et confidentialité</a>
          </p>
        </div>
        <GoogleButton />
      </aside>
    )
  }

  const retryable = sync.status === 'error' || sync.status === 'pending' || sync.status === 'offline'
  return (
    <aside className="cloud-banner compact">
      <Icon name={sync.status === 'offline' ? 'cloud-off' : 'cloud'} size={20} />
      <div>
        <SyncBadge detail />
        {sync.error && <p className="muted">{sync.error}</p>}
      </div>
      {retryable && (
        <button type="button" onClick={() => syncNow()} disabled={sync.status === 'offline'}>
          <Icon name="refresh" size={16} /> Réessayer
        </button>
      )}
    </aside>
  )
}
