import { readGpxFile } from './race.js'

// Import d'un GPX : dans un Web Worker quand c'est possible, sinon (ou pour un fichier inhabituel) sur le fil principal.
// onProgress({ phase: 'read' | 'parse' | 'stats', value: 0..1 })
export function importGpx(file, { onProgress } = {}) {
  if (typeof Worker === 'undefined') return readGpxFile(file)
  return new Promise((resolve, reject) => {
    let worker
    const finish = () => worker?.terminate()
    const fallback = () => {
      finish()
      onProgress?.({ phase: 'parse', value: 0.5 })
      readGpxFile(file).then(resolve, reject)
    }
    try {
      worker = new Worker(new URL('../workers/importGpx.worker.js', import.meta.url), { type: 'module' })
    } catch {
      fallback()
      return
    }
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') onProgress?.({ phase: data.phase, value: data.value })
      else if (data.type === 'done') {
        finish()
        resolve({ race: data.race, text: data.text })
      } else if (data.type === 'error') {
        finish()
        reject(new Error(data.message))
      } else fallback()
    }
    worker.onerror = (event) => {
      event.preventDefault?.()
      fallback()
    }
    worker.postMessage({ file })
  })
}
