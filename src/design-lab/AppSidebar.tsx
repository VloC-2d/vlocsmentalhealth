import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { UseGamificationReturn } from '../gamification/useGamification'
import { useTheme } from '../lib/ThemeContext'
import { TopbarTimerWidget } from './TopbarTimerWidget'

export type SidebarSectionId =
  | 'home'
  | 'study'
  | 'planning'
  | 'personal'
  | 'practice'
  | 'stats'

const SIDEBAR_STORAGE_KEY = 'dailyos_sidebar_collapsed'

const NAV_ITEMS: ReadonlyArray<{ id: SidebarSectionId; label: string }> = [
  { id: 'home', label: 'Dashboard' },
  { id: 'study', label: 'Study' },
  { id: 'planning', label: 'Planning' },
  { id: 'personal', label: 'Personal' },
  { id: 'practice', label: 'Practice' },
  { id: 'stats', label: 'Stats' },
]

function readInitialCollapsed(): boolean {
  try {
    const stored = window.localStorage.getItem(SIDEBAR_STORAGE_KEY)
    if (stored === 'false') return false
    if (stored === 'true') return true
  } catch {
    // Ignore storage access errors
  }
  return true
}

function BrandMonogram() {
  return (
    <svg viewBox="0 0 24 24" className="dlab-sidebar__brand-svg" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M6.8 16.2L17.2 7.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function NavIcon({ id, active }: { id: SidebarSectionId; active: boolean }) {
  const sw = active ? 1.85 : 1.55
  switch (id) {
    case 'home':
      return (
        <svg viewBox="0 0 20 20" className="dlab-sidebar__icon" fill="none" aria-hidden="true">
          <rect x="3" y="3" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth={sw} />
          <rect x="11" y="3" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth={sw} />
          <rect x="3" y="11" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth={sw} />
          <rect x="11" y="11" width="6" height="6" rx="1.5" stroke="currentColor" strokeWidth={sw} />
        </svg>
      )
    case 'study':
      return (
        <svg viewBox="0 0 20 20" className="dlab-sidebar__icon" fill="none" aria-hidden="true">
          <path
            d="M3.5 4.5A1.5 1.5 0 0 1 5 3h4.5v13.5H5a1.5 1.5 0 0 0-1.5 1.2V4.5zm13 0A1.5 1.5 0 0 0 15 3h-4.5v13.5H15a1.5 1.5 0 0 1 1.5 1.2V4.5z"
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
        </svg>
      )
    case 'planning':
      return (
        <svg viewBox="0 0 20 20" className="dlab-sidebar__icon" fill="none" aria-hidden="true">
          <rect x="3" y="4.5" width="14" height="12.5" rx="2" stroke="currentColor" strokeWidth={sw} />
          <path d="M3 8.5h14M6.8 2.8v2.7M13.2 2.8v2.7" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" />
        </svg>
      )
    case 'personal':
      return (
        <svg viewBox="0 0 20 20" className="dlab-sidebar__icon" fill="none" aria-hidden="true">
          <path
            d="M5 3h6.8L15.5 6.8V16a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 16V4.5A1.5 1.5 0 0 1 5 3z"
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path d="M6.8 10h6.4M6.8 13.2h4" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" />
        </svg>
      )
    case 'practice':
      return (
        <svg viewBox="0 0 20 20" className="dlab-sidebar__icon" fill="none" aria-hidden="true">
          <rect x="2.8" y="3.8" width="14.4" height="12.4" rx="2" stroke="currentColor" strokeWidth={sw} />
          <path
            d="M6.3 7.7l2.5 2.3-2.5 2.3M10.5 12.3h3.2"
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
    case 'stats':
      return (
        <svg viewBox="0 0 20 20" className="dlab-sidebar__icon" fill="none" aria-hidden="true">
          <rect x="3.2" y="10.4" width="3.2" height="6.4" rx="0.9" stroke="currentColor" strokeWidth={sw} />
          <rect x="8.4" y="3.6" width="3.2" height="13.2" rx="0.9" stroke="currentColor" strokeWidth={sw} />
          <rect x="13.6" y="7.2" width="3.2" height="9.6" rx="0.9" stroke="currentColor" strokeWidth={sw} />
        </svg>
      )
  }
}

function GymIcon({ active }: { active: boolean }) {
  const sw = active ? 1.85 : 1.55
  return (
    <svg viewBox="0 0 20 20" className="dlab-sidebar__icon" fill="none" aria-hidden="true">
      <path d="M5.5 10h9" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" />
      <rect x="2.8" y="6.2" width="2.7" height="7.6" rx="0.9" stroke="currentColor" strokeWidth={sw} />
      <rect x="14.5" y="6.2" width="2.7" height="7.6" rx="0.9" stroke="currentColor" strokeWidth={sw} />
      <path d="M1.4 8.1v3.8M18.6 8.1v3.8" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" />
    </svg>
  )
}

function SunIcon() {
  return (
    <svg viewBox="0 0 20 20" className="dlab-sidebar__icon" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="3.4" stroke="currentColor" strokeWidth="1.55" />
      <path
        d="M10 2.6v1.8M10 15.6v1.8M2.6 10h1.8M15.6 10h1.8M4.77 4.77l1.28 1.28M13.95 13.95l1.28 1.28M15.23 4.77l-1.28 1.28M6.05 13.95l-1.28 1.28"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 20 20" className="dlab-sidebar__icon" fill="none" aria-hidden="true">
      <path
        d="M15.8 12.2A6.2 6.2 0 0 1 7.8 4.2a6.4 6.4 0 1 0 8 8z"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ChevronIcon({ expanded }: { expanded: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className="dlab-sidebar__chevron" fill="none" aria-hidden="true">
      {expanded ? (
        <path
          d="M10 3.5L5.5 8 10 12.5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M6 3.5L10.5 8 6 12.5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  )
}

function SignOutIcon() {
  return (
    <svg viewBox="0 0 20 20" className="dlab-sidebar__icon" fill="none" aria-hidden="true">
      <path
        d="M8 3.5H5a1.5 1.5 0 0 0-1.5 1.5v10A1.5 1.5 0 0 0 5 16.5h3M12.5 6.5L16 10l-3.5 3.5M16 10H7.5"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export interface AppSidebarProps {
  activeSection: SidebarSectionId
  onSelect: (section: SidebarSectionId) => void
  activePersonalView?: string
  onSelectGym?: () => void
  isCloudMode?: boolean
  onSignOut?: () => void
  clockStr?: string
  onCollapsedChange?: (collapsed: boolean) => void
  gamification?: UseGamificationReturn
  onStatsRouted?: (message: string, targetTab: 'ioai' | 'academic') => void
}

export function AppSidebar({
  activeSection,
  onSelect,
  activePersonalView,
  onSelectGym,
  isCloudMode = false,
  onSignOut,
  clockStr,
  onCollapsedChange,
  gamification,
  onStatsRouted,
}: AppSidebarProps) {
  const { theme, toggleTheme } = useTheme()
  const [collapsed, setCollapsed] = useState<boolean>(() => readInitialCollapsed())
  const [hoveredItem, setHoveredItem] = useState<SidebarSectionId | null>(null)
  const openTimerRef = useRef<number | null>(null)
  const lastClosedAtRef = useRef<number>(0)

  const clearTooltipTimer = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current)
      openTimerRef.current = null
    }
  }, [])

  const handleTooltipOpen = useCallback(
    (id: SidebarSectionId) => {
      if (!collapsed) return
      clearTooltipTimer()
      if (Date.now() - lastClosedAtRef.current < 500) {
        setHoveredItem(id)
      } else {
        openTimerRef.current = window.setTimeout(() => {
          openTimerRef.current = null
          setHoveredItem(id)
        }, 300)
      }
    },
    [collapsed, clearTooltipTimer],
  )

  const handleTooltipClose = useCallback(() => {
    clearTooltipTimer()
    setHoveredItem((prev) => {
      if (prev !== null) {
        lastClosedAtRef.current = Date.now()
      }
      return null
    })
  }, [clearTooltipTimer])

  useEffect(() => {
    if (!collapsed) {
      clearTooltipTimer()
      setHoveredItem(null)
    }
  }, [collapsed, clearTooltipTimer])

  useEffect(() => clearTooltipTimer, [clearTooltipTimer])

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed))
    } catch {
      // Ignore storage write errors
    }
  }, [collapsed])

  useLayoutEffect(() => {
    onCollapsedChange?.(collapsed)
  }, [collapsed, onCollapsedChange])

  const themeLabel = theme === 'light' ? 'Dark mode' : 'Light mode'

  return (
    <>
      <aside
        className={`dlab-sidebar${collapsed ? ' is-collapsed' : ' is-expanded'}`}
        aria-label="Primary sidebar navigation"
      >
        <div className="dlab-sidebar__top">
          <button
            type="button"
            className="dlab-sidebar__brand"
            onClick={() => onSelect('home')}
            title="Daily OS"
            aria-label="Daily OS home"
          >
            <BrandMonogram />
            {!collapsed && <span className="dlab-sidebar__brand-text">Daily OS</span>}
          </button>

          <button
            type="button"
            className="dlab-sidebar__toggle"
            onClick={() => setCollapsed((prev) => !prev)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
          >
            <ChevronIcon expanded={!collapsed} />
          </button>
        </div>

        <nav className="dlab-sidebar__nav" aria-label="Main sections">
          {NAV_ITEMS.map((item) => {
            const active = activeSection === item.id
            return (
              <button
                key={item.id}
                type="button"
                className={`dlab-sidebar__item${active ? ' is-active' : ''}`}
                onClick={() => onSelect(item.id)}
                onMouseEnter={() => handleTooltipOpen(item.id)}
                onMouseLeave={handleTooltipClose}
                onFocus={() => handleTooltipOpen(item.id)}
                onBlur={handleTooltipClose}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
              >
                <NavIcon id={item.id} active={active} />
                {!collapsed && <span className="dlab-sidebar__label">{item.label}</span>}
                {collapsed && hoveredItem === item.id && (
                  <span className="dlab-sidebar-tooltip" role="tooltip">
                    {item.label}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        <div className="dlab-sidebar__footer">
          {!collapsed && clockStr && (
            <div className="dlab-sidebar__clock" aria-label="Current time">
              {clockStr}
            </div>
          )}

          <div className="dlab-sidebar__timer-slot">
            <TopbarTimerWidget
              placement="sidebar"
              compact={collapsed}
              gamification={gamification}
              onStatsRouted={onStatsRouted}
            />
          </div>

          <button
            type="button"
            className="dlab-sidebar__util-btn"
            onClick={toggleTheme}
            title={themeLabel}
            aria-label={`Switch to ${themeLabel.toLowerCase()}`}
          >
            <span key={theme} className="dlab-theme-icon-swap">
              {theme === 'light' ? <MoonIcon /> : <SunIcon />}
            </span>
            {!collapsed && <span className="dlab-sidebar__label">{themeLabel}</span>}
          </button>

          {isCloudMode && onSignOut && (
            <button
              type="button"
              className="dlab-sidebar__util-btn dlab-sidebar__signout"
              onClick={onSignOut}
              title="Sign out"
              aria-label="Sign out"
            >
              <SignOutIcon />
              {!collapsed && <span className="dlab-sidebar__label">Sign out</span>}
            </button>
          )}
        </div>
      </aside>

      <nav className="dlab-mobile-bar" aria-label="Mobile navigation">
        {(
          [
            { key: 'today', id: 'home' as const, label: 'Today' },
            { key: 'plan', id: 'planning' as const, label: 'Plan' },
            { key: 'study', id: 'study' as const, label: 'Study' },
            { key: 'personal', id: 'personal' as const, label: 'Personal' },
          ] as const
        ).map((item) => {
          const active =
            item.id === 'personal'
              ? activeSection === 'personal' && activePersonalView !== 'workouts'
              : activeSection === item.id
          return (
            <button
              key={item.key}
              type="button"
              className={`dlab-mobile-bar__item${active ? ' is-active' : ''}`}
              onClick={() => onSelect(item.id)}
              title={item.label}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
            >
              <NavIcon id={item.id} active={active} />
              <span className="dlab-mobile-bar__label">{item.label}</span>
            </button>
          )
        })}

        <button
          type="button"
          className={`dlab-mobile-bar__item${
            activeSection === 'personal' && activePersonalView === 'workouts' ? ' is-active' : ''
          }`}
          onClick={() => onSelectGym?.()}
          title="Gym"
          aria-label="Gym"
          aria-current={
            activeSection === 'personal' && activePersonalView === 'workouts' ? 'page' : undefined
          }
        >
          <GymIcon active={activeSection === 'personal' && activePersonalView === 'workouts'} />
          <span className="dlab-mobile-bar__label">Gym</span>
        </button>
      </nav>
    </>
  )
}
