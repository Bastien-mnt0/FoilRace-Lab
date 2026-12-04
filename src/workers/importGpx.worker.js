// Import d'un fichier GPX hors du fil principal : décodage, parsing, nettoyage de la trace et statistiques.
// Les données GPS ne sont jamais modifiées ici : le résultat est exactement celui de createRace.
// Le fichier est lu par le fil principal (voir importer.js) ; le worker reçoit ses octets.
import { createRaceFast } from '../lib/race.js'
import { assertTextual, decodeText } from '../lib/fileRead.js'
import { GpxFallback } from '../lib/gpx.js'

self.onmessage = ({ data: { buffer, name } }) => {
  try {
    self.postMessage({ type: 'progress', phase: 'read', value: 1 })
    assertTextual(buffer)
    const text = decodeText(buffer)
    let last = 0
    const race = createRaceFast(text, name, (value) => {
      if (value - last >= 0.02) {
        last = value
        self.postMessage({ type: 'progress', phase: value < 0.85 ? 'parse' : 'stats', value })
      }
    })
    self.postMessage({ type: 'done', race, text })
  } catch (error) {
    // Cas inhabituel : le fil principal relit le fichier avec l'analyseur XML complet (mêmes messages d'erreur qu'avant).
    if (error instanceof GpxFallback) self.postMessage({ type: 'fallback' })
    else self.postMessage({ type: 'error', message: error?.message || 'import impossible.' })
  }
}
