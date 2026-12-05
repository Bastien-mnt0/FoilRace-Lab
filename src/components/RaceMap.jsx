import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import Dial from './ui/Dial.jsx'
import MapTools from './ui/MapTools.jsx'
import { splitParts, positionAt } from '../lib/track.js'
import { resolveEvent } from '../lib/events.js'
import { autoScale } from '../lib/speedColor.js'
import { fallPopup, maneuverPopup, speedPopup } from '../lib/eventText.js'
import { createSpeedLayer } from './map/speedLayer.js'
import { LayerButtons, SpeedLegend } from './map/MapLayers.jsx'
import { createLod } from '../lib/simplify.js'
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

// Marqueurs d'événements : chute probable (rouge, plein), perte de vitesse (ambre), perte en manœuvre (gris-bleu),
// manœuvres (T = virement, E = empannage). Taille tactile : au moins 36 px de zone cliquable.
const FALL_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v9m0 0-3.6-3.6M12 13l3.6-3.6" /><path d="M4 18c1.7 0 1.7 1.6 3.3 1.6S9 18 10.7 18s1.7 1.6 3.3 1.6S15.7 18 17.4 18" /></svg>'
const eventIcon = (category) =>
  L.divIcon({
    className: `event-icon ${category}`,
    html: `<span>${FALL_SVG}</span>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  })
const maneuverIcon = (row) =>
  L.divIcon({
    className: `maneuver-icon ${row.type}${row.uncertain ? ' uncertain' : ''}`,
    html: `<span>${row.type === 'tack' ? 'V' : 'E'}</span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  })

// Marges de cadrage : la barre de lecture (en bas) et les outils (à gauche) recouvrent la carte sur grand écran ;
// sur mobile la barre est hors de la carte.
const viewInsets = (extra = 0) => {
  const phone = window.matchMedia('(max-width: 720px)').matches
  return { paddingTopLeft: [phone ? 56 : 84, 36 + extra], paddingBottomRight: [36 + extra, phone ? 36 : 128] }
}

const LINES = [
  ['startLine', 'Départ', 'D', '#34d27b'],
  ['finishLine', 'Arrivée', 'A', '#f4f8fb'],
]

// Nombre de points entre deux reconstructions du tronçon figé de la trace parcourue
const FREEZE_STEP = 200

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
  endpoints = false,
  track,
  children,
}) {
  const container = useRef(null)
  const layers = useRef(null)
  const handlers = useRef({})
  // Calques et navigation vers un événement (optionnels : sans `track`, la carte se comporte comme avant)
  const { focus, onClear, layers: toggles = {}, onToggleLayer, scale: custom = null, onScale, falls = [], maneuvers = [], onSelect, selectedId, onProbe } = track ?? {}
  handlers.current = { placing, onPlace, onMoveMark, onMoveLine, onSelect, onProbe, onClear }
  const [touchHint, setTouchHint] = useState(false)
  const scale = useMemo(() => custom ?? autoScale(samples), [custom, samples])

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
    // Trace complète en fond : affichage simplifié selon le zoom (les données d'origine restent intactes)
    const lod = createLod(parts)
    const base = L.polyline(parts, { color: COLORS.track, weight: 2.5, opacity: 0.55, interactive: false }).addTo(map)
    let shownLevel = null
    const refreshDetail = () => {
      const { level, parts: shown } = lod.forZoom(map.getZoom(), map.getCenter().lat)
      if (level === shownLevel) return
      shownLevel = level
      base.setLatLngs(shown)
    }
    map.on('zoomend', refreshDetail)
    // Parcours déjà effectué : tronçon figé (mis à jour par paliers) + courte queue redessinée à chaque image
    map.createPane('focusPane').style.zIndex = 420
    const focusGroup = L.layerGroup().addTo(map)
    const eventsGroup = L.layerGroup().addTo(map)
    const travelled = L.polyline([], { color: COLORS.travelled, weight: 4, interactive: false }).addTo(map)
    const tail = L.polyline([], { color: COLORS.travelled, weight: 4, interactive: false }).addTo(map)
    const offsets = []
    parts.reduce((count, part) => (offsets.push(count), count + part.length), 0)
    const marks = L.layerGroup().addTo(map)
    const boat = L.marker([samples[0].lat, samples[0].lon], {
      icon: boatIcon,
      interactive: false,
      zIndexOffset: 1000,
    }).addTo(map)

    const bounds = L.latLngBounds(parts.flat())
    map.fitBounds(bounds, viewInsets())
    refreshDetail()
    map.on('click', (event) => {
      if (!handlers.current.placing) {
        // Trace colorée : toucher une portion affiche sa vitesse et place le replay à cet instant
        const hit = layers.current?.colored && layers.current.speed?.probe(event.containerPoint)
        if (hit) {
          L.popup({ closeButton: false, autoPan: false, className: 'event-popup' })
            .setLatLng([hit.sample.lat, hit.sample.lon])
            .setContent(speedPopup(hit.sample.speed, hit.sample.t))
            .openOn(map)
          handlers.current.onProbe?.(hit.sample.t)
        }
        return
      }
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
    layers.current = {
      map, base, travelled, tail, marks, boat, parts, offsets, bounds, focusGroup, eventsGroup,
      speed: null, colored: false, hadFocus: false, markers: new Map(),
      frozen: { key: '', arrow: null, angle: null },
    }

    return () => {
      clearTimeout(hintTimer)
      element.removeEventListener('touchstart', onTouch)
      stopWatching()
      map.remove()
      layers.current = null
    }
  }, [samples])

  useEffect(() => {
    const { travelled, tail, boat, parts, offsets, frozen } = layers.current
    // Le tronçon figé n'est reconstruit que tous les FREEZE_STEP points (ou après un saut dans le temps) ;
    // à chaque image, seule la queue (au plus FREEZE_STEP points) est redessinée.
    const local = position.index - offsets[position.part]
    const frozenCount = Math.floor(local / FREEZE_STEP) * FREEZE_STEP
    const key = `${position.part}:${frozenCount}`
    if (frozen.key !== key) {
      frozen.key = key
      travelled.setLatLngs([...parts.slice(0, position.part), parts[position.part].slice(0, frozenCount + 1)])
    }
    const recent = parts[position.part].slice(frozenCount, local + 1)
    if (!position.gap) recent.push([position.lat, position.lon])
    tail.setLatLngs(recent)
    boat.setLatLng([position.lat, position.lon])
    frozen.arrow ??= boat.getElement()?.querySelector('svg')
    const angle = position.course ?? 0
    if (frozen.arrow && frozen.angle !== angle) {
      frozen.angle = angle
      frozen.arrow.style.transform = `rotate(${angle}deg)`
    }
  }, [samples, position])

  // Coloration de la trace selon la vitesse : une seule couche canvas ; la trace de fond et le tronçon parcouru
  // s'effacent pendant qu'elle est active (le bateau et la queue blanche du replay restent visibles).
  useEffect(() => {
    const l = layers.current
    const active = Boolean(toggles.speed && scale)
    if (active) {
      l.speed ??= createSpeedLayer(samples, scale)
      l.speed.setLimit(position.index + 1) // avant l'ajout : pas d'éclair de trace entièrement colorée
      l.speed.setScale(scale)
      if (!l.map.hasLayer(l.speed)) l.speed.addTo(l.map)
    } else if (l.speed && l.map.hasLayer(l.speed)) {
      l.map.removeLayer(l.speed)
      l.map.closePopup()
    }
    l.colored = active
    // La trace de fond reste visible (la suite du parcours) ; la couleur apparaît au fil du replay
    l.base.setStyle({ opacity: 0.55 })
    l.travelled.setStyle({ opacity: active ? 0 : 1 })
    l.tail.setStyle(active ? { color: '#ffffff', weight: 3, opacity: 0.95 } : { color: COLORS.travelled, weight: 4, opacity: 1 })
  }, [samples, toggles.speed, scale]) // eslint-disable-line react-hooks/exhaustive-deps

  // Replay en marche : la trace se colore progressivement jusqu'au curseur
  useEffect(() => {
    const l = layers.current
    if (l.colored) l.speed.setLimit(position.index + 1)
  }, [position.index])

  // Passage mis en évidence : tronçon de la trace, point repère, puis cadrage de la carte (sans la recharger)
  useEffect(() => {
    const l = layers.current
    l.focusGroup.clearLayers()
    if (!focus) {
      if (l.hadFocus) l.map.fitBounds(l.bounds, viewInsets())
      l.hadFocus = false
      return
    }
    l.hadFocus = true
    const resolved = resolveEvent(samples, focus.event)
    if (!resolved) return
    const style = (weight, color, opacity) => ({ pane: 'focusPane', color, weight, opacity, interactive: false, lineCap: 'round', lineJoin: 'round' })
    if (resolved.span.length) {
      L.polyline(resolved.span, style(11, COLORS.next, 0.5)).addTo(l.focusGroup)
      L.polyline(resolved.span, style(5, '#ffe3d3', 0.95)).addTo(l.focusGroup)
    }
    if (resolved.core.length) L.polyline(resolved.core, style(4, '#ffffff', 1)).addTo(l.focusGroup)
    L.circleMarker([resolved.point.lat, resolved.point.lon], {
      pane: 'focusPane', radius: 9, color: '#ffffff', weight: 3, fillColor: COLORS.next, fillOpacity: 0.95, interactive: false,
    }).addTo(l.focusGroup)
    // Marges : le bas est réservé à la barre de lecture qui recouvre la carte sur grand écran
    const inset = viewInsets(24)
    if (resolved.bounds) l.map.fitBounds(resolved.bounds, { ...inset, maxZoom: 18, animate: true })
    else l.map.setView([resolved.point.lat, resolved.point.lon], Math.max(l.map.getZoom(), 17), { animate: true })
  }, [samples, focus])

  // Marqueurs de chutes et de manœuvres : recréés seulement quand les données ou les calques changent
  useEffect(() => {
    const l = layers.current
    l.eventsGroup.clearLayers()
    l.markers.clear()
    const add = (id, latlng, icon, html, item) => {
      const marker = L.marker(latlng, { icon, keyboard: true, title: item.label ?? item.event?.label ?? '' }).addTo(l.eventsGroup)
      marker.bindPopup(html, { autoPan: false, className: 'event-popup', closeButton: false })
      marker.on('click', () => handlers.current.onSelect?.(item))
      l.markers.set(id, marker)
    }
    if (toggles.maneuvers) {
      for (const row of maneuvers) {
        const at = positionAt(samples, row.t)
        add(row.id, [at.lat, at.lon], maneuverIcon(row), maneuverPopup(row), row)
      }
    }
    if (toggles.falls) {
      for (const event of falls) {
        if (event.category === 'maneuver' && event.id !== selectedId) continue
        add(event.id, [event.position.lat, event.position.lon], eventIcon(event.category), fallPopup(event), event)
      }
    }
  }, [samples, falls, maneuvers, toggles.falls, toggles.maneuvers])

  useEffect(() => {
    for (const [id, marker] of layers.current.markers) marker.getElement()?.classList.toggle('selected', id === selectedId)
  }, [selectedId, falls, maneuvers, toggles.falls, toggles.maneuvers])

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
    if (endpoints) {
      for (const [sample, name, label, kind] of [
        [samples[0], 'Départ', 'D', 'start'],
        [samples.at(-1), 'Arrivée', 'A', 'finish'],
      ]) {
        L.marker([sample.lat, sample.lon], {
          icon: markIcon(label, false, ` track-end ${kind}`),
          interactive: false,
          title: name,
        }).addTo(group)
      }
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
  }, [samples, race.marks, race.course, race.radius, race.startLine, race.finishLine, pending, nextMarkId, readOnly, endpoints])

  return (
    <div className={`map-frame${placing ? ' placing' : ''}`}>
      <div className="map-stage">
      <div ref={container} className="map" role="region" aria-label="Carte de la trace. Les vitesses, distances et statistiques sont disponibles en texte dans les panneaux de l’analyse." />
      <MapTools
        onZoom={(delta) => layers.current.map.setZoom(layers.current.map.getZoom() + delta)}
        onRecenter={() => {
          layers.current.map.fitBounds(layers.current.bounds, viewInsets())
          onClear?.()
        }}
        onCenterBoat={() => {
          const { map } = layers.current
          map.setView([position.lat, position.lon], Math.max(map.getZoom(), 15), { animate: true })
        }}
      />
      {track && onToggleLayer && (
        <LayerButtons
          layers={toggles}
          onToggle={onToggleLayer}
          counts={{ falls: falls.filter((event) => event.category !== 'maneuver').length, maneuvers: maneuvers.length }}
        />
      )}
      {toggles.speed && <SpeedLegend scale={scale} custom={Boolean(custom)} onScale={onScale} />}
      {focus && (
        <div className="focus-chip" role="status">
          <span>{focus.event.label || 'Passage sélectionné'}</span>
          <button onClick={onClear} aria-label="Revenir à la vue générale du parcours">
            Vue générale
          </button>
        </div>
      )}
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
