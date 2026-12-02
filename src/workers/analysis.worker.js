// Analyse complète d'une régate (parcours, statistiques, performance, tactique) hors du fil principal.
// Mêmes fonctions que l'application : les résultats sont identiques à ceux d'un calcul sur le fil principal.
import { buildTrack } from '../lib/track.js'
import { analyzeRace } from '../lib/raceAnalysis.js'
import { analyzePerformance } from '../lib/performance.js'
import { analyzeTactics } from '../lib/tactics.js'
import { packAnalysis } from '../lib/cloud/codec.js'

self.onmessage = ({ data: { race } }) => {
  try {
    const samples = buildTrack(race.points)
    const result = analyzeRace(race, samples)
    const performance = analyzePerformance(result, race)
    const tactics = analyzeTactics(result, race, performance)
    self.postMessage({ type: 'done', packed: packAnalysis({ result, performance, tactics }) })
  } catch (error) {
    self.postMessage({ type: 'error', message: error?.message })
  }
}
