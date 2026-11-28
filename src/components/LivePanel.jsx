import Stat from './Stat.jsx'
import { signedAngle, velocityToward } from '../lib/geo.js'
import { vmgToMark } from '../lib/course.js'
import { throughWater } from '../lib/conditions.js'
import { formatAngle, formatDistance, formatSpeed } from '../lib/format.js'

// Instruments à l'instant du curseur : la vitesse domine, le reste se lit en un coup d'œil.
export default function LivePanel({ position, wind, current, mark }) {
  const water = position.gap
    ? { speed: 0, course: null }
    : throughWater(position.groundSpeed, position.course, current)
  const angle = wind !== null && water.course !== null ? signedAngle(wind, water.course) : null

  return (
    <div className="live card" aria-label="Valeurs à l'instant du curseur">
      <Stat label="Vitesse" hint="Sur le fond" value={position.gap ? '—' : formatSpeed(position.speed)} />
      <div className="stats">
        <Stat label="Cap fond" value={formatAngle(position.course)} />
        <Stat label="Distance" value={formatDistance(position.dist)} />
        {current && (
          <>
            <Stat label="Vitesse surface" value={position.gap ? '—' : formatSpeed(water.speed)} />
            <Stat label="Route surface" value={formatAngle(water.course)} />
          </>
        )}
        <Stat
          label="VMG vent"
          hint="Positive vers le vent, négative sous le vent. Corrigée du courant s'il est saisi."
          value={angle === null ? '—' : formatSpeed(velocityToward(water.speed, water.course, wind))}
        />
        <Stat
          label="Angle au vent"
          value={
            angle === null ? (
              '—'
            ) : (
              <>
                {Math.round(Math.abs(angle))}°
                <small className={angle > 0 ? 'port' : 'starboard'}>
                  {angle > 0 ? 'bâbord' : 'tribord'}
                </small>
              </>
            )
          }
        />
        <Stat
          label={mark ? `VMG → ${mark.name}` : 'VMG bouée'}
          hint="Rapprochement réel, sur le fond"
          value={mark ? formatSpeed(vmgToMark(position, mark)) : '—'}
        />
      </div>
      {position.gap && <p className="notice">Interruption de l'enregistrement GPS</p>}
    </div>
  )
}
