import { cleanLabel } from './text.js'

// Nombre maximal de points lus dans un fichier (identique à la limite des sauvegardes JSON).
export const MAX_POINTS = 2_000_000

const elements = (node, name) => Array.from(node.getElementsByTagNameNS('*', name))

// Enfants directs uniquement : un fichier peut imbriquer des centaines de <trkseg>, et parcourir tous les
// descendants de chacun recompterait les mêmes points à chaque niveau (amplification mémoire/CPU).
const children = (node, name) => Array.from(node.childNodes).filter((child) => child.localName === name)

const childText = (node, name) =>
  Array.from(node.childNodes)
    .find((child) => child.localName === name)
    ?.textContent.trim() ?? ''

// Nombre décimal strict : refuse l'hexadécimal (« 0x10 »), « Infinity », les virgules et tout texte parasite.
const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/
function readNumber(raw, limit = Infinity) {
  if (raw === null || raw === undefined) return null
  const text = String(raw).trim()
  if (!DECIMAL.test(text)) return null
  const value = Number(text)
  return Number.isFinite(value) && Math.abs(value) <= limit ? value : null
}

const readCoordinate = (node, attribute, limit) => readNumber(node.getAttribute(attribute), limit)

export function parseGpx(text, Parser = globalThis.DOMParser) {
  // Un GPX n'a jamais besoin d'entités personnalisées : on refuse toute déclaration (XXE, « billion laughs »)
  // même si le parseur du navigateur ne résout pas les entités externes.
  if (/<!ENTITY/i.test(text)) throw new Error('Fichier refusé : déclaration d’entité XML non autorisée.')
  const document = new Parser().parseFromString(text, 'application/xml')
  if (elements(document, 'parsererror').length) {
    throw new Error('Fichier illisible : le XML est invalide.')
  }
  if (document.documentElement?.localName !== 'gpx') {
    throw new Error("Ce fichier n'est pas un GPX.")
  }

  const tracks = children(document.documentElement, 'trk')
  const segments = tracks.flatMap((track) => children(track, 'trkseg'))
  const points = []
  let total = 0
  let untimed = 0

  segments.forEach((segment, segmentIndex) => {
    for (const node of children(segment, 'trkpt')) {
      total += 1
      if (total > MAX_POINTS) throw new Error('Trace trop volumineuse (2 millions de points maximum).')
      const lat = readCoordinate(node, 'lat', 90)
      const lon = readCoordinate(node, 'lon', 180)
      if (lat === null || lon === null) continue
      const t = Date.parse(childText(node, 'time'))
      if (!Number.isFinite(t)) {
        untimed += 1
        continue
      }
      const hdop = readNumber(childText(node, 'hdop'))
      points.push({ lat, lon, t, seg: segmentIndex, ...(hdop !== null && hdop >= 0 && { hdop }) })
    }
  })

  if (!total) throw new Error('Aucun point de trace (trkpt) dans ce fichier.')
  if (points.length < 2) {
    throw new Error(
      untimed
        ? 'Les points ne sont pas horodatés : replay et vitesses impossibles.'
        : 'La trace doit contenir au moins deux points valides.',
    )
  }

  const track = tracks[0]
  return {
    name: track ? cleanLabel(childText(track, 'name')) : '',
    points,
    ignored: total - points.length,
  }
}

// ---------- Lecture rapide (sans DOM) ----------
//
// Même résultat que parseGpx sur un fichier GPX ordinaire, mais sans construire l'arbre DOM : environ 10 fois plus
// rapide, et utilisable dans un Web Worker (qui n'a pas de DOMParser). L'imbrication des balises est vérifiée.
// Tout cas inhabituel (entités, CDATA, racine inattendue, structure imprévue) lève GpxFallback : l'appelant relance
// alors parseGpx, qui produit les messages d'erreur d'origine.
export class GpxFallback extends Error {}

const START_TAG = /([^\s/>!?]+)((?:"[^"]*"|'[^']*'|[^>"'])*)>/y
const ATTRIBUTE = (name) => new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)
const LAT = ATTRIBUTE('lat')
const LON = ATTRIBUTE('lon')
const attributeValue = (match) => (match ? (match[1] ?? match[2]) : null)
const localName = (name) => name.slice(name.indexOf(':') + 1)

export function parseGpxFast(text, onProgress) {
  if (/<!ENTITY/i.test(text)) throw new Error('Fichier refusé : déclaration d’entité XML non autorisée.')
  const invalid = () => new Error('Fichier illisible : le XML est invalide.')
  const length = text.length
  const stack = []
  const points = []
  let pos = 0
  let rootClosed = false
  let tracks = 0
  let segment = -1
  let name = ''
  let nameSeen = false
  let total = 0
  let untimed = 0
  let current = null // point en cours de lecture : { lat, lon, time, hdop }
  let nextReport = 0

  const leafText = (from) => {
    const end = text.indexOf('<', from)
    if (end === -1) throw invalid()
    const content = text.slice(from, end)
    if (content.includes('&')) throw new GpxFallback('entité')
    return content.trim()
  }

  const finishPoint = () => {
    const { lat, lon, time, hdop } = current
    current = null
    if (lat === null || lon === null) return
    const t = Date.parse(time)
    if (!Number.isFinite(t)) {
      untimed += 1
      return
    }
    const hdopValue = readNumber(hdop)
    points.push({ lat, lon, t, seg: segment, ...(hdopValue !== null && hdopValue >= 0 && { hdop: hdopValue }) })
  }

  while ((pos = text.indexOf('<', pos)) !== -1) {
    if (onProgress && pos >= nextReport) {
      onProgress(pos / length)
      nextReport = pos + length / 50
    }
    const next = text.charCodeAt(pos + 1)
    if (next === 63) {
      // <? ... ?>
      const end = text.indexOf('?>', pos + 2)
      if (end === -1) throw invalid()
      pos = end + 2
      continue
    }
    if (next === 33) {
      if (text.startsWith('<!--', pos)) {
        const end = text.indexOf('-->', pos + 4)
        if (end === -1) throw invalid()
        pos = end + 3
        continue
      }
      throw new GpxFallback('déclaration')
    }
    if (next === 47) {
      // balise fermante
      const end = text.indexOf('>', pos + 2)
      if (end === -1) throw invalid()
      const closing = localName(text.slice(pos + 2, end).trim())
      if (stack.pop() !== closing) throw invalid()
      if (current && stack.length === 3 && closing === 'trkpt') finishPoint()
      if (!stack.length) rootClosed = true
      pos = end + 1
      continue
    }

    START_TAG.lastIndex = pos + 1
    const match = START_TAG.exec(text)
    if (!match) throw invalid()
    if (rootClosed) throw invalid()
    const tag = localName(match[1])
    const attributes = match[2]
    const selfClosing = attributes.endsWith('/')
    const depth = stack.length
    pos = START_TAG.lastIndex

    if (depth === 0 && tag !== 'gpx') throw new GpxFallback('racine')
    const under = (...names) => names.every((expected, i) => stack[i + 1] === expected)

    if (depth === 1 && tag === 'trk') {
      tracks += 1
    } else if (depth === 2 && tag === 'trkseg' && under('trk')) {
      segment += 1
    } else if (depth === 3 && tag === 'trkpt' && under('trk', 'trkseg')) {
      total += 1
      if (total > MAX_POINTS) throw new Error('Trace trop volumineuse (2 millions de points maximum).')
      if (attributes.includes('&')) throw new GpxFallback('entité')
      current = {
        lat: readNumber(attributeValue(LAT.exec(attributes)), 90),
        lon: readNumber(attributeValue(LON.exec(attributes)), 180),
        time: '',
        hdop: null,
      }
      if (selfClosing) {
        finishPoint()
        continue
      }
    } else if (depth === 4 && current && !selfClosing) {
      if (tag === 'time' && !current.time && under('trk', 'trkseg', 'trkpt')) current.time = leafText(pos)
      else if (tag === 'hdop' && current.hdop === null && under('trk', 'trkseg', 'trkpt')) current.hdop = leafText(pos)
    } else if (depth === 2 && tag === 'name' && tracks === 1 && under('trk') && !nameSeen && !selfClosing) {
      nameSeen = true
      name = leafText(pos)
    }
    if (!selfClosing) stack.push(tag)
    else if (depth === 0) rootClosed = true
  }

  if (stack.length || !rootClosed) throw invalid()
  if (!total) throw new Error('Aucun point de trace (trkpt) dans ce fichier.')
  if (points.length < 2) {
    throw new Error(
      untimed
        ? 'Les points ne sont pas horodatés : replay et vitesses impossibles.'
        : 'La trace doit contenir au moins deux points valides.',
    )
  }
  if (onProgress) onProgress(1)
  return { name: tracks ? cleanLabel(name) : '', points, ignored: total - points.length }
}
