// Fichiers stockés dans Firestore : texte compressé (gzip) puis découpé en morceaux < 1 Mo.
// Permet de rester sur l'offre gratuite de Firebase, sans Storage.

export const CHUNK_BYTES = 800_000 // un document Firestore est limité à 1 Mio, métadonnées comprises

async function pipe(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer())
}

export async function packText(text) {
  const raw = new TextEncoder().encode(text)
  if (typeof CompressionStream === 'undefined') return { bytes: raw, enc: 'identity', size: raw.length }
  return { bytes: await pipe(raw, new CompressionStream('gzip')), enc: 'gzip', size: raw.length }
}

export async function unpackText(bytes, enc) {
  const raw = enc === 'gzip' ? await pipe(bytes, new DecompressionStream('gzip')) : bytes
  return new TextDecoder().decode(raw)
}

export function splitBytes(bytes, size = CHUNK_BYTES) {
  const chunks = []
  for (let offset = 0; offset < bytes.length; offset += size) chunks.push(bytes.subarray(offset, offset + size))
  return chunks.length ? chunks : [new Uint8Array(0)]
}

export function joinBytes(chunks) {
  const joined = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0))
  let offset = 0
  for (const chunk of chunks) {
    joined.set(chunk, offset)
    offset += chunk.length
  }
  return joined
}
