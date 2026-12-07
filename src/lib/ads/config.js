// Configuration publicitaire, lue dans les variables d'environnement Vite (voir .env.example).
// Tout est DÉSACTIVÉ par défaut : sans VITE_ADS_ENABLED=true, l'application n'affiche ni publicité ni bandeau.

const flag = (value) => String(value ?? '').trim().toLowerCase() === 'true'
const CLIENT = /^ca-pub-\d{8,20}$/
const SLOT = /^\d{4,20}$/

// Adresse sûre : https:// ou chemin local commençant par « / » (pas de « // », pas de javascript:).
export function safeUrl(value, { allowPath = false } = {}) {
  const text = String(value ?? '').trim()
  if (!text) return ''
  if (allowPath && /^\/(?!\/)[\w./-]*$/.test(text)) return text
  try {
    const url = new URL(text)
    return url.protocol === 'https:' ? url.href : ''
  } catch {
    return ''
  }
}

export function resolveAdsConfig(env = {}) {
  const enabled = flag(env.VITE_ADS_ENABLED)
  const provider = String(env.VITE_ADS_PROVIDER ?? 'adsense').trim() === 'sponsor' ? 'sponsor' : 'adsense'
  const test = flag(env.VITE_ADS_TEST)
  const client = CLIENT.test(String(env.VITE_ADSENSE_CLIENT ?? '').trim()) ? String(env.VITE_ADSENSE_CLIENT).trim() : ''
  const slot = (value) => (SLOT.test(String(value ?? '').trim()) ? String(value).trim() : '')
  const sponsor = {
    name: String(env.VITE_SPONSOR_NAME ?? '').trim().slice(0, 80),
    text: String(env.VITE_SPONSOR_TEXT ?? '').trim().slice(0, 160),
    url: safeUrl(env.VITE_SPONSOR_URL),
    // Mention « Sponsor » affichée par défaut ; VITE_SPONSOR_LABEL=false la masque (promotion de son propre projet).
    showLabel: String(env.VITE_SPONSOR_LABEL ?? '').trim().toLowerCase() !== 'false',
    image: safeUrl(env.VITE_SPONSOR_IMAGE, { allowPath: true }),
    // Grand bandeau (728 × 90 conseillé) et version mobile facultative (320 × 100) : prioritaires sur le logo.
    banner: safeUrl(env.VITE_SPONSOR_BANNER, { allowPath: true }),
    bannerMobile: safeUrl(env.VITE_SPONSOR_BANNER_MOBILE, { allowPath: true }),
  }
  return {
    enabled,
    provider,
    test,
    client,
    slots: { home: slot(env.VITE_ADSENSE_SLOT_HOME), library: slot(env.VITE_ADSENSE_SLOT_LIBRARY) },
    sponsor,
    // Le sponsor statique n'utilise aucun traceur : pas de consentement. La régie, si.
    needsConsent: enabled && provider === 'adsense' && !test,
  }
}

export const adsConfig = resolveAdsConfig(import.meta.env ?? {})

// Site de test : jamais indexé (en plus du réglage d'hébergement).
if (typeof document !== 'undefined' && adsConfig.enabled && adsConfig.test) {
  const meta = document.createElement('meta')
  meta.name = 'robots'
  meta.content = 'noindex, nofollow'
  document.head.appendChild(meta)
}
