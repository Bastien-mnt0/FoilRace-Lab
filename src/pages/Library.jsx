import { useCallback, useEffect, useMemo, useState } from 'react'
import TracePreview from '../components/TracePreview.jsx'
import Icon from '../components/ui/Icon.jsx'
import { LibrarySkeleton, SkWait } from '../components/ui/Skeleton.jsx'
import { useSkeletonGate } from '../hooks/useSkeletonGate.js'
import CloudBanner from '../components/cloud/CloudBanner.jsx'
import SyncBadge, { formatSince } from '../components/cloud/SyncBadge.jsx'
import { useAuth, useSettings, useSync } from '../hooks/useCloud.js'
import { loadLibrary } from '../lib/cloud/library.js'
import { downloadGpxOriginal, syncNow } from '../lib/cloud/manager.js'
import { updateSettings } from '../lib/cloud/settings.js'
import { cloudConfigured } from '../lib/cloud/config.js'
import { downloadBlob } from '../lib/files.js'
import { askConfirm } from '../lib/dialog.js'
import { notify } from '../lib/notify.js'
import { deleteRace, subscribeChanges } from '../lib/storage.js'
import { formatDate, formatDistance, formatDuration, formatSpeed } from '../lib/format.js'

const SORTS = {
  'date-desc': ['Plus récentes', (a, b) => b.date - a.date],
  'date-asc': ['Plus anciennes', (a, b) => a.date - b.date],
  'duration-desc': ['Durée', (a, b) => b.overview.duration - a.overview.duration],
  'distance-desc': ['Distance', (a, b) => b.overview.distance - a.overview.distance],
  'speed-desc': ['Vitesse max', (a, b) => b.overview.maxSpeed - a.overview.maxSpeed],
  'perf-desc': ['Performance (meilleure 10 s)', (a, b) => (b.summary?.best10 ?? -1) - (a.summary?.best10 ?? -1)],
}
const FILTERS = {
  all: 'Toutes',
  synced: 'Synchronisées',
  pending: 'En attente',
  local: 'Sur cet appareil seulement',
  analyzed: 'Déjà analysées',
}
const SYNC_LABEL = { synced: 'Synchronisée', pending: 'En attente', local: 'Locale', error: 'Erreur' }

const normalize = (text) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

export default function Library() {
  const { user } = useAuth()
  const sync = useSync()
  const settings = useSettings()
  const [items, setItems] = useState(null)
  const [query, setQuery] = useState('')
  const [year, setYear] = useState('all')
  const { librarySort: sort, libraryFilter: filter } = settings
  const gate = useSkeletonGate(items === null)

  const refresh = useCallback(() => loadLibrary(user?.uid ?? null).then(setItems).catch(() => setItems([])), [user?.uid])
  useEffect(() => {
    refresh()
  }, [refresh, sync.lastSyncAt, sync.status])
  useEffect(() => {
    let timer = 0
    const stop = subscribeChanges(() => {
      clearTimeout(timer)
      timer = setTimeout(refresh, 250)
    })
    return () => {
      stop()
      clearTimeout(timer)
    }
  }, [refresh])

  const years = useMemo(() => [...new Set((items ?? []).map((item) => new Date(item.date).getFullYear()))].sort((a, b) => b - a), [items])

  const shown = useMemo(() => {
    const needle = normalize(query.trim())
    const compare = (SORTS[sort] ?? SORTS['date-desc'])[1]
    return (items ?? [])
      .filter((item) => !needle || normalize(`${item.name} ${item.fileName ?? ''}`).includes(needle))
      .filter((item) => year === 'all' || new Date(item.date).getFullYear() === Number(year))
      .filter((item) => {
        if (filter === 'synced') return item.sync === 'synced'
        if (filter === 'pending') return item.sync === 'pending' || item.sync === 'error'
        if (filter === 'local') return item.sync === 'local'
        if (filter === 'analyzed') return Boolean(item.summary)
        return true
      })
      .sort(compare)
  }, [items, query, year, filter, sort])

  const download = async (item) => {
    try {
      const { text, origin } = await downloadGpxOriginal(item.id)
      const base = (item.fileName ?? item.name).replace(/\.gpx$/i, '').replace(/[^\p{L}\p{N}._ -]+/gu, '_')
      downloadBlob(text, `${base}.gpx`, 'application/gpx+xml')
      if (origin === 'generated') notify('Fichier d’origine indisponible : GPX reconstruit depuis la trace.', 'success', 6000)
    } catch {
      notify('Le téléchargement a échoué.', 'error')
    }
  }

  const remove = async (item) => {
    const confirmed = await askConfirm({
      title: 'Supprimer cette régate ?',
      message: user
        ? `« ${item.name} » sera supprimée de cet appareil et de votre compte (trace, fichier GPX et analyse). Cette action est irréversible.`
        : `« ${item.name} » sera supprimée définitivement. Cette action est irréversible.`,
      confirm: 'Supprimer',
      danger: true,
    })
    if (!confirmed) return
    try {
      await deleteRace(item.id)
      notify(`« ${item.name} » supprimée.`)
      refresh()
    } catch {
      notify('La suppression a échoué.', 'error')
    }
  }

  if (gate) return gate === 'show' ? <LibrarySkeleton /> : <SkWait />

  return (
    <div className="library">
      <header className="page-head">
        <div>
          <p className="eyebrow">Espace personnel</p>
          <h1>Bibliothèque</h1>
          <p className="muted library-sub">
            {`${items.length} régate${items.length > 1 ? 's' : ''}`}
            {user && ` · dernière synchronisation ${formatSince(sync.lastSyncAt)}`}
          </p>
        </div>
        {user && (
          <button type="button" onClick={() => syncNow()} disabled={sync.status === 'syncing' || sync.status === 'offline'}>
            <Icon name="refresh" size={18} /> Synchroniser
          </button>
        )}
      </header>

      {cloudConfigured && (user ? <SyncBadge detail /> : <CloudBanner compact />)}
      {user && sync.status === 'error' && sync.error && <p className="alert" role="alert">{sync.error}</p>}

      <div className="library-tools" role="search">
        <label className="search">
          <Icon name="search" size={18} />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher une régate" aria-label="Rechercher une régate" />
        </label>
        <select value={filter} onChange={(event) => updateSettings({ libraryFilter: event.target.value })} aria-label="Filtrer">
          {Object.entries(FILTERS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        {years.length > 1 && (
          <select value={year} onChange={(event) => setYear(event.target.value)} aria-label="Année">
            <option value="all">Toutes les années</option>
            {years.map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        )}
        <select value={sort} onChange={(event) => updateSettings({ librarySort: event.target.value })} aria-label="Trier">
          {Object.entries(SORTS).map(([value, [label]]) => (
            <option key={value} value={value}>Trier : {label}</option>
          ))}
        </select>
      </div>
      {sort === 'perf-desc' && items?.some((item) => !item.summary) && (
        <p className="muted fineprint">La performance n’est connue que pour les régates dont l’analyse a déjà été ouverte.</p>
      )}

      {items && shown.length === 0 && (
        <div className="empty">
          <p>{items.length ? 'Aucune régate ne correspond à cette recherche.' : 'Votre bibliothèque est vide.'}</p>
          <a className="btn" href="#/">Importer une trace GPX</a>
        </div>
      )}

      <ul className="library-list">
        {shown.map((item) => (
          <li key={item.id} className="library-item card">
            <TracePreview points={item.preview} />
            <div className="library-main">
              <h3>
                <a className="stretched" href={`#/race/${item.id}`}>{item.name}</a>
              </h3>
              <p className="muted">
                {formatDate(item.date)} · {formatDistance(item.overview.distance)} · {formatDuration(item.overview.duration)}
              </p>
              <p className="library-metrics">
                <span>V. max {formatSpeed(item.overview.maxSpeed)}</span>
                {item.summary?.best10 != null && <span>10 s {formatSpeed(item.summary.best10)}</span>}
                {item.summary?.tacks != null && <span>{item.summary.tacks} virements · {item.summary.gybes} empannages</span>}
              </p>
            </div>
            <div className="library-side">
              {cloudConfigured && (
                <span className={`chip ${item.sync}`} title={item.syncError ?? (item.syncedAt ? `Synchronisée ${formatSince(item.syncedAt)}` : undefined)}>
                  {SYNC_LABEL[item.sync]}
                </span>
              )}
              <div className="library-actions">
                <button type="button" className="icon-button" onClick={() => download(item)} aria-label={`Télécharger le GPX de ${item.name}`} title="Télécharger le GPX">
                  <Icon name="download" size={18} />
                </button>
                <button type="button" className="icon-button danger" onClick={() => remove(item)} aria-label={`Supprimer ${item.name}`} title="Supprimer">
                  <Icon name="trash" size={18} />
                </button>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
