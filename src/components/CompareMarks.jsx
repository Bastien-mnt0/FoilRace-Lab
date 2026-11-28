import { MARK_ZONE } from '../lib/trajectories.js'
import { formatDistance, formatDuration, formatSpeed, formatTime } from '../lib/format.js'

export default function CompareMarks({ entries, mark }) {
  return (
    <section>
      <h2>
        Trajectoires à moins de {MARK_ZONE} m de {mark.name}
      </h2>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {['Régate', 'Heure', 'Au plus près', 'Distance dans la zone', 'Temps dans la zone', 'V. entrée', 'V. au plus près', 'V. min', 'V. sortie'].map((title) => (
                <th key={title}>{title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {entries.flatMap((entry) =>
              entry.runs.length === 0
                ? [
                    <tr key={entry.id}>
                      <th scope="row">{entry.race.name}</th>
                      <td colSpan="8">Aucun passage dans la zone pendant la course.</td>
                    </tr>,
                  ]
                : entry.runs.map((run) => (
                    <tr key={`${entry.id}-${run.t}`}>
                      <th scope="row">
                        <i className="swatch" style={{ background: entry.color }} />
                        {entry.race.name}
                      </th>
                      <td>{formatTime(run.t)}</td>
                      <td>{formatDistance(run.closest)}</td>
                      <td>{formatDistance(run.length)}</td>
                      <td>{formatDuration(run.duration)}</td>
                      <td>{formatSpeed(run.entrySpeed)}</td>
                      <td>{formatSpeed(run.passageSpeed)}</td>
                      <td>{formatSpeed(run.minSpeed)}</td>
                      <td>{formatSpeed(run.exitSpeed)}</td>
                    </tr>
                  )),
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
