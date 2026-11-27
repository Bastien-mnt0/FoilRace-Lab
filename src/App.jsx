import Dashboard from './pages/Dashboard.jsx'
import Analysis from './pages/Analysis.jsx'
import { useHashRoute } from './hooks/useHashRoute.js'

export default function App() {
  const route = useHashRoute()
  const raceId = route.match(/^#\/race\/([\w-]+)$/)?.[1]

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
          <a href="#/" aria-current={raceId ? undefined : 'page'}>
            Mes régates
          </a>
        </nav>
      </header>
      <main>{raceId ? <Analysis key={raceId} id={raceId} /> : <Dashboard />}</main>
    </>
  )
}
