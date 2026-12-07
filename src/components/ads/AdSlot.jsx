import { useEffect, useRef } from 'react'
import { adsConfig } from '../../lib/ads/config.js'
import { useConsent } from '../../hooks/useConsent.js'

let scriptPromise = null
function loadAdsense(client) {
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.async = true
    script.crossOrigin = 'anonymous'
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`
    script.onload = resolve
    script.onerror = () => {
      scriptPromise = null
      reject(new Error('Régie injoignable'))
    }
    document.head.appendChild(script)
  })
  return scriptPromise
}

function AdsenseUnit({ slot }) {
  const ref = useRef(null)
  useEffect(() => {
    let cancelled = false
    loadAdsense(adsConfig.client)
      .then(() => {
        if (cancelled || !ref.current || ref.current.dataset.adsbygoogleStatus) return
        ;(window.adsbygoogle = window.adsbygoogle || []).push({})
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])
  return (
    <ins
      ref={ref}
      className="adsbygoogle"
      style={{ display: 'block' }}
      data-ad-client={adsConfig.client}
      data-ad-slot={slot}
      data-ad-format="auto"
      data-full-width-responsive="true"
    />
  )
}

function Sponsor() {
  const { name, text, url, image, banner, bannerMobile, showLabel } = adsConfig.sponsor
  if (!url || !(name || image || banner)) return null
  if (banner) {
    return (
      <a className="ad-sponsor-banner" href={url} target="_blank" rel="sponsored noopener noreferrer">
        <picture>
          {bannerMobile && <source media="(max-width: 640px)" srcSet={bannerMobile} />}
          <img src={banner} alt={name ? (showLabel ? `Sponsor : ${name}` : name) : 'Sponsor'} loading="lazy" />
        </picture>
      </a>
    )
  }
  return (
    <a className="ad-sponsor" href={url} target="_blank" rel="sponsored noopener noreferrer">
      {image && <img src={image} alt="" loading="lazy" />}
      <span><strong>{name}</strong>{text && <small>{text}</small>}</span>
    </a>
  )
}

// placement : « home » ou « library ». Jamais dans l'analyse, la comparaison ni le rapport.
export default function AdSlot({ placement }) {
  const { choice } = useConsent()
  if (!adsConfig.enabled) return null
  let body = null
  if (adsConfig.provider === 'sponsor') body = <Sponsor />
  else if (adsConfig.test) body = <div className="ad-placeholder">Emplacement publicitaire (mode test, aucune régie chargée)</div>
  else if (choice === 'granted' && adsConfig.client && adsConfig.slots[placement]) body = <AdsenseUnit slot={adsConfig.slots[placement]} />
  if (!body) return null
  return (
    <aside className="ad-slot" aria-label="Publicité">
      {(adsConfig.provider !== 'sponsor' || adsConfig.sponsor.showLabel) && (
        <span className="ad-label">{adsConfig.provider === 'sponsor' ? 'Sponsor' : 'Publicité'}</span>
      )}
      {body}
    </aside>
  )
}
