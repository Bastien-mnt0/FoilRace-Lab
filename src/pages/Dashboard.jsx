import { useEffect, useState } from 'react'
import ImportZone from '../components/ImportZone.jsx'
import Stat from '../components/Stat.jsx'
import TracePreview from '../components/TracePreview.jsx'
import DemoRace from '../components/DemoRace.jsx'
import Icon from '../components/ui/Icon.jsx'
import { importFile } from '../lib/race.js'
import { deleteRace, getRace, listRaces, saveRace } from '../lib/storage.js'
import { loadDemo } from '../lib/demo.js'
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

  const handleFiles = async (files) => {
    if (!files.length) return
    setBusy(true)
    const failures = []
    const imported = []
    for (const file of files) {
      try {
        const race = await importFile(file)
        await saveRace(race)
        imported.push(race.id)
      } catch (error) {
        failures.push(`${file.name} : ${error?.message || 'import impossible.'}`)
      }
    }
    setErrors(failures)
    setBusy(false)
    if (imported.length === 1 && !failures.length) window.location.hash = `#/race/${imported[0]}`
    else refresh()
  }

  const remove = async (race) => {
    if (!window.confirm(`Supprimer définitivement « ${race.name} » ?`)) return
    try {
      await deleteRace(race.id)
      refresh()
    } catch {
      setErrors(['La suppression a échoué.'])
    }
  }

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
          <h1>Régates</h1>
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
                <button
                  className="icon-btn quiet"
                  aria-label={`Supprimer ${latest.name}`}
                  title="Supprimer"
                  onClick={() => remove(latest)}
                >
                  <Icon name="trash" size={18} />
                </button>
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
                    <button
                      className="icon-btn quiet"
                      aria-label={`Supprimer ${race.name}`}
                      title="Supprimer"
                      onClick={() => remove(race)}
                    >
                      <Icon name="trash" size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          <p className="muted privacy" style={{ marginTop: 28 }}>
            Vos traces restent enregistrées dans ce navigateur.
          </p>
        </>
      )}
    </div>
  )
}
