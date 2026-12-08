import { promoConfig } from '../../lib/promo/config.js'

// Accueil et bibliothèque seulement : jamais dans l'analyse, la comparaison, le compte ni le rapport PDF.
export default function PromoSlot() {
  if (!promoConfig.enabled) return null
  const { name, text, url, image, banner, bannerMobile, label } = promoConfig.sponsor
  if (!url || !(name || image || banner)) return null
  const alt = name ? (label ? `${label} : ${name}` : name) : label
  return (
    <aside className="promo-slot" aria-label={label || name || 'Autre projet'}>
      {label && <span className="promo-label">{label}</span>}
      {banner ? (
        <a className="promo-banner" href={url} target="_blank" rel="noopener noreferrer">
          <picture>
            {bannerMobile && <source media="(max-width: 640px)" srcSet={bannerMobile} />}
            <img src={banner} alt={alt} loading="lazy" />
          </picture>
        </a>
      ) : (
        <a className="promo-card" href={url} target="_blank" rel="noopener noreferrer">
          {image && <img src={image} alt="" loading="lazy" />}
          <span><strong>{name}</strong>{text && <small>{text}</small>}</span>
        </a>
      )}
    </aside>
  )
}
