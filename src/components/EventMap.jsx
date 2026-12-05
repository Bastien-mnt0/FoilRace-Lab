import { useEffect, useRef } from 'react'
import RaceMap from './RaceMap.jsx'
import ReplayControls from './ReplayControls.jsx'

// Carte + replay à l'intérieur d'une section (Manœuvres, Chutes) : même carte, même curseur que la vue d'ensemble.
// Quand un passage est sélectionné et que la carte n'est pas à l'écran (mobile), elle est ramenée dans la vue.
export default function EventMap({ ctx }) {
  const { race, samples, position, replay, start, end, windNow, currentNow, trackView } = ctx
  const frame = useRef(null)
  const nonce = trackView.focus?.nonce
  useEffect(() => {
    if (nonce) frame.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [nonce])
  return (
    <div className="event-map" ref={frame}>
      <RaceMap
        samples={samples}
        position={position}
        race={race}
        placing={null}
        wind={windNow}
        current={currentNow}
        readOnly
        endpoints
        track={trackView}
        onPlace={() => {}}
        onMoveMark={() => {}}
        onMoveLine={() => {}}
      >
        <ReplayControls replay={replay} start={start} end={end} />
      </RaceMap>
    </div>
  )
}
