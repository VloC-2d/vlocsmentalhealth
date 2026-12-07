import { useEffect, useState, useSyncExternalStore } from 'react'
import { fetchMeta, getSyncState, subscribeSync } from '../lib/api'
import { ROUTES, type RouteId } from '../routes'

function SyncIndicator() {
  const sync = useSyncExternalStore(subscribeSync, getSyncState)
  const [dataDir, setDataDir] = useState<string>('~/DailyOS-Data')
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    fetchMeta()
      .then((m) => setDataDir(m.dataDir.replace(/^\/Users\/[^/]+/, '~')))
      .catch(() => setOffline(true))
  }, [])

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

  return (
    <div className={`sync sync--${state}`} title={sync.error ?? `All data stored in ${dataDir}`}>
      <span className="sync__square" aria-hidden="true" />
      <span className="sync__label">{label}</span>
      <span className="sync__sep" aria-hidden="true">
        ·
      </span>
      <span className="sync__path">{dataDir}</span>
    </div>
  )
}

export function TopNav({ active }: { active: RouteId }) {
  return (
    <header className="topnav">
      <a className="topnav__brand" href="#/home" aria-label="Daily OS home">
        <svg className="topnav__mark" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M1 5V1h4M11 1h4v4M15 11v4h-4M5 15H1v-4" fill="none" stroke="currentColor" strokeWidth="1" />
          <rect x="6" y="6" width="4" height="4" fill="var(--accent)" />
        </svg>
        <span className="topnav__name">DAILY_OS</span>
        <span className="topnav__env">[ LOCAL ]</span>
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

      <SyncIndicator />
    </header>
  )
}
