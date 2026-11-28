import { useEffect, useState } from 'react'
import ImportZone from '../components/ImportZone.jsx'
import Stat from '../components/Stat.jsx'
import TracePreview from '../components/TracePreview.jsx'
import DemoRace from '../components/DemoRace.jsx'
import Icon from '../components/ui/Icon.jsx'
import RaceActions from '../components/RaceActions.jsx'
import { exportRace } from '../lib/files.js'
import { notify } from '../lib/notify.js'
import { duplicateRace, importFile } from '../lib/race.js'
import { deleteRace, getRace, listRaces, saveRace } from '../lib/storage.js'
import { loadDemo } from '../lib/demo.js'
import { askConfirm, askText } from '../lib/dialog.js'
import {
  formatClock,
  formatDate,
  formatDistance,
  formatDuration,
  formatSpeed,
} from '../lib/format.js'

export default function Dashboard() {
  const [races, setRaces] = useState(null)
  const [errors, setErrors] = useState([])
  const [busy, setBusy] = useState(false)
  const [demo, setDemo] = useState(null)

  const refresh = () =>
    listRaces()
      .then(setRaces)
      .catch(() => {
        setRaces([])
        setErrors(['Le stockage local du navigateur est indisponible.'])
      })

  useEffect(() => {
    refresh()
    loadDemo().then(setDemo)
  }, [])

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
    let race = parseBackup(await file.text())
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

  const handleFiles = async (files) => {
    if (!files.length) return
    setBusy(true)
    const failures = []
    const imported = []
    let restored = 0
    for (const file of files) {
      try {
        const isBackup = /\.json$/i.test(file.name)
        const race = isBackup ? await restoreBackup(file) : await importFile(file)
        if (!isBackup) await saveRace(race)
        else restored += 1
        imported.push(race.id)
      } catch (error) {
        failures.push(`${file.name} : ${error?.message || 'import impossible.'}`)
      }
    }
    setErrors(failures)
    setBusy(false)
    if (restored) notify(restored === 1 ? 'Régate restaurée depuis la sauvegarde.' : `${restored} régates restaurées.`)
    if (imported.length === 1 && !failures.length) window.location.hash = `#/race/${imported[0]}`
    else refresh()
  }

  const remove = async (race) => {
    const confirmed = await askConfirm({
      title: 'Supprimer cette régate ?',
      message: `« ${race.name} » sera supprimée définitivement. Cette action est irréversible.`,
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
      await saveRace({ ...race, name })
      notify('Régate renommée.')
      refresh()
    } catch {
      notify('Le renommage a échoué.', 'error')
    }
  }

  const duplicate = async (race) => {
    try {
      await saveRace(duplicateRace(race))
      notify(`« ${race.name} » dupliquée.`)
      refresh()
    } catch {
      notify('La duplication a échoué (stockage plein ou bloqué).', 'error')
    }
  }

  const backup = async (race) => {
    try {
      notify(`Sauvegarde JSON exportée : ${await exportRace('json', race)}`)
    } catch {
      notify('L’export JSON a échoué.', 'error')
    }
  }

  const actions = { onRename: rename, onDuplicate: duplicate, onExport: backup, onDelete: remove }

  const empty = races?.length === 0
  const [latest, ...others] = races ?? []

  const alerts = errors.length > 0 && (
    <ul className="alert" role="alert">
      {errors.map((message) => (
        <li key={message}>{message}</li>
      ))}
    </ul>
  )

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
            <p className="muted privacy">
              Vos traces restent enregistrées dans ce navigateur. Rien n’est envoyé sur un serveur.
              Une sauvegarde JSON FoilRace Lab peut aussi être restaurée ici.
            </p>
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

      {alerts}
      {races === null && <p className="muted">Chargement…</p>}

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
            Vos traces restent enregistrées dans ce navigateur. Effacer les données du site les supprime :
            exportez vos sauvegardes JSON.
          </p>
        </>
      )}
    </div>
  )
}
