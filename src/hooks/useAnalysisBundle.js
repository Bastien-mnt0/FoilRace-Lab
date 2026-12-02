import { useEffect, useMemo, useRef } from 'react'
import { analyzeRace } from '../lib/raceAnalysis.js'
import { analyzePerformance } from '../lib/performance.js'
import { analyzeTactics } from '../lib/tactics.js'
import { ANALYSIS_VERSION, analysisKey, packAnalysis, unpackAnalysis } from '../lib/cloud/codec.js'
import { summarizeAnalysis } from '../lib/cloud/summary.js'
import { local } from '../lib/cloud/local.js'
import { notifyAnalysisReady } from '../lib/cloud/manager.js'

// Résultat d'analyse complet (analyse, performance, tactique) pour une régate.
// Si un résultat sauvegardé correspond exactement aux données actuelles (même clé), il est réutilisé :
// aucun recalcul. Sinon l'analyse est calculée comme avant, puis sauvegardée (cache local, puis cloud).
export function useAnalysisBundle(race, samples, cached) {
  const { marks, course, radius, startTime, startLine, finishLine, current } = race
  const { wind, windShifts, weather, windSource, gpsUncertainty, ignored, points } = race
  const key = useMemo(
    () => analysisKey(race),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [marks, course, radius, startTime, startLine, finishLine, current, wind, windShifts, weather, windSource, gpsUncertainty, ignored, points],
  )

  const bundle = useMemo(() => {
    if (cached && cached.key === key && cached.version === ANALYSIS_VERSION) {
      // `fresh` : résultat calculé à l'instant par le worker, pas encore sauvegardé (il l'est par l'effet ci-dessous)
      return { ...unpackAnalysis(cached.packed, samples), fromCache: !cached.fresh }
    }
    const result = analyzeRace(race, samples)
    const performance = analyzePerformance(result, race)
    const tactics = analyzeTactics(result, race, performance)
    return { result, performance, tactics, fromCache: false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, samples, cached])

  const saved = useRef(null)
  useEffect(() => {
    if (bundle.fromCache || saved.current === `${race.id}:${key}`) return undefined
    const timer = setTimeout(async () => {
      try {
        const packed = packAnalysis(bundle)
        await local.putAnalysis({ id: race.id, key, version: ANALYSIS_VERSION, packed })
        await local.putSummary({ id: race.id, key, summary: summarizeAnalysis(bundle.result, bundle.performance) })
        saved.current = `${race.id}:${key}`
        notifyAnalysisReady(race.id)
      } catch {
        // résultat non copiable (ou stockage plein) : l'analyse reste calculée à l'ouverture, sans conséquence
      }
    }, 1200)
    return () => clearTimeout(timer)
  }, [bundle, key, race.id])

  // Une analyse relue depuis le cache a aussi son résumé à jour
  return bundle
}
