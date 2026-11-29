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

export default function App() {
  const route = useHashRoute()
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

  return (
    <>
      <header className="topbar">
        <a className="brand" href="#/" aria-label="FoilRace Lab, accueil">
          <img src="/favicon.svg" alt="" width="30" height="30" />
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
        {cloudConfigured && <AccountMenu />}
      </header>
      <main>
        <div className="page" key={raceId ?? route}>
          {page}
        </div>
      </main>
      <Toasts />
      <Dialogs />
      {cloudConfigured && <MigrationDialog />}
    </>
  )
}
