// Relais météo : ajoute la clé de l'offre commerciale Open-Meteo (secret du Worker, jamais dans le navigateur).
// Ne journalise rien : ni coordonnées, ni adresse IP.

const ROUTES = {
  '/detailed/v1/forecast': { host: 'UPSTREAM_DETAILED', path: '/v1/forecast' },
  '/archive/v1/archive': { host: 'UPSTREAM_ARCHIVE', path: '/v1/archive' },
}

const cors = (origin, env) => {
  const allowed = String(env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean)
  return allowed.includes(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : null
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') ?? ''
    const headers = cors(origin, env)
    if (!headers) return new Response('Origine non autorisée', { status: 403 })
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } })
    }
    if (request.method !== 'GET') return new Response('Méthode non autorisée', { status: 405, headers })

    const url = new URL(request.url)
    const route = ROUTES[url.pathname]
    if (!route || !env.OPEN_METEO_API_KEY) return new Response('Introuvable', { status: 404, headers })

    const upstream = new URL(`https://${env[route.host]}${route.path}`)
    for (const [key, value] of url.searchParams) if (key !== 'apikey') upstream.searchParams.set(key, value)
    upstream.searchParams.set('apikey', env.OPEN_METEO_API_KEY)

    const response = await fetch(upstream, { cf: { cacheTtl: 3600, cacheEverything: true } })
    const out = new Response(response.body, response)
    for (const [key, value] of Object.entries(headers)) out.headers.set(key, value)
    out.headers.set('Cache-Control', 'public, max-age=3600')
    out.headers.delete('Set-Cookie')
    return out
  },
}
