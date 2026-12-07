import { adsConfig } from '../../lib/ads/config.js'
import { setConsent } from '../../lib/ads/consent.js'
import { useConsent } from '../../hooks/useConsent.js'

// Deux boutons de même poids : refuser est aussi simple qu'accepter.
export default function ConsentBanner() {
  const { choice, panelOpen } = useConsent()
  if (!adsConfig.needsConsent || (choice !== null && !panelOpen)) return null
  return (
    <section className="consent-banner" role="dialog" aria-modal="false" aria-labelledby="consent-title">
      <h2 id="consent-title">Publicité et cookies</h2>
      <p>
        FoilRace Lab est gratuit et financé par de la publicité (Google AdSense), affichée sur l’accueil et la
        bibliothèque. Les annonces peuvent déposer des cookies. Vos traces et régates ne leur sont jamais transmises.
        Sans votre accord, aucune publicité n’est chargée. Votre choix est conservé 6 mois et modifiable en bas de page.{' '}
        <a href="/confidentialite.html">En savoir plus</a>
      </p>
      <div className="consent-actions">
        <button type="button" className="btn" onClick={() => setConsent('denied')}>Refuser</button>
        <button type="button" className="btn" onClick={() => setConsent('granted')}>Accepter</button>
      </div>
    </section>
  )
}
