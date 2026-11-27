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
  const path = points
    .map((point, i) => {
      const command = i === 0 || points[i - 1][2] !== point[2] ? 'M' : 'L'
      const x = ((xs[i] - left + offsetX) / size) * 100
      const y = ((ys[i] - top + offsetY) / size) * 100
      return `${command}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')

  return (
    <svg className="preview" viewBox="-6 -6 112 112" aria-hidden="true">
      <path d={path} />
    </svg>
  )
}
