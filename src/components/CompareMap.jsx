import { useEffect, useRef } from 'react'
import L from 'leaflet'
import MapTools from './ui/MapTools.jsx'
import { splitParts } from '../lib/track.js'

const latLng = (point) => [point.lat, point.lon]

export default function CompareMap({ entries, marks, focus }) {
  const container = useRef(null)
  const layers = useRef(null)

  useEffect(() => {
    const map = L.map(container.current, { zoomControl: false })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; contributeurs <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map)
    L.control.scale({ imperial: false }).addTo(map)
    map.setView([0, 0], 2)
    const group = L.layerGroup().addTo(map)
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(container.current)
    layers.current = { map, group, bounds: null }
    return () => {
      observer.disconnect()
      map.remove()
      layers.current = null
    }
  }, [])

  useEffect(() => {
    const { map, group } = layers.current
    group.clearLayers()
    const bounds = []
    for (const { color, parts, runs } of entries) {
      L.polyline(parts, { color, weight: 2, opacity: focus ? 0.18 : 0.85, interactive: false }).addTo(group)
      if (focus) {
        for (const run of runs) {
          const line = run.points.map(latLng)
          L.polyline(line, { color, weight: 4, interactive: false }).addTo(group)
          bounds.push(...line)
        }
      } else bounds.push(...parts.flat())
    }
    marks.forEach((mark) => {
      L.circle(latLng(mark), { radius: 5, color: '#f8fafc', fillOpacity: 1, interactive: false }).addTo(group)
    })
    if (focus) bounds.push(latLng(focus))
    if (bounds.length) {
      layers.current.bounds = L.latLngBounds(bounds)
      map.fitBounds(layers.current.bounds, { padding: [30, 30], maxZoom: 18 })
    }
  }, [entries, marks, focus])

  return (
    <div className="map-frame">
      <div ref={container} className="map" />
      <MapTools
        onZoom={(delta) => layers.current.map.setZoom(layers.current.map.getZoom() + delta)}
        onRecenter={() => {
          const { map, bounds } = layers.current
          if (bounds) map.fitBounds(bounds, { padding: [30, 30], maxZoom: 18 })
        }}
      />
    </div>
  )
}

export const trackParts = (samples, from, to) =>
  splitParts(samples.filter((sample) => sample.t >= from && sample.t <= to)).filter(Boolean)
