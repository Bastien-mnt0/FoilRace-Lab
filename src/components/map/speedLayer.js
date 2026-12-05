import L from 'leaflet'
import { LUT_SIZE, PALETTE, bucketFor } from '../../lib/speedColor.js'

// Couche Leaflet unique qui dessine toute la trace colorée selon la vitesse sur UN canvas.
// Une couche par segment (des dizaines de milliers de polylines) serait bien trop lourde : ici, un seul élément DOM,
// des segments regroupés par couleur (une seule passe de tracé par teinte), et seulement ceux qui sont à l'écran.
// Les points d'origine ne sont jamais modifiés ni supprimés : à fort dézoom, les points distants de moins de 2 px
// sont fondus à l'AFFICHAGE (la couleur est alors la vitesse moyenne de ce tronçon).

const TILE = 256
const PADDING = 0.25 // le canvas déborde de l'écran pour que le déplacement à la main ne montre pas de bord vide
const MIN_PIXELS = 2
const LINE = 4.5
const OUTLINE = 7.5

const mercatorY = (lat) => {
  const s = Math.sin((lat * Math.PI) / 180)
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)
}

export function createSpeedLayer(samples, initialScale) {
  const count = samples.length
  const mx = new Float64Array(count)
  const my = new Float64Array(count)
  for (let i = 0; i < count; i += 1) {
    mx[i] = (samples[i].lon + 180) / 360
    my[i] = mercatorY(samples[i].lat)
  }

  const Layer = L.Layer.extend({
    initialize() {
      this._scale = initialScale
      this._hits = null
      this._frame = 0
      this._limit = count - 1 // dernier échantillon dessiné : la couleur apparaît au fil du replay
      this._drawn = -1
      this._proj = null
    },

    onAdd(map) {
      this._map = map
      const pane = map.getPane('speedPane') ?? map.createPane('speedPane')
      pane.style.zIndex = 410
      pane.style.pointerEvents = 'none'
      this._canvas = L.DomUtil.create('canvas', 'speed-canvas', pane)
      this._canvas.setAttribute('aria-hidden', 'true')
      this._onEnd = () => this._reset()
      this._onZoomStart = () => {
        this._canvas.style.opacity = '0'
      }
      map.on({ moveend: this._onEnd, zoomend: this._onEnd, resize: this._onEnd, zoomstart: this._onZoomStart })
      this._reset()
    },

    onRemove(map) {
      map.off({ moveend: this._onEnd, zoomend: this._onEnd, resize: this._onEnd, zoomstart: this._onZoomStart })
      cancelAnimationFrame(this._frame)
      L.DomUtil.remove(this._canvas)
      this._canvas = null
      this._hits = null
    },

    // Affichage progressif : seuls les échantillons jusqu'à `index` (curseur du replay) sont colorés.
    // En avant, on ne dessine que les nouveaux segments ; en arrière (retour, saut), on redessine tout.
    setLimit(index) {
      const limit = Math.max(0, Math.min(count - 1, index))
      if (limit === this._limit) return
      const forward = limit > this._limit
      this._limit = limit
      if (!this._canvas || !this._proj) return
      if (forward && this._drawn >= 0) this._extend(limit)
      else this._schedule()
    },

    _extend(to) {
      const { world, ox, oy, ratio } = this._proj
      const ctx = this._canvas.getContext('2d')
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      const scale = this._scale
      if (!scale) return
      const from = Math.max(1, this._drawn + 1)
      const buckets = new Map()
      const flat = []
      for (let i = from; i <= to; i += 1) {
        if (samples[i].part !== samples[i - 1].part) continue
        const seg = [mx[i - 1] * world - ox, my[i - 1] * world - oy, mx[i] * world - ox, my[i] * world - oy]
        flat.push(...seg)
        const bucket = bucketFor((samples[i].speed + samples[i - 1].speed) / 2, scale)
        if (!buckets.has(bucket)) buckets.set(bucket, [])
        buckets.get(bucket).push(...seg)
        if (i > this._drawn && this._hits) {
          this._hits.x0.push(seg[0])
          this._hits.y0.push(seg[1])
          this._hits.x1.push(seg[2])
          this._hits.y1.push(seg[3])
          this._hits.from.push(i - 1)
          this._hits.to.push(i)
        }
      }
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      for (let k = 0; k < flat.length; k += 4) {
        ctx.moveTo(flat[k], flat[k + 1])
        ctx.lineTo(flat[k + 2], flat[k + 3])
      }
      // Le contour est posé DERRIÈRE ce qui est déjà dessiné : il ne vient jamais mordre sur les segments précédents
      // (sinon chaque jonction laisse un point sombre, effet « hachuré » en lecture).
      ctx.globalCompositeOperation = 'destination-over'
      ctx.strokeStyle = 'rgba(2, 12, 24, 0.6)'
      ctx.lineWidth = OUTLINE
      ctx.stroke()
      ctx.globalCompositeOperation = 'source-over'
      ctx.lineWidth = LINE
      for (const [bucket, list] of buckets) {
        ctx.beginPath()
        for (let k = 0; k < list.length; k += 4) {
          ctx.moveTo(list[k], list[k + 1])
          ctx.lineTo(list[k + 2], list[k + 3])
        }
        ctx.strokeStyle = PALETTE[bucket]
        ctx.stroke()
      }
      this._drawn = to
    },

    setScale(scale) {
      this._scale = scale
      if (this._map) this._schedule()
    },

    _schedule() {
      cancelAnimationFrame(this._frame)
      this._frame = requestAnimationFrame(() => this._reset())
    },

    _reset() {
      const map = this._map
      if (!map || !this._canvas) return
      const size = map.getSize()
      const padX = size.x * PADDING
      const padY = size.y * PADDING
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      const width = Math.ceil(size.x + 2 * padX)
      const height = Math.ceil(size.y + 2 * padY)
      const canvas = this._canvas
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio)
        canvas.height = Math.round(height * ratio)
        canvas.style.width = `${width}px`
        canvas.style.height = `${height}px`
      }
      L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([-padX, -padY]))
      canvas.style.opacity = '1'
      this._pad = { x: padX, y: padY }
      this._draw(width, height, ratio, [-padX, -padY])
    },

    _draw(width, height, ratio, topLeft) {
      const ctx = this._canvas.getContext('2d')
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, width, height)
      const scale = this._scale
      this._hits = { x0: [], y0: [], x1: [], y1: [], from: [], to: [] }
      const stop = this._limit
      this._drawn = stop
      if (!scale || count < 2 || stop < 1) return
      const map = this._map
      const world = TILE * 2 ** map.getZoom()
      const origin = map.containerPointToLatLng(topLeft)
      const ox = ((origin.lng + 180) / 360) * world
      const oy = mercatorY(origin.lat) * world
      this._proj = { world, ox, oy, ratio }

      const buckets = Array.from({ length: LUT_SIZE }, () => [])
      const hits = this._hits
      const margin = 24
      let anchor = 0
      let ax = mx[0] * world - ox
      let ay = my[0] * world - oy
      let sum = samples[0].speed
      let n = 1
      for (let i = 1; i <= stop; i += 1) {
        if (samples[i].part !== samples[anchor].part) {
          anchor = i
          ax = mx[i] * world - ox
          ay = my[i] * world - oy
          sum = samples[i].speed
          n = 1
          continue
        }
        const x = mx[i] * world - ox
        const y = my[i] * world - oy
        sum += samples[i].speed
        n += 1
        const last = i === stop || samples[i + 1].part !== samples[i].part
        if (!last && Math.hypot(x - ax, y - ay) < MIN_PIXELS) continue
        const outside =
          (ax < -margin && x < -margin) ||
          (ax > width + margin && x > width + margin) ||
          (ay < -margin && y < -margin) ||
          (ay > height + margin && y > height + margin)
        if (!outside) {
          buckets[bucketFor(sum / n, scale)].push(ax, ay, x, y)
          hits.x0.push(ax)
          hits.y0.push(ay)
          hits.x1.push(x)
          hits.y1.push(y)
          hits.from.push(anchor)
          hits.to.push(i)
        }
        anchor = i
        ax = x
        ay = y
        sum = samples[i].speed
        n = 1
      }

      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      // Contour sombre : la trace reste lisible sur le fond de carte quelle que soit la couleur
      ctx.beginPath()
      for (const list of buckets) {
        for (let k = 0; k < list.length; k += 4) {
          ctx.moveTo(list[k], list[k + 1])
          ctx.lineTo(list[k + 2], list[k + 3])
        }
      }
      ctx.strokeStyle = 'rgba(2, 12, 24, 0.6)'
      ctx.lineWidth = OUTLINE
      ctx.stroke()
      ctx.lineWidth = LINE
      for (let b = 0; b < LUT_SIZE; b += 1) {
        const list = buckets[b]
        if (!list.length) continue
        ctx.beginPath()
        for (let k = 0; k < list.length; k += 4) {
          ctx.moveTo(list[k], list[k + 1])
          ctx.lineTo(list[k + 2], list[k + 3])
        }
        ctx.strokeStyle = PALETTE[b]
        ctx.stroke()
      }
    },

    // Portion de trace la plus proche d'un point de l'écran (pixels du conteneur) : renvoie l'échantillon tout proche.
    probe(containerPoint, tolerance = 16) {
      const hits = this._hits
      if (!hits || !this._pad) return null
      const px = containerPoint.x + this._pad.x
      const py = containerPoint.y + this._pad.y
      let best = Infinity
      let found = -1
      for (let k = 0; k < hits.from.length; k += 1) {
        const dx = hits.x1[k] - hits.x0[k]
        const dy = hits.y1[k] - hits.y0[k]
        const length = dx * dx + dy * dy
        const along = length ? Math.max(0, Math.min(1, ((px - hits.x0[k]) * dx + (py - hits.y0[k]) * dy) / length)) : 0
        const distance = Math.hypot(px - (hits.x0[k] + along * dx), py - (hits.y0[k] + along * dy))
        if (distance < best) {
          best = distance
          found = k
        }
      }
      if (found === -1 || best > tolerance) return null
      // Échantillon le plus proche du clic dans le tronçon touché
      const world = TILE * 2 ** this._map.getZoom()
      const origin = this._map.containerPointToLatLng([-this._pad.x, -this._pad.y])
      const ox = ((origin.lng + 180) / 360) * world
      const oy = mercatorY(origin.lat) * world
      let nearest = hits.from[found]
      let nearestDistance = Infinity
      for (let i = hits.from[found]; i <= hits.to[found]; i += 1) {
        const d = Math.hypot(mx[i] * world - ox - px, my[i] * world - oy - py)
        if (d < nearestDistance) {
          nearestDistance = d
          nearest = i
        }
      }
      return { index: nearest, sample: samples[nearest] }
    },
  })
  return new Layer()
}
