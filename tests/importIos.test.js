import test from 'node:test'
import assert from 'node:assert/strict'
import { assertTextual, checkImportFile, decodeText, importAccept, readFileBuffer, readFileText, IMPORT_ACCEPT } from '../src/lib/fileRead.js'
import { createRaceFast } from '../src/lib/race.js'

const pt = (i) =>
  `<trkpt lat="${(43.1 + Math.sin(i / 90) * 0.01).toFixed(7)}" lon="${(5.2 + i * 0.00001).toFixed(7)}"><ele>1</ele><time>${new Date(Date.UTC(2026, 5, 1, 10, 0, i)).toISOString()}</time></trkpt>`
const gpx = (count, head = '') =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">${head}<trk><name>Régate é</name><trkseg>${Array.from({ length: count }, (_, i) => pt(i)).join('')}</trkseg></trk></gpx>`
const enc = (text) => new TextEncoder().encode(text).buffer
const file = (parts, name, type = '') => new File(parts, name, { type })

test('validation : fichier vide, trop gros, format étranger', () => {
  assert.throws(() => checkImportFile(file([], 'a.gpx')), /vide/)
  assert.throws(() => checkImportFile(file(['x'], 'a.gpx'), { max: 0.5 }), /trop volumineux/)
  assert.throws(() => checkImportFile(file(['x'], 'photo.HEIC')), /HEIC non pris en charge/)
  assert.throws(() => checkImportFile(file(['x'], 'trace.fit')), /FIT non pris en charge/)
})

test('validation : ni l’extension .gpx ni le type MIME ne sont exigés', () => {
  for (const name of ['trace.gpx', 'trace.GPX', 'trace', 'trace.gpx.xml', 'trace.txt', 'Course 12.03.gpx']) {
    for (const type of ['', 'application/octet-stream', 'text/plain', 'application/gpx+xml']) {
      assert.doesNotThrow(() => checkImportFile(file(['<gpx/>'], name, type)), `${name} / ${type}`)
    }
  }
})

test('sélecteur : aucun filtre sur iOS (« .gpx » y est grisé), liste de types ailleurs', () => {
  assert.equal(importAccept(), IMPORT_ACCEPT) // Node : pas iOS
  assert.match(IMPORT_ACCEPT, /\.gpx/)
  assert.match(IMPORT_ACCEPT, /application\/gpx\+xml/)
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15', platform: 'iPhone', maxTouchPoints: 5 },
    configurable: true,
  })
  assert.equal(importAccept(), undefined)
  Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 },
    configurable: true,
  })
  assert.equal(importAccept(), undefined) // iPadOS en mode bureau
  if (saved) Object.defineProperty(globalThis, 'navigator', saved)
  else delete globalThis.navigator
})

test('décodage : UTF-8, BOM UTF-8, UTF-16 LE/BE, encodage déclaré', () => {
  const text = '<?xml version="1.0"?><gpx><name>Régate é à ü</name></gpx>'
  assert.equal(decodeText(enc(text)), text)
  const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(text)]).buffer
  assert.equal(decodeText(bom), text)
  const le = new Uint8Array([0xff, 0xfe, ...[...text].flatMap((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]).buffer
  assert.equal(decodeText(le), text)
  const be = new Uint8Array([0xfe, 0xff, ...[...text].flatMap((c) => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 255])]).buffer
  assert.equal(decodeText(be), text)
  const ascii = (t) => [...t].map((c) => c.charCodeAt(0))
  const latin = new Uint8Array([...ascii('<?xml version="1.0" encoding="ISO-8859-1"?><n>R'), 0xe9, ...ascii('g</n>')]).buffer
  assert.match(decodeText(latin), /Ré/)
})

test('contenu binaire renommé en .gpx : refusé avec un message clair', () => {
  const binary = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]).buffer
  assert.throws(() => assertTextual(binary), /pas un fichier GPX/)
  assert.doesNotThrow(() => assertTextual(enc('<gpx/>')))
})

test('lecture : File avec méthodes modernes, et repli quand arrayBuffer() échoue ou manque', async () => {
  const text = gpx(10)
  assert.equal(await readFileText(file([text], 'a.gpx')), text)
  const noModern = file([text], 'a.gpx')
  Object.defineProperty(noModern, 'arrayBuffer', { value: undefined })
  Object.defineProperty(noModern, 'text', { value: undefined })
  globalThis.FileReader ??= class {
    readAsArrayBuffer(blob) {
      Blob.prototype.arrayBuffer.call(blob).then((result) => {
        this.result = result
        this.onload()
      }, () => this.onerror())
    }
  }
  assert.equal(decodeText(await readFileBuffer(noModern)), text)
  const broken = { size: 5, name: 'x.gpx', arrayBuffer: () => Promise.reject(new Error('NotReadableError')), __proto__: Blob.prototype }
  globalThis.FileReader = class {
    readAsArrayBuffer() {
      queueMicrotask(() => this.onerror())
    }
  }
  await assert.rejects(readFileBuffer(broken), /illisible.*iCloud/)
})

test('résultats identiques quel que soit le chemin de lecture (texte direct ou octets décodés)', () => {
  for (const [count, head] of [
    [200, ''],
    [5000, '<metadata><name>Meta</name><author><name>Moi</name></author></metadata>'],
    [60_000, '<extensions><x:foo xmlns:x="urn:x">1</x:foo></extensions>'],
  ]) {
    const text = gpx(count, head)
    const direct = createRaceFast(text, 'a.gpx')
    const viaBytes = createRaceFast(decodeText(enc(text)), 'a.gpx')
    assert.equal(viaBytes.points.length, count)
    assert.deepEqual(viaBytes.points, direct.points)
    assert.deepEqual(viaBytes.stats, direct.stats)
  }
})

test('GPX invalide ou sans point : erreurs explicites', () => {
  assert.throws(() => createRaceFast('pas du xml du tout', 'a.gpx'))
  assert.throws(() => createRaceFast('<gpx><trk><trkseg></trkseg></trk></gpx>', 'a.gpx'), /point|GPS|trace/i)
})
