import { useEffect, useMemo, useState } from 'react'
import RaceMap from '../components/RaceMap.jsx'
import ReplayControls from '../components/ReplayControls.jsx'
import SpeedChart from '../components/SpeedChart.jsx'
import LivePanel from '../components/LivePanel.jsx'
import StatsPanel from '../components/StatsPanel.jsx'
import CoursePanel from '../components/CoursePanel.jsx'
import SummaryPanel from '../components/SummaryPanel.jsx'
import { useRace } from '../hooks/useRace.js'
import { useReplay } from '../hooks/useReplay.js'
import { buildTrack, positionAt } from '../lib/track.js'
import { summarize, windAnalysis } from '../lib/stats.js'
import { analyzeCourse, nextMark } from '../lib/course.js'
import { formatDate } from '../lib/format.js'

const TABS = [
  ['stats', 'Statistiques'],
  ['course', 'Parcours et vent'],
  ['summary', 'Résumé'],
]

export default function Analysis({ id }) {
  const { race, error, update } = useRace(id)

  if (race === undefined) return <p className={error ? 'alert' : 'muted'}>{error || 'Chargement…'}</p>
  if (race === null) {
    return (
      <p className="empty">
        Régate introuvable. <a href="#/">Retour au tableau de bord</a>
      </p>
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
  const [placing, setPlacing] = useState(false)

  const position = useMemo(() => positionAt(samples, replay.time), [samples, replay.time])
  const total = useMemo(() => summarize(samples), [samples])
  const { marks, course, radius, startTime, wind } = race
  const analysis = useMemo(
    () => analyzeCourse(samples, { marks, course, radius, startTime }),
    [samples, marks, course, radius, startTime],
  )
  const raceStats = useMemo(
    () => summarize(samples, analysis.start, analysis.end),
    [samples, analysis],
  )
  const sails = useMemo(
    () => windAnalysis(samples, analysis.start, analysis.end, wind),
    [samples, analysis, wind],
  )
  const target = nextMark(analysis, marks, course, replay.time)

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
    if (key !== 'course') setPlacing(false)
  }

  const placeMark = ({ lat, lon }) =>
    update((current) => ({
      marks: [
        ...current.marks,
        { id: crypto.randomUUID(), name: `Bouée ${current.marks.length + 1}`, lat, lon },
      ],
    }))

  const moveMark = (markId, point) =>
    update((current) => ({
      marks: current.marks.map((mark) => (mark.id === markId ? { ...mark, ...point } : mark)),
    }))

  return (
    <div className="analysis">
      <div className="heading">
        <a href="#/">← Régates</a>
        <input
          className="title"
          aria-label="Nom de la régate"
          value={race.name}
          maxLength={80}
          onChange={(event) => update({ name: event.target.value })}
        />
        <span className="muted">{formatDate(race.date)}</span>
      </div>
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
            onPlace={placeMark}
            onMoveMark={moveMark}
          />
          <ReplayControls replay={replay} start={start} end={end} />
          <LivePanel position={position} wind={wind} mark={target} />
          <SpeedChart samples={samples} time={replay.time} onSeek={replay.seek} />
        </div>
        <aside className="panel card">
          <div className="tabs" role="tablist">
            {TABS.map(([key, label]) => (
              <button key={key} role="tab" aria-selected={tab === key} onClick={() => selectTab(key)}>
                {label}
              </button>
            ))}
          </div>
          {tab === 'stats' && <StatsPanel stats={total} ignored={race.ignored} />}
          {tab === 'course' && (
            <CoursePanel
              race={race}
              update={update}
              placing={placing}
              setPlacing={setPlacing}
              time={replay.time}
              trackStart={start}
            />
          )}
          {tab === 'summary' && (
            <SummaryPanel analysis={analysis} stats={raceStats} sails={sails} onSeek={replay.seek} />
          )}
        </aside>
      </div>
    </div>
  )
}
