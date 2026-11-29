import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from '../worker/src/index.js'
import { AuthError, verifyFirebaseToken } from '../worker/src/auth.js'

const PROJECT = 'foilrace-test'
const b64 = (data) => Buffer.from(data).toString('base64url')

async function makeIssuer() {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }
  const sign = async (claims = {}, { kid = 'k1', key = pair.privateKey } = {}) => {
    const t = Math.floor(Date.now() / 1000)
    const body = { iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: 'alice', iat: t - 5, exp: t + 3600, ...claims }
    const head = `${b64(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' }))}.${b64(JSON.stringify(body))}`
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(head))
    return `${head}.${Buffer.from(signature).toString('base64url')}`
  }
  return { sign, fetchKeys: async () => [jwk] }
}

function fakeBucket() {
  const objects = new Map()
  return {
    objects,
    put: async (key, body, options) => void objects.set(key, { data: Buffer.from(await new Response(body).arrayBuffer()), ...options }),
    get: async (key) => (objects.has(key) ? { body: objects.get(key).data, httpMetadata: objects.get(key).httpMetadata } : null),
    delete: async (keys) => [].concat(keys).forEach((key) => objects.delete(key)),
    list: async ({ prefix }) => ({ objects: [...objects.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })), truncated: false }),
  }
}

test('jeton : valide accepté, falsifié ou hors contexte refusé', async () => {
  const { sign, fetchKeys } = await makeIssuer()
  const other = await makeIssuer()
  const check = (token) => verifyFirebaseToken(token, { projectId: PROJECT, fetchKeys })
  assert.deepEqual(await check(await sign()), { uid: 'alice' })
  const t = Math.floor(Date.now() / 1000)
  for (const [label, token] of [
    ['expiré', await sign({ exp: t - 10 })],
    ['mauvais projet', await sign({ aud: 'autre' })],
    ['mauvais émetteur', await sign({ iss: 'https://evil.example' })],
    ['sans sub', await sign({ sub: '' })],
    ['signé par une autre clé', await other.sign()],
    ['kid inconnu', await sign({}, { kid: 'zzz' })],
    ['mal formé', 'abc.def'],
  ]) await assert.rejects(() => check(token), AuthError, label)
})

test('API fichiers : isolation entre comptes, contrôles de type et de taille', async () => {
  const { sign, fetchKeys } = await makeIssuer()
  const bucket = fakeBucket()
  const env = { FILES: bucket, FIREBASE_PROJECT_ID: PROJECT, ALLOWED_ORIGINS: 'https://app.example' }
  const verifyToken = (token, options) => verifyFirebaseToken(token, { ...options, fetchKeys })
  const call = async (user, method, path, { body, type, extra = {} } = {}) => {
    const headers = { Origin: 'https://app.example', ...extra }
    if (user) headers.Authorization = `Bearer ${await sign({ sub: user })}`
    if (type) headers['Content-Type'] = type
    if (body) headers['Content-Length'] = String(Buffer.byteLength(body))
    return handle(new Request(`https://api.example${path}`, { method, headers, body, duplex: 'half' }), env, { verifyToken })
  }

  assert.equal((await call(null, 'GET', '/races/r1/track.json')).status, 401)
  assert.equal((await call('alice', 'PUT', '/races/r1/track.json', { body: '{"v":1}', type: 'application/json' })).status, 200)
  assert.ok(bucket.objects.has('users/alice/races/r1/track.json'))
  assert.equal(await (await call('alice', 'GET', '/races/r1/track.json')).text(), '{"v":1}')

  // Bob ne voit jamais les fichiers d'Alice, même avec le même identifiant de régate
  assert.equal((await call('bob', 'GET', '/races/r1/track.json')).status, 404)
  await call('bob', 'PUT', '/races/r1/track.json', { body: '{"v":2}', type: 'application/json' })
  assert.equal(await (await call('alice', 'GET', '/races/r1/track.json')).text(), '{"v":1}')

  // Refus : type, nom de fichier, identifiant, taille
  assert.equal((await call('alice', 'PUT', '/races/r1/track.json', { body: 'x', type: 'text/html' })).status, 415)
  assert.equal((await call('alice', 'PUT', '/races/r1/autre.txt', { body: 'x', type: 'application/json' })).status, 404)
  assert.equal((await call('alice', 'GET', '/races/..%2F..%2Fbob/track.json')).status, 404)
  assert.equal((await call('alice', 'PUT', '/races/r1/analysis.json', { type: 'application/json', extra: { 'Content-Length': String(31 * 1024 * 1024) } })).status, 413)

  // CORS : seule l'origine autorisée est reflétée
  const preflight = await handle(new Request('https://api.example/races/r1/track.json', { method: 'OPTIONS', headers: { Origin: 'https://app.example' } }), env)
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'https://app.example')
  const evil = await handle(new Request('https://api.example/health', { headers: { Origin: 'https://evil.example' } }), env)
  assert.equal(evil.headers.get('Access-Control-Allow-Origin'), null)

  // Suppression d'une régate puis du compte : n'affecte que le compte appelant
  await call('alice', 'PUT', '/races/r2/original.gpx', { body: '<gpx/>', type: 'application/gpx+xml' })
  await call('alice', 'DELETE', '/races/r1')
  assert.equal(bucket.objects.has('users/alice/races/r1/track.json'), false)
  assert.ok(bucket.objects.has('users/alice/races/r2/original.gpx'))
  await call('alice', 'DELETE', '/account')
  assert.deepEqual([...bucket.objects.keys()], ['users/bob/races/r1/track.json'])
})
