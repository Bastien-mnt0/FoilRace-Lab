import Dashboard from './pages/Dashboard.jsx'
import Analysis from './pages/Analysis.jsx'
import Compare from './pages/Compare.jsx'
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
        <a className="brand" href="#/">
          <img src="/favicon.svg" alt="" width="28" height="28" />
          <span>
            FoilRace <b>Lab</b>
          </span>
        </a>
        <nav>
          <a href="#/" aria-current={raceId || comparing ? undefined : 'page'}>
            Mes régates
          </a>
          <a href="#/compare" aria-current={comparing ? 'page' : undefined}>
            Comparer
          </a>
        </nav>
      </header>
      <main>{page}</main>
    </>
  )
}
