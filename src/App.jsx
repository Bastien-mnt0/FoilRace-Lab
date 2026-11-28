import Dashboard from './pages/Dashboard.jsx'
import Analysis from './pages/Analysis.jsx'
import Compare from './pages/Compare.jsx'
import Icon from './components/ui/Icon.jsx'
import Toasts from './components/Toasts.jsx'
import Dialogs from './components/Dialogs.jsx'
import { useHashRoute } from './hooks/useHashRoute.js'

export default function App() {
  const route = useHashRoute()
  const raceId = route.match(/^#\/race\/([\w-]+)$/)?.[1]

  const comparing = route === '#/compare'
  let page = <Dashboard />
  if (raceId) page = <Analysis key={raceId} id={raceId} />
  else if (comparing) page = <Compare />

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
          <a href="#/" aria-current={comparing ? undefined : 'page'}>
            <Icon name="anchor" size={18} />
            <span>Régates</span>
          </a>
          <a href="#/compare" aria-current={comparing ? 'page' : undefined}>
            <Icon name="swap" size={18} />
            <span>Comparer</span>
          </a>
        </nav>
      </header>
      <main>
        <div className="page" key={raceId ?? route}>
          {page}
        </div>
      </main>
      <Toasts />
      <Dialogs />
    </>
  )
}
