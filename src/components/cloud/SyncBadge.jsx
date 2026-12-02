import { useEffect, useState } from 'react'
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

// Premier chargement : tant que le premier cycle de synchronisation n'est pas terminé (sync.ready), aucun état
// intermédiaire (« Connexion… », « Synchronisation… », « en attente »…) n'est affiché : seul l'état final l'est.
// Ensuite, tous les états s'affichent normalement (synchronisation manuelle comprise).
// Garde-fou : si le premier chargement dure plus de 5 s (beaucoup de régates), l'état réel et sa progression s'affichent.
function useSyncSettled(sync) {
  const waiting = sync.status !== 'disabled' && sync.status !== 'signed-out' && !sync.ready
  const [timedOut, setTimedOut] = useState(false)
  useEffect(() => {
    setTimedOut(false)
    if (!waiting) return undefined
    const timer = setTimeout(() => setTimedOut(true), 5000)
    return () => clearTimeout(timer)
  }, [waiting])
  return !waiting || timedOut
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
  const settled = useSyncSettled(sync)
  if (sync.status === 'disabled' || sync.status === 'signed-out') return null
  if (!settled) {
    // Même forme que l'état final, texte invisible : la bannière ne change pas de taille quand elle se remplit
    return (
      <span className="sync-badge" role="status" aria-label="Synchronisation en cours">
        <i className="sync-dot sk-dot" aria-hidden="true" />
        <span aria-hidden="true">
          <span className="sk-t">Synchronisé</span>
        </span>
        {detail && (
          <small aria-hidden="true">
            <span className="sk-t">· dernière synchro à l’instant</span>
          </small>
        )}
      </span>
    )
  }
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
