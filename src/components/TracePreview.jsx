export default function TracePreview({ points }) {
  const scale = Math.cos((points[0][0] * Math.PI) / 180)
  const xs = points.map((point) => point[1] * scale)
  const ys = points.map((point) => -point[0])
  const min = (values) => values.reduce((a, b) => Math.min(a, b))
  const max = (values) => values.reduce((a, b) => Math.max(a, b))
  const left = min(xs)
  const top = min(ys)
  const width = max(xs) - left
  const height = max(ys) - top
  const size = Math.max(width, height) || 1
  const offsetX = (size - width) / 2
  const offsetY = (size - height) / 2
  const x = (i) => ((xs[i] - left + offsetX) / size) * 100
  const y = (i) => ((ys[i] - top + offsetY) / size) * 100
  const path = points
    .map((point, i) => {
      const command = i === 0 || points[i - 1][2] !== point[2] ? 'M' : 'L'
      return `${command}${x(i).toFixed(1)} ${y(i).toFixed(1)}`
    })
    .join(' ')
  const last = points.length - 1

  return (
    <svg className="preview" viewBox="-6 -6 112 112" aria-hidden="true">
      <path d={path} />
      <circle className="start" cx={x(0).toFixed(1)} cy={y(0).toFixed(1)} r="2.4" />
      <circle className="end" cx={x(last).toFixed(1)} cy={y(last).toFixed(1)} r="2.4" />
    </svg>
  )
}
