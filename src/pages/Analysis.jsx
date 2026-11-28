import { useEffect, useMemo, useRef, useState } from 'react'
import RaceMap from '../components/RaceMap.jsx'
import ReplayControls from '../components/ReplayControls.jsx'
import SpeedChart from '../components/SpeedChart.jsx'
import LivePanel from '../components/LivePanel.jsx'
import StatsPanel from '../components/StatsPanel.jsx'
import CoursePanel from '../components/CoursePanel.jsx'
import SummaryPanel from '../components/SummaryPanel.jsx'
import WeatherPanel from '../components/WeatherPanel.jsx'
import ManeuversPanel from '../components/ManeuversPanel.jsx'
import SectorsPanel from '../components/SectorsPanel.jsx'
import QualityPanel from '../components/QualityPanel.jsx'
import ReportButton from '../components/ReportButton.jsx'
import ExportButtons from '../components/ExportButtons.jsx'
import NotesField from '../components/NotesField.jsx'
import Icon from '../components/ui/Icon.jsx'
import { useRace } from '../hooks/useRace.js'
import { useReplay } from '../hooks/useReplay.js'
import { buildTrack, positionAt } from '../lib/track.js'
import { currentAt, windAt } from '../lib/conditions.js'
import { nextMark } from '../lib/course.js'
import { analyzeRace } from '../lib/raceAnalysis.js'
import { windOrigin } from '../lib/weather.js'
import { formatClock, formatDate } from '../lib/format.js'

// [clé, libellé complet, libellé court affiché, icône]
const TABS = [
  ['stats', 'Statistiques', 'Statistiques', 'chart'],
  ['course', 'Parcours et vent', 'Parcours', 'route'],
  ['summary', 'Résumé', 'Résumé', 'gauge'],
  ['weather', 'Météo', 'Météo', 'wind'],
  ['maneuvers', 'Manœuvres', 'Manœuvres', 'repeat'],
  ['sectors', 'Secteurs', 'Secteurs', 'flag'],
  ['quality', 'Qualité', 'Qualité', 'shield'],
]

export default function Analysis({ id }) {
  const { race, error, update } = useRace(id)

  if (race === undefined) return <p className={error ? 'alert' : 'muted'}>{error || 'Chargement…'}</p>
  if (race === null) {
    return (
      <div className="empty">
        <p>Régate introuvable.</p>
        <a className="btn" href="#/">
          Retour aux régates
        </a>
      </div>
    )
  }
  return <Workspace race={race} error={error} update={update} />
}

function Workspace({ race, error, update }) {
  const samples = useMemo(() => buildTrack(race.points), [race.points])
  const start = samples[0].t
  const end = samples[samples.length - 1].t
  const replay = useReplay(start, end)
  const [tab, setTab] = useState('stats')
  const [placing, setPlacing] = useState(null)
  const [lineStart, setLineStart] = useState(null)
  const panel = useRef(null)

  const position = useMemo(() => positionAt(samples, replay.time), [samples, replay.time])
  const { marks, course, radius, startTime, startLine, finishLine, current } = race
  const { wind, windShifts, weather, windSource, gpsUncertainty } = race
  const result = useMemo(
    () => analyzeRace(race, samples),
    [
      samples, marks, course, radius, startTime, startLine, finishLine, current,
      wind, windShifts, weather, windSource, gpsUncertainty,
    ],
  )
  const { analysis, conditions } = result
  const target = nextMark(analysis, replay.time)
  const windNow = windAt(conditions, replay.time)
  const currentNow = currentAt(current, replay.time)

  const startPlacing = (kind) => {
    setLineStart(null)
    setPlacing(kind)
  }

  const { toggle } = replay
  useEffect(() => {
    const onKey = (event) => {
      if (event.code !== 'Space' || event.target.closest('input, select, button, a, textarea')) return
      event.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])

  const selectTab = (key) => {
    setTab(key)
    if (key !== 'course') startPlacing(null)
    panel.current?.scrollTo({ top: 0 })
  }

  const place = ({ lat, lon }) => {
    if (placing === 'mark') {
      update((saved) => ({
        marks: [
          ...saved.marks,
          { id: crypto.randomUUID(), name: `Bouée ${saved.marks.length + 1}`, lat, lon },
        ],
      }))
    } else if (!lineStart) {
      setLineStart({ lat, lon })
    } else {
      update({ [placing]: { a: lineStart, b: { lat, lon } } })
      startPlacing(null)
    }
  }

  const moveLine = (key, end, point) =>
    update((saved) => ({ [key]: { ...saved[key], [end]: point } }))

  const moveMark = (markId, point) =>
    update((current) => ({
      marks: current.marks.map((mark) => (mark.id === markId ? { ...mark, ...point } : mark)),
    }))

  return (
    <div className="analysis">
      <header className="analysis-head">
        <a className="back" href="#/">
          <Icon name="chevron-left" size={20} />
          Régates
        </a>
        <div className="title-block">
          <input
            className="title"
            aria-label="Nom de la régate"
            value={race.name}
            maxLength={80}
            onChange={(event) => update({ name: event.target.value })}
          />
          <p className="muted">
            {formatDate(race.date)} · {formatClock(race.date)}
          </p>
        </div>
        <div className="head-actions">
          <ExportButtons race={race} result={result} />
          <ReportButton race={race} result={result} />
        </div>
      </header>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="workspace">
        <div className="stage">
          <RaceMap
            samples={samples}
            position={position}
            race={race}
            nextMarkId={target?.id}
            placing={placing}
            pending={lineStart}
            wind={windNow}
            current={currentNow}
            onPlace={place}
            onMoveMark={moveMark}
            onMoveLine={moveLine}
          >
            <ReplayControls replay={replay} start={start} end={end} />
          </RaceMap>
          <LivePanel position={position} wind={windNow} current={currentNow} mark={target} />
          <SpeedChart samples={samples} time={replay.time} onSeek={replay.seek} />
        </div>
        <aside className="panel card" ref={panel}>
          <div className="tabs" role="tablist" aria-label="Sections de l'analyse">
            {TABS.map(([key, label, short, icon]) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                aria-label={label}
                title={label}
                onClick={(event) => {
                  selectTab(key)
                  event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
                }}
              >
                <Icon name={icon} size={17} />
                {short}
              </button>
            ))}
          </div>
          <div className="panel-body" role="tabpanel" key={tab}>
            {tab === 'stats' && (
              <>
                <StatsPanel stats={result.total} ignored={race.ignored} />
                <NotesField notes={race.notes} update={update} />
              </>
            )}
            {tab === 'course' && (
              <CoursePanel
                race={race}
                update={update}
                placing={placing}
                startPlacing={startPlacing}
                time={replay.time}
                windNow={windNow}
                trackStart={start}
              />
            )}
            {tab === 'summary' && (
              <SummaryPanel
                analysis={analysis}
                stats={result.stats}
                water={result.water}
                sails={result.sails}
                conditions={conditions}
                origin={windOrigin(race)}
                warnings={result.warnings}
                onSeek={replay.seek}
                onShowQuality={() => selectTab('quality')}
              />
            )}
            {tab === 'weather' && (
              <WeatherPanel
                race={race}
                update={update}
                samples={samples}
                analysis={analysis}
                time={replay.time}
              />
            )}
            {tab === 'maneuvers' && (
              <ManeuversPanel maneuvers={result.maneuvers} start={analysis.start} onSeek={replay.seek} />
            )}
            {tab === 'sectors' && (
              <SectorsPanel raceId={race.id} sectors={result.sectors} onSeek={replay.seek} />
            )}
            {tab === 'quality' && (
              <QualityPanel
                quality={result.quality}
                warnings={result.warnings}
                uncertainty={gpsUncertainty}
                update={update}
                onSeek={replay.seek}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
