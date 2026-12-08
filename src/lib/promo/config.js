// Encart de promotion d'un autre projet de l'éditeur (gratuit, non commercial).
// Aucune régie, aucun script tiers, aucun cookie : une image locale et un lien.
// Désactivé par défaut. Les noms de variables restent VITE_ADS_ENABLED et VITE_SPONSOR_* (réglages d'hébergement existants).

const flag = (value) => String(value ?? '').trim().toLowerCase() === 'true'
const DEFAULT_LABEL = 'Un autre projet de l’éditeur'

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

// VITE_SPONSOR_LABEL : absent = mention par défaut ; « false » = aucune mention ; autre texte = ce texte.
export function resolveLabel(value) {
  const text = String(value ?? '').trim()
  if (text.toLowerCase() === 'false') return ''
  return (text || DEFAULT_LABEL).slice(0, 60)
}

export function resolvePromoConfig(env = {}) {
  return {
    enabled: flag(env.VITE_ADS_ENABLED),
    sponsor: {
      name: String(env.VITE_SPONSOR_NAME ?? '').trim().slice(0, 80),
      text: String(env.VITE_SPONSOR_TEXT ?? '').trim().slice(0, 160),
      url: safeUrl(env.VITE_SPONSOR_URL),
      label: resolveLabel(env.VITE_SPONSOR_LABEL),
      image: safeUrl(env.VITE_SPONSOR_IMAGE, { allowPath: true }),
      // Bandeau (1940 × 266 px conseillé) et version mobile facultative (960 × 300) : prioritaires sur le logo.
      banner: safeUrl(env.VITE_SPONSOR_BANNER, { allowPath: true }),
      bannerMobile: safeUrl(env.VITE_SPONSOR_BANNER_MOBILE, { allowPath: true }),
    },
  }
}

export const promoConfig = resolvePromoConfig(import.meta.env ?? {})
