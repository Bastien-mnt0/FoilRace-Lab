import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { splitParts } from '../lib/track.js'
import { courseSteps } from '../lib/course.js'
import { formatAngle, formatSpeed } from '../lib/format.js'

const boatIcon = L.divIcon({
  className: 'boat-icon',
  html: '<svg viewBox="0 0 24 24"><path d="M12 2l7 19-7-4-7 4z"/></svg>',
  iconSize: [30, 30],
  iconAnchor: [15, 15],
})

const markIcon = (label, active, extra = '') =>
  L.divIcon({
    className: `mark-icon${active ? ' active' : ''}${extra}`,
    html: `<span>${label}</span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  })

const LINES = [
  ['startLine', 'Départ', 'D', '#4ade80'],
  ['finishLine', 'Arrivée', 'A', '#f472b6'],
]

const PLACING_HINTS = { startLine: 'la ligne de départ', finishLine: "la ligne d'arrivée" }

export default function RaceMap({
  samples,
  position,
  race,
  nextMarkId,
  placing,
  pending,
  wind,
  current,
  onPlace,
  onMoveMark,
  onMoveLine,
}) {
  const container = useRef(null)
  const layers = useRef(null)
  const handlers = useRef({})
  handlers.current = { placing, onPlace, onMoveMark, onMoveLine }

  useEffect(() => {
    const map = L.map(container.current, { zoomControl: true })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; contributeurs <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map)
    L.control.scale({ imperial: false }).addTo(map)

    const parts = splitParts(samples)
    L.polyline(parts, { color: '#3b82f6', weight: 2, opacity: 0.55, interactive: false }).addTo(map)
    const travelled = L.polyline([], { color: '#22d3ee', weight: 4, interactive: false }).addTo(map)
    const marks = L.layerGroup().addTo(map)
    const boat = L.marker([samples[0].lat, samples[0].lon], {
      icon: boatIcon,
      interactive: false,
      zIndexOffset: 1000,
    }).addTo(map)

    const bounds = L.latLngBounds(parts.flat())
    map.fitBounds(bounds, { padding: [30, 30] })
    map.on('click', (event) => {
      if (!handlers.current.placing) return
      const { lat, lng } = event.latlng.wrap()
      handlers.current.onPlace({ lat, lon: lng })
    })

    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(container.current)
    layers.current = { map, travelled, marks, boat, parts, bounds }

    return () => {
      observer.disconnect()
      map.remove()
      layers.current = null
    }
  }, [samples])

  useEffect(() => {
    const { travelled, boat, parts } = layers.current
    const done = parts.slice(0, position.part)
    const offset = parts.slice(0, position.part).reduce((count, part) => count + part.length, 0)
    const current = parts[position.part].slice(0, position.index - offset + 1)
    if (!position.gap) current.push([position.lat, position.lon])
    travelled.setLatLngs([...done, current])
    boat.setLatLng([position.lat, position.lon])
    const arrow = boat.getElement()?.querySelector('svg')
    if (arrow) arrow.style.transform = `rotate(${position.course ?? 0}deg)`
  }, [samples, position])

  useEffect(() => {
    const { marks: group } = layers.current
    group.clearLayers()
    const sequence = courseSteps(race.marks, race.course).map((step) => step.mark)
    if (sequence.length > 1) {
      L.polyline(
        sequence.map((mark) => [mark.lat, mark.lon]),
        { color: '#f8fafc', weight: 1.5, dashArray: '6 8', opacity: 0.7, interactive: false },
      ).addTo(group)
    }
    for (const [key, name, label, color] of LINES) {
      const line = race[key]
      if (!line) continue
      L.polyline(
        [
          [line.a.lat, line.a.lon],
          [line.b.lat, line.b.lon],
        ],
        { color, weight: 4, interactive: false },
      ).addTo(group)
      for (const end of ['a', 'b']) {
        const handle = L.marker([line[end].lat, line[end].lon], {
          icon: markIcon(label, false, ` line-end ${key}`),
          draggable: true,
          title: `${name} : extrémité`,
        }).addTo(group)
        handle.on('dragend', () => {
          const { lat, lng } = handle.getLatLng().wrap()
          handlers.current.onMoveLine(key, end, { lat, lon: lng })
        })
      }
    }
    if (pending) {
      L.circle([pending.lat, pending.lon], { radius: 4, color: '#fbbf24', interactive: false }).addTo(group)
    }
    race.marks.forEach((mark, i) => {
      const active = mark.id === nextMarkId
      L.circle([mark.lat, mark.lon], {
        radius: race.radius,
        color: active ? '#fbbf24' : '#22d3ee',
        weight: 1,
        fillOpacity: 0.08,
        interactive: false,
      }).addTo(group)
      const marker = L.marker([mark.lat, mark.lon], {
        icon: markIcon(i + 1, active),
        draggable: true,
        title: mark.name,
      }).addTo(group)
      marker.on('dragend', () => {
        const { lat, lng } = marker.getLatLng().wrap()
        handlers.current.onMoveMark(mark.id, { lat, lon: lng })
      })
    })
  }, [samples, race.marks, race.course, race.radius, race.startLine, race.finishLine, pending, nextMarkId])

  return (
    <div className={`map-frame${placing ? ' placing' : ''}`}>
      <div ref={container} className="map" />
      <button
        className="recenter"
        onClick={() => layers.current.map.fitBounds(layers.current.bounds, { padding: [30, 30] })}
      >
        Recentrer
      </button>
      <div className="badges">
        {wind !== null && (
          <div className="wind-badge" title="Le vent vient de cette direction">
            <svg viewBox="0 0 24 24" style={{ transform: `rotate(${wind + 180}deg)` }}>
              <path d="M12 2l6 9h-4v11h-4V11H6z" />
            </svg>
            <span>Vent {formatAngle(wind)}</span>
          </div>
        )}
        {current && (
          <div className="wind-badge" title="Le courant porte vers cette direction">
            <svg viewBox="0 0 24 24" style={{ transform: `rotate(${current.course ?? 0}deg)` }}>
              <path d="M12 2l6 9h-4v11h-4V11H6z" />
            </svg>
            <span>Courant {formatSpeed(current.speed)}</span>
          </div>
        )}
      </div>
      {placing && (
        <div className="map-hint">
          {placing === 'mark'
            ? 'Cliquez sur la carte pour poser une bouée'
            : `Cliquez pour la ${pending ? '2e' : '1re'} extrémité de ${PLACING_HINTS[placing]}`}
        </div>
      )}
    </div>
  )
}
