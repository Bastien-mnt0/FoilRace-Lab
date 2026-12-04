import { useEffect, useRef, useState } from 'react'
import ImportZone from '../components/ImportZone.jsx'
import Stat from '../components/Stat.jsx'
import TracePreview from '../components/TracePreview.jsx'
import DemoRace from '../components/DemoRace.jsx'
import Icon from '../components/ui/Icon.jsx'
import { DashboardSkeleton, SkWait } from '../components/ui/Skeleton.jsx'
import { useSkeletonGate } from '../hooks/useSkeletonGate.js'
import RaceActions from '../components/RaceActions.jsx'
import CloudBanner from '../components/cloud/CloudBanner.jsx'
import { useAuth } from '../hooks/useCloud.js'
import { isVisible } from '../lib/cloud/library.js'
import { local } from '../lib/cloud/local.js'
import { cloudConfigured } from '../lib/cloud/config.js'
import { exportRace, PRIVACY_NOTE } from '../lib/files.js'
import { notify } from '../lib/notify.js'
import { duplicateRace } from '../lib/race.js'
import { importGpx, isAbort } from '../lib/importer.js'
import { readFileText } from '../lib/fileRead.js'
import { deleteRace, getRace, listRaceHeads, saveRace, subscribeChanges } from '../lib/storage.js'
import { loadDemo } from '../lib/demo.js'
import { askConfirm, askText } from '../lib/dialog.js'
import {
  formatClock,
  formatDate,
  formatDistance,
  formatDuration,
  formatSpeed,
} from '../lib/format.js'

const IMPORT_PHASES = {
  read: 'Lecture du fichier…',
  parse: 'Analyse de la trace',
  stats: 'Calcul des statistiques…',
}

export default function Dashboard() {
  const [races, setRaces] = useState(null)
  const [errors, setErrors] = useState([])
  const [busy, setBusy] = useState(false)
  const [demo, setDemo] = useState(null)
  const [progress, setProgress] = useState(null) // import en cours : { name, index, total, phase, value }
  const mounted = useRef(true)
  const cancel = useRef(null)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const { user } = useAuth()
  const uid = user?.uid ?? null
  // Squelette seulement si la lecture des régates est lente (sinon la liste s'affiche directement)
  const gate = useSkeletonGate(races === null)

  // Les régates d'un autre compte, restées en cache sur cet appareil, ne sont pas affichées.
  const refresh = () =>
    Promise.all([listRaceHeads(), local.listMeta()])
      .then(([all, metas]) => {
        const byId = new Map(metas.map((meta) => [meta.id, meta]))
        setRaces(all.filter((race) => isVisible(byId.get(race.id), uid)))
      })
      .catch(() => {
        setRaces([])
        setErrors(['Le stockage local du navigateur est indisponible.'])
      })

  useEffect(() => {
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid])

  // L'exemple ne s'affiche que sur l'écran vide : inutile de le télécharger quand des régates existent.
  const noRaces = races?.length === 0
  useEffect(() => {
    if (noRaces) loadDemo().then(setDemo)
  }, [noRaces])

  // Régates arrivées d'un autre appareil (synchronisation) ou d'un autre onglet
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid])

  // Ouvre l'exemple réel dans l'analyse complète. Une copie déjà enregistrée n'est jamais écrasée.
  const openDemo = async () => {
    setBusy(true)
    try {
      if (!(await getRace(demo.race.id))) await saveRace(demo.race)
      window.location.hash = `#/race/${demo.race.id}`
    } catch {
      setErrors(["Impossible d'ouvrir l'exemple (stockage local indisponible)."])
    }
    setBusy(false)
  }

  // Restaure une sauvegarde JSON FoilRace Lab (validée, anciennes versions migrées).
  const restoreBackup = async (file) => {
    const { parseBackup, MAX_BACKUP_SIZE } = await import('../lib/backup.js')
    if (file.size > MAX_BACKUP_SIZE) throw new Error('Fichier trop volumineux.')
    let race = parseBackup(await readFileText(file))
    const existing = await getRace(race.id)
    if (
      existing &&
      !(await askConfirm({
        title: 'Cette régate existe déjà',
        message: `« ${existing.name} » est déjà enregistrée. Remplacer la version enregistrée, ou restaurer la sauvegarde comme nouvelle copie ?`,
        confirm: 'Remplacer',
        cancel: 'Créer une copie',
        danger: true,
      }))
    ) {
      race = { ...race, id: crypto.randomUUID(), name: `${race.name} (restaurée)`.slice(0, 80) }
    }
    await saveRace(race)
    return race
  }

  const cancelImport = () => cancel.current?.abort()

  const handleFiles = async (files) => {
    if (!files.length || busy) return
    setBusy(true)
    setErrors([])
    const failures = []
    const imported = []
    let restored = 0
    const controller = new AbortController()
    cancel.current = controller
    try {
      for (const [index, file] of files.entries()) {
        if (controller.signal.aborted) break
        setProgress({ name: file.name, index, total: files.length, phase: 'read', value: 0 })
        try {
          const isBackup = /\.json$/i.test(file.name)
          let race
          if (isBackup) {
            race = await restoreBackup(file)
            restored += 1
          } else {
            const read = await importGpx(file, {
              signal: controller.signal,
              onProgress: ({ phase, value }) => mounted.current && setProgress({ name: file.name, index, total: files.length, phase, value }),
            })
            race = read.race
            await local.putSource(race.id, read.text) // fichier GPX d'origine, conservé tel quel
            await saveRace(race)
          }
          imported.push(race.id)
        } catch (error) {
          if (isAbort(error)) break
          failures.push(`${file.name} : ${error?.message || 'import impossible.'}`)
        }
      }
    } finally {
      // Quoi qu'il arrive, l'interface sort de l'état « import en cours »
      cancel.current = null
      if (mounted.current) {
        setProgress(null)
        setBusy(false)
      }
    }
    if (mounted.current) setErrors(failures)
    if (controller.signal.aborted) notify('Import annulé.')
    if (restored) notify(restored === 1 ? 'Régate restaurée depuis la sauvegarde.' : `${restored} régates restaurées.`)
    // L'import tourne en arrière-plan : si l'utilisateur a changé de page entre-temps, on ne le redirige pas.
    if (!mounted.current) {
      if (imported.length && !restored) notify(imported.length === 1 ? 'Régate importée : elle est dans votre liste.' : `${imported.length} régates importées.`)
      return
    }
    if (imported.length === 1 && !failures.length) window.location.hash = `#/race/${imported[0]}`
    else refresh()
  }

  const remove = async (race) => {
    const confirmed = await askConfirm({
      title: 'Supprimer cette régate ?',
      message: `« ${race.name} » sera supprimée définitivement de cet appareil. Si elle est synchronisée avec votre compte, elle sera aussi supprimée du cloud. Cette action est irréversible.`,
      confirm: 'Supprimer',
      danger: true,
    })
    if (!confirmed) return
    try {
      await deleteRace(race.id)
      notify(`« ${race.name} » supprimée.`)
      refresh()
    } catch {
      notify('La suppression a échoué.', 'error')
    }
  }

  const rename = async (race) => {
    const name = await askText({
      title: 'Renommer la régate',
      label: 'Nouveau nom',
      value: race.name,
    })
    if (!name || name === race.name) return
    try {
      const full = await getRace(race.id) // la liste ne contient que des résumés : on réécrit la régate complète
      if (!full) throw new Error('Régate introuvable.')
      await saveRace({ ...full, name })
      notify('Régate renommée.')
      refresh()
    } catch {
      notify('Le renommage a échoué.', 'error')
    }
  }

  const duplicate = async (race) => {
    try {
      await saveRace(duplicateRace(await getRace(race.id)))
      notify(`« ${race.name} » dupliquée.`)
      refresh()
    } catch {
      notify('La duplication a échoué (stockage plein ou bloqué).', 'error')
    }
  }

  const backup = async (race) => {
    try {
      notify(`Sauvegarde JSON exportée : ${await exportRace('json', await getRace(race.id))}. ${PRIVACY_NOTE}`, 'success', 9000)
    } catch {
      notify('L’export JSON a échoué.', 'error')
    }
  }

  const actions = { onRename: rename, onDuplicate: duplicate, onExport: backup, onDelete: remove }

  const empty = races?.length === 0
  const [latest, ...others] = races ?? []

  const importing = progress && (
    <div className="import-progress" role="status" aria-live="polite">
      <div className="import-progress-head">
        <strong>
          {progress.total > 1 ? `(${progress.index + 1}/${progress.total}) ` : ''}
          {progress.name}
        </strong>
        <span className="muted">{IMPORT_PHASES[progress.phase] ?? 'Import'}{progress.phase === 'parse' ? ` ${Math.round((progress.value / 0.85) * 100)} %` : ''}</span>
      </div>
      <progress
        max="100"
        value={progress.phase === 'read' ? undefined : Math.round(progress.value * 100)}
        aria-label={`Import de ${progress.name}`}
      />
      <button type="button" className="ghost import-cancel" onClick={cancelImport}>
        Annuler l’import
      </button>
    </div>
  )

  const alerts = errors.length > 0 && (
    <ul className="alert" role="alert">
      {errors.map((message) => (
        <li key={message}>{message}</li>
      ))}
    </ul>
  )

  // Squelette tant que la liste n'est pas lue (et si la lecture dure) ; une erreur de lecture donne une liste vide
  // et un message (jamais un squelette éternel).
  if (gate) return gate === 'show' ? <DashboardSkeleton /> : <SkWait />

  if (empty) {
    return (
      <div className="dashboard">
        <section className={`hero${demo ? ' with-demo' : ''}`}>
          <div>
            <p className="eyebrow">Analyse tactique · wingfoil</p>
            <h1>Lisez votre régate, bord après bord.</h1>
            <p className="lead">
              Importez une trace GPX : replay sur la carte, VMG, manœuvres, secteurs et météo
              historique.
            </p>
            <ImportZone onFiles={handleFiles} busy={busy} />
            {importing}
            {cloudConfigured ? (
              <CloudBanner />
            ) : (
              <p className="muted privacy">
                Vos traces restent enregistrées dans ce navigateur. Rien n’est envoyé sur un serveur.
                Une sauvegarde JSON FoilRace Lab peut aussi être restaurée ici.
              </p>
            )}
            {alerts}
          </div>
          {demo && <DemoRace demo={demo} onOpen={openDemo} busy={busy} />}
        </section>
      </div>
    )
  }

  return (
    <div className="dashboard">
      <header className="page-head">
        <div>
          <p className="eyebrow">Journal de bord</p>
          <h1>Mes régates</h1>
        </div>
        <ImportZone variant="button" onFiles={handleFiles} busy={busy} />
      </header>

      {importing}
      {alerts}
      {cloudConfigured && <CloudBanner compact />}

      {races?.length > 0 && (
        <>
          <section className="season" aria-label="Bilan des régates enregistrées">
            <Stat label="Régates enregistrées" value={String(races.length)} />
            <Stat
              label="Distance cumulée"
              value={formatDistance(races.reduce((sum, race) => sum + race.overview.distance, 0))}
            />
            <Stat
              label="Record de vitesse"
              value={formatSpeed(Math.max(...races.map((race) => race.overview.maxSpeed)))}
            />
          </section>

          <article className="feature card">
            <TracePreview points={latest.preview} />
            <div className="feature-body">
              <p className="eyebrow">Dernière régate</p>
              <h2>
                <a className="stretched" href={`#/race/${latest.id}`}>
                  {latest.name}
                </a>
              </h2>
              <p className="muted">
                {formatDate(latest.date)} · {formatClock(latest.date)}
              </p>
              <div className="stats three">
                <Stat label="Distance" value={formatDistance(latest.overview.distance)} />
                <Stat label="Durée" value={formatDuration(latest.overview.duration)} />
                <Stat label="Vitesse max" value={formatSpeed(latest.overview.maxSpeed)} />
              </div>
              <div className="feature-actions">
                <span className="go">
                  Ouvrir l’analyse <Icon name="chevron-right" size={18} />
                </span>
                <RaceActions race={latest} {...actions} />
              </div>
            </div>
          </article>

          {others.length > 0 && (
            <>
              <div className="list-head">
                <h2>Historique</h2>
                <span className="muted">{others.length} autre(s) régate(s)</span>
              </div>
              <ul className="race-list card">
                {others.map((race) => (
                  <li key={race.id} className="race-row">
                    <TracePreview points={race.preview} />
                    <div>
                      <h3>
                        <a className="stretched" href={`#/race/${race.id}`}>
                          {race.name}
                        </a>
                      </h3>
                      <p className="muted">{formatDate(race.date)}</p>
                      <p className="muted race-brief">
                        {formatDistance(race.overview.distance)} ·{' '}
                        {formatDuration(race.overview.duration)}
                      </p>
                    </div>
                    <dl className="race-metrics">
                      <div>
                        <dt>Distance</dt>
                        <dd>{formatDistance(race.overview.distance)}</dd>
                      </div>
                      <div>
                        <dt>Durée</dt>
                        <dd>{formatDuration(race.overview.duration)}</dd>
                      </div>
                      <div>
                        <dt>V. max</dt>
                        <dd>{formatSpeed(race.overview.maxSpeed)}</dd>
                      </div>
                    </dl>
                    <RaceActions race={race} {...actions} />
                  </li>
                ))}
              </ul>
            </>
          )}

          <p className="muted privacy" style={{ marginTop: 28 }}>
            {user
              ? 'Vos régates sont enregistrées sur cet appareil et sauvegardées dans votre compte.'
              : 'Vos traces restent enregistrées dans ce navigateur. Effacer les données du site les supprime : exportez vos sauvegardes JSON.'}
          </p>
        </>
      )}
    </div>
  )
}
