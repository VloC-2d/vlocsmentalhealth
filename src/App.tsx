import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { AuthGate } from './components/AuthGate'
import { DesignLab } from './design-lab/DesignLab'
import './design-lab/design-lab.css'
import { getSupabaseClient, isCloudMode } from './lib/supabase'
import { parseAppHash, resolveSectionRoute, type ParsedAppHash } from './routes'

function readAppLocation(): ParsedAppHash {
  const rawHash = window.location.hash
  if (!rawHash || rawHash === '#' || rawHash === '#/') {
    const cleanPath = window.location.pathname.replace(/\/+$/, '')
    if (cleanPath === '/workouts') {
      return { route: 'workouts', lessonId: null, statsSubView: null }
    }
  }
  return parseAppHash(rawHash)
}

export function App() {
  const cloudMode = isCloudMode()
  const [hashState, setHashState] = useState<ParsedAppHash>(readAppLocation)
  const [session, setSession] = useState<Session | null>(null)
  const [checking, setChecking] = useState<boolean>(cloudMode)

  useEffect(() => {
    const onHash = (): void => setHashState(readAppLocation())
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

  const initialSection = resolveSectionRoute(hashState.route)
  const initialStudyView = hashState.route === 'learning' ? 'ioai' : 'root'
  const initialPersonalView = hashState.route === 'workouts' ? 'workouts' : 'root'

  return (
    <DesignLab
      initialSection={initialSection}
      initialLessonId={hashState.lessonId}
      initialStudyView={initialStudyView}
      initialPersonalView={initialPersonalView}
      initialStatsView={hashState.statsSubView ?? undefined}
    />
  )
}
