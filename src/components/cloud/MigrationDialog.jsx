import { useSync } from '../../hooks/useCloud.js'
import { dismissMigrationReport, postponeMigration, startMigration } from '../../lib/cloud/manager.js'

// Proposition de transfert des régates locales vers le compte, avec progression et compte rendu.
export default function MigrationDialog() {
  const { migration } = useSync()
  const { phase, candidates, progress, report } = migration
  if (!['proposed', 'interrupted', 'running', 'finished', 'partial'].includes(phase)) return null

  const plural = candidates > 1 ? 's' : ''
  return (
    <div className="scrim">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="migration-title">
        {(phase === 'proposed' || phase === 'interrupted') && (
          <>
            <h2 id="migration-title">{phase === 'interrupted' ? 'Reprendre le transfert ?' : 'Ajouter vos régates locales à votre compte ?'}</h2>
            <p className="dialog-message">
              {candidates} régate{plural} enregistrée{plural} en mode « sans compte » sur cet appareil {candidates > 1 ? 'ne sont' : 'n’est'} pas dans votre compte.
              Si vous le souhaitez, copiez-{candidates > 1 ? 'les' : 'la'} dans votre compte pour {candidates > 1 ? 'les' : 'la'} retrouver sur tous vos appareils.
            </p>
            <ul className="dialog-message migration-points">
              <li>C’est une copie : vos régates restent aussi dans le mode « sans compte » de cet appareil, rien n’est supprimé.</li>
              <li>Chaque fichier est relu dans le cloud et vérifié (empreinte SHA-256).</li>
              <li>Les doublons déjà présents dans votre compte sont évités.</li>
              <li>Si le transfert s’interrompt, il reprend là où il s’est arrêté.</li>
            </ul>
            <div className="dialog-actions">
              <button type="button" onClick={postponeMigration}>Plus tard</button>
              <button type="button" className="primary" onClick={startMigration} autoFocus>
                {phase === 'interrupted' ? 'Reprendre' : 'Copier dans mon compte'}
              </button>
            </div>
          </>
        )}
        {phase === 'running' && (
          <>
            <h2 id="migration-title">Transfert en cours…</h2>
            <progress className="migration-bar" max={progress?.total || 1} value={progress?.done ?? 0} />
            <p className="dialog-message">
              {progress?.done ?? 0} / {progress?.total ?? candidates}
              {progress?.name ? ` · ${progress.name}` : ''}
            </p>
            <p className="muted">Gardez cette page ouverte. En cas d’interruption, le transfert reprendra automatiquement.</p>
          </>
        )}
        {(phase === 'finished' || phase === 'partial') && report && (
          <>
            <h2 id="migration-title">{phase === 'finished' ? 'Transfert terminé' : 'Transfert incomplet'}</h2>
            <p className="dialog-message">
              {report.uploaded} régate(s) transférée(s) et vérifiée(s)
              {report.duplicates ? `, ${report.duplicates} doublon(s) déjà dans votre compte` : ''}.
            </p>
            {report.failed.length > 0 && (
              <ul className="alert">
                {report.failed.map((item) => (
                  <li key={item.id}>{item.name} : {item.message}</li>
                ))}
              </ul>
            )}
            <div className="dialog-actions">
              {report.failed.length > 0 && (
                <button type="button" onClick={startMigration}>Réessayer</button>
              )}
              <button type="button" className="primary" onClick={dismissMigrationReport} autoFocus>
                Terminer
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
