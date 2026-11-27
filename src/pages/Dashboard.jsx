import { useEffect, useState } from 'react'
import ImportZone from '../components/ImportZone.jsx'
import Stat from '../components/Stat.jsx'
import TracePreview from '../components/TracePreview.jsx'
import { importFile } from '../lib/race.js'
import { deleteRace, listRaces, saveRace } from '../lib/storage.js'
import { formatDate, formatDistance, formatDuration, formatSpeed } from '../lib/format.js'

export default function Dashboard() {
  const [races, setRaces] = useState(null)
  const [errors, setErrors] = useState([])
  const [busy, setBusy] = useState(false)

  const refresh = () =>
    listRaces()
      .then(setRaces)
      .catch(() => {
        setRaces([])
        setErrors(['Le stockage local du navigateur est indisponible.'])
      })

  useEffect(() => {
    refresh()
  }, [])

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

  return (
    <div className="dashboard">
      <section className="hero">
        <div>
          <h1>Tableau de bord</h1>
          <p>
            Analysez la tactique de vos régates de wingfoil. Vos traces restent enregistrées dans
            ce navigateur.
          </p>
        </div>
        <ImportZone onFiles={handleFiles} busy={busy} />
      </section>

      {errors.length > 0 && (
        <ul className="alert" role="alert">
          {errors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}

      {races === null && <p className="muted">Chargement…</p>}
      {races?.length === 0 && (
        <p className="empty">Aucune régate enregistrée. Importez un fichier GPX pour commencer.</p>
      )}
      {races?.length > 0 && (
        <>
          <h2>Régates enregistrées ({races.length})</h2>
          <ul className="races">
            {races.map((race) => (
              <li key={race.id} className="card race">
                <a href={`#/race/${race.id}`}>
                  <TracePreview points={race.preview} />
                  <h3>{race.name}</h3>
                  <p className="muted">{formatDate(race.date)}</p>
                  <div className="stats three">
                    <Stat label="Distance" value={formatDistance(race.overview.distance)} />
                    <Stat label="Durée" value={formatDuration(race.overview.duration)} />
                    <Stat label="V. max" value={formatSpeed(race.overview.maxSpeed)} />
                  </div>
                </a>
                <button className="ghost danger" onClick={() => remove(race)}>
                  Supprimer
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
