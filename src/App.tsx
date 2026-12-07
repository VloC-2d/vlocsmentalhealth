import { useEffect, useState } from 'react'
import { TopNav } from './components/TopNav'
import { WipView } from './components/WipView'
import { Dashboard } from './dashboard/Dashboard'
import { LearningView } from './learning/LearningView'
import { isRouteId, ROUTES, type RouteId } from './routes'

function readHash(): RouteId {
  const id = window.location.hash.replace(/^#\/?/, '')
  return isRouteId(id) ? id : 'home'
}

export function App() {
  const [route, setRoute] = useState<RouteId>(readHash)

  useEffect(() => {
    const onHash = (): void => setRoute(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const def = ROUTES.find((r) => r.id === route) ?? ROUTES[0]!

  return (
    <div className="app">
      <TopNav active={route} />
      <main className="app__main">
        {route === 'home' ? (
          <Dashboard />
        ) : route === 'learning' ? (
          <LearningView />
        ) : (
          <WipView route={def} />
        )}
      </main>
    </div>
  )
}
