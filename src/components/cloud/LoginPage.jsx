import GoogleButton from './GoogleButton.jsx'
import Icon from '../ui/Icon.jsx'
import { useAuth } from '../../hooks/useCloud.js'
import { chooseGuest } from '../../lib/session.js'

// Page de connexion : Google (données synchronisées entre appareils) ou utilisation sans compte (données locales).
export default function LoginPage() {
  const { error, expired } = useAuth()
  return (
    <main id="contenu" tabIndex={-1} className="login">
      <div className="login-card card pad">
        <img src="/logo.png" alt="" width="56" height="56" />
        <h1>
          FoilRace <b>Lab</b>
        </h1>
        <p className="lead">Analyse tactique de vos régates de wingfoil, à partir de traces GPX.</p>
        {(error || expired) && (
          <p className="alert" role="alert">
            {error || 'Votre session a expiré. Reconnectez-vous pour reprendre la synchronisation.'}
          </p>
        )}
        <section className="login-choice">
          <GoogleButton />
          <p className="muted">
            Vos régates et analyses sont enregistrées dans votre espace personnel et disponibles sur tous vos appareils.
          </p>
        </section>
        <div className="login-or" aria-hidden="true">
          <span>ou</span>
        </div>
        <section className="login-choice">
          <button type="button" className="login-guest" onClick={chooseGuest}>
            <Icon name="anchor" size={18} /> Utilisation sans compte
          </button>
          <p className="muted">
            Aucune connexion. Vos régates sont enregistrées <strong>uniquement sur cet appareil</strong>, dans ce navigateur, et ne
            sont <strong>pas synchronisées</strong> : elles ne sont pas disponibles ailleurs.
          </p>
        </section>
        <p className="muted fineprint">
          <a href="/confidentialite.html">Données et confidentialité</a>
        </p>
      </div>
    </main>
  )
}
