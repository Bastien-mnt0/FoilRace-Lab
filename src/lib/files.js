// Téléchargement d'un contenu généré dans le navigateur (aucun envoi réseau).
export function downloadBlob(content, fileName, type) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }))
  const link = Object.assign(document.createElement('a'), { href: url, download: fileName })
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

// Rappel affiché après chaque export : une trace GPS est une donnée personnelle.
export const PRIVACY_NOTE = 'Ce fichier contient vos positions et horodatages : partagez-le avec prudence.'

export const EXPORTS = {
  gpx: { label: 'GPX', type: 'application/gpx+xml', extension: 'gpx' },
  csv: { label: 'CSV', type: 'text/csv;charset=utf-8', extension: 'csv' },
  json: { label: 'JSON', type: 'application/json', extension: 'json' },
}

// Charge les exporteurs à la demande puis télécharge. Renvoie le nom du fichier créé.
export async function exportRace(kind, race, { result } = {}) {
  const { toGpx, toCsv, toBackup, fileSlug } = await import('./exporters.js')
  const { type, extension } = EXPORTS[kind]
  let analysis = result
  if (kind === 'json' && !analysis) {
    try {
      analysis = (await import('./raceAnalysis.js')).analyzeRace(race)
    } catch {
      analysis = null // l'instantané des statistiques est facultatif
    }
  }
  const content =
    kind === 'gpx' ? toGpx(race) : kind === 'csv' ? toCsv(race) : toBackup(race, { result: analysis })
  const prefix = kind === 'json' ? 'sauvegarde' : kind
  const fileName = `${prefix}-${fileSlug(race.name)}.${extension}`
  downloadBlob(content, fileName, type)
  return fileName
}
