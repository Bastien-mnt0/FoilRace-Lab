import RaceMap from '../RaceMap.jsx'
import ReplayControls from '../ReplayControls.jsx'
import SpeedChart from '../SpeedChart.jsx'
import LivePanel from '../LivePanel.jsx'
import CoursePanel from '../CoursePanel.jsx'
import WeatherPanel from '../WeatherPanel.jsx'
import QualityPanel from '../QualityPanel.jsx'
import Collapsible from '../ui/Collapsible.jsx'
import EventDetail from '../EventDetail.jsx'
import Icon from '../ui/Icon.jsx'
import { summarizeFalls } from '../../lib/falls.js'
import { ConditionsCard, DebriefCard, KpiCard, NotesFold } from './OverviewSection.jsx'

export default function ReplaySection({
  race, result, samples, position, replay, start, end, target, windNow, currentNow,
  placing, lineStart, startPlacing, onPlace, onMoveMark, onMoveLine, update,
  performance, tactics, onGo, trackView, onShow, rows, falls,
}) {
  const all = [...rows.tack, ...rows.gybe]
  const selected = trackView.selectedId ? all.find((r) => r.id === trackView.selectedId) ?? falls.find((e) => e.id === trackView.selectedId) : null
  const summary = summarizeFalls(falls)
  return (
    <div className="view replay-view overview">
      <div className="replay-main">
        <RaceMap
          samples={samples}
          position={position}
          race={race}
          nextMarkId={target?.id}
          placing={placing}
          pending={lineStart}
          wind={windNow}
          current={currentNow}
          onPlace={onPlace}
          onMoveMark={onMoveMark}
          onMoveLine={onMoveLine}
          track={trackView}
        >
          <ReplayControls replay={replay} start={start} end={end} />
        </RaceMap>
        <KpiCard result={result} performance={performance} />
        <LivePanel position={position} wind={windNow} current={currentNow} mark={target} />
        <SpeedChart samples={samples} time={replay.time} onSeek={replay.seek} />
      </div>
      <div className="replay-rail">
        <EventDetail item={selected} rows={all} falls={falls} onSelect={onShow} onClear={trackView.onClear} />
        {falls.length > 0 && (
          <section className="card pad">
            <h2>Chutes et pertes de vitesse</h2>
            <p className="muted">
              {summary.falls} chute(s) probable(s), {summary.losses} perte(s) de vitesse, {summary.maneuvers} perte(s) en manœuvre.
            </p>
            <div className="row-actions">
              <button onClick={() => trackView.onToggleLayer('falls')}>
                <Icon name="fall" size={16} /> {trackView.layers.falls ? 'Masquer sur la carte' : 'Afficher les chutes'}
              </button>
              <button onClick={() => onGo('falls')}>Voir la liste</button>
            </div>
          </section>
        )}
        <ConditionsCard race={race} result={result} />
        <DebriefCard tactics={tactics} onGo={onGo} />
        <Collapsible title="Parcours et vent" hint="Bouées, lignes, vent, courant">
          <CoursePanel
            race={race}
            update={update}
            placing={placing}
            startPlacing={startPlacing}
            time={replay.time}
            windNow={windNow}
            trackStart={start}
          />
        </Collapsible>
        <Collapsible title="Météo historique" hint="Vent et conditions de la date">
          <WeatherPanel
            race={race}
            update={update}
            samples={samples}
            analysis={result.analysis}
            time={replay.time}
          />
        </Collapsible>
        <Collapsible
          title="Qualité de la trace"
          hint="Précision GPS, trous, anomalies"
          badge={result.warnings.length ? `${result.warnings.length}` : null}
        >
          <QualityPanel
            quality={result.quality}
            warnings={result.warnings}
            uncertainty={race.gpsUncertainty}
            update={update}
            onSeek={onShow}
          />
        </Collapsible>
        <NotesFold race={race} update={update} />
      </div>
    </div>
  )
}
