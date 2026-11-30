import Dashboard from './pages/Dashboard.jsx'
import Analysis from './pages/Analysis.jsx'
import Compare from './pages/Compare.jsx'
import Library from './pages/Library.jsx'
import Account from './pages/Account.jsx'
import AccountMenu from './components/cloud/AccountMenu.jsx'
import MigrationDialog from './components/cloud/MigrationDialog.jsx'
import { useEffect } from 'react'
import { bootCloud } from './lib/cloud/manager.js'
import { cloudConfigured } from './lib/cloud/config.js'
import Icon from './components/ui/Icon.jsx'
import Toasts from './components/Toasts.jsx'
import Dialogs from './components/Dialogs.jsx'
import { useHashRoute } from './hooks/useHashRoute.js'
import { useSession } from './hooks/useSession.js'
import LoginPage from './components/cloud/LoginPage.jsx'
import LocalBadge from './components/cloud/LocalBadge.jsx'

export default function App() {
  const route = useHashRoute()
  const { phase, uid } = useSession()
  const raceId = route.match(/^#\/race\/([\w-]+)$/)?.[1]

  useEffect(() => {
    bootCloud()
  }, [])

  const comparing = route === '#/compare'
  const library = route === '#/library'
  const account = route === '#/account'
  const home = !comparing && !library && !account
  let page = <Dashboard />
  if (raceId) page = <Analysis key={raceId} id={raceId} />
  else if (comparing) page = <Compare />
  else if (library) page = <Library />
  else if (account) page = <Account />

  const footer = (
    <footer className="site-footer">
      <nav aria-label="Informations légales et contact">
        <ul>
          <li><a href="/mentions-legales.html">Mentions légales</a></li>
          <li><a href="/confidentialite.html">Confidentialité</a></li>
          <li><a href="/cgu.html">Conditions d’utilisation</a></li>
          <li><a href="mailto:foilrace.lab@gmail.com">Contact</a></li>
        </ul>
      </nav>
      <p>FoilRace Lab : analyses indicatives, hors chronométrage et classement officiels.</p>
    </footer>
  )

  // Page de connexion : rien de l'application (ni régates, ni navigation) n'est montré avant le choix du mode.
  if (phase === 'booting') return <div className="boot" role="status" aria-label="Chargement" />
  if (phase === 'gate') {
    return (
      <>
        <LoginPage />
        {footer}
        <Toasts />
        <Dialogs />
      </>
    )
  }

  return (
    <>
      <a className="skip-link" href="#contenu" onClick={(event) => { event.preventDefault(); document.getElementById('contenu')?.focus() }}>
        Aller au contenu
      </a>
      <header className="topbar">
        <a className="brand" href="#/" aria-label="FoilRace Lab, accueil">
          <img src="/logo.png" alt="" width="30" height="30" />
          <span>
            FoilRace <b>Lab</b>
          </span>
        </a>
        <nav className="nav" aria-label="Navigation principale">
          <a href="#/" aria-current={home ? 'page' : undefined}>
            <Icon name="anchor" size={18} />
            <span>Régates</span>
          </a>
          <a href="#/library" aria-current={library || account ? 'page' : undefined}>
            <Icon name="library" size={18} />
            <span>Bibliothèque</span>
          </a>
          <a href="#/compare" aria-current={comparing ? 'page' : undefined}>
            <Icon name="swap" size={18} />
            <span>Comparer</span>
          </a>
        </nav>
        <div className="account-side">
          {phase === 'guest' && <LocalBadge />}
          {cloudConfigured && <AccountMenu />}
        </div>
      </header>
      <main id="contenu" tabIndex={-1}>
        {/* L'espace (sans compte, ou compte donné) fait partie de la clé : aucune donnée d'un espace ne survit dans l'autre. */}
        <div className="page" key={`${phase}:${uid ?? ''}:${raceId ?? route}`}>
          {page}
        </div>
      </main>
      {footer}
      <Toasts />
      <Dialogs />
      {cloudConfigured && <MigrationDialog />}
    </>
  )
}
