import { useEffect, useState } from 'react'
import { Avatar } from '../components/cloud/AccountMenu.jsx'
import GoogleButton from '../components/cloud/GoogleButton.jsx'
import SyncBadge, { formatSince } from '../components/cloud/SyncBadge.jsx'
import Stat from '../components/Stat.jsx'
import Icon from '../components/ui/Icon.jsx'
import { Deferred, RecordsSkeleton } from '../components/ui/Skeleton.jsx'
import { useAuth, useSync } from '../hooks/useCloud.js'
import { cloudConfigured } from '../lib/cloud/config.js'
import { loadLibrary } from '../lib/cloud/library.js'
import { deleteAccount, exportAccountData, refreshMigration, startMigration, syncNow } from '../lib/cloud/manager.js'
import { logout } from '../lib/cloud/logout.js'
import { computeRecords } from '../lib/cloud/summary.js'
import { downloadBlob, PRIVACY_NOTE } from '../lib/files.js'
import { askText } from '../lib/dialog.js'
import { notify } from '../lib/notify.js'
import { formatDate, formatDistance, formatDuration, formatSpeed } from '../lib/format.js'

const RECORDS = [
  ['maxSpeed', formatSpeed],
  ['best10', formatSpeed],
  ['longestDistance', formatDistance],
  ['longestSession', formatDuration],
  ['vmgUp', formatSpeed],
  ['vmgDown', formatSpeed],
]

export default function Account() {
  const { status, user, error } = useAuth()
  const sync = useSync()
  const [records, setRecords] = useState(undefined) // undefined : lecture en cours ; null : indisponible
  const [busy, setBusy] = useState('')

  useEffect(() => {
    loadLibrary(user?.uid ?? null).then((items) => setRecords(computeRecords(items)), () => setRecords(null))
  }, [user?.uid, sync.lastSyncAt])

  const exportData = async () => {
    setBusy('export')
    try {
      const json = await exportAccountData()
      downloadBlob(json, `foilrace-lab-donnees-${new Date().toISOString().slice(0, 10)}.json`, 'application/json')
      notify(`Export de vos données téléchargé. Il contient aussi votre nom et votre e-mail. ${PRIVACY_NOTE}`, 'success', 9000)
    } catch {
      notify('L’export a échoué.', 'error')
    }
    setBusy('')
  }

  const remove = async () => {
    const typed = await askText({
      title: 'Supprimer mon compte et mes données cloud',
      label: 'Tapez SUPPRIMER pour confirmer. Régates, fichiers GPX, analyses, records et profil seront effacés du cloud, définitivement. Les copies présentes sur cet appareil passeront dans le mode « sans compte » (elles ne sont pas supprimées).',
      confirm: 'Supprimer définitivement',
      maxLength: 12,
    })
    if (typed !== 'SUPPRIMER') return
    setBusy('delete')
    try {
      await deleteAccount()
      notify('Compte et données cloud supprimés. Les copies de cet appareil sont conservées dans le mode sans compte.', 'success', 8000)
      window.location.hash = '#/'
    } catch (failure) {
      notify(failure?.code === 'auth/popup-closed-by-user' ? 'Suppression annulée.' : 'La suppression a échoué : reconnectez-vous puis réessayez.', 'error', 8000)
    }
    setBusy('')
  }

  if (!cloudConfigured) {
    return (
      <div className="account">
        <header className="page-head"><div><p className="eyebrow">Compte</p><h1>Synchronisation non configurée</h1></div></header>
        <p className="muted">
          Les comptes et la sauvegarde cloud ne sont pas activés sur ce déploiement. Vos régates restent enregistrées dans ce navigateur.
          L’administrateur doit renseigner les variables <code>VITE_FIREBASE_*</code> (voir docs/cloud-setup.md).
        </p>
      </div>
    )
  }

  if (status !== 'signed-in') {
    return (
      <div className="account">
        <header className="page-head"><div><p className="eyebrow">Compte</p><h1>Se connecter</h1></div></header>
        {error && <p className="alert" role="alert">{error}</p>}
        <p className="muted">Vous utilisez l’application sans compte : vos régates sont enregistrées uniquement sur cet appareil et ne sont pas synchronisées. Connectez-vous pour sauvegarder vos régates dans votre espace personnel et les retrouver sur tous vos appareils.</p>
        <GoogleButton />
        <p className="muted fineprint">En vous connectant, vos régates (traces GPS horodatées comprises), votre nom, votre e-mail et votre photo Google sont enregistrés dans votre espace personnel. <a href="/confidentialite.html">Politique de confidentialité</a></p>
      </div>
    )
  }

  return (
    <div className="account">
      <header className="page-head"><div><p className="eyebrow">Compte</p><h1>Mon compte</h1></div></header>

      <section className="card pad account-card">
        <Avatar user={user} size={64} />
        <div>
          <h2>{user.name}</h2>
          <p className="muted">{user.email}</p>
          <p className="muted fineprint">Connecté avec Google · identifiant {user.uid.slice(0, 6)}…</p>
        </div>
        <button type="button" onClick={() => logout()} disabled={sync.leaving}><Icon name="logout" size={18} /> {sync.leaving ? 'Déconnexion…' : 'Se déconnecter'}</button>
      </section>

      <section className="card pad">
        <h2>Synchronisation</h2>
        <p><SyncBadge detail /></p>
        {sync.error && <p className="alert">{sync.error}</p>}
        <p className="muted">Dernière synchronisation : {formatSince(sync.lastSyncAt)}. Vos régates se mettent à jour automatiquement sur tous vos appareils ; hors connexion, vos modifications attendent le retour du réseau.</p>
        <div className="account-actions">
          <button type="button" onClick={() => syncNow()} disabled={sync.status === 'syncing' || sync.status === 'offline'}><Icon name="refresh" size={18} /> Synchroniser maintenant</button>
          {sync.migration.candidates > 0 && (
            <button type="button" className="primary" onClick={async () => { await refreshMigration(); startMigration() }} disabled={sync.migration.phase === 'running'}>
              Copier {sync.migration.candidates} régate(s) du mode sans compte dans mon compte
            </button>
          )}
        </div>
      </section>

      {records === undefined && (
        <Deferred>
          <RecordsSkeleton />
        </Deferred>
      )}
      {records && records.count > 0 && (
        <section className="card pad">
          <h2>Statistiques et records</h2>
          <div className="stats three">
            <Stat label="Régates" value={String(records.count)} />
            <Stat label="Distance cumulée" value={formatDistance(records.totalDistance)} />
            <Stat label="Temps sur l’eau" value={formatDuration(records.totalDuration)} />
          </div>
          <ul className="records">
            {RECORDS.map(([key, format]) => records[key] && (
              <li key={key}>
                <span>{records[key].label}</span>
                <strong>{format(records[key].value)}</strong>
                <a href={`#/race/${records[key].raceId}`}>{records[key].name} · {formatDate(records[key].date)}</a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card pad">
        <h2>Mes données</h2>
        <p className="muted">Téléchargez tout votre espace personnel : profil, préférences, records, et pour chaque régate ses paramètres, sa trace, son GPX d’origine et son analyse.</p>
        <div className="account-actions">
          <button type="button" onClick={exportData} disabled={busy === 'export'}><Icon name="download" size={18} /> {busy === 'export' ? 'Préparation…' : 'Exporter mes données'}</button>
        </div>
      </section>

      <section className="card pad danger-zone">
        <h2>Zone sensible</h2>
        <p className="muted">Supprime votre compte et toutes vos données cloud. Les copies présentes sur cet appareil restent disponibles en mode sans compte.</p>
        <button type="button" className="danger-solid" onClick={remove} disabled={busy === 'delete'}>
          <Icon name="trash" size={18} /> {busy === 'delete' ? 'Suppression…' : 'Supprimer mon compte et mes données'}
        </button>
      </section>
    </div>
  )
}
