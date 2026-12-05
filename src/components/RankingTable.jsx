import { maneuverEvent } from '../lib/events.js'
import { formatLoss, formatSeconds, formatTime } from '../lib/format.js'
import { recoveryText } from '../lib/labels.js'

export default function RankingTable({ best, worst, onSeek }) {
  if (!best.length) {
    return <p className="muted">Il faut au moins 2 mesures fiables pour établir un classement.</p>
  }
  const rows = [
    ...best.map((item, i) => [`Efficace ${i + 1}`, item]),
    ...worst.map((item, i) => [`Peu efficace ${i + 1}`, item]),
  ]

  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>Rang</th>
            <th>Heure</th>
            <th>Perte</th>
            <th>Durée</th>
            <th>Relance</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([rank, item]) => (
            <tr key={item.t}>
              <th scope="row">{rank}</th>
              <td>
                <button className="link" onClick={() => onSeek(maneuverEvent(item))}>
                  {formatTime(item.t)}
                </button>
              </td>
              <td>{formatLoss(item.distanceLost)}</td>
              <td>{formatSeconds(item.duration)}</td>
              <td>{recoveryText(item.recovery)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
