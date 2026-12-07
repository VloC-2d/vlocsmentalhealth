import { useEffect, useState, useSyncExternalStore } from 'react'
import { fetchMeta, getStorageMode, getSyncState, subscribeSync } from '../lib/api'
import { getSupabaseClient, isCloudMode } from '../lib/supabase'
import { ROUTES, type RouteId } from '../routes'

function SyncIndicator() {
  const sync = useSyncExternalStore(subscribeSync, getSyncState)
  const mode = getStorageMode()
  const [locationLabel, setLocationLabel] = useState<string>(() =>
    mode === 'cloud' ? 'SUPABASE CLOUD' : '~/DailyOS-Data',
  )
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    let active = true
    fetchMeta()
      .then((m) => {
        if (!active) return
        if (m.mode === 'cloud') {
          setLocationLabel('SUPABASE CLOUD')
        } else {
          setLocationLabel(m.dataDir.replace(/^\/Users\/[^/]+/, '~'))
        }
        setOffline(false)
      })
      .catch(() => {
        if (!active) return
        if (mode === 'local') {
          setOffline(true)
        }
      })
    return () => {
      active = false
    }
  }, [mode])

  let state: 'ok' | 'saving' | 'error' = 'ok'
  let label = 'SYNCED'
  if (offline) {
    state = 'error'
    label = 'OFFLINE'
  } else if (sync.error) {
    state = 'error'
    label = 'SYNC_ERR'
  } else if (sync.pending > 0) {
    state = 'saving'
    label = 'SAVING'
  }

  const detailText = offline ? 'File bridge offline' : locationLabel
  const tooltip = sync.error
    ? sync.error
    : offline
      ? 'File bridge offline'
      : mode === 'cloud'
        ? 'All data synced via Supabase Cloud'
        : `All data stored in ${locationLabel}`

  return (
    <div className={`sync sync--${state}`} title={tooltip}>
      <span className="sync__square" aria-hidden="true" />
      <span className="sync__label">{label}</span>
      <span className="sync__sep" aria-hidden="true">
        ·
      </span>
      <span className="sync__path">{detailText}</span>
    </div>
  )
}

export function TopNav({ active }: { active: RouteId }) {
  const cloud = isCloudMode()

  return (
    <header className="topnav">
      <a className="topnav__brand" href="#/home" aria-label="Daily OS home">
        <svg className="topnav__mark" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M1 5V1h4M11 1h4v4M15 11v4h-4M5 15H1v-4" fill="none" stroke="currentColor" strokeWidth="1" />
          <rect x="6" y="6" width="4" height="4" fill="var(--accent)" />
        </svg>
        <span className="topnav__name">DAILY_OS</span>
        <span className="topnav__env">{cloud ? '[ CLOUD ]' : '[ LOCAL ]'}</span>
      </a>

      <nav className="topnav__tabs" aria-label="Workspace sections">
        {ROUTES.map((r) => (
          <a
            key={r.id}
            href={`#/${r.id}`}
            className={`topnav__tab${r.id === active ? ' is-active' : ''}`}
            aria-current={r.id === active ? 'page' : undefined}
          >
            <span>{r.label}</span>
            {r.wip && (
              <span className="topnav__wip" title="Work in progress">
                ·
              </span>
            )}
          </a>
        ))}
      </nav>

      <div className="topnav__right">
        <SyncIndicator />
        {cloud && (
          <button
            type="button"
            className="bracket-btn topnav__signout"
            onClick={() => void getSupabaseClient()?.auth.signOut()}
          >
            [ SIGN OUT ]
          </button>
        )}
      </div>
    </header>
  )
}
