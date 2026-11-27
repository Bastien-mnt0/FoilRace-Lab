import { useMemo } from 'react'
import { formatSpeed } from '../lib/format.js'

const WIDTH = 1000
const HEIGHT = 100
const COLUMNS = 500

export default function SpeedChart({ samples, time, onSeek }) {
  const start = samples[0].t
  const span = samples[samples.length - 1].t - start

  const { path, peak } = useMemo(() => {
    const columns = new Map()
    let highest = 0
    for (const sample of samples) {
      const column = Math.round(((sample.t - start) / span) * COLUMNS)
      const key = `${sample.part}:${column}`
      const known = columns.get(key)
      if (!known || sample.speed > known.speed) {
        columns.set(key, { column, speed: sample.speed, part: sample.part })
      }
      highest = Math.max(highest, sample.speed)
    }
    let previous = null
    const commands = [...columns.values()].map(({ column, speed, part }) => {
      const command = part === previous ? 'L' : 'M'
      previous = part
      const y = HEIGHT - (speed / (highest || 1)) * (HEIGHT - 4)
      return `${command}${(column / COLUMNS) * WIDTH} ${y.toFixed(1)}`
    })
    return { path: commands.join(' '), peak: highest }
  }, [samples, start, span])

  const seekFromEvent = (event) => {
    const box = event.currentTarget.getBoundingClientRect()
    onSeek(start + ((event.clientX - box.left) / box.width) * span)
  }

  const cursor = ((time - start) / span) * WIDTH

  return (
    <figure className="chart card">
      <figcaption>
        <span>Vitesse (lissée 3 s)</span>
        <span>Échelle : 0 à {formatSpeed(peak)}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        onPointerDown={seekFromEvent}
        onPointerMove={(event) => event.buttons === 1 && seekFromEvent(event)}
      >
        <path d={path} />
        <line x1={cursor} x2={cursor} y1="0" y2={HEIGHT} />
      </svg>
    </figure>
  )
}
