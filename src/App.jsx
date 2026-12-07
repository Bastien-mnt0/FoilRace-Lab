import { lazy, Suspense, useEffect, useRef } from 'react'
import Dashboard from './pages/Dashboard.jsx'
import AccountMenu from './components/cloud/AccountMenu.jsx'
import MigrationDialog from './components/cloud/MigrationDialog.jsx'
import { bootCloud } from './lib/cloud/manager.js'
import { cloudConfigured } from './lib/cloud/config.js'
import Icon from './components/ui/Icon.jsx'
import Toasts from './components/Toasts.jsx'
import Dialogs from './components/Dialogs.jsx'
import { useHashRoute } from './hooks/useHashRoute.js'
import { useSession } from './hooks/useSession.js'
import LoginPage from './components/cloud/LoginPage.jsx'
import LocalBadge from './components/cloud/LocalBadge.jsx'
import ModeToggle from './components/ui/ModeToggle.jsx'
import {
  AccountSkeleton,
  AnalysisSkeleton,
  CompareSkeleton,
  DashboardSkeleton,
  Deferred,
  LibrarySkeleton,
  LoginSkeleton,
  NavSkeleton,
} from './components/ui/Skeleton.jsx'
import { isGuestDevice, isReturningUser } from './lib/session.js'
import AdSlot from './components/ads/AdSlot.jsx'
import ConsentBanner from './components/ads/ConsentBanner.jsx'
import { adsConfig } from './lib/ads/config.js'
import { openConsentPanel } from './lib/ads/consent.js'

// Pages secondaires chargées à la demande : l'accueil s'affiche sans télécharger Leaflet, les analyses ni les graphiques.
const loadAnalysis = () => import('./pages/Analysis.jsx')
const loadCompare = () => import('./pages/Compare.jsx')
const loadLibrary = () => import('./pages/Library.jsx')
const loadAccount = () => import('./pages/Account.jsx')
const Analysis = lazy(loadAnalysis)
const Compare = lazy(loadCompare)
const Library = lazy(loadLibrary)
const Account = lazy(loadAccount)

// Une fois l'application affichée, les pages les plus probables sont préchargées pendant les temps morts.
const whenIdle = (task) => ('requestIdleCallback' in window ? requestIdleCallback(task, { timeout: 4000 }) : setTimeout(task, 1500))

// Vrai dès que l'utilisateur a changé de page (le listener est posé à l'import, avant tout rendu React).
let navigated = false
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { navigated = true })

export default function App() {
  const route = useHashRoute()
  const { phase, uid } = useSession()
  const raceId = route.match(/^#\/race\/([\w-]+)$/)?.[1]

  useEffect(() => {
    bootCloud()
  }, [])

  // Fondu d'entrée uniquement après une vraie navigation de l'utilisateur. Au démarrage (ouverture ou rechargement),
  // la page prend la place d'un squelette déjà à l'écran : un fondu le ferait disparaître puis réapparaître, et la
  // clé de page peut changer plusieurs fois pendant le démarrage (vérification de session, espace du compte).
  // Le choix est figé pour chaque clé : la classe ne change pas pendant la vie de la page (l'animation ne repart pas).
  const pageKey = `${phase}:${uid ?? ''}:${raceId ?? route}`
  const entry = useRef({ key: null, noRise: true })
  if (entry.current.key !== pageKey) entry.current = { key: pageKey, noRise: !navigated }
  const noRise = entry.current.noRise

  const interactive = phase === 'guest' || phase === 'account'
  useEffect(() => {
    if (!interactive) return undefined
    const handle = whenIdle(() => {
      loadAnalysis().catch(() => {})
      loadLibrary().catch(() => {})
      loadCompare().catch(() => {})
    })
    return () => ('cancelIdleCallback' in window ? cancelIdleCallback(handle) : clearTimeout(handle))
  }, [interactive])

  const comparing = route === '#/compare'
  const library = route === '#/library'
  const account = route === '#/account'
  const home = !comparing && !library && !account
  let page = <Dashboard />
  if (raceId) {
    page = (
      <Suspense fallback={<Deferred><AnalysisSkeleton /></Deferred>}>
        <Analysis key={raceId} id={raceId} />
      </Suspense>
    )
  } else if (comparing) {
    page = (
      <Suspense fallback={<Deferred><CompareSkeleton /></Deferred>}>
        <Compare />
      </Suspense>
    )
  } else if (library) {
    page = (
      <Suspense fallback={<Deferred><LibrarySkeleton /></Deferred>}>
        <Library />
      </Suspense>
    )
  } else if (account) {
    page = (
      <Suspense fallback={<Deferred><AccountSkeleton /></Deferred>}>
        <Account />
      </Suspense>
    )
  }

  const footer = (
    <footer className="site-footer">
      <nav aria-label="Informations légales et contact">
        <ul>
          <li><a href="/mentions-legales.html">Mentions légales</a></li>
          <li><a href="/confidentialite.html">Confidentialité</a></li>
          <li><a href="/cgu.html">Conditions d’utilisation</a></li>
          <li><a href="mailto:foilrace.lab@gmail.com">Contact</a></li>
          {adsConfig.needsConsent && (
            <li><button type="button" className="link-button" onClick={openConsentPanel}>Préférences publicitaires</button></li>
          )}
        </ul>
      </nav>
      <p>FoilRace Lab : analyses indicatives, hors chronométrage et classement officiels.</p>
    </footer>
  )

  // Page de connexion : rien de l'application (ni régates, ni navigation) n'est montré avant le choix du mode.
  if (phase === 'booting') {
    // Vérification de la session en cours. Si l'appareil a déjà servi à se connecter, l'écran a déjà la forme du
    // tableau de bord (la barre est réelle, les squelettes n'apparaissent qu'au bout de 200 ms) ; sinon (première
    // visite), la page de connexion est la plus probable : son squelette n'apparaît lui aussi qu'après un délai.
    if (!isReturningUser()) {
      return (
        <div className="boot">
          <Deferred>
            <LoginSkeleton />
          </Deferred>
        </div>
      )
    }
    return (
      <div className="boot-shell">
        <header className="topbar">
          <a className="brand" href="#/" aria-label="FoilRace Lab, accueil">
            <img src="/logo.png" alt="" width="30" height="30" />
            <span>
              FoilRace <b>Lab</b>
            </span>
          </a>
          <NavSkeleton guest={isGuestDevice()} />
        </header>
        <main id="contenu">
          <div className="page">
            {/* Le squelette est celui de la page demandée (rechargement sur la bibliothèque, une analyse…) */}
            {raceId ? (
              <AnalysisSkeleton label="Vérification de votre session" />
            ) : route === '#/library' ? (
              <LibrarySkeleton label="Vérification de votre session" />
            ) : route === '#/compare' ? (
              <CompareSkeleton label="Vérification de votre session" />
            ) : route === '#/account' ? (
              <AccountSkeleton label="Vérification de votre session" />
            ) : (
              <DashboardSkeleton label="Vérification de votre session" />
            )}
          </div>
        </main>
      </div>
    )
  }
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
          <ModeToggle />
          {phase === 'guest' && <LocalBadge />}
          {cloudConfigured && <AccountMenu />}
        </div>
      </header>
      <main id="contenu" tabIndex={-1}>
        {/* L'espace (sans compte, ou compte donné) fait partie de la clé : aucune donnée d'un espace ne survit dans l'autre. */}
        <div className={`page${noRise ? ' no-rise' : ''}`} key={pageKey}>
          {page}
        </div>
        {/* Publicité : accueil et bibliothèque seulement, jamais dans l'analyse, la comparaison ni le compte. */}
        {!raceId && (home || library) && <AdSlot key={route} placement={library ? 'library' : 'home'} />}
      </main>
      {footer}
      <Toasts />
      <Dialogs />
      <ConsentBanner />
      {cloudConfigured && <MigrationDialog />}
    </>
  )
}
