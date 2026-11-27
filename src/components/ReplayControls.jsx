import { formatDuration, formatTime } from '../lib/format.js'

const RATES = [1, 5, 10, 30, 60]

export default function ReplayControls({ replay, start, end }) {
  const { time, playing, rate, setRate, seek, toggle } = replay

  return (
    <div className="replay card">
      <button className="primary play" onClick={toggle}>
        {playing ? 'Pause' : 'Lecture'}
      </button>
      <input
        type="range"
        aria-label="Curseur temporel"
        min={0}
        max={end - start}
        step={100}
        value={time - start}
        onChange={(event) => seek(start + Number(event.target.value))}
      />
      <output>
        <strong>{formatDuration((time - start) / 1000)}</strong> /{' '}
        {formatDuration((end - start) / 1000)}
        <small>{formatTime(time)}</small>
      </output>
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
