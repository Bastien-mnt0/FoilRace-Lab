import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ReplaySection from '../components/analysis/ReplaySection.jsx'
import BasicSection from '../components/analysis/BasicSection.jsx'
import { useViewLevel } from '../hooks/useViewLevel.js'
import { useAutoWind } from '../hooks/useAutoWind.js'
import { AnalysisSkeleton, Deferred, SectionSkeleton, SkWait } from '../components/ui/Skeleton.jsx'
import { useSkeletonGate } from '../hooks/useSkeletonGate.js'
import { useAnalysisSeed } from '../hooks/useAnalysisSeed.js'
import ReportButton from '../components/ReportButton.jsx'
import ExportButtons from '../components/ExportButtons.jsx'
import Icon from '../components/ui/Icon.jsx'
import { useRace } from '../hooks/useRace.js'
import { useReplay } from '../hooks/useReplay.js'
import { buildTrack, positionAt } from '../lib/track.js'
import { currentAt, windAt } from '../lib/conditions.js'
import { nextMark } from '../lib/course.js'
import { useAnalysisBundle } from '../hooks/useAnalysisBundle.js'
import { local } from '../lib/cloud/local.js'
import { formatClock, formatDate } from '../lib/format.js'
import { asEvent } from '../lib/events.js'
import { detectFalls, FALL_PRESETS } from '../lib/falls.js'
import { maneuverRows } from '../lib/maneuverView.js'

// Sections secondaires : chargées à la première ouverture de l'onglet (graphiques, tableaux, comparaison).
const PerformanceSection = lazy(() => import('../components/analysis/PerformanceSection.jsx'))
const TacticsSection = lazy(() => import('../components/analysis/TacticsSection.jsx'))
const ManeuversSection = lazy(() => import('../components/analysis/ManeuversSection.jsx'))
const FallsSection = lazy(() => import('../components/analysis/FallsSection.jsx'))
const ComparisonSection = lazy(() => import('../components/analysis/ComparisonSection.jsx'))

// [clé, libellé, icône]
const SECTIONS = [
  ['overview', "Vue d'ensemble", 'gauge'],
  ['performance', 'Performance', 'chart'],
  ['tactics', 'Tactique', 'flag'],
  ['maneuvers', 'Manœuvres', 'repeat'],
  ['falls', 'Chutes', 'fall'],
  ['comparison', 'Comparaison', 'swap'],
]

export default function Analysis({ id }) {
  const { race, error, update } = useRace(id)
  // Analyse déjà calculée (cache local, ou rapatriée du cloud) : lue avant l'affichage pour éviter tout recalcul
  const [cached, setCached] = useState(undefined)
  useEffect(() => {
    let active = true
    setCached(undefined)
    local.getAnalysis(id).then((found) => active && setCached(found ?? null), () => active && setCached(null))
    return () => {
      active = false
    }
  }, [id])

  const seed = useAnalysisSeed(race, cached)
  // Squelette seulement si l'ouverture est lente (lecture de la trace, calcul de l'analyse)
  const gate = useSkeletonGate(race === undefined || !seed.ready)

  if (race === undefined && error) {
    return (
      <div className="empty">
        <p className="alert" role="alert">
          {error}
        </p>
        <a className="btn" href="#/">
          Retour aux régates
        </a>
      </div>
    )
  }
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
  if (gate || race === undefined || !seed.ready) {
    return gate === 'show' ? <AnalysisSkeleton note={seed.computing ? 'Analyse de la trace en cours…' : undefined} /> : <SkWait />
  }
  return <Workspace race={race} error={error} update={update} cached={seed.seed} />
}

function Workspace({ race, error, update, cached }) {
  const samples = useMemo(() => buildTrack(race.points), [race.points])
  const start = samples[0].t
  const end = samples[samples.length - 1].t
  const replay = useReplay(start, end)
  const [section, setSection] = useState('overview')
  // Niveau d'affichage : ne change que la présentation. Les calculs, la trace et la sauvegarde restent les mêmes.
  const { basic, setLevel } = useViewLevel()
  const autoWind = useAutoWind(race, samples, update, basic)
  const [placing, setPlacing] = useState(null)
  const [lineStart, setLineStart] = useState(null)

  const position = useMemo(() => positionAt(samples, replay.time), [samples, replay.time])
  const { current } = race
  // Analyses (parcours, performance, tactique) : réutilisées si déjà sauvegardées pour ces données exactes,
  // recalculées seulement quand les données de course changent (pas à chaque frappe dans les notes).
  const { result, performance, tactics } = useAnalysisBundle(race, samples, cached)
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
    if (!basic && section !== 'overview') return undefined
    const onKey = (event) => {
      if (event.code !== 'Space' || event.target.closest('input, select, button, a, textarea, summary')) return
      event.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle, section, basic])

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

  // Navigation commune vers un événement GPS (instant ou intervalle) : replay, carte, mise en évidence et fiche.
  // `open` : afficher la vue d'ensemble (où se trouve la carte) ; faux dans les sections qui ont leur propre carte.
  const { seek } = replay
  const counter = useRef(0)
  const [focus, setFocus] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const focusOn = useCallback(
    (target, open = true) => {
      const event = asEvent(target?.event && target.type ? target.event : target)
      if (!event) return
      pause()
      seek(event.t)
      counter.current += 1
      setFocus({ event, nonce: counter.current })
      setSelectedId(event.id)
      if (open) go('overview')
    },
    [seek, pause, go],
  )
  const show = focusOn
  const showHere = useCallback((target) => focusOn(target, false), [focusOn])
  const clearFocus = useCallback(() => {
    setFocus(null)
    setSelectedId(null)
  }, [])

  // Calques de la carte (état d'affichage seulement, rien n'est enregistré dans la régate)
  const [layers, setLayers] = useState({ speed: false, falls: false, maneuvers: false })
  const [scale, setScale] = useState(null)
  const [sensitivity, setSensitivity] = useState('normal')
  const toggleLayer = useCallback((key) => setLayers((current) => ({ ...current, [key]: !current[key] })), [])
  const rows = useMemo(
    () => ({ tack: maneuverRows(result.maneuvers, 'tack'), gybe: maneuverRows(result.maneuvers, 'gybe') }),
    [result.maneuvers],
  )
  const allRows = useMemo(() => [...rows.tack, ...rows.gybe], [rows])
  // Calculé à part de l'analyse enregistrée : aucune donnée sauvegardée n'est modifiée
  const falls = useMemo(
    () =>
      detectFalls(samples, {
        maneuvers: result.maneuvers,
        roundings: tactics.roundings,
        from: analysis.start,
        to: analysis.end,
        rules: FALL_PRESETS[sensitivity].rules,
      }),
    [samples, result.maneuvers, tactics.roundings, analysis.start, analysis.end, sensitivity],
  )
  const selectItem = useCallback((item) => showHere(item.event ?? item), [showHere])
  const trackView = useMemo(
    () => ({
      focus, onClear: clearFocus, layers, onToggleLayer: toggleLayer, scale, onScale: setScale,
      falls, maneuvers: allRows, onSelect: selectItem, selectedId, onProbe: seek,
    }),
    [focus, clearFocus, layers, toggleLayer, scale, falls, allRows, selectItem, selectedId, seek],
  )
  const mapCtx = { race, samples, position, replay, start, end, windNow, currentNow, trackView }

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

      {!basic && (
      <div
        className="section-nav"
        role="tablist"
        aria-label="Sections de l'analyse"
        onKeyDown={(event) => {
          const keys = SECTIONS.map(([key]) => key)
          const index = keys.indexOf(section)
          const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: keys.length - 1 }[event.key]
          if (next === undefined) return
          event.preventDefault()
          const target = keys[(next + keys.length) % keys.length]
          go(target)
          requestAnimationFrame(() => document.getElementById(`tab-${target}`)?.focus())
        }}
      >
        {SECTIONS.map(([key, label, icon]) => (
          <button
            key={key}
            id={`tab-${key}`}
            role="tab"
            aria-selected={section === key}
            aria-controls="analysis-panel"
            tabIndex={section === key ? 0 : -1}
            onClick={(event) => {
              go(key)
              event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' })
            }}
          >
            <Icon name={icon} size={17} />
            {label}
          </button>
        ))}
      </div>
      )}

      {basic ? (
        <div className="section-body">
          <BasicSection
            race={race}
            result={result}
            samples={samples}
            position={position}
            replay={replay}
            start={start}
            end={end}
            windNow={windNow}
            trackView={trackView}
            onShow={show}
            performance={performance}
            autoWind={autoWind}
            onAdvanced={() => setLevel('advanced')}
          />
        </div>
      ) : (
      <div role="tabpanel" id="analysis-panel" aria-labelledby={`tab-${section}`} key={section} className="section-body">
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
            trackView={trackView}
            onShow={show}
            rows={rows}
            falls={falls}
          />
        )}
        <Suspense fallback={<Deferred><SectionSkeleton section={section} /></Deferred>}>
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
          {section === 'maneuvers' && (
            <ManeuversSection result={result} rows={rows} falls={falls} mapCtx={mapCtx} onSelect={showHere} selectedId={selectedId} />
          )}
          {section === 'falls' && (
            <FallsSection
              falls={falls} rows={allRows} mapCtx={mapCtx} onSelect={showHere} selectedId={selectedId}
              sensitivity={sensitivity} onSensitivity={setSensitivity} hasWind={Boolean(result.maneuvers)}
            />
          )}
          {section === 'comparison' && <ComparisonSection race={race} result={result} />}
        </Suspense>
      </div>
      )}
    </div>
  )
}
