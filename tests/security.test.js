import test from 'node:test'
import assert from 'node:assert/strict'
import { parseGpx, MAX_POINTS } from '../src/lib/gpx.js'
import { createRace } from '../src/lib/race.js'
import { parseBackup } from '../src/lib/backup.js'
import { toGpx, toCsv } from '../src/lib/exporters.js'
import { decodeTrack, encodeTrack } from '../src/lib/cloud/codec.js'
import { cleanLabel, stripInvalidXml, isTime } from '../src/lib/text.js'
import { synthetic, T0 } from './helpers.js'

// Mini DOM : juste ce que lit parseGpx (localName, childNodes, getAttribute, textContent).
const el = (localName, attributes = {}, kids = [], text = '') => ({
  localName,
  childNodes: kids,
  getAttribute: (name) => (name in attributes ? attributes[name] : null),
  get textContent() {
    return text || kids.map((kid) => kid.textContent).join('')
  },
  getElementsByTagNameNS(_ns, name) {
    const found = []
    const walk = (node) => node.childNodes.forEach((kid) => (kid.localName === name && found.push(kid), walk(kid)))
    walk(this)
    return found
  },
})
const trkpt = (lat, lon, time, extra = []) => el('trkpt', { lat, lon }, [el('time', {}, [], time), ...extra])
const fakeParser = (root) =>
  class {
    parseFromString() {
      return { documentElement: root, getElementsByTagNameNS: (ns, name) => root.getElementsByTagNameNS(ns, name) }
    }
  }
const gpxOf = (...tracks) => el('gpx', {}, tracks)
const parse = (root, text = '<gpx/>') => parseGpx(text, fakeParser(root))
const stamp = (i) => new Date(T0 + i * 1000).toISOString()

test('GPX : <trkseg> imbriqués ne multiplient pas les points (amplification)', () => {
  const direct = el('trkseg', {}, [trkpt('43', '5', stamp(0)), trkpt('43.0001', '5', stamp(1)), trkpt('43.0002', '5', stamp(2))])
  let nested = el('trkseg', {}, [trkpt('44', '5', stamp(10)), trkpt('44.0001', '5', stamp(11)), trkpt('44.0002', '5', stamp(12))])
  for (let depth = 0; depth < 300; depth += 1) nested = el('trkseg', {}, [nested])
  const result = parse(gpxOf(el('trk', {}, [direct, nested])))
  // Avant correction : 3 + 3 × 300 = 903 points (chaque niveau recomptait les mêmes points). Seuls les enfants directs comptent.
  assert.equal(result.points.length, 3)
})

test('GPX : une trace normale (plusieurs segments, plusieurs traces) reste lue intégralement', () => {
  const seg = (offset) => el('trkseg', {}, [0, 1, 2].map((i) => trkpt('43.1', '5.1', stamp(offset + i))))
  const result = parse(gpxOf(el('trk', {}, [el('name', {}, [], 'Régate A'), seg(0), seg(10)]), el('trk', {}, [seg(20)])))
  assert.equal(result.points.length, 9)
  assert.deepEqual([...new Set(result.points.map((p) => p.seg))], [0, 1, 2])
  assert.equal(result.name, 'Régate A')
})

test('GPX : déclaration d’entité XML refusée avant tout parsing', () => {
  const bomb = '<?xml version="1.0"?><!DOCTYPE gpx [<!ENTITY a "x"><!ENTITY b "&a;&a;&a;">]><gpx/>'
  const never = class {
    parseFromString() {
      throw new Error('le parseur ne doit pas être appelé')
    }
  }
  assert.throws(() => parseGpx(bomb, never), /entité/)
  assert.throws(() => parseGpx('<!entity xxe SYSTEM "file:///etc/passwd">', never), /entité/)
})

test('GPX : coordonnées strictement décimales (hexadécimal, Infinity, virgule, vide refusés)', () => {
  const points = (lat, lon) => [trkpt(lat, lon, stamp(0)), trkpt('43.2', '5.2', stamp(1)), trkpt('43.3', '5.3', stamp(2))]
  for (const [lat, lon] of [['0x10', '5'], ['Infinity', '5'], ['43,1', '5,1'], ['', ''], ['NaN', '5'], ['1e999', '5'], ['91', '5'], ['43', '181']]) {
    const result = parse(gpxOf(el('trk', {}, [el('trkseg', {}, points(lat, lon))])))
    assert.equal(result.points.length, 2, `${lat};${lon} aurait dû être ignoré`)
  }
  const ok = parse(gpxOf(el('trk', {}, [el('trkseg', {}, points(' 4.31e1 ', ' +5.1 '))])))
  assert.equal(ok.points.length, 3)
  assert.equal(ok.points[0].lat, 43.1)
})

test('GPX : nom borné, une ligne, sans contrôles ni marques bidirectionnelles', () => {
  const name = el('name', {}, [], `A\u0000B\u202Etxt\n${'x'.repeat(5000)}`)
  const seg = el('trkseg', {}, [trkpt('43', '5', stamp(0)), trkpt('43.0001', '5', stamp(1)), trkpt('43.0002', '5', stamp(2))])
  const parsed = parse(gpxOf(el('trk', {}, [name, seg])))
  assert.ok(parsed.name.length <= 80)
  assert.ok(!/[\u0000-\u001F\u202E]/.test(parsed.name))
})

test('GPX : plafond de points', () => {
  assert.equal(MAX_POINTS, 2_000_000)
})

test('nom de régate : un nom géant ne dépasse jamais 80 caractères (limite cloud : 200)', () => {
  const xml = `<gpx><trk><name>${'N'.repeat(1_000_000)}</name></trk></gpx>`
  const seg = el('trkseg', {}, [0, 1, 2, 3, 4].map((i) => trkpt(String(43 + i * 1e-4), '5', stamp(i))))
  const race = createRace(xml, `${'f'.repeat(900)}.gpx`, fakeParser(gpxOf(el('trk', {}, [el('name', {}, [], 'N'.repeat(1_000_000)), seg]))))
  assert.ok(race.name.length <= 80)
  assert.ok(race.fileName.length <= 200)
})

test('JSON : pas de pollution de prototype, identifiants réservés régénérés', () => {
  const points = synthetic([[0, 8, 60]])
  const text = JSON.stringify({ format: 'foilrace-lab', version: 2, race: { id: '__proto__', name: 'x', points, marks: [], course: [] } })
    .replace('"marks"', '"__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted2":"yes"}},"marks"')
  const race = parseBackup(text)
  assert.equal(({}).polluted, undefined)
  assert.equal(({}).polluted2, undefined)
  assert.notEqual(race.id, '__proto__')
})

test('JSON : horodatages hors des bornes de Date refusés (sinon l’export plante)', () => {
  const points = synthetic([[0, 8, 60]]).map((p) => ({ ...p, t: 9e15 + (p.t - T0) }))
  const text = JSON.stringify({ format: 'foilrace-lab', version: 2, race: { id: 'a', name: 'x', points, marks: [], course: [] } })
  assert.throws(() => parseBackup(text), /invalide/)
  assert.equal(isTime(8.64e15), true)
  assert.equal(isTime(8.64e15 + 1), false)
  assert.equal(isTime(Number.NaN), false)
})

test('JSON : champs inconnus et volumineux écartés (météo, relevés)', () => {
  const points = synthetic([[0, 8, 60]])
  const weather = { source: 'archive', fetchedAt: 1, requested: { lat: 43, lon: 5 }, grid: null, junk: 'A'.repeat(1_000_000), readings: [{ t: 1, direction: 10, speed: 3, gusts: null, temperature: 12, precipitation: 0, evil: 'B'.repeat(100000) }], edits: [{ t: 1, direction: 12, x: 'y' }] }
  const text = JSON.stringify({ format: 'foilrace-lab', version: 2, race: { id: 'a', name: 'x', points, marks: [], course: [], weather, windShifts: [{ t: 1, direction: 10, evil: 'C'.repeat(100000) }] } })
  const race = parseBackup(text)
  assert.equal(race.weather.junk, undefined)
  assert.equal(race.weather.readings[0].evil, undefined)
  assert.deepEqual(race.weather.readings[0], { t: 1, direction: 10, speed: 3, gusts: null, temperature: 12, precipitation: 0 })
  assert.deepEqual(race.weather.edits[0], { t: 1, direction: 12 })
  assert.equal(race.windShifts[0].evil, undefined)
  assert.ok(JSON.stringify(race).length < 100000 + points.length * 120)
})

test('export GPX : caractères de contrôle retirés, balises échappées, XML bien formé', () => {
  const points = synthetic([[0, 8, 10]])
  const race = parseBackup(JSON.stringify({ format: 'foilrace-lab', version: 2, race: { id: 'a', name: 'R\u0001é</name><x/>&"\'', points, marks: [], course: [] } }))
  const gpx = toGpx({ ...race, name: `${race.name}\u0008\uD800` })
  assert.ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800]/.test(gpx))
  assert.ok(!gpx.includes('<x/>'))
  assert.equal(stripInvalidXml('a\u0000b\u0008c\uFFFEd😀'), 'abcd😀')
})

test('export CSV : aucune cellule contrôlée par l’utilisateur (pas d’injection de formule)', () => {
  const points = synthetic([[0, 8, 30]])
  const race = parseBackup(JSON.stringify({ format: 'foilrace-lab', version: 2, race: { id: 'a', name: '=HYPERLINK("http://evil")', points, marks: [], course: [] } }))
  assert.ok(!toCsv(race).includes('HYPERLINK'))
})

test('cloud : trace relue validée (types, longueurs, bornes)', () => {
  const good = synthetic([[0, 8, 30]])
  assert.equal(decodeTrack(encodeTrack(good)).length, good.length)
  const base = { v: 1, lat: [43, 43.1, 43.2], lon: [5, 5.1, 5.2], t: [1, 2, 3], seg: [0, 0, 0], hdop: [null, null, null] }
  const bad = [
    { ...base, lat: ['a', 43.1, 43.2] },
    { ...base, lon: [5] },
    { ...base, t: [1, 'x', 3] },
    { ...base, t: [1, 2, 9e15] },
    { ...base, lat: [43, 91, 43.2] },
    { ...base, v: 2 },
    { ...base, lat: [43] },
  ]
  for (const track of bad) assert.throws(() => decodeTrack(JSON.stringify(track)), /illisible/)
})

test('texte : nettoyage des libellés', () => {
  assert.equal(cleanLabel('  a\tb\nc  '), 'a b c')
  assert.equal(cleanLabel('\u202Egnp.exe'), 'gnp.exe')
  assert.equal(cleanLabel(null), '')
  assert.equal(cleanLabel('é'.repeat(200), 80).length, 80)
})

test('HTML : échappement des libellés injectés dans les icônes de carte', async () => {
  const { escapeHtml } = await import('../src/lib/text.js')
  assert.equal(escapeHtml('<img src=x onerror=alert(1)>"\'&'), '&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;')
  assert.equal(escapeHtml(3), '3')
})
