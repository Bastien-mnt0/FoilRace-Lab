import Icon from './ui/Icon.jsx'
import { formatTime } from '../lib/format.js'

export default function Readings({ readings, describe, onRemove }) {
  return (
    <ul className="list">
      {readings.map((reading) => (
        <li key={reading.t}>
          <span className="grow">
            {readings.length === 1 ? 'Valeur constante' : formatTime(reading.t)} :{' '}
            {describe(reading)}
          </span>
          <button
            className="danger icon-btn"
            aria-label={`Supprimer le relevé de ${formatTime(reading.t)}`}
            onClick={() => onRemove(reading.t)}
          >
            <Icon name="x" size={16} />
          </button>
        </li>
      ))}
    </ul>
  )
}
