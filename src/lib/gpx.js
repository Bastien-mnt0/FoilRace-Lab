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
