import Stat from './Stat.jsx'
import { signedAngle, velocityToward } from '../lib/geo.js'
import { vmgToMark } from '../lib/course.js'
import { formatAngle, formatDistance, formatSpeed } from '../lib/format.js'

export default function LivePanel({ position, wind, mark }) {
  const hasCourse = position.course !== null
  const angle = wind !== null && hasCourse ? signedAngle(wind, position.course) : null

  return (
    <div className="stats live card" aria-label="Valeurs à l'instant du curseur">
      <Stat label="Vitesse" value={position.gap ? '—' : formatSpeed(position.speed)} />
      <Stat label="Cap fond" value={formatAngle(position.course)} />
      <Stat label="Distance" value={formatDistance(position.dist)} />
      <Stat
        label="VMG vent"
        hint="Positive vers le vent, négative sous le vent"
        value={angle === null ? '—' : formatSpeed(velocityToward(position.groundSpeed, position.course, wind))}
      />
      <Stat
        label="Angle au vent"
        value={
          angle === null
            ? '—'
            : `${Math.round(Math.abs(angle))}° ${angle > 0 ? 'bâbord' : 'tribord'}`
        }
      />
      <Stat
        label={mark ? `VMG → ${mark.name}` : 'VMG bouée'}
        value={mark ? formatSpeed(vmgToMark(position, mark)) : '—'}
      />
      {position.gap && <p className="notice">Interruption de l'enregistrement GPS</p>}
    </div>
  )
}
