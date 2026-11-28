import { signedAngle } from '../lib/geo.js'
import { formatTime, formatNumber } from '../lib/format.js'

export default function WeatherChart({ timeline, series: [[key, label, factor]] }) {
  const values = []
  for (const item of timeline) {
    if (!Number.isFinite(item[key])) continue
    const previous = values.at(-1)
    const value =
      key === 'direction' && previous
        ? previous.value + signedAngle(previous.value, item[key])
        : item[key] * factor
    values.push({ t: item.t, value })
  }
  if (values.length < 2) return null
  const low = Math.min(...values.map((item) => item.value))
  const high = Math.max(...values.map((item) => item.value))
  const first = values[0].t
  const span = values.at(-1).t - first || 1
  const points = values
    .map(
      (item) =>
        `${((item.t - first) / span) * 300},${55 - ((item.value - low) / (high - low || 1)) * 50}`,
    )
    .join(' ')
  const shown = (value) =>
    formatNumber(key === 'direction' ? ((value % 360) + 360) % 360 : value, key === 'direction' ? 0 : 1)

  return (
    <figure className="chart mini">
      <figcaption>
        <span>{label}</span>
        <span>
          {shown(values[0].value)} → {shown(values.at(-1).value)}
        </span>
      </figcaption>
      <svg viewBox="0 0 300 60" preserveAspectRatio="none" aria-label={label}>
        <polyline points={points} />
      </svg>
      <figcaption>
        <span>{formatTime(first)}</span>
        <span>{formatTime(values.at(-1).t)}</span>
      </figcaption>
    </figure>
  )
}
