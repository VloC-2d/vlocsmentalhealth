import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { AuthGate } from './components/AuthGate'
import { TopNav } from './components/TopNav'
import { WipView } from './components/WipView'
import { Dashboard } from './dashboard/Dashboard'
import { LearningView } from './learning/LearningView'
import { getSupabaseClient, isCloudMode } from './lib/supabase'
import { isRouteId, ROUTES, type RouteId } from './routes'

function readHash(): RouteId {
  const id = window.location.hash.replace(/^#\/?/, '')
  return isRouteId(id) ? id : 'home'
}

export function App() {
  const cloudMode = isCloudMode()
  const [route, setRoute] = useState<RouteId>(readHash)
  const [session, setSession] = useState<Session | null>(null)
  const [checking, setChecking] = useState<boolean>(cloudMode)

  useEffect(() => {
    const onHash = (): void => setRoute(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (!cloudMode) {
      setChecking(false)
      return
    }
    const supabase = getSupabaseClient()
    if (!supabase) {
      setChecking(false)
      return
    }

    let active = true
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return
        setSession(data.session ?? null)
        setChecking(false)
      })
      .catch(() => {
        if (!active) return
        setSession(null)
        setChecking(false)
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return
      setSession(nextSession ?? null)
      setChecking(false)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [cloudMode])

  if (cloudMode && checking) {
    return (
      <div className="auth-checking" role="status" aria-live="polite">
        <span className="auth-checking__label">Checking session…</span>
      </div>
    )
  }

  if (cloudMode && !session) {
    return <AuthGate />
  }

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
