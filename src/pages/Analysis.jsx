import { useCallback, useEffect, useMemo, useState } from 'react'
import ReplaySection from '../components/analysis/ReplaySection.jsx'
import PerformanceSection from '../components/analysis/PerformanceSection.jsx'
import TacticsSection from '../components/analysis/TacticsSection.jsx'
import ManeuversSection from '../components/analysis/ManeuversSection.jsx'
import ComparisonSection from '../components/analysis/ComparisonSection.jsx'
import ReportButton from '../components/ReportButton.jsx'
import ExportButtons from '../components/ExportButtons.jsx'
import Icon from '../components/ui/Icon.jsx'
import { useRace } from '../hooks/useRace.js'
import { useReplay } from '../hooks/useReplay.js'
import { buildTrack, positionAt } from '../lib/track.js'
import { currentAt, windAt } from '../lib/conditions.js'
import { nextMark } from '../lib/course.js'
import { analyzeRace } from '../lib/raceAnalysis.js'
import { analyzePerformance } from '../lib/performance.js'
import { analyzeTactics } from '../lib/tactics.js'
import { formatClock, formatDate } from '../lib/format.js'

// [clé, libellé, icône]
const SECTIONS = [
  ['overview', "Vue d'ensemble", 'gauge'],
  ['performance', 'Performance', 'chart'],
  ['tactics', 'Tactique', 'flag'],
  ['maneuvers', 'Manœuvres', 'repeat'],
  ['comparison', 'Comparaison', 'swap'],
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
  const [section, setSection] = useState('overview')
  const [placing, setPlacing] = useState(null)
  const [lineStart, setLineStart] = useState(null)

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
  // Analyses avancées : recalculées seulement quand les données de course changent,
  // pas à chaque frappe dans les notes ni à chaque image du replay.
  const performance = useMemo(
    () => analyzePerformance(result, race),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [result, windSource, weather],
  )
  const tactics = useMemo(
    () => analyzeTactics(result, race, performance),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [result, performance, marks, course, startLine, gpsUncertainty],
  )
  const { analysis, conditions } = result
  const target = nextMark(analysis, replay.time)
  const windNow = windAt(conditions, replay.time)
  const currentNow = currentAt(current, replay.time)

  const startPlacing = (kind) => {
    setLineStart(null)
    setPlacing(kind)
  }

  const { toggle, pause } = replay
  useEffect(() => {
    if (section !== 'overview') return undefined
    const onKey = (event) => {
      if (event.code !== 'Space' || event.target.closest('input, select, button, a, textarea, summary')) return
      event.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle, section])

  const go = useCallback(
    (key) => {
      setSection(key)
      if (key !== 'overview') {
        pause()
        setPlacing(null)
        setLineStart(null)
      }
      window.scrollTo(0, 0)
    },
    [pause],
  )

  // Depuis n'importe quelle analyse : ouvrir le replay à l'instant voulu
  const { seek } = replay
  const show = useCallback(
    (t) => {
      seek(t)
      go('overview')
    },
    [seek, go],
  )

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

  const moveLine = (key, edge, point) =>
    update((saved) => ({ [key]: { ...saved[key], [edge]: point } }))

  const moveMark = (markId, point) =>
    update((saved) => ({
      marks: saved.marks.map((mark) => (mark.id === markId ? { ...mark, ...point } : mark)),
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

      <nav className="section-nav" role="tablist" aria-label="Sections de l'analyse">
        {SECTIONS.map(([key, label, icon]) => (
          <button
            key={key}
            role="tab"
            aria-selected={section === key}
            onClick={(event) => {
              go(key)
              event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' })
            }}
          >
            <Icon name={icon} size={17} />
            {label}
          </button>
        ))}
      </nav>

      <div role="tabpanel" key={section} className="section-body">
        {section === 'overview' && (
          <ReplaySection
            race={race}
            result={result}
            samples={samples}
            position={position}
            replay={replay}
            start={start}
            end={end}
            target={target}
            windNow={windNow}
            currentNow={currentNow}
            placing={placing}
            lineStart={lineStart}
            startPlacing={startPlacing}
            onPlace={place}
            onMoveMark={moveMark}
            onMoveLine={moveLine}
            update={update}
            performance={performance}
            tactics={tactics}
            onGo={go}
          />
        )}
        {section === 'performance' && (
          <PerformanceSection
            race={race}
            result={result}
            performance={performance}
            start={analysis.start}
            end={analysis.end}
            onShow={show}
            onSeek={show}
            onShowQuality={() => go('overview')}
          />
        )}
        {section === 'tactics' && <TacticsSection race={race} result={result} tactics={tactics} onShow={show} />}
        {section === 'maneuvers' && <ManeuversSection result={result} onShow={show} />}
        {section === 'comparison' && <ComparisonSection race={race} result={result} />}
      </div>
    </div>
  )
}
