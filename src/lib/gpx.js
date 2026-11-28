const elements = (node, name) => Array.from(node.getElementsByTagNameNS('*', name))

const childText = (node, name) =>
  Array.from(node.childNodes)
    .find((child) => child.localName === name)
    ?.textContent.trim() ?? ''

function readCoordinate(node, attribute, limit) {
  const raw = node.getAttribute(attribute)
  if (raw === null || raw.trim() === '') return null
  const value = Number(raw)
  return Number.isFinite(value) && Math.abs(value) <= limit ? value : null
}

export function parseGpx(text, Parser = globalThis.DOMParser) {
  const document = new Parser().parseFromString(text, 'application/xml')
  if (elements(document, 'parsererror').length) {
    throw new Error('Fichier illisible : le XML est invalide.')
  }
  if (document.documentElement?.localName !== 'gpx') {
    throw new Error("Ce fichier n'est pas un GPX.")
  }

  const segments = elements(document, 'trkseg')
  const points = []
  let total = 0
  let untimed = 0

  segments.forEach((segment, segmentIndex) => {
    for (const node of elements(segment, 'trkpt')) {
      total += 1
      const lat = readCoordinate(node, 'lat', 90)
      const lon = readCoordinate(node, 'lon', 180)
      if (lat === null || lon === null) continue
      const t = Date.parse(childText(node, 'time'))
      if (!Number.isFinite(t)) {
        untimed += 1
        continue
      }
      const hdop = Number(childText(node, 'hdop') || NaN)
      points.push({ lat, lon, t, seg: segmentIndex, ...(Number.isFinite(hdop) && { hdop }) })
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

  const track = elements(document, 'trk')[0]
  return {
    name: track ? childText(track, 'name') : '',
    points,
    ignored: total - points.length,
  }
}
