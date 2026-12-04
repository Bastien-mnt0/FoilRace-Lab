import { checkGpxFile, readGpxBuffer } from './race.js'
import { readFileBuffer } from './fileRead.js'

const START_TIMEOUT = 8000 // le worker doit répondre au démarrage
const IDLE_TIMEOUT = 30000 // puis au moins un message de progression régulier

export const isAbort = (error) => error?.name === 'AbortError'

// Import d'un GPX : dans un Web Worker quand c'est possible, sinon (ou si le worker se bloque) sur le fil principal.
// Le fichier est lu ici, sur le fil principal, puis ses octets sont transmis au worker : sur iPhone, la lecture d'un
// fichier de l'app Fichiers / iCloud dans un worker échoue ou se bloque selon les versions d'iOS.
// onProgress({ phase: 'read' | 'parse' | 'stats', value: 0..1 }) ; signal : AbortSignal pour annuler.
export async function importGpx(file, { onProgress, signal } = {}) {
  const abort = () => Object.assign(new Error('Import annulé.'), { name: 'AbortError' })
  if (signal?.aborted) throw abort()
  checkGpxFile(file)
  onProgress?.({ phase: 'read', value: 0 })
  const buffer = await readFileBuffer(file)
  if (signal?.aborted) throw abort()
  const viaMainThread = () => {
    onProgress?.({ phase: 'parse', value: 0.5 })
    return readGpxBuffer(buffer, file.name)
  }
  if (typeof Worker === 'undefined') return viaMainThread()

  return new Promise((resolve, reject) => {
    let worker
    let timer
    let settled = false
    const end = () => {
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      worker?.terminate()
    }
    const done = (value) => {
      if (!settled) {
        end()
        resolve(value)
      }
    }
    const fail = (error) => {
      if (!settled) {
        end()
        reject(error)
      }
    }
    const fallback = () => {
      if (settled) return
      end()
      try {
        resolve(viaMainThread())
      } catch (error) {
        reject(error)
      }
    }
    const onAbort = () => fail(abort())
    const arm = (ms) => {
      clearTimeout(timer)
      timer = setTimeout(fallback, ms)
    }
    signal?.addEventListener('abort', onAbort)
    try {
      worker = new Worker(new URL('../workers/importGpx.worker.js', import.meta.url), { type: 'module' })
    } catch {
      fallback()
      return
    }
    worker.onmessage = ({ data }) => {
      arm(IDLE_TIMEOUT)
      if (data.type === 'progress') onProgress?.({ phase: data.phase, value: data.value })
      else if (data.type === 'done') done({ race: data.race, text: data.text })
      else if (data.type === 'error') fail(new Error(data.message))
      else fallback()
    }
    worker.onerror = (event) => {
      event.preventDefault?.()
      fallback()
    }
    worker.onmessageerror = fallback
    arm(START_TIMEOUT)
    try {
      worker.postMessage({ buffer, name: file.name })
    } catch {
      fallback()
    }
  })
}
