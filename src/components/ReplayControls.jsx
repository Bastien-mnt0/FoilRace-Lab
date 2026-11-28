import Icon from './ui/Icon.jsx'
import RangeInput from './ui/RangeInput.jsx'
import { formatDuration, formatTime } from '../lib/format.js'

const RATES = [1, 5, 10, 30, 60]

// Barre de lecture flottante au bas de la carte.
export default function ReplayControls({ replay, start, end }) {
  const { time, playing, rate, setRate, seek, toggle } = replay

  return (
    <div className="replay" role="group" aria-label="Lecture de la trace">
      <button
        className="play"
        aria-label={playing ? 'Pause' : 'Lecture'}
        title={playing ? 'Pause (Espace)' : 'Lecture (Espace)'}
        onClick={toggle}
      >
        <Icon name={playing ? 'pause' : 'play'} size={22} />
      </button>
      <div className="replay-track">
        <output className="replay-time">
          <strong>{formatDuration((time - start) / 1000)}</strong>
          <span>/ {formatDuration((end - start) / 1000)}</span>
          <small>{formatTime(time)}</small>
        </output>
        <RangeInput
          aria-label="Curseur temporel"
          min={0}
          max={end - start}
          step={100}
          value={time - start}
          onChange={(event) => seek(start + Number(event.target.value))}
        />
      </div>
      <select
        aria-label="Vitesse de lecture"
        value={rate}
        onChange={(event) => setRate(Number(event.target.value))}
      >
        {RATES.map((value) => (
          <option key={value} value={value}>
            ×{value}
          </option>
        ))}
      </select>
    </div>
  )
}
