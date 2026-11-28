import { distance } from '../lib/geo.js'
import { formatDistance } from '../lib/format.js'

export default function LineControl({ title, kind, line, placing, startPlacing, update }) {
  const active = placing === kind

  return (
    <div className="field">
      <span>
        {title} : {line ? formatDistance(distance(line.a, line.b)) : 'non définie'}
      </span>
      <div className="row">
        <button aria-pressed={active} onClick={() => startPlacing(active ? null : kind)}>
          {active ? 'Annuler' : line ? `Retracer : ${title}` : `Tracer : ${title}`}
        </button>
        {line && (
          <button className="danger" onClick={() => update({ [kind]: null })}>
            Supprimer : {title}
          </button>
        )}
      </div>
    </div>
  )
}
