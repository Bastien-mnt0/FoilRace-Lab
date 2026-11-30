import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import Dial from './ui/Dial.jsx'
import MapTools from './ui/MapTools.jsx'
import { splitParts } from '../lib/track.js'
import { courseSteps } from '../lib/course.js'
import { formatAngle, formatSpeed } from '../lib/format.js'
import { isTouchDevice, watchMapSize } from '../lib/mapResize.js'
import { escapeHtml } from '../lib/text.js'

// Palette de la carte (écran sombre) : turquoise pour la trace, orange pour les bouées,
// vert pour le départ, blanc pour l'arrivée.
const COLORS = {
  track: '#4ea5e0',
  travelled: '#3fe0d2',
  course: '#e8f4fb',
  mark: '#ffb020',
  next: '#ff6a3d',
  pending: '#ffc766',
}

const boatIcon = L.divIcon({
  className: 'boat-icon',
  html: '<svg viewBox="0 0 24 24"><path d="M12 2l7 19-7-4-7 4z"/></svg>',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
})

const markIcon = (label, active, extra = '') =>
  L.divIcon({
    className: `mark-icon${active ? ' active' : ''}${extra}`,
    html: `<span>${escapeHtml(label)}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  })

const LINES = [
  ['startLine', 'Départ', 'D', '#34d27b'],
  ['finishLine', 'Arrivée', 'A', '#f4f8fb'],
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
  readOnly = false,
  children,
}) {
  const container = useRef(null)
  const layers = useRef(null)
  const handlers = useRef({})
  handlers.current = { placing, onPlace, onMoveMark, onMoveLine }
  const [touchHint, setTouchHint] = useState(false)

  useEffect(() => {
    const touch = isTouchDevice()
    // Sur écran tactile, un doigt fait défiler la page ; le pincement déplace et zoome la carte
    const map = L.map(container.current, {
      zoomControl: false,
      dragging: !touch,
      tapHold: false,
      zoomSnap: 0.5,
    })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; contributeurs <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map)
    L.control.scale({ imperial: false }).addTo(map)

    const parts = splitParts(samples)
    L.polyline(parts, { color: COLORS.track, weight: 2.5, opacity: 0.55, interactive: false }).addTo(map)
    const travelled = L.polyline([], { color: COLORS.travelled, weight: 4, interactive: false }).addTo(map)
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

    const stopWatching = watchMapSize(map, container.current)

    // Un seul doigt posé sur la carte : on rappelle qu'il en faut deux pour la déplacer
    let hintTimer = 0
    const element = container.current
    const onTouch = (event) => {
      if (!touch || event.touches.length !== 1 || handlers.current.placing) return
      if (event.target.closest('.leaflet-marker-icon')) return
      setTouchHint(true)
      clearTimeout(hintTimer)
      hintTimer = setTimeout(() => setTouchHint(false), 1600)
    }
    if (touch) element.addEventListener('touchstart', onTouch, { passive: true })
    layers.current = { map, travelled, marks, boat, parts, bounds }

    return () => {
      clearTimeout(hintTimer)
      element.removeEventListener('touchstart', onTouch)
      stopWatching()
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
        { color: COLORS.course, weight: 1.5, dashArray: '6 8', opacity: 0.7, interactive: false },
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
          draggable: !readOnly,
          title: `${name} : extrémité`,
        }).addTo(group)
        handle.on('dragend', () => {
          const { lat, lng } = handle.getLatLng().wrap()
          handlers.current.onMoveLine(key, end, { lat, lon: lng })
        })
      }
    }
    if (pending) {
      L.circle([pending.lat, pending.lon], { radius: 4, color: COLORS.pending, interactive: false }).addTo(group)
    }
    race.marks.forEach((mark, i) => {
      const active = mark.id === nextMarkId
      L.circle([mark.lat, mark.lon], {
        radius: race.radius,
        color: active ? COLORS.next : COLORS.mark,
        weight: 1,
        fillOpacity: 0.08,
        interactive: false,
      }).addTo(group)
      const marker = L.marker([mark.lat, mark.lon], {
        icon: markIcon(i + 1, active),
        draggable: !readOnly,
        title: mark.name,
      }).addTo(group)
      marker.on('dragend', () => {
        const { lat, lng } = marker.getLatLng().wrap()
        handlers.current.onMoveMark(mark.id, { lat, lon: lng })
      })
    })
  }, [samples, race.marks, race.course, race.radius, race.startLine, race.finishLine, pending, nextMarkId, readOnly])

  return (
    <div className={`map-frame${placing ? ' placing' : ''}`}>
      <div className="map-stage">
      <div ref={container} className="map" role="region" aria-label="Carte de la trace. Les vitesses, distances et statistiques sont disponibles en texte dans les panneaux de l’analyse." />
      <MapTools
        onZoom={(delta) => layers.current.map.setZoom(layers.current.map.getZoom() + delta)}
        onRecenter={() => layers.current.map.fitBounds(layers.current.bounds, { padding: [30, 30] })}
      />
      <div className="badges">
        {wind !== null && (
          <Dial
            label="Vent"
            value={formatAngle(wind)}
            angle={wind + 180}
            title="Le vent vient de cette direction"
          />
        )}
        {current && (
          <Dial
            flow
            label="Courant"
            value={formatSpeed(current.speed)}
            angle={current.course ?? 0}
            title="Le courant porte vers cette direction"
          />
        )}
      </div>
      {touchHint && (
        <div className="map-hint touch" role="status">
          Deux doigts pour déplacer la carte
        </div>
      )}
      {placing && (
        <div className="map-hint" role="status">
          {placing === 'mark'
            ? 'Cliquez sur la carte pour poser une bouée'
            : `Cliquez pour la ${pending ? '2e' : '1re'} extrémité de ${PLACING_HINTS[placing]}`}
        </div>
      )}
      </div>
      {children}
    </div>
  )
}
