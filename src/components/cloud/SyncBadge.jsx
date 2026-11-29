import { useSync } from '../../hooks/useCloud.js'
import Icon from '../ui/Icon.jsx'

const LABELS = {
  starting: 'Connexion au compte…',
  synced: 'Synchronisé',
  syncing: 'Synchronisation en cours…',
  pending: 'Modifications en attente',
  offline: 'Hors ligne · modifications en attente',
  error: 'Erreur de synchronisation',
}

export function formatSince(timestamp) {
  if (!timestamp) return 'jamais'
  const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000))
  if (seconds < 45) return 'à l’instant'
  if (seconds < 3600) return `il y a ${Math.round(seconds / 60)} min`
  if (seconds < 86400) return `il y a ${Math.round(seconds / 3600)} h`
  return new Date(timestamp).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

// État de synchronisation : pastille de couleur + libellé, toujours explicite (jamais la couleur seule).
export default function SyncBadge({ detail = false }) {
  const sync = useSync()
  if (sync.status === 'disabled' || sync.status === 'signed-out') return null
  const label = LABELS[sync.status] ?? ''
  const progress = sync.status === 'syncing' && sync.progress ? ` (${sync.progress.done}/${sync.progress.total})` : ''
  const count = sync.status === 'pending' || sync.status === 'offline' ? ` · ${sync.pending}` : ''
  return (
    <span className={`sync-badge ${sync.status}`} role="status" title={sync.error ?? undefined}>
      <i className="sync-dot" aria-hidden="true" />
      <span>
        {label}
        {progress}
        {count}
      </span>
      {detail && sync.lastSyncAt && <small>· dernière synchro {formatSince(sync.lastSyncAt)}</small>}
      {sync.status === 'error' && <Icon name="alert" size={14} />}
    </span>
  )
}
