// Sérialisation JSON fidèle : conserve NaN, ±Infinity, Date, Map et Set (que JSON.stringify perd).
// Refuse les fonctions : un résultat d'analyse incomplet ne doit jamais partir dans le cloud.

export function serialize(value) {
  return JSON.stringify(value, function replacer(key, current) {
    const original = this[key]
    if (typeof original === 'function') throw new TypeError(`Valeur non sérialisable à « ${key} ».`)
    if (original instanceof Date) return { $date: original.getTime() }
    if (original instanceof Map) return { $map: [...original.entries()] }
    if (original instanceof Set) return { $set: [...original.values()] }
    if (typeof current === 'number' && !Number.isFinite(current)) {
      return { $n: Number.isNaN(current) ? 'NaN' : current > 0 ? 'Infinity' : '-Infinity' }
    }
    return current
  })
}

const NUMBERS = { NaN: Number.NaN, Infinity: Infinity, '-Infinity': -Infinity }

export function deserialize(text) {
  return JSON.parse(text, (key, value) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if ('$n' in value) return NUMBERS[value.$n]
      if ('$date' in value) return new Date(value.$date)
      if ('$map' in value) return new Map(value.$map)
      if ('$set' in value) return new Set(value.$set)
    }
    return value
  })
}
