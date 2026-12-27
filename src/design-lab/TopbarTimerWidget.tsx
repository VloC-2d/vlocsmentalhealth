import { useEffect, useRef, useState } from 'react'
import {
  SESSION_TIMER_PRESETS,
  formatTimerClock,
  useGlobalTimer,
} from '../lib/GlobalTimerContext'

function StopwatchIcon() {
  return (
    <svg
      className="dlab-timer-trigger__svg"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path d="M6.25 1.75h3.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      <path d="M8 1.75v1.6" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      <circle cx="8" cy="9" r="5.25" stroke="currentColor" strokeWidth="1.35" />
      <path
        d="M8 6.4V9l1.85 1.15"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export interface TopbarTimerWidgetProps {
  placement?: 'topbar' | 'sidebar' | 'mobile'
  compact?: boolean
}

export function TopbarTimerWidget({
  placement = 'topbar',
  compact = false,
}: TopbarTimerWidgetProps = {}) {
  const { sessionTimer, gymRestTimer } = useGlobalTimer()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }

    const onMouseDown = (e: MouseEvent): void => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }

    window.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('mousedown', onMouseDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('mousedown', onMouseDown)
    }
  }, [open])

  const rest = gymRestTimer.active
  const sessionHasActivity =
    sessionTimer.running || sessionTimer.completed || sessionTimer.elapsedSeconds > 0

  let triggerText: string | null = null
  let triggerStatusClass = ''

  if (sessionTimer.running) {
    triggerText = sessionTimer.formattedClock
    triggerStatusClass = ' is-running'
  } else if (rest) {
    triggerText = `REST ${formatTimerClock(rest.remainingSec)}`
    triggerStatusClass = rest.running ? ' is-running' : ' is-paused'
  } else if (sessionTimer.completed) {
    triggerText = '00:00'
    triggerStatusClass = ' is-done'
  } else if (sessionTimer.elapsedSeconds > 0) {
    triggerText = sessionTimer.formattedClock
    triggerStatusClass = ' is-paused'
  }

  const showLabel = Boolean(triggerText) && !compact
  const showSidebarLabel = placement === 'sidebar' && !compact && !triggerText

  const statusLabel = sessionTimer.running
    ? 'RUNNING'
    : sessionTimer.completed
      ? 'DONE'
      : sessionTimer.elapsedSeconds > 0
        ? 'PAUSED'
        : 'READY'

  const statusBadgeClass = sessionTimer.running
    ? ' is-running'
    : sessionTimer.completed
      ? ' is-done'
      : sessionTimer.elapsedSeconds > 0
        ? ' is-paused'
        : ''

  const progressPct =
    sessionTimer.targetSeconds !== null && sessionTimer.targetSeconds > 0
      ? Math.min(
          100,
          Math.max(0, (sessionTimer.elapsedSeconds / sessionTimer.targetSeconds) * 100),
        )
      : null

  const primaryLabel = sessionTimer.running
    ? 'Pause'
    : sessionTimer.elapsedSeconds > 0 && !sessionTimer.completed
      ? 'Resume'
      : 'Start'

  const placementClass = ` is-placement-${placement}`

  return (
    <div className={`dlab-timer-wrap${placementClass}`} ref={wrapRef}>
      <button
        type="button"
        className={`dlab-timer-trigger${triggerStatusClass}${open ? ' is-open' : ''}${
          showLabel || showSidebarLabel ? ' has-label' : ''
        }${placementClass}${compact ? ' is-compact' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-label={triggerText ? `Open timer (${triggerText})` : 'Open timer'}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={triggerText ? `Timer · ${triggerText}` : 'Timer'}
      >
        <StopwatchIcon />
        {showLabel && <span className="dlab-timer-trigger__label">{triggerText}</span>}
        {showSidebarLabel && <span className="dlab-timer-trigger__label">Timer</span>}
        {compact && triggerText && (
          <span className="dlab-timer-trigger__dot" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div
          className={`dlab-timer-popover${placementClass}`}
          role="dialog"
          aria-label="Session and rest timer"
        >
          <div className="dlab-timer-popover__head">
            <div className="dlab-timer-popover__title-wrap">
              <span className="dlab-timer-popover__title">TIMER</span>
              <span className={`dlab-timer-status${statusBadgeClass}`}>{statusLabel}</span>
            </div>
            <button
              type="button"
              className="dlab-timer-close"
              onClick={() => setOpen(false)}
              aria-label="Close timer"
              title="Close (Esc)"
            >
              ×
            </button>
          </div>

          <div className="dlab-timer-readout">
            <div className="dlab-timer-readout__row">
              <span
                className={`dlab-timer-readout__clock${
                  sessionTimer.running
                    ? ' is-running'
                    : sessionTimer.completed
                      ? ' is-done'
                      : ''
                }`}
              >
                {sessionTimer.formattedClock}
              </span>
              <span className="dlab-timer-readout__mode">
                {sessionTimer.targetSeconds !== null
                  ? `${sessionTimer.preset.toUpperCase()} COUNTDOWN`
                  : 'STOPWATCH'}
              </span>
            </div>

            {progressPct !== null && (
              <div className="dlab-timer-progress" aria-hidden="true">
                <div
                  className="dlab-timer-progress__fill"
                  style={{ width: `${progressPct.toFixed(1)}%` }}
                />
              </div>
            )}
          </div>

          <div className="dlab-timer-presets" role="group" aria-label="Timer presets">
            {SESSION_TIMER_PRESETS.map((item) => {
              const active = sessionTimer.preset === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  className={`dlab-timer-preset-btn${active ? ' is-active' : ''}`}
                  onClick={() => sessionTimer.selectPreset(item.id)}
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          <div className="dlab-timer-controls">
            <button
              type="button"
              className={`dlab-timer-btn${
                sessionTimer.running ? ' is-running' : ' is-primary'
              }`}
              onClick={sessionTimer.toggle}
            >
              {primaryLabel}
            </button>
            <button
              type="button"
              className="dlab-timer-btn"
              onClick={() => sessionTimer.addSeconds(60)}
              title="Add 1 minute"
            >
              +1m
            </button>
            <button
              type="button"
              className="dlab-timer-btn"
              onClick={sessionTimer.reset}
              disabled={!sessionHasActivity}
            >
              Reset
            </button>
          </div>

          {rest && (
            <div className="dlab-timer-rest" role="status" aria-live="polite">
              <div className="dlab-timer-rest__head">
                <div className="dlab-timer-rest__meta">
                  <span className="dlab-timer-rest__tag">REST</span>
                  <span className="dlab-timer-rest__ex">{rest.exerciseName}</span>
                </div>
                <span className="dlab-timer-rest__clock">
                  {formatTimerClock(rest.remainingSec)}
                </span>
              </div>

              <div className="dlab-timer-rest__actions">
                <button
                  type="button"
                  className="dlab-timer-btn is-sm"
                  onClick={() => gymRestTimer.adjustRest(-15)}
                >
                  -15s
                </button>
                <button
                  type="button"
                  className="dlab-timer-btn is-sm"
                  onClick={() => gymRestTimer.adjustRest(15)}
                >
                  +15s
                </button>
                <button
                  type="button"
                  className="dlab-timer-btn is-sm"
                  onClick={gymRestTimer.toggleRest}
                >
                  {rest.running ? 'Pause' : 'Resume'}
                </button>
                <button
                  type="button"
                  className="dlab-timer-btn is-sm is-danger"
                  onClick={gymRestTimer.clearRest}
                  aria-label="Clear rest timer"
                >
                  × Clear
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
