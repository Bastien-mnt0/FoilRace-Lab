import RaceMap from '../RaceMap.jsx'
import ReplayControls from '../ReplayControls.jsx'
import SpeedChart from '../SpeedChart.jsx'
import LivePanel from '../LivePanel.jsx'
import CoursePanel from '../CoursePanel.jsx'
import WeatherPanel from '../WeatherPanel.jsx'
import QualityPanel from '../QualityPanel.jsx'
import Collapsible from '../ui/Collapsible.jsx'
import { ConditionsCard, DebriefCard, KpiCard, NotesFold } from './OverviewSection.jsx'

export default function ReplaySection({
  race, result, samples, position, replay, start, end, target, windNow, currentNow,
  placing, lineStart, startPlacing, onPlace, onMoveMark, onMoveLine, update,
  performance, tactics, onGo,
}) {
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
        >
          <ReplayControls replay={replay} start={start} end={end} />
        </RaceMap>
        <KpiCard result={result} performance={performance} />
        <LivePanel position={position} wind={windNow} current={currentNow} mark={target} />
        <SpeedChart samples={samples} time={replay.time} onSeek={replay.seek} />
      </div>
      <div className="replay-rail">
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
            onSeek={replay.seek}
          />
        </Collapsible>
        <NotesFold race={race} update={update} />
      </div>
    </div>
  )
}
