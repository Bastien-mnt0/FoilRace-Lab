import { useMemo } from 'react'
import RaceMap from './RaceMap.jsx'
import ReplayControls from './ReplayControls.jsx'
import Stat from './Stat.jsx'
import Icon from './ui/Icon.jsx'
import { useReplay } from '../hooks/useReplay.js'
import { buildTrack, positionAt } from '../lib/track.js'
import { windAt } from '../lib/conditions.js'
import { formatDate, formatDistance, formatDuration, formatSpeed } from '../lib/format.js'

const noop = () => {}

// Une vraie régate, en lecture seule : carte Leaflet, replay, bouées et vent issus du GPX
// et du manifeste fournis dans public/demo/. L'analyse complète s'ouvre d'un clic.
export default function DemoRace({ demo, onOpen, busy }) {
  const { race, meta } = demo
  const samples = useMemo(() => buildTrack(race.points), [race.points])
  const start = samples[0].t
  const end = samples[samples.length - 1].t
  const replay = useReplay(start, end)
  const position = useMemo(() => positionAt(samples, replay.time), [samples, replay.time])

  return (
    <figure className="demo">
      <RaceMap
        readOnly
        samples={samples}
        position={position}
        race={race}
        wind={windAt(race, replay.time)}
        current={null}
        onPlace={noop}
        onMoveMark={noop}
        onMoveLine={noop}
      >
        <ReplayControls replay={replay} start={start} end={end} />
      </RaceMap>
      <figcaption>
        <div className="demo-head">
          <div>
            <p className="eyebrow">Exemple réel</p>
            <h2>{race.name}</h2>
            <p className="muted">{formatDate(race.date)}</p>
          </div>
          <button className="primary" disabled={busy} onClick={onOpen}>
            Ouvrir l’analyse <Icon name="chevron-right" size={18} />
          </button>
        </div>
        <div className="stats three">
          <Stat label="Distance" value={formatDistance(race.overview.distance)} />
          <Stat label="Durée" value={formatDuration(race.overview.duration)} />
          <Stat label="Vitesse max" value={formatSpeed(race.overview.maxSpeed)} />
        </div>
        {(meta.credit || meta.license) && (
          <p className="muted demo-credit">
            {meta.sourceUrl ? (
              <a href={meta.sourceUrl} target="_blank" rel="noreferrer">
                {meta.credit || 'Source'}
              </a>
            ) : (
              meta.credit
            )}
            {meta.credit && meta.license ? ' · ' : ''}
            {meta.license}
          </p>
        )}
      </figcaption>
    </figure>
  )
}
